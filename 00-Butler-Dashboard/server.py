#!/usr/bin/env python3
"""Loopback-only estate web server and Copilot SDK chat bridge."""

import asyncio
import json
import logging
import os
import socket
import sys
import threading
import webbrowser
from concurrent.futures import TimeoutError as FutureTimeoutError
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from inbox_bridge import get_inbox
from voice_engine import VoiceConversationEngine
from voice_providers import VoiceProviderRouter, split_speech_chunks
from voice_registry import AgentVoiceRegistry

DEFAULT_PORT = 8080
HOST = "127.0.0.1"
MAX_REQUEST_BYTES = 128 * 1024
MAX_AUDIO_BYTES = 5 * 1024 * 1024
MAX_RSVP_BYTES = 8 * 1024
MAX_MESSAGE_LENGTH = 20_000
MAX_RSVP_FIELD_LENGTH = 2_000
RESPONSE_TIMEOUT_SECONDS = 180
RSVP_TIMEOUT_SECONDS = 20
DASHBOARD_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = DASHBOARD_DIR.parent
AGENT_DIR = PROJECT_ROOT / ".agents" / "agents"

ALL_19_AGENT_IDS = {
    "cook",
    "nutritionist",
    "gym-instructor",
    "financial-advisor",
    "code-expert",
    "ui-designer",
    "system-administrator",
    "database-administrator",
    "network-administrator",
    "composer",
    "video-creator",
    "comic-creator",
    "spiritual-advisor",
    "email-manager",
    "travel-buddy",
    "domino-administrator",
    "knowledge-article-author",
    "knowledge-article-reviewer",
    "knowledge-article-publisher",
}

ROOM_AGENTS = {
    "sterling": {"financial-advisor"},
    "lyra": {"composer", "video-creator", "ui-designer"},
    "comic-creator": {"comic-creator"},
    "knowledge-team": {
        "knowledge-article-author",
        "knowledge-article-reviewer",
        "knowledge-article-publisher",
    },
    "voice-hub": ALL_19_AGENT_IDS,
    "mooji": {"mooji"},
}

AGENT_FILES = {agent_id: f"{agent_id}.md" for agent_id in ALL_19_AGENT_IDS | {"mooji"}}

AGENT_NAMES = {
    "mooji": "Mooji",
    "cook": "Remy",
    "nutritionist": "Sage",
    "gym-instructor": "Atlas",
    "financial-advisor": "Sterling",
    "code-expert": "Turing",
    "ui-designer": "Iris",
    "system-administrator": "Argus",
    "database-administrator": "Dexter",
    "network-administrator": "Nexus",
    "composer": "Lyra",
    "video-creator": "Vega",
    "comic-creator": "Panel",
    "spiritual-advisor": "Bodhi",
    "email-manager": "Hermes",
    "travel-buddy": "Marco",
    "domino-administrator": "Dorian",
    "knowledge-article-author": "Quill",
    "knowledge-article-reviewer": "Verity",
    "knowledge-article-publisher": "Scribe",
}

# Read-only vault access for rooms whose chat needs live source documents.
READ_ONLY_VAULT_AGENTS = {
    "mooji",
    "financial-advisor",
    "cook",
    "nutritionist",
    "gym-instructor",
    "spiritual-advisor",
}
VAULT_CONTEXT_PATHS = {
    "mooji": (
        PROJECT_ROOT / "AGENTS.md",
        DASHBOARD_DIR / "status.json",
        DASHBOARD_DIR / "daily-notifications.json",
    ),
    "financial-advisor": (PROJECT_ROOT / "03-Finance",),
    "cook": (PROJECT_ROOT / "01-Kitchen-and-Nutrition",),
    "nutritionist": (PROJECT_ROOT / "01-Kitchen-and-Nutrition",),
    "gym-instructor": (PROJECT_ROOT / "02-Fitness",),
    "spiritual-advisor": (PROJECT_ROOT / "06-Spiritual-Journal",),
}
VAULT_CONTEXT_SUFFIXES = {".md", ".txt", ".csv", ".json"}
VAULT_CONTEXT_CHAR_LIMIT = 24_000
VAULT_CONTEXT_NUM_CTX = 16_384

TAGLISH_INSTRUCTION = (
    "IMPORTANT LANGUAGE RULE: write every reply in Taglish — the natural Tagalog-English mix of "
    "Metro Manila. Even when I write in English, answer in Taglish. Keep numbers, currency, "
    "technical terms, file names, and proper nouns in English. Stay in your professional role, keep "
    "replies concise, and use light formatting only, because your reply may be read aloud."
)


def load_agent_prompt(agent_id):
    profile_path = AGENT_DIR / AGENT_FILES[agent_id]
    profile = profile_path.read_text(encoding="utf-8-sig").strip()
    if profile.startswith("---"):
        _, separator, body = profile.partition("\n---")
        if separator:
            profile = body.split("\n", 1)[1].strip()
    if agent_id in READ_ONLY_VAULT_AGENTS:
        access_note = (
            "You have read-only access to the vault files supplied below. Treat them as "
            "current source data and cite the file name when you quote figures. Never invent "
            "file names or file contents. You cannot write, save, or modify files, and you "
            "cannot execute transactions or move money — recommend only."
        )
    else:
        access_note = (
            "This is a text-only conversation. Do not claim to access accounts, "
            "send messages, modify files, or create rendered assets."
        )
    return f"{profile}\n\n{access_note}"


def load_vault_context(agent_id):
    """Read-only snapshot of the files an agent may consult, bounded by a char budget."""
    paths = VAULT_CONTEXT_PATHS.get(agent_id)
    if not paths:
        return ""
    candidates = []
    for path in paths:
        if path.is_dir():
            candidates.extend(
                entry
                for entry in sorted(path.iterdir())
                if entry.is_file() and entry.suffix.lower() in VAULT_CONTEXT_SUFFIXES
            )
        elif path.is_file() and path.suffix.lower() in VAULT_CONTEXT_SUFFIXES:
            candidates.append(path)
    sections = []
    remaining = VAULT_CONTEXT_CHAR_LIMIT
    for path in candidates:
        if remaining <= 0:
            break
        try:
            text = path.read_text(encoding="utf-8-sig", errors="replace").strip()
        except OSError as error:
            logging.warning("Could not read %s (%s)", path.name, type(error).__name__)
            continue
        if not text:
            continue
        try:
            label = path.relative_to(PROJECT_ROOT).as_posix()
        except ValueError:
            label = path.name
        clipped = text[:remaining]
        remaining -= len(clipped)
        suffix = "" if len(clipped) == len(text) else "\n[truncated]"
        sections.append(f"### FILE: {label}\n{clipped}{suffix}")
    return "\n\n".join(sections)


def vault_context_label(agent_id):
    paths = VAULT_CONTEXT_PATHS.get(agent_id) or ()
    names = [path.name for path in paths]
    return ", ".join(names) if names else "vault"


class OllamaLocalBridge:
    """Local bridge using Ollama for LLM inference without Copilot auth."""

    PREFERRED_MODELS = ("llama3.2", "llama3.2:latest", "qwen3.5:latest", "llama2:latest")

    def __init__(self, base_url="http://localhost:11434", model=None):
        self._base_url = base_url.rstrip("/")
        self._model = self._resolve_model(model)
        logging.info("OllamaLocalBridge initialized with model=%s", self._model)

    def _resolve_model(self, requested_model):
        if requested_model:
            return requested_model
        env_model = os.environ.get("OLLAMA_MODEL", "").strip()
        if env_model:
            return env_model
        try:
            with urlopen(f"{self._base_url}/api/tags", timeout=3) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode("utf-8"))
                    installed = [
                        entry.get("name")
                        for entry in data.get("models", [])
                        if isinstance(entry, dict) and entry.get("name")
                    ]
                    for candidate in self.PREFERRED_MODELS:
                        if candidate in installed:
                            return candidate
                    if installed:
                        return installed[0]
        except Exception as error:
            logging.warning("Could not query Ollama models (%s); using default.", type(error).__name__)
        return "qwen3.5:latest"

    def _reply(self, agent_id, prompt):
        system_prompt = (
            f"You are {AGENT_NAMES.get(agent_id, agent_id)}, a specialized household assistant. "
            "Keep responses concise and focused. Here is your profile:\n\n"
            f"{load_agent_prompt(agent_id)}\n"
        )
        vault_context = load_vault_context(agent_id)
        if vault_context:
            system_prompt += (
                f"\n\nRead-only snapshot of the user's {vault_context_label(agent_id)} "
                "files, taken at the time of this message:\n\n"
                f"{vault_context}\n"
            )
        elif agent_id in READ_ONLY_VAULT_AGENTS:
            system_prompt += (
                f"\n\nThe source {vault_context_label(agent_id)} currently contains no "
                "readable files. Say so plainly if it matters to the request; do not pretend "
                "you read anything from it.\n"
            )
        # Placed last so the language rule survives long profiles and file snapshots.
        system_prompt += f"\n\n{TAGLISH_INSTRUCTION}\n"
        payload = {
            "model": self._model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
            "stream": False,
            "options": {"temperature": 0.7},
        }
        if vault_context:
            # Ollama's default context window is too small for the vault snapshot.
            payload["options"]["num_ctx"] = VAULT_CONTEXT_NUM_CTX
        if "qwen3" in self._model.lower():
            payload["think"] = False

        req = Request(
            f"{self._base_url}/api/chat",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urlopen(req, timeout=RESPONSE_TIMEOUT_SECONDS) as resp:
            data = json.loads(resp.read().decode("utf-8"))

        message = data.get("message") if isinstance(data, dict) else None
        content = message.get("content", "") if isinstance(message, dict) else ""
        if not content and isinstance(data, dict):
            content = data.get("response", "")
        content = content.strip() if isinstance(content, str) else ""
        return content or "Sorry, I couldn't generate a response."

    def reply(self, agent_id, prompt):
        return self._reply(agent_id, prompt)

    def close(self):
        pass


class EstateRequestHandler(SimpleHTTPRequestHandler):
    server_version = "EstateLocal/1.0"

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def _is_loopback_request(self):
        host = urlsplit(f"//{self.headers.get('Host', '')}").hostname
        return host in {"localhost", "127.0.0.1"}

    def _is_same_origin_request(self):
        origin = self.headers.get("Origin")
        host = self.headers.get("Host", "")
        parsed_origin = urlsplit(origin or "")
        return (
            self._is_loopback_request()
            and parsed_origin.scheme == "http"
            and parsed_origin.netloc.lower() == host.lower()
        )

    def _send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _get_voice_registry(self):
        if not hasattr(self.server, "voice_registry"):
            self.server.voice_registry = AgentVoiceRegistry()
        return self.server.voice_registry

    def _get_voice_engine(self):
        if not hasattr(self.server, "voice_engine"):
            self.server.voice_engine = VoiceConversationEngine(self._get_voice_registry())
        return self.server.voice_engine

    def _get_voice_providers(self):
        if not hasattr(self.server, "voice_providers"):
            self.server.voice_providers = VoiceProviderRouter()
        return self.server.voice_providers

    def _read_json_body(self, max_bytes=MAX_REQUEST_BYTES):
        if self.headers.get_content_type() != "application/json":
            self._send_json(415, {"error": "Send the request body as JSON."})
            return None
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid request length."})
            return None
        if content_length <= 0 or content_length > max_bytes:
            self._send_json(413, {"error": "The request payload is too large."})
            return None
        try:
            payload = json.loads(self.rfile.read(content_length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._send_json(400, {"error": "The request body must be valid JSON."})
            return None
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "The request body must be a JSON object."})
            return None
        return payload

    def do_GET(self):
        if not self._is_loopback_request():
            self.send_error(403, "Loopback access only")
            return
        parsed = urlsplit(self.path)
        if parsed.path == "/api/health":
            self._send_json(200, {"status": "ready", "voice_agents": self._get_voice_registry().count()})
            return
        if parsed.path == "/api/voice/config":
            registry = self._get_voice_registry()
            providers = self._get_voice_providers()
            self._send_json(
                200,
                {
                    "ok": True,
                    "agent_count": registry.count(),
                    "agents": registry.list_public_profiles(),
                    **providers.get_capabilities(),
                },
            )
            return
        if parsed.path == "/api/voice/session":
            qs = parse_qs(parsed.query)
            session_id = (qs.get("session_id") or [""])[0]
            snapshot = self._get_voice_engine().get_session_snapshot(session_id)
            self._send_json(200, {"ok": True, **snapshot})
            return
        if parsed.path == "/api/inbox":
            force = "refresh=1" in parsed.query
            try:
                self._send_json(200, get_inbox(force=force))
            except Exception as error:  # keep the dashboard alive on mail failures
                logging.error("Inbox bridge failed (%s).", type(error).__name__)
                self._send_json(
                    200,
                    {
                        "status": "error",
                        "message": "The inbox bridge failed to read Gmail.",
                        "messages": [],
                    },
                )
            return
        super().do_GET()

    def _handle_rsvp(self):
        if not self._is_same_origin_request():
            self._send_json(403, {"error": "Same-origin loopback requests only."})
            return
        if self.headers.get_content_type() != "application/json":
            self._send_json(415, {"error": "Send the RSVP as JSON."})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid request length."})
            return
        if content_length <= 0 or content_length > MAX_RSVP_BYTES:
            self._send_json(413, {"error": "The RSVP request is too large."})
            return

        try:
            payload = json.loads(self.rfile.read(content_length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._send_json(400, {"error": "The request body must be valid JSON."})
            return
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "The request body must be a JSON object."})
            return

        name = payload.get("name")
        attendance = payload.get("attendance")
        guests = payload.get("guests")
        swimming = payload.get("swimming")
        message = payload.get("message", "")
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 200:
            self._send_json(400, {"error": "Enter a name of 1 to 200 characters."})
            return
        if not isinstance(attendance, str) or attendance not in {
            "Joyfully Accepts",
            "Regretfully Declines",
        }:
            self._send_json(400, {"error": "Choose a valid attendance response."})
            return
        if not isinstance(guests, str) or guests not in {"1", "2", "3", "4"}:
            self._send_json(400, {"error": "Choose a valid guest count."})
            return
        if not isinstance(swimming, str) or swimming not in {
            "Yes, bringing swimwear!",
            "No, main program only",
        }:
            self._send_json(400, {"error": "Choose a valid swimming response."})
            return
        if not isinstance(message, str) or len(message) > MAX_RSVP_FIELD_LENGTH:
            self._send_json(400, {"error": "The guest names field is too long."})
            return

        script_url = os.environ.get("JM18_GOOGLE_SCRIPT_URL", "").strip()
        script_parts = urlsplit(script_url)
        if (
            script_parts.scheme != "https"
            or script_parts.hostname != "script.google.com"
            or not script_parts.path.startswith("/macros/s/")
            or not script_parts.path.endswith("/exec")
        ):
            logging.error("RSVP submission is unavailable: JM18_GOOGLE_SCRIPT_URL is not configured.")
            self._send_json(503, {"error": "The RSVP service is not configured yet. Please contact the host."})
            return

        request_payload = {
            "name": name.strip(),
            "attendance": attendance,
            "guests": guests,
            "swimming": swimming,
            "message": message.strip() or "—",
        }
        request = Request(
            script_url,
            data=json.dumps(request_payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urlopen(request, timeout=RSVP_TIMEOUT_SECONDS) as response:
                result = json.loads(response.read().decode("utf-8"))
            if not isinstance(result, dict) or result.get("status") != "success":
                raise ValueError("Google Apps Script did not confirm the RSVP.")
        except (HTTPError, URLError, TimeoutError, UnicodeDecodeError, json.JSONDecodeError, ValueError) as error:
            logging.error("RSVP forwarding failed (%s).", type(error).__name__)
            self._send_json(502, {"error": "We could not submit your RSVP. Please try again later."})
            return

        self._send_json(200, {"status": "success"})

    def _handle_voice_turn(self, stream=False):
        if not self._is_same_origin_request():
            self._send_json(403, {"error": "Same-origin loopback requests only."})
            return
        payload = self._read_json_body()
        if payload is None:
            return

        transcript = payload.get("transcript") or payload.get("message") or ""
        if not isinstance(transcript, str):
            self._send_json(400, {"error": "Transcript must be a string."})
            return

        result = self._get_voice_engine().process_turn(
            session_id=payload.get("session_id") if isinstance(payload.get("session_id"), str) else None,
            transcript=transcript,
            selected_agent_id=payload.get("agent_id") if isinstance(payload.get("agent_id"), str) else None,
            auto_route=bool(payload.get("auto_route", True)),
            confirm_action=bool(payload.get("confirm", False)),
        )
        if not result.get("ok"):
            self._send_json(400, result)
            return

        if not stream:
            self._send_json(200, result)
            return

        # Stream NDJSON events so playback begins on the very first conversational chunk
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.end_headers()

        def write_event(event_obj):
            line = (json.dumps(event_obj, ensure_ascii=False) + "\n").encode("utf-8")
            self.wfile.write(line)
            self.wfile.flush()

        write_event({
            "event": "meta",
            "session_id": result["session_id"],
            "active_agent_id": result["active_agent_id"],
            "language": result.get("language"),
            "handoff": result.get("handoff"),
            "requires_confirmation": result.get("requires_confirmation", False),
            "confirmation": result.get("confirmation"),
            "blocked": result.get("blocked", False),
            "executed_tools": result.get("executed_tools", []),
        })
        for idx, turn in enumerate(result.get("turns", [])):
            write_event({"event": "turn_start", "index": idx, "turn": turn})
            chunks = split_speech_chunks(turn.get("speech_text") or turn.get("display_text") or "")
            for chunk_idx, chunk in enumerate(chunks):
                write_event({
                    "event": "chunk",
                    "index": idx,
                    "chunk_index": chunk_idx,
                    "agent_id": turn["agent_id"],
                    "text": chunk,
                })
            write_event({"event": "turn_end", "index": idx, "agent_id": turn["agent_id"]})
        write_event({"event": "done", "session_id": result["session_id"]})

    def _handle_voice_tts(self):
        if not self._is_same_origin_request():
            self._send_json(403, {"error": "Same-origin loopback requests only."})
            return
        payload = self._read_json_body()
        if payload is None:
            return
        text = payload.get("text", "")
        agent_id = payload.get("agent_id", "code-expert")
        provider = payload.get("provider", "auto")
        speed = payload.get("speed", 1.0)
        if not isinstance(text, str) or not text.strip():
            self._send_json(400, {"error": "Text is required for speech synthesis."})
            return
        profile = self._get_voice_registry().get(agent_id)
        if not profile:
            self._send_json(400, {"error": "Unknown agent profile."})
            return
        try:
            synth = self._get_voice_providers().synthesize_audio(
                text=text.strip(),
                profile=profile,
                provider=str(provider),
                speed=float(speed),
            )
        except Exception as error:
            logging.error("Voice TTS synthesis failed (%s).", type(error).__name__)
            self._send_json(502, {"error": "Voice provider synthesis failed; use browser neural fallback."})
            return

        if synth.get("mode") == "audio":
            audio = synth["audio_bytes"]
            self.send_response(200)
            self.send_header("Content-Type", synth.get("content_type", "audio/mpeg"))
            self.send_header("Content-Length", str(len(audio)))
            self.send_header("X-Voice-Provider", synth.get("provider", "unknown"))
            self.end_headers()
            self.wfile.write(audio)
            return
        self._send_json(200, synth)

    def _handle_voice_stt(self):
        if not self._is_same_origin_request():
            self._send_json(403, {"error": "Same-origin loopback requests only."})
            return
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid audio payload length."})
            return
        if content_length <= 0 or content_length > MAX_AUDIO_BYTES:
            self._send_json(413, {"error": "Audio payload size out of range."})
            return
        mime_type = self.headers.get_content_type() or "audio/webm"
        audio_bytes = self.rfile.read(content_length)
        result = self._get_voice_providers().transcribe_audio(audio_bytes, mime_type=mime_type)
        status_code = 200 if result.get("ok") else (503 if result.get("status") == "unconfigured" else 502)
        self._send_json(status_code, result)

    def _handle_voice_realtime_session(self):
        if not self._is_same_origin_request():
            self._send_json(403, {"error": "Same-origin loopback requests only."})
            return
        payload = self._read_json_body()
        if payload is None:
            return
        agent_id = payload.get("agent_id", "code-expert")
        profile = self._get_voice_registry().get(agent_id)
        if not profile:
            self._send_json(400, {"error": "Unknown agent profile."})
            return
        result = self._get_voice_providers().create_openai_realtime_session(profile)
        status_code = 200 if result.get("ok") else (503 if result.get("status") == "unconfigured" else 502)
        self._send_json(status_code, result)

    def _handle_voice_session_clear(self):
        if not self._is_same_origin_request():
            self._send_json(403, {"error": "Same-origin loopback requests only."})
            return
        payload = self._read_json_body()
        if payload is None:
            return
        session_id = payload.get("session_id", "")
        if isinstance(session_id, str) and session_id.strip():
            self._get_voice_engine().clear_session(session_id.strip())
        self._send_json(200, {"ok": True})

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/rsvp":
            self._handle_rsvp()
            return
        if path == "/api/voice/turn":
            self._handle_voice_turn(stream=False)
            return
        if path == "/api/voice/stream":
            self._handle_voice_turn(stream=True)
            return
        if path == "/api/voice/tts":
            self._handle_voice_tts()
            return
        if path == "/api/voice/stt":
            self._handle_voice_stt()
            return
        if path == "/api/voice/realtime-session":
            self._handle_voice_realtime_session()
            return
        if path == "/api/voice/session/clear":
            self._handle_voice_session_clear()
            return
        if path != "/api/chat":
            self.send_error(404, "Not found")
            return
        if not self._is_same_origin_request():
            self.send_error(403, "Same-origin loopback requests only")
            return
        if self.headers.get_content_type() != "application/json":
            self._send_json(415, {"error": "Send the prompt as JSON."})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid request length."})
            return
        if content_length <= 0 or content_length > MAX_REQUEST_BYTES:
            self._send_json(413, {"error": "The prompt request is too large."})
            return

        try:
            payload = json.loads(self.rfile.read(content_length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._send_json(400, {"error": "The request body must be valid JSON."})
            return
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "The request body must be a JSON object."})
            return

        room = payload.get("room")
        agent_id = payload.get("agent")
        prompt = payload.get("message")
        if not all(isinstance(value, str) for value in (room, agent_id, prompt)):
            self._send_json(400, {"error": "Room, agent, and message are required."})
            return
        prompt = prompt.strip()
        if not prompt or len(prompt) > MAX_MESSAGE_LENGTH:
            self._send_json(
                400,
                {"error": f"Prompts must be between 1 and {MAX_MESSAGE_LENGTH} characters."},
            )
            return
        if room not in ROOM_AGENTS or agent_id not in ROOM_AGENTS[room]:
            self._send_json(400, {"error": "That agent is not available in this room."})
            return

        try:
            reply = self.server.ollama_bridge.reply(agent_id, prompt)
        except TimeoutError:
            self._send_json(504, {"error": "The model response timed out. Please try again."})
        except Exception as error:
            logging.error(
                "Local model request failed for room=%s agent=%s (%s).",
                room,
                agent_id,
                type(error).__name__,
            )
            self._send_json(
                    502,
                    {
                        "error": (
                            f"Model inference failed. Check that Ollama is running at {self.server.ollama_bridge._base_url} "
                            f"and that your preferred model is loaded. Logs: {str(error)[:300]}"
                        )
                    },
                )
        else:
            self._send_json(200, {"reply": reply, "agent": AGENT_NAMES[agent_id]})


def find_available_port(start_port=DEFAULT_PORT, max_attempts=15):
    for port in range(start_port, start_port + max_attempts):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as connection:
            try:
                connection.bind((HOST, port))
                return port
            except OSError:
                continue
    raise OSError(
        f"No free local port found between {start_port} and {start_port + max_attempts - 1}."
    )


def run_server():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    port = DEFAULT_PORT
    for argument in sys.argv[1:]:
        if argument.isdigit():
            port = int(argument)
            break

    bridge = None
    try:
        bridge = OllamaLocalBridge()
        actual_port = find_available_port(port)
        handler = partial(EstateRequestHandler, directory=str(DASHBOARD_DIR))
        httpd = ThreadingHTTPServer((HOST, actual_port), handler)
    except Exception as error:
        if bridge is not None:
            bridge.close()
        logging.error("Estate server could not start (%s): %s", type(error).__name__, error)
        return 1

    httpd.ollama_bridge = bridge
    httpd.voice_registry = AgentVoiceRegistry()
    httpd.voice_engine = VoiceConversationEngine(httpd.voice_registry)
    httpd.voice_providers = VoiceProviderRouter()
    print("=" * 72)
    print("       ESTATE COMMAND CENTER — OLLAMA CHAT SERVER")
    print("=" * 72)
    print("  Status        : ONLINE")
    print(f"  Local URL     : http://localhost:{actual_port}")
    print(f"  Listening on  : {HOST}:{actual_port} (loopback only)")
    print(f"  Serving Dir   : {DASHBOARD_DIR}")
    print("  Local LLM     : READY (via Ollama)")
    print("  CORS          : DISABLED")
    print("=" * 72)
    print("  Press Ctrl+C to terminate the server.\n")

    if "--open" in sys.argv:
        webbrowser.open(f"http://localhost:{actual_port}")

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down the estate server...")
    finally:
        httpd.server_close()
        bridge.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(run_server())

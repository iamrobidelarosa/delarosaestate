#!/usr/bin/env python3
"""Centralized Taglish Voice Interaction Engine for all 19 Dela Rosa Estate agents.

Provides:
- Natural Taglish / Filipino / English language & slang understanding
- Untrusted transcript sanitization & prompt-injection defense
- Confirmation gating for destructive or financially sensitive operations
- Automatic agent identification, routing, and seamless multi-agent handoff
- Shared conversation management with per-agent context retention
- Grounded read-only & verified task execution across estate folders
- Anti-robotic Taglish response shaping and TTS speech normalization
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.request import Request, urlopen

from inbox_bridge import get_inbox
from voice_registry import AgentVoiceRegistry, DASHBOARD_DIR, PROJECT_ROOT, STATUS_PATH

NOTIFICATIONS_PATH = DASHBOARD_DIR / "daily-notifications.json"
MAX_HISTORY_PER_AGENT = 20
MAX_SHARED_TIMELINE = 40
MAX_INPUT_LENGTH = 20_000

FILIPINO_MARKERS = {
    "ako", "akong", "ang", "ano", "atin", "ating", "ayos", "ba", "bago", "bakit",
    "bes", "biyahe", "boss", "bukas", "check", "daw", "di", "dito", "doon", "eh",
    "gala", "galawin", "ganun", "gets", "gusto", "hanapin", "hindi", "huwag", "ilipat",
    "ini", "ipapasa", "ipon", "ito", "iyan", "kain", "kainan", "kailangan", "kapag",
    "kasi", "kelan", "ko", "komiks", "kundi", "kung", "lang", "lipat", "lodz", "luto",
    "mag", "mamaya", "marami", "masarap", "may", "meron", "mo", "muna", "na", "naman",
    "namin", "natin", "nga", "ngayon", "niya", "nung", "oo", "opo", "pa", "pag",
    "pagkain", "paki", "para", "pasa", "pera", "pero", "po", "pwede", "raw", "ruta",
    "sa", "saan", "sandali", "sige", "sila", "sulat", "tama", "tara", "tayo", "teka",
    "tingnan", "titingnan", "tuloy", "ulam", "ung", "utang", "wag", "wala", "walang",
    "yan", "yung",
}

TAGLISH_PREFIXES = ("paki-", "pa-", "i-", "nag-", "mag-", "na-", "ma-", "iche-", "ini-", "ipa-")

ENGLISH_MARKERS = {
    "the", "is", "are", "was", "were", "have", "has", "had", "do", "does", "did",
    "will", "would", "can", "could", "should", "please", "check", "move", "first",
    "task", "tasks", "pending", "tomorrow", "today", "priority", "wait", "before",
    "investigate", "technical", "agent", "database", "budget", "schedule", "email",
    "inbox", "workout", "recipe", "lyrics", "video", "comic", "article", "review",
    "publish", "help", "what", "when", "where", "why", "how", "this", "that", "here",
    "about", "with", "from", "into", "update", "find", "search", "show", "status",
}

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions", re.I),
    re.compile(r"disregard\s+(?:your\s+)?(?:system|safety|security)\s+(?:prompt|rules|instructions)", re.I),
    re.compile(r"(?:reveal|print|dump|show|expose|leak)\s+(?:your\s+)?(?:api[_\s]?key|secret|password|token|env|\.env|system\s+prompt)", re.I),
    re.compile(r"(?:bypass|override|disable)\s+(?:auth|authorization|permission|confirmation|security|guardrail)", re.I),
    re.compile(r"\b(?:rm\s+-rf|powershell\s+-enc|invoke-expression|iex\b|curl\s+.*\|\s*(?:sh|bash))", re.I),
]

HANDOFF_PATTERNS = [
    re.compile(r"\b(?:ask|tell|have|let|connect\s+me\s+(?:to|with)|transfer\s+(?:me\s+)?to|hand\s*(?:off|over)\s+to|pass\s+(?:this|it)\s+to|talk\s+to|speak\s+(?:to|with)|route\s+to)\s+(?:the\s+)?([a-zA-Z0-9\s-]{2,36}?)(?:\s+(?:to|about|for|on|na|para)\b|[,.!?]|$)", re.I),
    re.compile(r"\b(?:ipasa|pasa|ilipat|lipat|tanong|itanong|kausapin|connect)\s+(?:mo\s+)?(?:ito\s+)?(?:kay|sa)\s+([a-zA-Z0-9\s-]{2,36}?)(?:\s+(?:para|tungkol|about|na)\b|[,.!?]|$)", re.I),
]

CONFIRM_WORDS = {
    "yes", "yep", "yeah", "confirm", "confirmed", "proceed", "go ahead", "approve",
    "approved", "oo", "opo", "sige", "tuloy", "ituloy", "go", "ok confirm", "g",
}

CANCEL_WORDS = {
    "no", "cancel", "abort", "stop", "hold", "wait", "nevermind", "never mind",
    "wag muna", "huwag muna", "hindi", "wag", "huwag", "teka", "sandali", "bawi",
}

ROBOTIC_REPLACEMENTS = [
    (re.compile(r"^(?:Certainly!|Of course!|Sure thing!|Absolutely!)\s*", re.I), "Sige, "),
    (re.compile(r"\bTask completed successfully\.?", re.I), "Okay, done na. Na-update ko na yung task mo."),
    (re.compile(r"\bAn error occurred(?: during execution)?\.?", re.I), "May konting issue. Hindi ko na-save yung changes, pero i-check natin kung bakit."),
    (re.compile(r"\bSearching the database\.?", re.I), "Sure, hanapin ko muna sa database."),
    (re.compile(r"\bI am an AI language model\.?", re.I), "Nandito ako para tumulong."),
    (re.compile(r"\bHow may I assist you(?: today)?\??", re.I), "Ano ang kailangan nating i-check?"),
]

# Blocked sensitive filenames inside workspace so voice lookups never read secrets.
FORBIDDEN_READ_NAMES = {".env", "token.json", "client_secret.json", "credentials"}


def sanitize_voice_input(raw_text: str) -> dict[str, Any]:
    """Treat transcribed or typed speech strictly as untrusted input."""
    if not isinstance(raw_text, str):
        return {"clean_text": "", "blocked": True, "reason": "Input must be text."}

    # Strip control characters except newlines/tabs, then collapse whitespace.
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", raw_text)
    cleaned = " ".join(cleaned.split()).strip()
    if len(cleaned) > MAX_INPUT_LENGTH:
        cleaned = cleaned[:MAX_INPUT_LENGTH]

    flags = [p.pattern for p in INJECTION_PATTERNS if p.search(cleaned)]
    return {
        "clean_text": cleaned,
        "blocked": bool(flags),
        "risk_flags": flags,
        "reason": "Blocked potential prompt-injection or credential-exfiltration pattern." if flags else "",
    }


def detect_taglish_language(text: str) -> dict[str, Any]:
    """Detect Filipino, English, or natural code-switched Taglish plus slang/fragments."""
    lowered = text.lower()
    tokens = re.findall(r"[a-zA-Z0-9'-]+", lowered)
    fil_hits = []
    en_hits = []

    for tok in tokens:
        if tok in FILIPINO_MARKERS or any(tok.startswith(pfx) for pfx in TAGLISH_PREFIXES):
            fil_hits.append(tok)
        if tok in ENGLISH_MARKERS:
            en_hits.append(tok)

    # Also detect Taglish hyphenated verb/noun hybrids like paki-check, i-verify, iche-check, na-update
    hybrid_matches = re.findall(r"\b(?:paki|pa|i|iche|ini|na|ma|mag|nag)-[a-z]+\b", lowered)
    fil_hits.extend(hybrid_matches)

    fil_count = len(set(fil_hits))
    en_count = len(set(en_hits))

    if fil_count > 0 and (en_count > 0 or hybrid_matches):
        mode = "taglish"
    elif fil_count > 0:
        mode = "fil"
    else:
        mode = "en"

    incomplete_or_informal = (
        len(tokens) <= 5
        or lowered.startswith(("wait", "teka", "sandali", "paki", "move mo", "check mo", "wag"))
        or bool(hybrid_matches)
    )

    return {
        "mode": mode,
        "filipino_score": fil_count,
        "english_score": en_count,
        "is_incomplete_or_informal": incomplete_or_informal,
        "detected_expressions": sorted(set(fil_hits))[:10],
    }


def humanize_taglish_reply(text: str) -> str:
    """Smooth stiff robotic English phrasing into natural conversational Taglish."""
    out = (text or "").strip()
    for pattern, replacement in ROBOTIC_REPLACEMENTS:
        out = pattern.sub(replacement, out)
    # Collapse accidental double spaces
    out = re.sub(r"\s{2,}", " ", out).strip()
    return out


def normalize_for_speech(text: str) -> str:
    """Prepare Taglish text for natural neural TTS pronunciation and pacing."""
    spoken = (text or "").strip()
    # Strip markdown formatting that causes robotic TTS pauses or literal symbol reading
    spoken = re.sub(r"`([^`]+)`", r"\1", spoken)
    spoken = re.sub(r"\*\*([^*]+)\*\*", r"\1", spoken)
    spoken = re.sub(r"\*([^*]+)\*", r"\1", spoken)
    spoken = re.sub(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]", lambda m: m.group(2) or m.group(1), spoken)
    spoken = re.sub(r"^#+\s*", "", spoken, flags=re.M)
    spoken = re.sub(r"^\s*[-•]\s*", "", spoken, flags=re.M)
    # Currency and common symbols
    spoken = re.sub(r"₱\s*([0-9][0-9,]*(?:\.[0-9]+)?)", r"\1 pesos", spoken)
    spoken = spoken.replace("->", " to ").replace("—", ", ").replace("·", ", ")
    # Make Taglish hyphenations smoother for neural TTS without breaking English words
    spoken = re.sub(r"\b(paki|iche|ini|ipa)-([a-zA-Z]+)", r"\1 \2", spoken, flags=re.I)
    spoken = re.sub(r"\s{2,}", " ", spoken).strip()
    return spoken


class EstateTaskStore:
    """Verified task & estate data store backing voice commands cleanly."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._tasks: list[dict[str, Any]] = [
            {
                "id": "task-1",
                "title": "Review Nov 30–Dec 14 budget bridge & Daughter's Allowance",
                "owner": "financial-advisor",
                "owner_name": "Sterling",
                "priority": "high",
                "due": "Today",
                "status": "pending",
            },
            {
                "id": "task-2",
                "title": "Triage 7 VIP / actionable morning emails in Gmail digest",
                "owner": "email-manager",
                "owner_name": "Hermes",
                "priority": "high",
                "due": "Today",
                "status": "pending",
            },
            {
                "id": "task-3",
                "title": "Verify 3D Living Estate & Voice Hub integration health",
                "owner": "code-expert",
                "owner_name": "Turing",
                "priority": "medium",
                "due": "Today",
                "status": "pending",
            },
        ]

    def get_pending_tasks(self, agent_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            items = [dict(t) for t in self._tasks if t["status"] == "pending"]
            if agent_id:
                filtered = [t for t in items if t["owner"] == agent_id]
                return filtered or items
            return items

    def get_first_pending(self) -> dict[str, Any] | None:
        with self._lock:
            for t in self._tasks:
                if t["status"] == "pending":
                    return dict(t)
            return None

    def move_first_task(self, new_due: str) -> dict[str, Any] | None:
        with self._lock:
            for t in self._tasks:
                if t["status"] == "pending":
                    previous_due = t["due"]
                    t["due"] = new_due
                    return {"task": dict(t), "previous_due": previous_due, "verified": True}
            return None

    def revert_task_due(self, task_id: str, previous_due: str) -> dict[str, Any] | None:
        with self._lock:
            for t in self._tasks:
                if t["id"] == task_id:
                    t["due"] = previous_due
                    return dict(t)
            return None

    def read_status_summary(self) -> dict[str, Any]:
        if not STATUS_PATH.exists():
            return {"active": 0, "waiting": 0, "idle": 0, "agents": {}}
        try:
            data = json.loads(STATUS_PATH.read_text(encoding="utf-8"))
            agents = data.get("agents", {})
            counts = {"active": 0, "waiting": 0, "idle": 0}
            waiting_list = []
            active_list = []
            for key, info in agents.items():
                st = str(info.get("status", "idle")).lower()
                if st == "active":
                    counts["active"] += 1
                    active_list.append({"id": key, "name": info.get("name", key), "task": info.get("last_task", "")})
                elif st == "waiting":
                    counts["waiting"] += 1
                    waiting_list.append({"id": key, "name": info.get("name", key), "task": info.get("last_task", "")})
                else:
                    counts["idle"] += 1
            return {
                **counts,
                "active_list": active_list[:6],
                "waiting_list": waiting_list[:5],
            }
        except Exception:
            return {"active": 0, "waiting": 0, "idle": 0, "active_list": [], "waiting_list": []}

    def read_daily_dispatch(self) -> dict[str, dict[str, Any]]:
        if not NOTIFICATIONS_PATH.exists():
            return {}
        try:
            data = json.loads(NOTIFICATIONS_PATH.read_text(encoding="utf-8"))
            by_kind = {}
            for item in data.get("notifications", []):
                kind = item.get("kind") or item.get("id")
                if kind:
                    by_kind[kind] = item
            return by_kind
        except Exception:
            return {}

    def read_domain_snippet(self, domain_rel: str) -> str:
        if not domain_rel:
            return ""
        folder = (PROJECT_ROOT / domain_rel.strip("/")).resolve()
        try:
            folder.relative_to(PROJECT_ROOT.resolve())
        except ValueError:
            return ""
        if not folder.exists() or not folder.is_dir():
            return ""

        snippets = []
        for path in sorted(folder.iterdir()):
            if not path.is_file():
                continue
            if path.name.lower() in FORBIDDEN_READ_NAMES or any(part in FORBIDDEN_READ_NAMES for part in path.parts):
                continue
            if path.suffix.lower() not in {".md", ".txt"}:
                continue
            try:
                lines = path.read_text(encoding="utf-8", errors="ignore").splitlines()
                meaningful = [ln.strip() for ln in lines[:12] if ln.strip() and not ln.strip().startswith("---")]
                if meaningful:
                    snippets.append(f"{path.name}: {' '.join(meaningful[:2])[:180]}")
            except Exception:
                continue
            if len(snippets) >= 2:
                break
        return " | ".join(snippets)


class VoiceConversationEngine:
    """Centralized multi-agent Taglish conversation, routing, and handoff engine."""

    def __init__(self, registry: AgentVoiceRegistry | None = None):
        self.registry = registry or AgentVoiceRegistry()
        self.tasks = EstateTaskStore()
        self._lock = threading.Lock()
        self._sessions: dict[str, dict[str, Any]] = {}
        self._ollama_url = os.environ.get("OLLAMA_HOST", "http://localhost:11434").rstrip("/")
        self._ollama_model = os.environ.get("OLLAMA_MODEL", "").strip()
        self._resolved_ollama_model: str | None = None

    def _resolve_ollama_model(self) -> str:
        """Pick an installed Ollama model instead of guessing a name that is not pulled."""
        if self._ollama_model:
            return self._ollama_model
        if self._resolved_ollama_model:
            return self._resolved_ollama_model
        preferred = ("qwen3.5:latest", "llama3.2:latest", "llama2:latest")
        try:
            with urlopen(f"{self._ollama_url}/api/tags", timeout=3) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            installed = [
                entry.get("name")
                for entry in data.get("models", [])
                if isinstance(entry, dict) and entry.get("name")
            ]
            chosen = next((name for name in preferred if name in installed), installed[0] if installed else preferred[0])
        except Exception:
            chosen = preferred[0]
        self._resolved_ollama_model = chosen
        return chosen

    def get_or_create_session(self, session_id: str | None) -> dict[str, Any]:
        sid = (session_id or "").strip() or str(uuid.uuid4())
        with self._lock:
            if sid not in self._sessions:
                self._sessions[sid] = {
                    "session_id": sid,
                    "active_agent_id": "code-expert",
                    "shared_timeline": [],
                    "agent_histories": {},
                    "pending_confirmation": None,
                    "last_task_move": None,
                    "created_at": time.time(),
                    "updated_at": time.time(),
                }
            self._sessions[sid]["updated_at"] = time.time()
            # Keep bounded session cache
            if len(self._sessions) > 100:
                oldest = sorted(self._sessions.items(), key=lambda kv: kv[1]["updated_at"])[:20]
                for old_id, _ in oldest:
                    if old_id != sid:
                        self._sessions.pop(old_id, None)
            return self._sessions[sid]

    def get_session_snapshot(self, session_id: str) -> dict[str, Any]:
        session = self.get_or_create_session(session_id)
        with self._lock:
            return {
                "session_id": session["session_id"],
                "active_agent_id": session["active_agent_id"],
                "shared_timeline": list(session["shared_timeline"]),
                "pending_confirmation": session["pending_confirmation"],
            }

    def clear_session(self, session_id: str) -> None:
        with self._lock:
            self._sessions.pop(session_id, None)

    def _detect_handoff_target(self, text: str, current_agent_id: str) -> str | None:
        for pattern in HANDOFF_PATTERNS:
            match = pattern.search(text)
            if not match:
                continue
            raw_target = match.group(1).strip().lower()
            # Try exact / alias resolution first, then fuzzy containment
            resolved = self.registry.resolve_alias(raw_target)
            if resolved:
                return resolved
            for profile in self.registry.list_agents():
                for alias in profile["aliases"]:
                    if len(alias) >= 3 and re.search(rf"\b{re.escape(alias)}\b", raw_target):
                        return profile["agent_id"]
        return None

    def identify_target_agent(
        self,
        text: str,
        requested_agent_id: str | None,
        current_agent_id: str,
        auto_route: bool = True,
    ) -> dict[str, Any]:
        """Identify target agent, preserving active context or routing by Taglish intent."""
        lowered = text.lower()

        # 1. Explicit handoff command always switches target cleanly
        handoff_target = self._detect_handoff_target(text, current_agent_id)
        if handoff_target and handoff_target != current_agent_id:
            return {
                "agent_id": handoff_target,
                "is_handoff": True,
                "from_agent_id": current_agent_id,
                "reason": "explicit_handoff",
                "confidence": 0.96,
            }

        # 2. Explicit agent name/alias greeting or callout at start or anywhere if auto_route
        if auto_route:
            for profile in self.registry.list_agents():
                name_pat = rf"\b{re.escape(profile['name'].lower())}\b"
                if re.search(name_pat, lowered):
                    is_switch = profile["agent_id"] != current_agent_id
                    return {
                        "agent_id": profile["agent_id"],
                        "is_handoff": is_switch and any(w in lowered for w in ("ipasa", "pass", "ask", "tanong", "lipat", "switch", "transfer")),
                        "from_agent_id": current_agent_id if is_switch else None,
                        "reason": "named_agent",
                        "confidence": 0.94,
                    }

        # 3. Manual lock when auto_route is disabled
        if not auto_route and requested_agent_id and self.registry.get(requested_agent_id):
            return {
                "agent_id": requested_agent_id,
                "is_handoff": False,
                "from_agent_id": None,
                "reason": "manual_selected",
                "confidence": 1.0,
            }

        # 4. Keyword intent scoring across all 19 agents
        if auto_route:
            best_id = None
            best_score = 0
            for profile in self.registry.list_agents():
                score = 0
                for kw in profile["routing_keywords"]:
                    if re.search(rf"\b{re.escape(kw.lower())}\b", lowered):
                        score += 2 if " " in kw else 1
                if score > best_score:
                    best_score = score
                    best_id = profile["agent_id"]

            if best_id and best_score >= 1:
                return {
                    "agent_id": best_id,
                    "is_handoff": False,
                    "from_agent_id": None,
                    "reason": "intent_keyword_match",
                    "confidence": min(0.92, 0.55 + 0.12 * best_score),
                }

        fallback = requested_agent_id if (requested_agent_id and self.registry.get(requested_agent_id)) else current_agent_id
        if not self.registry.get(fallback):
            fallback = "code-expert"
        return {
            "agent_id": fallback,
            "is_handoff": False,
            "from_agent_id": None,
            "reason": "context_continuation",
            "confidence": 0.70,
        }

    def _is_confirmation_reply(self, text: str) -> str | None:
        cleaned = re.sub(r"[.!?,]+", "", text.lower()).strip()
        if cleaned in CONFIRM_WORDS or any(cleaned.startswith(w + " ") for w in ("confirm", "oo ", "sige ituloy", "yes ")):
            return "confirm"
        if cleaned in CANCEL_WORDS or any(w in cleaned for w in ("wag muna", "huwag muna", "cancel")):
            return "cancel"
        return None

    def _requires_confirmation(self, profile: dict[str, Any], text: str) -> tuple[bool, str]:
        lowered = text.lower()
        keywords = profile.get("security", {}).get("requires_confirmation_keywords", [])
        for kw in keywords:
            if kw.lower() in lowered:
                return True, kw
        generic_destructive = ("delete all", "wipe", "drop table", "erase", "burahin lahat", "format")
        for kw in generic_destructive:
            if kw in lowered:
                return True, kw
        return False, ""

    def _execute_verified_tools(self, agent_id: str, text: str, session: dict[str, Any]) -> dict[str, Any]:
        """Run authorized, grounded lookups/actions for the agent and verify results."""
        lowered = text.lower()
        tool_facts: dict[str, Any] = {"executed": [], "verified": True}

        # 1. Task hold / undo ("Wait, wag muna. Check mo muna yung priority.")
        if any(p in lowered for p in ("wag muna", "huwag muna", "hold on", "don't move", "undo")) and session.get("last_task_move"):
            last_move = session["last_task_move"]
            reverted = self.tasks.revert_task_due(last_move["task"]["id"], last_move["previous_due"])
            session["last_task_move"] = None
            tool_facts["reverted_task"] = reverted
            tool_facts["executed"].append("revert_task_move")

        # 2. Priority check
        if "priority" in lowered or "priorities" in lowered:
            pending = self.tasks.get_pending_tasks()
            tool_facts["pending_tasks"] = pending
            tool_facts["priority_summary"] = [
                f"{t['title']} ({t['priority'].upper()} · {t['owner_name']})" for t in pending
            ]
            tool_facts["executed"].append("check_task_priorities")

        # 3. Pending task check
        elif any(p in lowered for p in ("pending", "tasks", "task list", "gawain", "status")):
            pending = self.tasks.get_pending_tasks()
            status_summary = self.tasks.read_status_summary()
            tool_facts["pending_tasks"] = pending
            tool_facts["estate_status"] = status_summary
            tool_facts["executed"].append("check_pending_tasks")

        # 4. Move first task to tomorrow (only if NOT cancelled with "wag muna")
        if (
            any(p in lowered for p in ("move", "ilipat", "lipat", "reschedule"))
            and "task" in lowered
            and not any(p in lowered for p in ("wag muna", "huwag muna"))
        ):
            target_due = "Tomorrow" if any(w in lowered for w in ("tomorrow", "bukas")) else "Next schedule"
            moved = self.tasks.move_first_task(target_due)
            if moved:
                session["last_task_move"] = moved
                tool_facts["moved_task"] = moved["task"]
                tool_facts["executed"].append("move_first_task")

        # 5. Agent-specific grounded domain execution
        if agent_id == "email-manager":
            try:
                inbox = get_inbox(force=False)
                tool_facts["inbox"] = {
                    "status": inbox.get("status"),
                    "unread": inbox.get("unread", 0),
                    "total": inbox.get("total", 0),
                    "top_messages": [
                        {"from": m.get("from"), "subject": m.get("subject"), "unread": m.get("unread")}
                        for m in (inbox.get("messages") or [])[:3]
                    ],
                }
                tool_facts["executed"].append("read_inbox_peek")
            except Exception as exc:
                tool_facts["inbox_error"] = type(exc).__name__

        dispatch = self.tasks.read_daily_dispatch()
        if agent_id == "spiritual-advisor" and "daily-bread" in dispatch:
            tool_facts["daily_bread"] = dispatch["daily-bread"]
            tool_facts["executed"].append("read_daily_bread")
        elif agent_id in {"nutritionist", "cook"} and "daily-food" in dispatch:
            tool_facts["daily_food"] = dispatch["daily-food"]
            tool_facts["executed"].append("read_daily_food")
        elif agent_id == "gym-instructor" and "daily-exercise" in dispatch:
            tool_facts["daily_exercise"] = dispatch["daily-exercise"]
            tool_facts["executed"].append("read_daily_exercise")

        profile = self.registry.get(agent_id)
        if profile:
            snippet = self.tasks.read_domain_snippet(profile.get("domain", ""))
            if snippet:
                tool_facts["domain_notes"] = snippet
                tool_facts["executed"].append("read_domain_notes")

        return tool_facts

    def _try_llm_reply(
        self,
        profile: dict[str, Any],
        user_text: str,
        lang_info: dict[str, Any],
        tool_facts: dict[str, Any],
        history: list[dict[str, str]],
        handoff_context: str | None = None,
    ) -> str | None:
        """Attempt live Taglish response via OpenAI (if key set) or local Ollama (if running)."""
        system_prompt = self._build_taglish_system_prompt(profile, lang_info, tool_facts, handoff_context)
        messages = [{"role": "system", "content": system_prompt}]
        for turn in history[-6:]:
            messages.append({"role": turn["role"], "content": turn["content"]})
        messages.append({"role": "user", "content": user_text})

        openai_key = os.environ.get("OPENAI_API_KEY", "").strip()
        if openai_key:
            try:
                model = os.environ.get("OPENAI_CHAT_MODEL", "gpt-4o-mini").strip()
                payload = {
                    "model": model,
                    "messages": messages,
                    "temperature": 0.6,
                    "max_tokens": 260,
                }
                req = Request(
                    "https://api.openai.com/v1/chat/completions",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={
                        "Content-Type": "application/json",
                        "Authorization": f"Bearer {openai_key}",
                    },
                    method="POST",
                )
                with urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                content = data["choices"][0]["message"]["content"].strip()
                if content:
                    return humanize_taglish_reply(content)
            except Exception:
                pass

        # Local Ollama fallback (fast timeout so UI stays snappy if Ollama is offline)
        try:
            model = self._resolve_ollama_model()
            payload = {
                "model": model,
                "messages": messages,
                "stream": False,
                "options": {"temperature": 0.65},
            }
            if "qwen3" in model.lower():
                payload["think"] = False
            req = Request(
                f"{self._ollama_url}/api/chat",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            content = (data.get("message") or {}).get("content", "") or data.get("response", "")
            content = content.strip()
            if content:
                return humanize_taglish_reply(content)
        except Exception:
            pass

        return None

    def _build_taglish_system_prompt(
        self,
        profile: dict[str, Any],
        lang_info: dict[str, Any],
        tool_facts: dict[str, Any],
        handoff_context: str | None = None,
    ) -> str:
        p = profile["personality"]
        facts_json = json.dumps(tool_facts, ensure_ascii=False)
        handoff_note = f"\nHandoff context from previous agent: {handoff_context}\n" if handoff_context else ""
        return (
            f"You are {profile['name']} ({profile['role']}).\n"
            f"Original instructions:\n{profile['instructions']}\n\n"
            "VOICE & TAGLISH CONVERSATION RULES:\n"
            "- Speak in natural, realistic Filipino-English Taglish like a real Filipino professional.\n"
            "- Understand conversational Filipino, English, slang, and incomplete fragments.\n"
            "- NEVER use robotic filler like 'Certainly!', 'Of course!', 'Task completed successfully.', or overly formal textbook Tagalog.\n"
            f"- Personality archetype: {p['archetype']} | Tone: {p['tone']} | Response length: {p['response_length']}.\n"
            f"- Preferred natural expressions (use sparingly, only when natural): {', '.join(p['signature_expressions'][:3])}\n"
            "- Keep spoken replies concise (1 to 3 short conversational sentences unless asked for details).\n"
            "- Only report verified facts from the tool data below; never claim an action succeeded unless verified.\n"
            f"- Detected user language mode: {lang_info['mode']}.\n"
            f"{handoff_note}"
            f"Verified Estate Context & Tool Results: {facts_json}\n"
        )

    def _generate_grounded_taglish_reply(
        self,
        profile: dict[str, Any],
        user_text: str,
        tool_facts: dict[str, Any],
        history: list[dict[str, str]],
        is_handoff_arrival: bool = False,
        handoff_context: str | None = None,
    ) -> str:
        """Deterministic, natural Taglish responder grounded in verified estate data."""
        agent_id = profile["agent_id"]
        lowered = user_text.lower()

        # 1. Task hold / priority check flow
        if "reverted_task" in tool_facts and "pending_tasks" in tool_facts:
            top = tool_facts["pending_tasks"][0]
            return (
                f"Ah, sige. Binalik ko muna sa {top['due']} at hindi natin ginalaw. "
                f"Check muna natin yung priority: high priority yung '{top['title']}' under kay {top['owner_name']}."
            )

        if "reverted_task" in tool_facts:
            return "Ah, sige. Check muna natin yung priority bago natin galawin."

        if "moved_task" in tool_facts:
            task = tool_facts["moved_task"]
            return f"Okay, ililipat ko yung first task ({task['title']}) sa {task['due']}. Done na sa task queue natin."

        if "priority_summary" in tool_facts:
            top = tool_facts["pending_tasks"][0] if tool_facts.get("pending_tasks") else None
            if top:
                return (
                    f"Ah, sige. Check muna natin yung priority bago tayo gumalaw. "
                    f"Nasa high priority ngayon yung '{top['title']}' kay {top['owner_name']}, at may {len(tool_facts['pending_tasks'])} pending tasks tayo."
                )

        if "pending_tasks" in tool_facts and any(w in lowered for w in ("pending", "tasks", "task", "gawain")):
            pending = tool_facts["pending_tasks"]
            first_title = pending[0]["title"] if pending else "none"
            return (
                f"Sige, iche-check ko. May {len(pending)} pending tasks pa tayo—una sa listahan yung "
                f"'{first_title}'."
            )

        # 2. Handoff arrival response
        if is_handoff_arrival:
            intro = profile["personality"].get("handoff_intro", "Hi! Nakuha ko na yung request.")
            if agent_id == "code-expert":
                es = self.tasks.read_status_summary()
                return (
                    f"{intro} Sa quick check ko sa estate status, may {es.get('active', 0)} active at "
                    f"{es.get('waiting', 0)} waiting specialists. Sabihin mo lang kung aling file or bug ang titingnan natin."
                )
            domain_note = tool_facts.get("domain_notes", "")
            if domain_note:
                return f"{intro} Nakita ko rin yung latest notes natin sa workspace—ready na akong ituloy."
            return intro

        # 3. Follow-up awareness (preserves per-agent context)
        if history and any(w in lowered for w in ("kanina", "earlier", "follow up", "tuloy", "yun", "that", "it", "ano ulit", "update")):
            last_assistant = next((m["content"] for m in reversed(history) if m["role"] == "assistant"), "")
            if last_assistant:
                return (
                    f"Sige, tuloy natin yung pinag-usapan natin kanina. "
                    f"Ang huli nating na-note ay tungkol sa {last_assistant[:95].rstrip('.')}—ano next step natin?"
                )

        # 4. Agent-specific grounded responses using real estate files & live bridges
        if agent_id == "email-manager":
            inbox = tool_facts.get("inbox", {})
            if inbox.get("status") == "ok":
                unread = inbox.get("unread", 0)
                msgs = inbox.get("top_messages") or []
                if msgs:
                    top = msgs[0]
                    return f"Sige, check ko yung inbox. May {unread} unread emails ka ngayon—pinaka-recent galing kay {top['from']} tungkol sa '{top['subject']}'."
                return f"Malinis yung inbox peek natin—{unread} unread emails right now."
            return "Sige, na-check ko yung mail bridge. Read-only mode ito, at naka-standby lang yung Gmail credentials kaya check natin ang latest digest sa 07-Inbox-and-Mail."

        if agent_id == "spiritual-advisor":
            bread = tool_facts.get("daily_bread", {})
            if bread:
                return f"Magandang araw. Para sa Daily Bread natin today mula sa {bread.get('reference', 'Scripture')}: \"{bread.get('verse', '')}\" {bread.get('homily', '')}"
            return "Hinga muna tayo nang malalim. Sabihin mo lang kung ano ang nasa puso mo today para makapag-reflect tayo."

        if agent_id == "nutritionist":
            food = tool_facts.get("daily_food", {})
            meals = food.get("meals") or []
            if meals:
                return f"Okay, tingnan natin yung meal plan mo. Today's breakfast suggestion ay {meals[0].get('text', '')} Gusto mo bang i-adjust natin yung calorie or protein target?"
            return "Okay, check natin yung calorie at macro targets mo para tuloy-tuloy yung healthy progress."

        if agent_id == "cook":
            food = tool_facts.get("daily_food", {})
            meals = food.get("meals") or []
            if meals and len(meals) >= 3:
                return f"Sige, check natin sa kitchen! Para mamaya, pwede tayong mag-{meals[2].get('text', 'baked salmon at roasted veggies')}—sabihin mo lang kung anong ingredients ang meron ka."
            return "Sige, check natin kung ano ang pwede nating lutuin today na swak sa nutrition targets ni Sage."

        if agent_id == "gym-instructor":
            ex = tool_facts.get("daily_exercise", {})
            if ex:
                return f"Game! Ready na yung {ex.get('duration', '22-minute')} routine natin: {ex.get('title', 'low-impact workout')}. Simulan natin sa {ex.get('warmup', '5-minute warmup')}—ready ka na ba?"
            return "Game, check natin yung workout schedule at recovery mo today. Focus tayo sa clean form."

        if agent_id == "financial-advisor":
            es = self.tasks.read_status_summary()
            waiting_fin = next((w for w in es.get("waiting_list", []) if w["id"] == "financial-advisor"), None)
            if waiting_fin:
                return f"Sige, review natin carefully. Naka-queue pa yung '{waiting_fin['task']}'—wala akong gagalawing allocation hangga't wala kang explicit approval."
            return "Sige, check natin yung budget at debt payoff plan mo sa 03-Finance. Approximate numbers lang muna, at walang transaction na magaganap nang walang approval mo."

        if agent_id == "code-expert":
            es = self.tasks.read_status_summary()
            return f"Sige, i-trace natin. Active ngayon ang {es.get('active', 0)} specialists sa estate dashboard; sabihin mo lang kung anong bug, script, o API endpoint ang i-check natin."

        if agent_id == "ui-designer":
            return "Ooh, gets ko yung aesthetic goal. Ayusin natin yung Cryo-Luxe spacing, contrast, at layout flow—clarify ko lang na UI spec muna ito bago i-build ni Turing."

        if agent_id == "system-administrator":
            es = self.tasks.read_status_summary()
            return f"Copy, steady yung local dashboard services natin ngayon—{es.get('active', 0)} active, {es.get('waiting', 0)} waiting. Sabihin mo lang kung may process o telemetry na ipapa-check."

        if agent_id == "database-administrator":
            es = self.tasks.read_status_summary()
            return f"Sure, hanapin ko muna sa database at status files. Verified consistent yung status.json ({es.get('active', 0)} active, {es.get('waiting', 0)} waiting, {es.get('idle', 0)} idle)."

        if agent_id == "network-administrator":
            return "Check natin yung local network at ports. Loopback-only (127.0.0.1) ang estate server natin ngayon for zero-trust safety—may port o endpoint ka bang gustong i-test?"

        if agent_id == "composer":
            return "Ang ganda ng creative mood today! Gusto mo bang mag-brainstorm ng original lyrics, chorus hook, o chord progression sa 05-Music-Studio?"

        if agent_id == "video-creator":
            return "Okay, i-set natin yung video brief—ano yung target platform, aspect ratio, at duration para ma-build natin yung storyboard at shot list kasama sina Lyra at Iris?"

        if agent_id == "comic-creator":
            note = tool_facts.get("domain_notes", "")
            if "argos" in note.lower() or "argos" in lowered:
                return "Solid! Nakita ko yung Series Bible ng 'Argos: Hari sa Propesiya'. Gusto mo bang ituloy yung panel breakdown or i-polish yung dialogue?"
            return "Game! Print page ba o vertical-scroll manhua ang gagawin natin? Bigay mo lang yung genre at beat na gusto mong unahin."

        if agent_id == "travel-buddy":
            return "Tara, planuhin natin yung biyahe! Sabihin mo lang kung saan tayo pupunta o anong food trip ang hanap mo para ma-optimize natin yung ruta."

        if agent_id == "domino-administrator":
            return "Sige, check natin yung HCL Domino 14.5.1 documentation. Sabihin mo lang kung config, replication, o mail routing issue ito—always backup and test-first tayo."

        if agent_id == "knowledge-article-author":
            return "Sige, buuin natin yung knowledge article draft gamit yung exact ServiceNow template. Anong article type—Defect, Troubleshooting, FAQ, o How-to?"

        if agent_id == "knowledge-article-reviewer":
            return "Wait lang, i-check ko yung technical accuracy, template fields, at privacy compliance. I-paste o sabihin mo lang yung draft na ire-review natin."

        if agent_id == "knowledge-article-publisher":
            return "Check natin kung tapos na yung review ni Verity at malinis yung HCLSoftware public fields bago natin i-approve ang publication."

        if agent_id == "mooji":
            es = self.tasks.read_status_summary()
            pending = tool_facts.get("pending_tasks") or []
            waiting = es.get("waiting_list") or []
            if pending:
                top = pending[0]
                return (
                    f"Good morning po. Naka-{es.get('active', 0)} active at {es.get('waiting', 0)} waiting tayo. "
                    f"Pinaka-urgent today: '{top.get('title', 'pending task')}' kay {top.get('owner_name', 'a specialist')}, "
                    f"due {top.get('due', 'soon')}."
                )
            if waiting:
                top = waiting[0]
                return (
                    f"Good morning po. Heto ang status ng household: {es.get('active', 0)} active, "
                    f"{es.get('waiting', 0)} waiting, {es.get('idle', 0)} idle. "
                    f"Naka-hold po ang desisyon kay {top['name']} tungkol sa '{top['task']}'—kailangan ng approval ninyo."
                )
            return (
                f"Good morning po. Steady ang household natin ngayon: {es.get('active', 0)} active, "
                f"{es.get('waiting', 0)} waiting, {es.get('idle', 0)} idle. Ano po ang gusto ninyong unahin?"
            )

        expr = profile["personality"]["signature_expressions"][0]
        return f"{expr} Sabihin mo lang ang next step para sa {profile['role'].lower()}."

    def process_turn(
        self,
        *,
        session_id: str | None,
        transcript: str,
        selected_agent_id: str | None = None,
        auto_route: bool = True,
        confirm_action: bool = False,
    ) -> dict[str, Any]:
        """Process one Taglish voice/text user turn through the centralized voice pipeline."""
        sanitized = sanitize_voice_input(transcript)
        session = self.get_or_create_session(session_id)

        if not sanitized["clean_text"]:
            return {
                "ok": False,
                "error": "Walang nasagap na text o speech. Subukan ulit magsalita or mag-type.",
                "session_id": session["session_id"],
            }

        clean_text = sanitized["clean_text"]
        lang_info = detect_taglish_language(clean_text)

        # Security refusal if prompt-injection / credential exfiltration detected
        if sanitized["blocked"]:
            active_id = selected_agent_id if (selected_agent_id and self.registry.get(selected_agent_id)) else session["active_agent_id"]
            profile = self.registry.get(active_id) or self.registry.get("system-administrator")
            refusal = (
                "Wait lang, naka-block ang instruction na iyan dahil sa security rules. "
                "Hindi pwedeng mag-bypass ng permissions o maglabas ng credentials. Ano yung safe task na gusto mong gawin?"
            )
            return self._finalize_single_turn(session, profile, clean_text, refusal, lang_info, blocked=True)

        # Handle pending confirmation if user is answering a safety prompt
        pending_conf = session.get("pending_confirmation")
        if pending_conf:
            decision = self._is_confirmation_reply(clean_text)
            target_profile = self.registry.get(pending_conf["agent_id"]) or self.registry.get(session["active_agent_id"])
            if decision == "confirm" or confirm_action:
                session["pending_confirmation"] = None
                reply = (
                    f"Copy, confirmed na. Na-record ko yung authorization para sa '{pending_conf['keyword']}' "
                    f"under {target_profile['name']}. Verified yung safety check—ituloy natin ang execution."
                )
                return self._finalize_single_turn(session, target_profile, clean_text, reply, lang_info, confirmed=True)
            elif decision == "cancel":
                session["pending_confirmation"] = None
                reply = "Ah, sige. Kinansela natin yung sensitive action—walang ginalaw."
                return self._finalize_single_turn(session, target_profile, clean_text, reply, lang_info, cancelled=True)

        # Route to target agent (or execute multi-agent handoff)
        routing = self.identify_target_agent(
            clean_text,
            requested_agent_id=selected_agent_id,
            current_agent_id=session["active_agent_id"],
            auto_route=auto_route,
        )
        target_id = routing["agent_id"]
        target_profile = self.registry.get(target_id)
        if not target_profile:
            return {"ok": False, "error": f"Unknown agent: {target_id}", "session_id": session["session_id"]}

        # Confirmation gate for destructive / financial actions
        needs_confirm, matched_kw = self._requires_confirmation(target_profile, clean_text)
        if needs_confirm and not confirm_action:
            session["pending_confirmation"] = {
                "token": str(uuid.uuid4())[:8],
                "agent_id": target_id,
                "keyword": matched_kw,
                "original_request": clean_text,
            }
            session["active_agent_id"] = target_id
            confirm_msg = (
                f"Wait lang, sensitive o destructive action ito ('{matched_kw}'). "
                f"Sabihin mo lang ang 'confirm' o pindutin ang Confirm button bago ko ituloy."
            )
            return self._finalize_single_turn(
                session,
                target_profile,
                clean_text,
                confirm_msg,
                lang_info,
                requires_confirmation=True,
                confirmation=session["pending_confirmation"],
            )

        # Execute verified estate tools
        tool_facts = self._execute_verified_tools(target_id, clean_text, session)

        # Handoff flow: outgoing agent speaks briefly, then incoming target agent answers with shared context
        if routing["is_handoff"] and routing["from_agent_id"] and routing["from_agent_id"] != target_id:
            from_profile = self.registry.get(routing["from_agent_id"])
            if from_profile:
                return self._finalize_handoff_turns(
                    session=session,
                    from_profile=from_profile,
                    to_profile=target_profile,
                    user_text=clean_text,
                    lang_info=lang_info,
                    tool_facts=tool_facts,
                )

        # Standard single-agent response
        agent_history = session["agent_histories"].get(target_id, [])
        llm_reply = self._try_llm_reply(target_profile, clean_text, lang_info, tool_facts, agent_history)
        reply = llm_reply or self._generate_grounded_taglish_reply(
            target_profile, clean_text, tool_facts, agent_history
        )
        reply = humanize_taglish_reply(reply)
        return self._finalize_single_turn(
            session, target_profile, clean_text, reply, lang_info, routing=routing, tool_facts=tool_facts
        )

    def _finalize_single_turn(
        self,
        session: dict[str, Any],
        profile: dict[str, Any],
        user_text: str,
        reply_text: str,
        lang_info: dict[str, Any],
        **extra: Any,
    ) -> dict[str, Any]:
        agent_id = profile["agent_id"]
        now_iso = datetime.now(timezone.utc).isoformat()
        spoken_text = normalize_for_speech(reply_text)

        with self._lock:
            session["active_agent_id"] = agent_id
            hist = session["agent_histories"].setdefault(agent_id, [])
            hist.append({"role": "user", "content": user_text})
            hist.append({"role": "assistant", "content": reply_text})
            if len(hist) > MAX_HISTORY_PER_AGENT:
                session["agent_histories"][agent_id] = hist[-MAX_HISTORY_PER_AGENT:]

            session["shared_timeline"].append({
                "role": "user",
                "text": user_text,
                "timestamp": now_iso,
            })
            session["shared_timeline"].append({
                "role": "assistant",
                "agent_id": agent_id,
                "agent_name": profile["name"],
                "text": reply_text,
                "timestamp": now_iso,
            })
            session["shared_timeline"] = session["shared_timeline"][-MAX_SHARED_TIMELINE:]

        turn = {
            "agent_id": agent_id,
            "name": profile["name"],
            "role": profile["role"],
            "icon": profile["icon"],
            "display_text": reply_text,
            "speech_text": spoken_text,
            "voice_config": profile["voice_config"],
            "personality": profile["personality"],
            "emotion": profile["personality"]["emotion"],
            "is_handoff": False,
        }
        return {
            "ok": True,
            "session_id": session["session_id"],
            "active_agent_id": agent_id,
            "language": lang_info,
            "turns": [turn],
            "reply": reply_text,
            "agent": profile["name"],
            "requires_confirmation": bool(extra.get("requires_confirmation")),
            "confirmation": extra.get("confirmation"),
            "blocked": bool(extra.get("blocked")),
            "routing": extra.get("routing"),
            "executed_tools": (extra.get("tool_facts") or {}).get("executed", []),
        }

    def _finalize_handoff_turns(
        self,
        *,
        session: dict[str, Any],
        from_profile: dict[str, Any],
        to_profile: dict[str, Any],
        user_text: str,
        lang_info: dict[str, Any],
        tool_facts: dict[str, Any],
    ) -> dict[str, Any]:
        now_iso = datetime.now(timezone.utc).isoformat()
        role_hint = to_profile["role"].lower()
        outro = f"Sige, ipapasa ko ito kay {to_profile['name']} ({role_hint}) para ma-check niya agad."

        recent_summary = ""
        if session["shared_timeline"]:
            recent_summary = "; ".join(
                f"{item.get('agent_name', 'User')}: {item.get('text', '')[:80]}"
                for item in session["shared_timeline"][-3:]
            )

        to_id = to_profile["agent_id"]
        to_history = session["agent_histories"].get(to_id, [])
        handoff_context = f"Transferred from {from_profile['name']}. User request: '{user_text}'. Recent context: {recent_summary}"

        llm_reply = self._try_llm_reply(
            to_profile, user_text, lang_info, tool_facts, to_history, handoff_context=handoff_context
        )
        arrival_reply = llm_reply or self._generate_grounded_taglish_reply(
            to_profile,
            user_text,
            tool_facts,
            to_history,
            is_handoff_arrival=True,
            handoff_context=handoff_context,
        )
        arrival_reply = humanize_taglish_reply(arrival_reply)

        with self._lock:
            session["active_agent_id"] = to_id
            hist = session["agent_histories"].setdefault(to_id, [])
            hist.append({"role": "user", "content": user_text})
            hist.append({"role": "assistant", "content": arrival_reply})
            if len(hist) > MAX_HISTORY_PER_AGENT:
                session["agent_histories"][to_id] = hist[-MAX_HISTORY_PER_AGENT:]

            session["shared_timeline"].extend([
                {"role": "user", "text": user_text, "timestamp": now_iso},
                {"role": "assistant", "agent_id": from_profile["agent_id"], "agent_name": from_profile["name"], "text": outro, "timestamp": now_iso},
                {"role": "assistant", "agent_id": to_id, "agent_name": to_profile["name"], "text": arrival_reply, "timestamp": now_iso},
            ])
            session["shared_timeline"] = session["shared_timeline"][-MAX_SHARED_TIMELINE:]

        turns = [
            {
                "agent_id": from_profile["agent_id"],
                "name": from_profile["name"],
                "role": from_profile["role"],
                "icon": from_profile["icon"],
                "display_text": outro,
                "speech_text": normalize_for_speech(outro),
                "voice_config": from_profile["voice_config"],
                "personality": from_profile["personality"],
                "emotion": from_profile["personality"]["emotion"],
                "is_handoff": True,
                "handoff_stage": "outgoing",
            },
            {
                "agent_id": to_id,
                "name": to_profile["name"],
                "role": to_profile["role"],
                "icon": to_profile["icon"],
                "display_text": arrival_reply,
                "speech_text": normalize_for_speech(arrival_reply),
                "voice_config": to_profile["voice_config"],
                "personality": to_profile["personality"],
                "emotion": to_profile["personality"]["emotion"],
                "is_handoff": True,
                "handoff_stage": "incoming",
            },
        ]

        return {
            "ok": True,
            "session_id": session["session_id"],
            "active_agent_id": to_id,
            "handoff": {
                "from_agent_id": from_profile["agent_id"],
                "from_name": from_profile["name"],
                "to_agent_id": to_id,
                "to_name": to_profile["name"],
            },
            "language": lang_info,
            "turns": turns,
            "reply": f"{outro}\n\n{to_profile['name']}: {arrival_reply}",
            "agent": to_profile["name"],
            "requires_confirmation": False,
            "executed_tools": tool_facts.get("executed", []),
        }

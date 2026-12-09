#!/usr/bin/env python3
"""Read-only Gmail inbox bridge for the Butler Dashboard.

Credentials come from ``07-Inbox-and-Mail/.env`` (GMAIL_ADDRESS and
GMAIL_APP_PASSWORD). The mailbox is opened read-only and only header fields
are peeked at, so nothing is ever marked read, moved, or deleted.

The dashboard polls every few seconds, so results are cached for
CACHE_SECONDS to keep Gmail happy.
"""

from __future__ import annotations

import email
import imaplib
import threading
import time
from datetime import datetime, timezone
from email.header import decode_header
from email.utils import parseaddr, parsedate_to_datetime
from pathlib import Path

DASHBOARD_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = DASHBOARD_DIR.parent
ENV_PATH = PROJECT_ROOT / "07-Inbox-and-Mail" / ".env"

CACHE_SECONDS = 90
MAX_MESSAGES = 8
CONNECT_TIMEOUT = 15

_lock = threading.Lock()
_cache = {"payload": None, "at": 0.0}


def _load_env() -> dict:
    config = {}
    if not ENV_PATH.exists():
        return config
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        config[key.strip()] = value.strip().strip('"').strip("'")
    return config


def _decode_header(value: str | None) -> str:
    if not value:
        return ""
    parts = []
    for chunk, charset in decode_header(value):
        if isinstance(chunk, bytes):
            try:
                parts.append(chunk.decode(charset or "utf-8", errors="replace"))
            except LookupError:
                parts.append(chunk.decode("utf-8", errors="replace"))
        else:
            parts.append(chunk)
    return " ".join(" ".join(parts).split())


def _mask(address: str) -> str:
    local, _, domain = address.partition("@")
    if not domain:
        return address
    return f"{local[:1]}{'*' * max(2, min(len(local) - 1, 4))}@{domain}"


def _iso(date_header: str | None) -> str | None:
    if not date_header:
        return None
    try:
        return parsedate_to_datetime(date_header).astimezone(timezone.utc).isoformat()
    except (TypeError, ValueError):
        return None


def _fetch(config: dict) -> dict:
    address = config.get("GMAIL_ADDRESS", "").strip()
    password = config.get("GMAIL_APP_PASSWORD", "").replace(" ", "").strip()
    server = config.get("IMAP_SERVER", "").strip() or "imap.gmail.com"
    try:
        port = int(config.get("IMAP_PORT", "") or 993)
    except ValueError:
        port = 993

    if not address or not password:
        return {
            "status": "unconfigured",
            "message": "Add GMAIL_ADDRESS and GMAIL_APP_PASSWORD to 07-Inbox-and-Mail/.env",
            "messages": [],
        }

    payload = {
        "status": "ok",
        "account": _mask(address),
        "unread": 0,
        "total": 0,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "messages": [],
    }

    mail = imaplib.IMAP4_SSL(server, port, timeout=CONNECT_TIMEOUT)
    try:
        mail.login(address, password)
        typ, data = mail.select("INBOX", readonly=True)
        if typ != "OK":
            raise imaplib.IMAP4.error("Could not open INBOX")
        payload["total"] = int(data[0]) if data and data[0] else 0

        typ, data = mail.search(None, "UNSEEN")
        unread_ids = data[0].split() if typ == "OK" and data and data[0] else []
        payload["unread"] = len(unread_ids)

        wanted = unread_ids[-MAX_MESSAGES:][::-1]
        unread_set = set(unread_ids)
        if not wanted:
            typ, data = mail.search(None, "ALL")
            all_ids = data[0].split() if typ == "OK" and data and data[0] else []
            wanted = all_ids[-MAX_MESSAGES:][::-1]

        for message_id in wanted:
            typ, rows = mail.fetch(
                message_id, "(BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])"
            )
            if typ != "OK" or not rows:
                continue
            raw = next((row[1] for row in rows if isinstance(row, tuple)), None)
            if raw is None:
                continue
            parsed = email.message_from_bytes(raw)
            sender_name, sender_email = parseaddr(_decode_header(parsed.get("From")))
            payload["messages"].append(
                {
                    "id": message_id.decode(),
                    "from": sender_name or sender_email or "Unknown sender",
                    "subject": _decode_header(parsed.get("Subject")) or "(no subject)",
                    "date": _iso(parsed.get("Date")),
                    "unread": message_id in unread_set,
                }
            )
    finally:
        try:
            mail.logout()
        except Exception:
            pass

    return payload


def get_inbox(force: bool = False) -> dict:
    """Return the cached inbox snapshot, refreshing it when stale."""
    with _lock:
        fresh = (
            _cache["payload"] is not None
            and (time.time() - _cache["at"]) < CACHE_SECONDS
        )
        if fresh and not force:
            return {**_cache["payload"], "cached": True}

        try:
            payload = _fetch(_load_env())
        except imaplib.IMAP4.error as exc:
            payload = {
                "status": "auth_error",
                "message": f"Gmail rejected the credentials ({exc}). The app password may have been revoked.",
                "messages": [],
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        except (OSError, TimeoutError) as exc:
            payload = {
                "status": "offline",
                "message": f"Could not reach the mail server ({type(exc).__name__}).",
                "messages": [],
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }

        _cache["payload"] = payload
        _cache["at"] = time.time()
        return {**payload, "cached": False}


if __name__ == "__main__":
    import json
    import sys

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(json.dumps(get_inbox(force=True), indent=2, ensure_ascii=False))

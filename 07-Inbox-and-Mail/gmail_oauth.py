#!/usr/bin/env python3
"""Gmail API + OAuth 2.0 client for Hermes (@email-manager).

This is the modern alternative to the IMAP app password in ``.env``. It needs
a one-time Google Cloud setup (see GMAIL-SETUP.md), then a browser login.

Usage
-----
    python gmail_oauth.py --auth          # one-time browser consent
    python gmail_oauth.py --whoami        # confirm which account is connected
    python gmail_oauth.py --unread 10     # peek at unread mail (read-only)

Scopes are deliberately explicit:
    gmail.modify  read, label, archive  (does NOT include permanent delete)
    gmail.send    send mail as you
"""

from __future__ import annotations

import argparse
import base64
import json
import sys
from email.message import EmailMessage
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
ENV_PATH = SCRIPT_DIR / ".env"

SCOPES = [
    "https://www.googleapis.com/auth/gmail.modify",
    "https://www.googleapis.com/auth/gmail.send",
]

MISSING_LIBS = """
Missing Google libraries. Install them with:

    python -m pip install -r requirements-email.txt
""".strip()


def load_env() -> dict:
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


def paths() -> tuple[Path, Path]:
    config = load_env()
    client = SCRIPT_DIR / config.get("GMAIL_OAUTH_CLIENT", "credentials/client_secret.json")
    token = SCRIPT_DIR / config.get("GMAIL_OAUTH_TOKEN", "credentials/token.json")
    return client, token


def service():
    """Return an authenticated Gmail API client, refreshing the token if needed."""
    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build
    except ImportError:
        raise SystemExit(MISSING_LIBS)

    client_path, token_path = paths()
    if not client_path.exists():
        raise SystemExit(
            f"No OAuth client at {client_path}.\n"
            "Follow GMAIL-SETUP.md to create one, then run: python gmail_oauth.py --auth"
        )

    creds = None
    if token_path.exists():
        creds = Credentials.from_authorized_user_file(str(token_path), SCOPES)

    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
        token_path.write_text(creds.to_json(), encoding="utf-8")
    if not creds or not creds.valid:
        raise SystemExit("Not authorized yet. Run: python gmail_oauth.py --auth")

    return build("gmail", "v1", credentials=creds, cache_discovery=False)


def authenticate() -> None:
    try:
        from google_auth_oauthlib.flow import InstalledAppFlow
    except ImportError:
        raise SystemExit(MISSING_LIBS)

    client_path, token_path = paths()
    if not client_path.exists():
        raise SystemExit(
            f"No OAuth client at {client_path}.\nSee GMAIL-SETUP.md step 4."
        )

    flow = InstalledAppFlow.from_client_secrets_file(str(client_path), SCOPES)
    creds = flow.run_local_server(port=0, prompt="consent")
    token_path.parent.mkdir(parents=True, exist_ok=True)
    token_path.write_text(creds.to_json(), encoding="utf-8")
    print(f"Token written to {token_path}")
    print(f"Scopes granted: {', '.join(creds.scopes or SCOPES)}")
    print("Keep this file private. It is gitignored.")


def whoami() -> dict:
    profile = service().users().getProfile(userId="me").execute()
    print(f"account : {profile.get('emailAddress')}")
    print(f"total   : {profile.get('messagesTotal')} messages")
    print(f"threads : {profile.get('threadsTotal')}")
    return profile


def unread(limit: int = 10) -> list[dict]:
    api = service()
    listing = (
        api.users()
        .messages()
        .list(userId="me", q="is:unread in:inbox", maxResults=limit)
        .execute()
    )
    out = []
    for item in listing.get("messages", []):
        msg = (
            api.users()
            .messages()
            .get(
                userId="me",
                id=item["id"],
                format="metadata",
                metadataHeaders=["From", "Subject", "Date"],
            )
            .execute()
        )
        headers = {
            h["name"].lower(): h["value"] for h in msg.get("payload", {}).get("headers", [])
        }
        out.append(
            {
                "id": item["id"],
                "from": headers.get("from", ""),
                "subject": headers.get("subject", ""),
                "date": headers.get("date", ""),
            }
        )
    for row in out:
        print(f"- {row['from']} :: {row['subject']}")
    return out


def send(to: str, subject: str, body: str) -> dict:
    """Send plain-text mail. Only call this when the household asks for it."""
    api = service()
    message = EmailMessage()
    message.set_content(body)
    message["To"] = to
    message["Subject"] = subject
    raw = base64.urlsafe_b64encode(message.as_bytes()).decode()
    result = api.users().messages().send(userId="me", body={"raw": raw}).execute()
    print(f"sent: {result.get('id')}")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Hermes Gmail OAuth helper")
    parser.add_argument("--auth", action="store_true", help="run the one-time browser consent flow")
    parser.add_argument("--whoami", action="store_true", help="show the connected account")
    parser.add_argument("--unread", type=int, metavar="N", help="list N unread inbox messages")
    parser.add_argument("--json", action="store_true", help="print JSON instead of text")
    args = parser.parse_args()

    if args.auth:
        authenticate()
        return
    if args.whoami:
        payload = whoami()
    elif args.unread is not None:
        payload = unread(args.unread)
    else:
        parser.print_help()
        return

    if args.json:
        print(json.dumps(payload, indent=2, ensure_ascii=False, default=str))


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()

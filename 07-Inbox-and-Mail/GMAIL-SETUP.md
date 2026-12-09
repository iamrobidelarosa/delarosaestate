# Gmail Setup — Hermes (@email-manager)

Two routes exist. Route A is already working today. Route B is the upgrade.

---

## 🔴 First: revoke the leaked app password

`07-Inbox-and-Mail/.env` was committed to a **public** GitHub repository
(`iamrobidelarosa/delarosaestate`). The file is now untracked and gitignored,
but the secret still exists in git history.

1. Open <https://myaccount.google.com/apppasswords>
2. Delete the app password Hermes was using.
3. Create a new one, put it in the local `.env` (never commit it).
4. Optional, if you want the history scrubbed as well:
   `git filter-repo --path 07-Inbox-and-Mail/.env --invert-paths` then force-push.

Revoking is what actually closes the hole; history cleanup is hygiene.

---

## Route A — IMAP + App password (working now)

Used by `email_triage.py` and by the dashboard inbox card
(`00-Butler-Dashboard/inbox_bridge.py`).

`.env` keys:

```
GMAIL_ADDRESS=you@gmail.com
GMAIL_APP_PASSWORD=xxxxxxxxxxxxxxxx     # 16 chars, no spaces
IMAP_SERVER=imap.gmail.com
IMAP_PORT=993
```

Requires 2-Step Verification on the Google account.

Good for: reading, triage, digests.
Not good for: labels, archive, drafts, send, or anything with granular scopes.
App passwords are also being phased out for some account types.

---

## Route B — Gmail API + OAuth (recommended, needs a one-time setup)

Better scopes, no long-lived password, revocable per-app, and it can send.

### 1. Create a Google Cloud project
<https://console.cloud.google.com/projectcreate> → name it e.g. `Dela Rosa Estate`.

### 2. Enable the Gmail API
<https://console.cloud.google.com/apis/library/gmail.googleapis.com> → **Enable**.

### 3. Configure the OAuth consent screen
- **APIs & Services → OAuth consent screen**
- User type: **External** (personal Gmail), then **Create**
- App name: `Hermes Estate Butler`, your email as support contact
- **Scopes**: add `gmail.modify` and `gmail.send`
- **Test users**: add your own Gmail address
- Leave it in **Testing** mode — that is fine for personal use. Testing-mode
  refresh tokens expire after 7 days; publish the app (or re-auth weekly) if
  that annoys you.

### 4. Create the OAuth client
- **Credentials → Create credentials → OAuth client ID**
- Application type: **Desktop app**
- **Download JSON**
- Save it as `07-Inbox-and-Mail/credentials/client_secret.json`

### 5. Install the libraries
```powershell
cd 07-Inbox-and-Mail
python -m pip install -r requirements-email.txt
```

### 6. Authorize once
```powershell
python gmail_oauth.py --auth
```
A browser opens. Sign in, approve the two scopes. The refresh token is written
to `07-Inbox-and-Mail/credentials/token.json` (gitignored).

### 7. Verify
```powershell
python gmail_oauth.py --whoami
python gmail_oauth.py --unread 5
```

Both `credentials/` files are covered by `.gitignore`
(`*credentials*.json`, `*client_secret*.json`, `*token*.json`).

---

## Which one should the dashboard use?

The inbox card currently reads through **IMAP** (`inbox_bridge.py`) because it
works today with zero extra setup. Once Route B is authorized, switching the
card to the API is a small change: replace `get_inbox()`'s IMAP block with a
`gmail_oauth.list_unread()` call and keep the same JSON shape, so neither the
HTML nor `app.js` needs to change.

Keep IMAP as the fallback until the OAuth flow has run successfully at least
once — then the app password can be retired for good.

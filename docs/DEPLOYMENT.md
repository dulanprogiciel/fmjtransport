# Production hosting (Version 4)

Nothing in this package publishes the site or changes DNS. This document lists what a host must provide and how to set it up
when FMJ decides to launch.

## 1. What the host must provide
| Need | Why |
|---|---|
| **Node.js 22.13+** (LTS) | The app uses the built-in `node:sqlite` |
| **Persistent disk** (5 GB is plenty to start) | Database, uploaded photos/videos, résumés, backups. Serverless or "ephemeral" container platforms lose them at each deploy: do not use those unless a persistent volume is attached |
| **HTTPS** (certificate + reverse proxy) | Required for secure cookies, HSTS and SEO |
| **Environment variables** or a protected `.env` | Secrets stay out of the code |
| **Off-server backups** | Daily copy of the backup folder |
| 1 vCPU / 1 GB RAM | Enough for this site |
| Optional: SMTP | Password-reset and notification emails |
| Optional: ClamAV | Malware scanning of uploads |

Suitable options: a small VPS in Canada (for example in Montreal or Toronto) with Nginx or Caddy, or a managed Node.js platform
that offers a persistent volume. Choosing a Canadian, ideally Quebec, data location simplifies Law 25 obligations (see PRIVACY-CHECKLIST.md).
FMJ must choose the host; this package does not assume one.

## 2. Install on the server
```bash
# Copy the project (without node_modules, data, storage) to /srv/fmj-transport
cd /srv/fmj-transport
npm ci
npm run build
npm prune --omit=dev
cp .env.production.example .env      # then fill it in; chmod 600 .env
```
Key settings (all explained in `.env.production.example`):
```
NODE_ENV=production
SITE_URL=https://fmj-transport.ca
CANONICAL_URL=https://fmj-transport.ca
TRUST_PROXY=1
APP_ENCRYPTION_KEY=<64 hex characters, keep a copy in a password manager>
DATA_DIR=/var/lib/fmj-transport/data
STORAGE_DIR=/var/lib/fmj-transport/storage
BACKUP_DIR=/var/lib/fmj-transport/backups
```
Generate the key with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

**Moving the local data to the server:** create a backup on the local computer (Admin → Backups, or `npm run backup`), copy the
`.tar.gz` to the server, then `npm run restore -- /path/to/file.tar.gz` before the first start. If the local site had no
`APP_ENCRYPTION_KEY`, the backup includes `data/secret.key` and 2FA keeps working.

**First administrator on a fresh server:** `npm run create-admin -- you@fmjtransport.ca "Your Name" admin` (password typed in the
terminal). Do not leave `ADMIN_PASSWORD` in `.env`.

## 3. Keep it running
- Linux systemd service:
  ```ini
  [Unit]
  Description=FMJ Transport website
  After=network.target
  [Service]
  WorkingDirectory=/srv/fmj-transport
  ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server/index.js
  User=fmj
  Restart=always
  [Install]
  WantedBy=multi-user.target
  ```
- Windows Server: run `npm start` as a service with NSSM, behind IIS (URL Rewrite + ARR) for HTTPS.

## 4. Reverse proxy (Nginx example)
```nginx
server {
  listen 80;
  server_name fmj-transport.ca www.fmj-transport.ca;
  return 301 https://fmj-transport.ca$request_uri;
}
server {
  listen 443 ssl http2;
  server_name www.fmj-transport.ca;
  # ssl_certificate ...;
  return 301 https://fmj-transport.ca$request_uri;
}
server {
  listen 443 ssl http2;
  server_name fmj-transport.ca;
  # ssl_certificate /etc/letsencrypt/live/fmj-transport.ca/fullchain.pem;
  # ssl_certificate_key /etc/letsencrypt/live/fmj-transport.ca/privkey.pem;
  client_max_body_size 210m;   # video uploads up to UPLOAD_MAX_VIDEO_MB
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
Certificates: Let's Encrypt (certbot or Caddy, automatic renewal) or the host's certificate. The app sends HSTS itself in production
over HTTPS; do not add a second HSTS header in the proxy.

## 5. After the first start
1. Sign in to /admin, turn on two-step verification, and switch on "Require two-step verification for administrators" (Security).
2. Open **Admin → Readiness** and fix every red item (HTTPS address, encryption key, backups, administrators, privacy details).
3. **Admin → Backups → Settings**: confirm the schedule; arrange a daily off-server copy of `BACKUP_DIR`.
4. Optional: SMTP settings, then Readiness → Send a test email. Optional: install ClamAV and set `MALWARE_SCAN_COMMAND=clamdscan`.
5. Only when FMJ approves the launch: DNS (see DOMAIN.md), then indexing (see SEO-CHECKLIST.md).

## 6. Updates
Back up, copy the new version's code over (never over `DATA_DIR` / `STORAGE_DIR`), `npm ci`, `npm run build`, restart.
Migrations run automatically after an automatic database backup.

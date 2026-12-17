# FMJ Transport Inc: website, API, database and administration panel (Version 4)

Node.js (Express) application that serves the FMJ Transport website in French (default) and English, with a SQLite database,
local file storage and a full administration panel. Version 4 builds on Version 3 (same design, same data) and adds security,
roles, cookie consent, legal pages, SEO, a content manager, backups and a production-readiness page.

- Public website: http://localhost:3000 (French at `/fr/`, English at `/en/`)
- Admin panel: http://localhost:3000/admin
- Approved public address (not live yet): https://fmj-transport.ca. Email stays on the fmjtransport.ca domain.

**Upgrading from Version 3:** follow [docs/UPGRADE-V3-TO-V4.md](docs/UPGRADE-V3-TO-V4.md) (Windows Command Prompt, keeps all data).

## Documents
| File | Contents |
|---|---|
| [docs/UPGRADE-V3-TO-V4.md](docs/UPGRADE-V3-TO-V4.md) | Exact Windows CMD steps from V3 to V4 |
| [docs/TESTING-REPORT.md](docs/TESTING-REPORT.md) | What passed, failed, was not run, was fixed; limitations; approvals needed |
| [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md) | OWASP Top 10 review and the controls in place |
| [docs/PRIVACY-CHECKLIST.md](docs/PRIVACY-CHECKLIST.md) | Cookie consent, Law 25 items FMJ must decide, data requests |
| [docs/SEO-CHECKLIST.md](docs/SEO-CHECKLIST.md) | SEO and local SEO done, plus post-launch steps (Search Console, GA4, Business Profile, Bing) |
| [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) | Backups, verification and restore |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Hosting requirements and production setup |
| [docs/DOMAIN.md](docs/DOMAIN.md) | Connecting fmj-transport.ca without breaking fmjtransport.ca email |
| [docs/GITHUB.md](docs/GITHUB.md) | Putting the code on GitHub safely |
| `.env.example` / `.env.production.example` | Settings for this computer / for the production server |

## Requirements
- Node.js **22.13 or newer** (uses the built-in `node:sqlite`; nothing to compile)
- A persistent, writable disk for the database and uploaded files

## New installation
```bash
npm ci
cp .env.example .env        # Windows: copy .env.example .env  (then set ADMIN_EMAIL and ADMIN_PASSWORD)
npm run build
npm start
```
On first start the app creates the database, applies the migrations, creates the first administrator from `ADMIN_EMAIL` /
`ADMIN_PASSWORD` (an existing account's password is never overwritten), and seeds the V3 content (services, fleet, statistics,
the clients section with generic text (no client is named), the draft Christmas Celebration 2026 event with five photos, draft legal pages).

| Command | What it does |
|---|---|
| `npm start` | Start the site (reads `.env`) |
| `npm run dev` | Start with auto-restart and unminified files |
| `npm run build` | Minify CSS/JS into `dist/` (used when `NODE_ENV=production`) |
| `npm test` | 57 automated tests in temporary folders (never touch your data) |
| `npm run check` | Syntax-check every JavaScript file |
| `npm run migrate` | Apply pending migrations (also automatic at start, after an automatic backup) |
| `npm run create-admin -- email "Name" admin` | Create a NEW user (admin, editor or viewer). Never changes an existing account |
| `npm run reset-password -- email [--reset-2fa]` | Locked out? Set a new password from the server, unlock, end sessions |
| `npm run backup` | Full backup (database + files + key) as a verified `.tar.gz` |
| `npm run restore -- file.tar.gz` | Restore a backup (stop the site first; current data is moved aside, never deleted) |
| `npm run audit:prod` | `npm audit` on runtime packages |

## Administration panel (Version 4)
- **Content**: homepage (section order and visibility), services, fleet, statistics, about, careers and job posts, FAQs, pages,
  navigation menu, footer, company details, forms, theme. French and English side by side with "missing translation" markers,
  draft / published / hidden, preview, revisions with restore, trash with restore.
- **Homepage media**: add, replace or remove the About us photo, the hero image, the video and its poster image.
- **Website text & labels**: every button, form label and short message of the public site (121 entries, French and
  English). Clearing a field and saving restores the default text.
- **Clients**: label, heading, description and points of the homepage section, plus optional client logos. Clients without
  a logo are never shown, so no client is named as text.
- **Events, Seasonal themes, Media library** (from V3, extended: folders, replace a file everywhere it is used,
  archive, protection for files in use).
- **SEO**: page checks with Google previews, titles and descriptions, social image, redirects, sitemap, indexing switch,
  verification codes.
- **Privacy & cookies**: banner texts, categories, consent records, analytics IDs (off until consent), privacy-policy details, data
  requests (export, deletion), checklist.
- **Requests**: quote and job-application submissions (résumés stored privately).
- **Users, Security, My account**: roles, two-step verification, recovery codes, sessions, failed logins, role permissions.
- **Backups, Activity log, Readiness**.

There is **no chatbot or AI feature** in this website. None was added.

Roles: **admin** (everything), **editor** (content, events, clients, media; configurable), **viewer** (read-only; access to
submissions only if an admin allows it). Sensitive actions ask for the password again.

## Data and files
- `data/fmj.sqlite`: the database. `data/backups/`: automatic and manual backups. `data/secret.key`: encryption key for 2FA
  secrets when `APP_ENCRYPTION_KEY` is not set (keep it with your backups).
- `storage/public/media/`: website media, served at `/media/...`.
- `storage/private/`: résumés and other private documents. Never served by the web server.
- Migrations are in `server/db/migrations` and only add or safely adjust.

## Never commit or share
`.env` files with secrets, administrator passwords, `data/` (database, keys, backups), `storage/` (customer submissions and
uploaded documents), backup archives, API secrets, `node_modules/`. The included `.gitignore` already excludes them.

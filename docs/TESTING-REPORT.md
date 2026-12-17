# Testing report: Version 4

Date of the runs: 10 December 2026. Environment: Linux, Node.js 22, Chrome (headless) for browser checks.
Every number below comes from an actual run. Nothing here was estimated or copied from a previous version.

## 1. Passed

### Automated tests (`npm test`)
**54 tests, 54 passed, 0 failed, 0 skipped.** Files:

| File | Tests | Covers |
|---|---|---|
| `test/unit.test.js` | 7 | Christmas Mode schedules (Toronto time, New Year wrap), validation, file sniffing |
| `test/api.test.js` | 17 | V2/V3 behaviour still works: public site, Christmas Mode, events (CRUD, publishing, media), private storage never served, headers |
| `test/v3.test.js` | 9 | Cloudinary fully removed, clients section (generic text and points, no client named, optional logos, settings, permissions, persistence), developer credit, V2→V3 upgrade keeps data and passwords |
| `test/v4-security.test.js` | 12 | Password policy and legacy hashes; identical login errors; lockout after 5 failures and admin unlock; session cookie flags, fixation, idle timeout, end other sessions, logout; `__Host-` cookie and HSTS on HTTPS; Secure cookie still works on http://localhost with the V3 `.env`; CSRF token and Origin check; placeholder-password gate; 2FA setup, code replay refused, recovery codes; reset and setup links (single use, expiry); roles, last-admin protection, re-authentication for sensitive actions; security headers, no stack traces, SQL injection attempts, append-only activity log with secrets redacted; form rate limit |
| `test/v4-site.test.js` | 8 | Content manager (drafts, revisions, trash); uploads: EXIF/GPS stripped, responsive variants, refused files (SVG with script, Windows executable renamed, PDF with JavaScript, HTML, Word with macros, mismatched types); documents served as downloads in a sandbox; replace everywhere; files in use cannot be archived or deleted; quote and job forms, private résumés, export and deletion; consent records; legal pages; SEO (no indexing in development; indexing only in production on the approved domain when switched on); SEO checks and readiness page; backups: create, checksum tamper detection, staged restore |
| `test/v4-upgrade.test.js` | 1 | A database at the V3 schema with a V3 password hash: automatic backup before migration 006, no new admin created, `ADMIN_PASSWORD` in `.env` does not replace the existing password, the V3 password still works and is rehashed, renamed menu label and homepage events setting kept, developer credit kept, Christmas event with 5 photos, the seven named V3 clients removed and the clients text replaced (other clients and section settings kept), owner renamed to Pro Cooray in stored text and the owner photo reference removed, second start runs no migration and duplicates nothing |
| `test/v4-content-update.test.js` | 3 | Owner photo removed from the package and the old owner name absent from the source; About photo, hero image, video and poster can be replaced and removed from the Homepage page; Website text & labels: 121 bilingual entries, saved text shown on the site (escaped), clearing restores the default, validation, viewers read-only, kept after a restart |

### Real upgrade of a database created by the actual V3 code
A V3 installation was started from the V3 ZIP, used (sign-in, menu label renamed to "Nouvelles", events limit 2, clients moved before
the quote section, one extra client added), stopped, then started with V4 on the same `data` and `storage` folders:
pre-migration backup written; V3 password accepted and rehashed; 8 clients (7 seeded + the one added) kept; the published event and
its 5 photos kept; menu label, events limit and clients position carried into the new content manager.

### Signing in with the V3 `.env` settings
`NODE_ENV=production`, `COOKIE_SECURE=true`, `SITE_URL=http://localhost` (as in V3's `.env.example`): sign-in in Chrome works; cookie
`fmj_session` is Secure, HttpOnly, SameSite=Strict.

### Visual comparison with V3
Homepage screenshots of V3 and V4 at 1440 px: same layout and section heights, except the quote section, which is slightly taller
because of the privacy notice under the form and the map placeholder (the map loads only after consent).

### Browser checks (Chrome, headless)
- Cookie banner shows on first visit with three buttons of equal prominence; no Google Maps iframe and no analytics before a choice;
  "Tout refuser" stores the choice; accepting third-party services loads the map; "Préférences de témoins" in the footer reopens it.
- Every admin screen opens without a JavaScript error (dashboard, content, media, events, clients, SEO, privacy, requests, users,
  security, account, backups, activity log, readiness, search).

### Accessibility: axe-core 4 (WCAG 2.0/2.1/2.2 A and AA rules)
Scanned 11 public pages (FR and EN homepage, services, fleet, events list, Christmas event, careers, privacy policy, cookie policy,
accessibility statement, 404) with the banner open and after refusing cookies, plus the admin login and 12 admin screens.
**Final result: 0 violations.** (First run found 3 issues, fixed in section 4.)

### Lighthouse 12 on a local production build (`NODE_ENV=production`, minified files, same machine)
| Page | Mode | Performance | Accessibility | Best practices | SEO | LCP | CLS |
|---|---|---|---|---|---|---|---|
| `/fr/` homepage | Mobile | 88 | 100 | 100 | 69* | 3.9 s | 0.007 |
| `/fr/` homepage | Desktop | 100 | 100 | 100 | 69* | 0.8 s | 0.017 |
| `/fr/services` | Mobile | 99 | 100 | 100 | 69* | 2.2 s | n/a |
| `/fr/services` | Desktop | 100 | 100 | 100 | 69* | 0.5 s | 0.012 |
| Christmas event | Mobile | 96 | 100 | 100 | 69* | 2.8 s | 0 |
| Christmas event | Desktop | 99 | 100 | 100 | 69* | 0.9 s | 0.015 |

\* SEO 69 comes from a single failed check, "Page is blocked from indexing". This is intended: indexing stays off until FMJ approves
the launch (see SEO-CHECKLIST.md). The homepage mobile LCP element is the cookie banner text, which appears after the consent script runs.
These are lab results on a local machine with simulated throttling. Real results on the production host will differ and must be
measured again after launch.

### Other checks
- `npm audit`: **0 vulnerabilities**. `npm audit --omit=dev`: **0 vulnerabilities**. (This does not mean the application is
  completely secure; it only means no known advisories match the installed package versions.)
- `npm run check`: all JavaScript files pass the syntax check. `npm run build`: 13 files minified.
- The CSP blocked an injected inline script during the accessibility scan (the scanner had to be run with CSP bypass in the test
  browser), which confirms the policy is enforced.

## 2. Failed
Nothing is failing at the end of this round.

## 3. Not executed (and why)
- **Real HTTPS, HSTS and reverse proxy on the production host**: no host yet. Tested only with simulated HTTPS settings.
- **Sending real email** (password reset, notifications): no SMTP account was provided. The code path is tested with email off
  (reset links are shown to the admin instead). Use Readiness → "Send a test email" once SMTP is set.
- **ClamAV malware scanning**: not installed here. Uploads go through the built-in content checks; ClamAV is optional and used
  automatically when configured.
- **Manual screen-reader test** (NVDA, VoiceOver) and manual keyboard-only pass over every screen: not done. axe-core finds only part
  of WCAG issues; a manual review is still recommended.
- **Lighthouse on the live domain, Google Search Console, GA4, Google Business Profile, Bing**: need the launch and FMJ's accounts.
- **Windows run of the upgrade steps**: the commands were written for Windows CMD and checked for syntax, but this environment is
  Linux, so they were not executed on Windows.
- **Penetration test by a third party**: not done.

## 4. Fixed during testing
- Admin security page crashed when loading role permissions (wrong data shape). Fixed.
- `site.ldScript is not a function` (500 errors on public pages). Fixed.
- Legal-page seed failed on first start (array read as an object). Fixed.
- Careers pages requested a missing `/js/forms.js`. Removed.
- Clients live preview was blocked by the cross-origin policy inside its sandbox. Fixed (scripts stay blocked).
- Test runner could hang when a server was stopped twice. Fixed.
- Accessibility: language switch ("EN"/"FR") had an accessible name that did not include its visible text; admin sidebar group titles
  and footer text had a contrast of 3.7–3.8:1 (now above 4.5:1). Fixed.
- A V3 `.env` with `COOKIE_SECURE=true` on http://localhost would have used a `__Host-` cookie name that some browsers refuse on
  plain http. The prefix is now used only on an HTTPS address. Fixed and tested.
- Event photos were served at full size until responsive versions were generated; they are generated automatically at start
  ("Created responsive versions of 5 images"), mobile performance on the event page went from 81 to 96.

## 5. Known limitations
- Security: no system is 100% secure. See SECURITY-AUDIT.md for residual risks (single server, SQLite, rate limits in memory, no WAF).
- Legal: the privacy policy, cookie policy, terms and accessibility statement are drafts written from what the site actually does.
  They are marked "not approved" and need FMJ's review (and a lawyer's where needed). Compliance with Law 25 is not guaranteed.
- The person in charge of personal information, retention periods, hosting location and service providers are **not set**:
  the policy shows "to be confirmed" until FMJ fills them in Privacy & cookies → Policy details.
- The **"4.5 Note Google / Google rating"** badge in the hero and the **"4.5★"** statistic come from V3. FMJ must confirm that they match
  the current Google Business Profile rating, or hide them (Content → Homepage → badge, and Content → Statistics). They are not sent
  to search engines (no rating or review count in structured data).
- The Facebook link in the footer points to the generic facebook.com address from V3; replace it with FMJ's page or remove it.
  It is excluded from structured data until changed.
- "Open 24/7" is not declared to search engines (the switch is off) until FMJ confirms it.
- There is no chatbot or AI feature, so none was secured or tested.
- Rate limits and login lockout counters reset when the process restarts (in memory, plus the database lockout field).
- Translations: French texts from V3 were kept; new V4 admin and legal texts should be reviewed by a native speaker.

## 6. Needed from the hosting provider
Node.js 22.13+; a persistent disk for the database and files; HTTPS certificate and reverse proxy; the ability to set environment
variables; a daily copy of backups off the server; optionally SMTP and ClamAV. Details in DEPLOYMENT.md.

## 7. Approvals needed from FMJ before launch
1. Legal pages (content, effective date, then mark approved).
2. Privacy officer name/title and contact, retention periods, hosting location, service providers.
3. The 4.5 Google rating badge and 4.5★ statistic, and the Facebook link.
4. Analytics/marketing tools, if any (IDs are entered in the admin; they load only after consent).
5. The launch itself: switching indexing on, then DNS for fmj-transport.ca (not done by this package).
6. Official client logos only with each client's permission; event photos only with the people's permission.

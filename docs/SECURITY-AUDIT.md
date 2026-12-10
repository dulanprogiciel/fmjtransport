# Security audit: Version 4

Scope: the whole application (public website, forms, public API, admin panel and API, file uploads, storage, backups, scripts).
Method: code review against the OWASP Top 10 (2021) and the OWASP ASVS level 1–2 items that apply, plus automated tests that
attack each control (see TESTING-REPORT.md). This is an internal review, not a third-party penetration test.
**No application can be called 100% secure.** The residual risks are listed at the end.

## Summary of controls

| Area | What is in place |
|---|---|
| Passwords | scrypt N=2^17, r=8, p=1 (OWASP recommendation), random salt; minimum 12 characters, maximum 256; refuses common/placeholder passwords and passwords containing the email name; V2/V3 hashes still accepted and upgraded on next sign-in |
| Placeholder detection | Accounts whose password is a known placeholder or too weak are forced to change it before using the panel. In production, `ADMIN_PASSWORD` placeholders are refused and never create an account |
| Existing passwords | Never overwritten by `ADMIN_PASSWORD`, migrations, seeding or `create-admin`. Only `reset-password` (server access) or the user can change them |
| Login | Same error for unknown email and wrong password; constant-time comparison; 5 failures lock the account 15 minutes (admin can unlock); per-IP rate limit; every attempt logged (no passwords) |
| Two-step verification | TOTP (authenticator apps), secret encrypted with AES-256-GCM, codes cannot be replayed, 10 single-use recovery codes stored hashed; admins can require 2FA for all administrators; admin can reset a user's 2FA |
| Password reset | Single-use random token, stored hashed, 30-minute expiry (email) / 60 minutes (admin-generated link); setup links for new users 72 h; all sessions ended after a reset; email never reveals whether an account exists |
| Sessions | Random 256-bit token, stored only as a SHA-256 hash; cookie HttpOnly, SameSite=Strict, Secure and `__Host-` prefix on HTTPS; new ID at sign-in (no fixation); 60 min idle and 12 h absolute expiry (configurable); list and end sessions; logout deletes server-side |
| Re-authentication | Password (and 2FA) required again within 10 minutes for: user and role changes, 2FA changes, security settings, backup download / restore / delete, data export and deletion, deleting submissions, consent version bump, email test |
| Roles (RBAC) | admin / editor / viewer with per-permission checks on every API route (server side, not only hidden buttons); admin can adjust editor and viewer permissions; the last active administrator cannot be removed, demoted or disabled |
| CSRF | Per-session token required on every write, plus Origin/Referer same-origin check; SameSite=Strict cookie |
| Injection | All SQL uses prepared statements with parameters; content is HTML-escaped on output; admin rich text is Markdown rendered with a safe subset (no raw HTML, `javascript:` links removed). **The admin cannot insert executable JavaScript**: analytics are configured by ID only, and the site loads only the official Google/Meta scripts after consent |
| Headers | Content-Security-Policy (`script-src 'self'`, no inline scripts; third-party hosts added only when an integration is switched on), HSTS (production HTTPS), X-Content-Type-Options, X-Frame-Options SAMEORIGIN + `frame-ancestors 'self'` (same-origin only, needed for the admin previews), Referrer-Policy strict-origin-when-cross-origin, Permissions-Policy, Cross-Origin-Opener/Resource-Policy, X-Robots-Tag noindex until launch; admin API `Cache-Control: no-store` |
| Errors | No stack traces or internals in responses (generic message); details only in the server log, with passwords and tokens redacted |
| Uploads | Size limits per type; type detected from file content (not the name); refused: executables, scripts, HTML, SVG with scripts or external references, PDFs with JavaScript or auto-actions, Office files with macros, mismatched extensions; images re-encoded and EXIF/GPS removed; random file names; optional ClamAV scan; documents served as downloads with `Content-Security-Policy: sandbox`; files in use cannot be deleted |
| Private files | Résumés stored in `storage/private` outside the web root, downloaded only through an authenticated, permission-checked route, logged |
| Forms | Server-side validation, length limits, honeypot field, signed time token (bots that submit instantly are refused), per-IP rate limit, no HTML in emails |
| Activity log | Append-only (database triggers refuse UPDATE/DELETE); records sign-ins, failures, lockouts, content changes, permission changes, exports, deletions, backups; passwords, tokens and codes are redacted; CSV export for admins |
| Backups | Checksummed archives (SHA-256 per file), verified on an isolated copy before restore; restore is staged and applied at the next start; current data is moved aside, never deleted |
| Dependencies | 6 runtime packages; `npm audit`: 0 known vulnerabilities on 10 Dec 2026 (re-run regularly with `npm run audit:prod`) |
| Secrets | `.env`, database, keys, storage and backups excluded by `.gitignore`; `APP_ENCRYPTION_KEY` for production; no secret is sent to the browser |

## OWASP Top 10 (2021)

| # | Risk | Status | Notes |
|---|---|---|---|
| A01 | Broken access control | Addressed | Server-side permission on every admin route; private files behind auth; IDs checked; tested with editor/viewer accounts |
| A02 | Cryptographic failures | Addressed | scrypt, AES-256-GCM, hashed tokens; HTTPS and HSTS depend on the host (see DEPLOYMENT.md) |
| A03 | Injection | Addressed | Prepared statements; output escaping; safe Markdown; no `eval`; tests send SQL injection strings |
| A04 | Insecure design | Addressed | Lockout, re-auth, last-admin rule, staged restore, consent before tracking, indexing off until approved |
| A05 | Security misconfiguration | Addressed in code | Strict headers and CSP; production refuses weak initial admin; Readiness page lists remaining configuration (HTTPS, key, SMTP) |
| A06 | Vulnerable components | Addressed today | 0 known advisories; must be re-checked over time |
| A07 | Identification and authentication failures | Addressed | See Passwords, Login, 2FA, Sessions |
| A08 | Software and data integrity failures | Addressed | `package-lock.json` with `npm ci`; backup checksums; no dynamic code from the admin |
| A09 | Security logging and monitoring failures | Partly | Activity log and login log in place; **no external alerting** (nobody is notified automatically of attacks) |
| A10 | Server-side request forgery | Not applicable | The server does not fetch user-supplied URLs |

## Residual risks and recommendations
1. **Host security** (OS updates, firewall, SSH keys, HTTPS certificate renewal) is outside this application. Choose a managed host or
   assign someone to maintain the server.
2. **Single server, SQLite**: suitable for this site's traffic; backups must be copied off the server daily.
3. **Rate-limit counters are in memory** and reset on restart; there is no WAF or DDoS protection unless the host provides one
   (a CDN such as Cloudflare can be added later without code changes).
4. **No automatic alerting**: review Security → failed logins and the activity log periodically, or add log monitoring at the host.
5. **Malware scanning** is only as good as the configured scanner; without ClamAV, uploads rely on the built-in content checks.
6. **2FA is optional** unless an admin switches on "Require two-step verification for administrators" (recommended).
7. **Email** (resets, notifications) needs SMTP with SPF/DKIM on fmjtransport.ca, otherwise messages may land in spam.
8. A **third-party penetration test** is recommended before handling more sensitive data.

# Domain setup: fmj-transport.ca (website) and fmjtransport.ca (email)

**Nothing in this package changes DNS.** Do these steps only when FMJ approves the launch and the host is ready.

| Domain | Use | What to do |
|---|---|---|
| **fmj-transport.ca** (with a hyphen) | The website | Point it to the new host |
| **fmjtransport.ca** (no hyphen) | Email (for example pro@fmjtransport.ca) | **Do not change its email records** |

## Before you change anything
1. Sign in to the registrar / DNS provider for each domain and **export or screenshot every existing record** (A, AAAA, CNAME, MX,
   TXT, SRV). Keep this copy: it is how you undo a mistake.
2. Identify the email records on **fmjtransport.ca** and leave them exactly as they are:
   - **MX** records (where mail is delivered)
   - **SPF**: a TXT record starting with `v=spf1`
   - **DKIM**: TXT or CNAME records with names like `selector._domainkey`
   - **DMARC**: a TXT record named `_dmarc` starting with `v=DMARC1`
   - Any verification TXT records (Google, Microsoft 365, etc.) and `autodiscover` CNAMEs
3. Lower the TTL of the records you will change (for example to 300 seconds) a day before, so a change or rollback spreads quickly.

## Point fmj-transport.ca to the website
Use the values the host gives you. Usually:
- `fmj-transport.ca` → **A** record to the server's IPv4 address (and **AAAA** for IPv6 if provided), or the host's ALIAS/ANAME
- `www.fmj-transport.ca` → **CNAME** to `fmj-transport.ca` (the reverse proxy shown in DEPLOYMENT.md redirects `www` to the main address)

Change **only** these web records. If fmj-transport.ca also has MX/TXT records, leave them unchanged.

## Then
1. Wait for DNS to update (minutes to a few hours). Check with `nslookup fmj-transport.ca`.
2. Issue the HTTPS certificate on the host (for both `fmj-transport.ca` and `www.fmj-transport.ca`).
3. Check https://fmj-transport.ca, then follow the post-launch steps in SEO-CHECKLIST.md.
4. Optional: a **CAA** record (`0 issue "letsencrypt.org"` or the host's CA) limits who can issue certificates for the domain.

## Sending email from the website (optional)
If the website sends email (password resets, form notifications) as `no-reply@fmjtransport.ca`, the sending service must be
**added** to the existing SPF record of fmjtransport.ca (one SPF record only; add an `include:` to it, do not create a second one)
and DKIM must be set up for that service. Ask the email provider or the person who manages fmjtransport.ca before editing.
An alternative is to send through the existing mailbox's SMTP (for example pro@fmjtransport.ca), which needs no DNS change.

## Rollback
Put back the records from your saved copy. Email on fmjtransport.ca is unaffected as long as its records were never touched.

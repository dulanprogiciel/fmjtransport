# SEO and local SEO checklist (Version 4)

Public address: **https://fmj-transport.ca** (French by default). The email domain **fmjtransport.ca** is separate and is not
used for the website.

## Done in the website
- [x] French by default at `/fr/`, English at `/en/`; the root `/` redirects to French.
- [x] `hreflang` links on every page: `fr-CA`, `en-CA` and `x-default` (French); `<html lang>` set per page.
- [x] Canonical URL on every page, built from `SITE_URL` (`https://fmj-transport.ca` in production).
- [x] Unique, editable SEO title and meta description per page and per language (Content editors and Admin → SEO), with length
  counters and a Google preview.
- [x] Open Graph and Twitter Card tags with a social image (editable, 1200 × 630 recommended).
- [x] Structured data (JSON-LD): `LocalBusiness` (name, legal name FMJ TRANSPORT INC, 180 Rue Authier, Saint-Laurent, QC H4M 2C6,
  telephone +1 438-889-7399, email, area served Greater Montreal), `Organization` with founding date 2009, `WebSite`, `BreadcrumbList`,
  `Service` for each service page, `Article` for published company events (they are internal news, not public events people attend), `JobPosting` for published jobs.
  Not included unless FMJ confirms: opening hours (24/7 switch off), ratings or review counts (never generated), GPS coordinates.
- [x] Dedicated pages per service in both languages with readable addresses (for example `/fr/services/transport-lourd-et-en-vrac`).
- [x] `sitemap.xml` with both languages and alternates; `robots.txt`.
- [x] Redirect manager (301/302) in Admin → SEO; changing a published slug creates a redirect automatically.
- [x] Image `alt` text required in the media library; responsive WebP versions; lazy loading below the fold; width/height to avoid layout shift.
- [x] Clean 404 page (with `noindex`).
- [x] SEO checks in Admin → SEO: missing titles/descriptions, duplicates, length, missing alt text, missing translations.
- [x] Google Search Console and Bing verification code fields (meta tags) in Admin → SEO.
- [x] GA4, Google Tag Manager and Meta Pixel ID fields in Admin → Privacy & cookies → Integrations: **off by default** and loaded only after
  consent (see PRIVACY-CHECKLIST.md).
- [x] Lighthouse SEO audit: all checks pass except "page is blocked from indexing", which is intended before launch.

## Indexing is OFF until launch (on purpose)
Search engines are told not to index the site (`X-Robots-Tag: noindex`, `robots.txt` disallow, no sitemap link) unless **all** of these are true:
1. `NODE_ENV=production`
2. `SITE_URL` equals `CANONICAL_URL` (`https://fmj-transport.ca`), so a test or staging address can never be indexed
3. An admin switches on **Admin → SEO → Settings → Allow search engines to index the website**

This prevents a test copy or the old address from being indexed by mistake.

## FMJ to provide or confirm
- [ ] The Google rating badge and "4.5★" statistic (confirm or hide; see TESTING-REPORT.md).
- [ ] FMJ's real Facebook page (the V3 link is the generic facebook.com address) and any other social profiles.
- [ ] Google Business Profile URL (Admin → Content → Company details).
- [ ] Opening hours, if FMJ wants them shown to search engines.
- [ ] Final French and English wording of service descriptions (native-speaker review).

## Post-launch steps (after DNS points to the new site and HTTPS works)
1. **Check the site**: open https://fmj-transport.ca, https://www.fmj-transport.ca and http://fmj-transport.ca. The last two must redirect to https://fmj-transport.ca; this redirect is set at the host or reverse proxy (see DEPLOYMENT.md).
2. **Switch indexing on** in Admin → SEO → Settings. Confirm https://fmj-transport.ca/robots.txt now shows `Allow` and a `Sitemap:` line.
3. **Google Search Console** (search.google.com/search-console): add a *Domain* property for `fmj-transport.ca` (verify with a DNS TXT record
   at the registrar) or a *URL prefix* property (verify with the meta tag: paste the code in Admin → SEO → Verification). Submit
   `https://fmj-transport.ca/sitemap.xml`. Use URL Inspection on the French and English homepages.
4. **Bing Webmaster Tools** (bing.com/webmasters): import from Search Console, or verify with the meta code in Admin → SEO. Submit the sitemap.
5. **Google Business Profile** (business.google.com): make sure the name, address (180 Rue Authier, Saint-Laurent, QC H4M 2C6), phone
   (+1 438-889-7399) and categories match the website exactly; set the website to https://fmj-transport.ca/fr/; add photos; paste the
   profile URL in Admin → Content → Company details.
6. **Google Analytics 4** (only if FMJ decides to use it): create a property, copy the Measurement ID (G-XXXXXXX), enter it in Admin →
   Privacy & cookies → Integrations, switch it on, update the cookie policy. Data is collected only from visitors who accept analytics.
7. **Old addresses**: if an old website existed at another address, add 301 redirects from it to the new pages.
8. **Measure again** after a week: Lighthouse / PageSpeed Insights on the live site, Search Console coverage and Core Web Vitals.
9. **Local citations**: keep the same name, address and phone on directories (Pages Jaunes, Bing Places, Apple Business Connect,
   industry associations).

# Privacy and cookies checklist (Version 4)

This website was built with Quebec's *Act respecting the protection of personal information in the private sector* (as amended by
Law 25) and Canadian privacy law in mind. **This is not legal advice and compliance is not guaranteed.** FMJ Transport must make the
decisions marked "FMJ to decide" and should have the legal pages reviewed by counsel.

## Done in the website
- [x] **Cookie banner** in French and English on first visit, with three buttons of equal size and prominence:
  Tout accepter / Tout refuser / Personnaliser mes préférences (Accept All / Reject All / Customize Preferences).
- [x] **Five categories**: strictly necessary (always on), functional, analytics, marketing, third-party services. All optional
  categories are **off by default**; nothing optional runs before a choice.
- [x] **No tracking before consent**: Google Analytics 4, Google Tag Manager and Meta Pixel load only if their ID is entered in the admin,
  the integration is switched on, **and** the visitor accepted the matching category. All three are off by default.
- [x] **Google Maps** embed is replaced by a placeholder until the visitor accepts third-party services or clicks "Show the map".
- [x] **Withdrawing consent** is as easy as giving it: "Préférences de témoins" / "Cookie Settings" link in every footer; withdrawing
  removes analytics cookies and reloads the page if scripts were loaded.
- [x] Consent choice stored in the `fmj_consent` cookie for 6 months (configurable), then the banner asks again.
- [x] **Consent version**: after a material change, admins can publish a new version so every visitor chooses again.
- [x] **Consent records** (optional, on by default): anonymous ID, choices, version, date, truncated IP. Viewable and exportable in
  Privacy & cookies → Records.
- [x] Preferred-language cookie is set only with functional consent.
- [x] **Privacy notice under each form** with a link to the privacy policy; only the fields needed are asked; optional fields are marked.
- [x] **Résumés** stored privately, outside the public web folder, downloadable only by authorized staff, each download logged.
- [x] **Access and deletion requests**: Privacy & cookies → Data requests can find everything linked to an email address, export it
  (JSON) and delete it, with a deletion history (no personal data kept in that history).
- [x] **Automatic deletion** of old submissions, consent records and login history once FMJ sets the retention periods.
- [x] Legal pages in French and English: privacy policy, cookie policy (lists the actual cookies), terms of use, accessibility statement.
  They are written from what the site actually does and show "to be confirmed" where FMJ has not provided information.
- [x] Staff access limited by role; activity log of who viewed, exported or deleted personal information.
- [x] Admin compliance checklist: Privacy & cookies → Checklist shows what is still missing.

## FMJ to decide (not invented by this package)
- [ ] **Person in charge of the protection of personal information** (by default the person with the highest authority, the
  president, unless delegated in writing). Enter the title or name and a contact email in Privacy & cookies → Policy details.
  Law 25 requires the title and contact information to be published on the website.
- [ ] **Retention periods** for quotation requests, job applications and résumés, consent records, login history. Not set:
  nothing is deleted automatically until they are.
- [ ] **Hosting location** (Quebec, elsewhere in Canada, or outside Canada). If outside Quebec, a privacy impact assessment is
  required before personal information is communicated outside Quebec.
- [ ] **Service providers** that will receive personal information (host, email provider, analytics if used).
- [ ] Whether to use **analytics or advertising** tools at all. If yes, enter the IDs and update the cookie policy.
- [ ] **Confidentiality incident** procedure and register (Law 25 requires a register of incidents; this is an internal process,
  not a website feature).
- [ ] **Governance policy** on personal information (internal document; a summary must be published on the website).
- [ ] Review and approve the legal pages (set the effective date, then check "approved" for each page).
- [ ] Photo permissions for event photos and logo permissions for client logos.

## Before launch
1. Fill in Policy details and retention periods.
2. Approve the four legal pages.
3. Check Admin → Readiness: the Privacy group should show no red items.
4. Use the banner preview (Privacy & cookies → Banner → Preview) on a phone and a computer.

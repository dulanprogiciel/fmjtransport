'use strict';
/**
 * Personal information collected through the website: quote requests and career applications (with private résumé files),
 * cookie consent settings and records, privacy settings, retention and deletion history.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { sniff, documentProblem, extensionProblem } = require('./files');
const { tx } = require('../db');

class PrivacyError extends Error {
  constructor(message, status = 400, errors) { super(message); this.status = status; if (errors) this.errors = errors; }
}

const tr = (en, fr) => ({ en, fr });
const CONSENT_CATEGORIES = ['functional', 'analytics', 'marketing', 'thirdparty'];

const CONSENT_DEFAULTS = {
  version: '1.0',
  version_date: '',
  expiry_months: 6,
  show_banner_without_optional: true,
  record_consents: true,
  banner_title: tr('Your privacy', 'Votre vie privée'),
  banner_text: tr(
    'We use essential cookies to run this website. With your permission, we would also like to use optional cookies for preferences, statistics, advertising and embedded services such as maps. You can change your choice at any time.',
    'Nous utilisons des témoins essentiels au fonctionnement de ce site. Avec votre permission, nous aimerions aussi utiliser des témoins facultatifs pour les préférences, les statistiques, la publicité et les services intégrés comme les cartes. Vous pouvez modifier votre choix en tout temps.'),
  categories: {
    essential: tr('Required for the website to work and stay secure: they remember your cookie choices and keep administrators signed in. They cannot be turned off because the website would not work without them.',
      'Nécessaires au fonctionnement et à la sécurité du site : ils mémorisent vos choix en matière de témoins et maintiennent la connexion des administrateurs. Ils ne peuvent pas être désactivés, car le site ne fonctionnerait pas sans eux.'),
    functional: tr('Remember your preferences, such as your preferred language.', 'Mémorisent vos préférences, comme votre langue préférée.'),
    analytics: tr('Help us understand how visitors use the website so we can improve it.', 'Nous aident à comprendre comment les visiteurs utilisent le site afin de l\'améliorer.'),
    marketing: tr('Used to measure our advertising campaigns.', 'Servent à mesurer nos campagnes publicitaires.'),
    thirdparty: tr('External services embedded in our pages, such as Google Maps, which may set their own cookies and process data under their own policies.',
      'Services externes intégrés à nos pages, comme Google Maps, qui peuvent déposer leurs propres témoins et traiter des données selon leurs propres politiques.'),
  },
  integrations: {
    ga4: { enabled: false, id: '' },
    gtm: { enabled: false, id: '', category: 'analytics' },
    meta: { enabled: false, id: '' },
    maps: { enabled: true },
  },
  verification: { google: '', bing: '' },
};

const PRIVACY_DEFAULTS = {
  officer_name: '', officer_title: '', officer_email: '', officer_phone: '',
  hosting_provider: '', hosting_location: '',
  providers: [],               // [{ name, purpose, location }]
  retention_quote_months: null, retention_career_months: null, retention_consent_months: null, retention_login_days: null,
};

const ID_RULES = {
  ga4: /^G-[A-Z0-9]{4,12}$/, gtm: /^GTM-[A-Z0-9]{4,10}$/, meta: /^\d{6,20}$/,
  google: /^[A-Za-z0-9_-]{10,100}$/, bing: /^[A-Fa-f0-9]{16,64}$/,
};

function createPrivacyService(db, config, { settings, audit, scanner, mailer, content } = {}) {
  const privDir = config.privateDir;
  fs.mkdirSync(path.join(privDir, 'applications'), { recursive: true });

  // ---------- Consent settings ----------
  function getConsent() {
    const s = settings.get('consent') || {};
    const d = structuredClone(CONSENT_DEFAULTS);
    return {
      ...d, ...s,
      banner_title: { ...d.banner_title, ...(s.banner_title || {}) }, banner_text: { ...d.banner_text, ...(s.banner_text || {}) },
      categories: Object.fromEntries(Object.entries(d.categories).map(([k, v]) => [k, { ...v, ...(s.categories?.[k] || {}) }])),
      integrations: Object.fromEntries(Object.entries(d.integrations).map(([k, v]) => [k, { ...v, ...(s.integrations?.[k] || {}) }])),
      verification: { ...d.verification, ...(s.verification || {}) },
    };
  }

  function saveConsent(input, user) {
    const cur = getConsent();
    const errors = [];
    const text = (v, max, label) => { const s = String(v ?? '').trim(); if (!s) errors.push(`${label} is required`); if (s.length > max) errors.push(`${label}: at most ${max} characters`); return s.slice(0, max); };
    const out = { ...cur };
    if (input.expiry_months !== undefined) {
      const n = Number(input.expiry_months);
      if (!Number.isInteger(n) || n < 1 || n > 13) errors.push('Consent duration must be 1 to 13 months'); else out.expiry_months = n;
    }
    if (input.show_banner_without_optional !== undefined) out.show_banner_without_optional = input.show_banner_without_optional === true;
    if (input.record_consents !== undefined) out.record_consents = input.record_consents === true;
    for (const k of ['banner_title', 'banner_text']) if (input[k]) out[k] = { en: text(input[k].en, k === 'banner_title' ? 80 : 800, `${k} (EN)`), fr: text(input[k].fr, k === 'banner_title' ? 80 : 800, `${k} (FR)`) };
    if (input.categories) for (const k of Object.keys(cur.categories)) if (input.categories[k]) out.categories[k] = { en: text(input.categories[k].en, 600, `${k} description (EN)`), fr: text(input.categories[k].fr, 600, `${k} description (FR)`) };
    if (input.integrations) {
      for (const k of ['ga4', 'gtm', 'meta']) {
        const i = input.integrations[k];
        if (!i) continue;
        const id = String(i.id ?? cur.integrations[k].id).trim().toUpperCase().replace(/^(\d+)$/, '$1');
        const enabled = i.enabled === true;
        if (id && !ID_RULES[k].test(k === 'meta' ? id.replace(/\D/g, '') : id)) errors.push(`${k.toUpperCase()} ID has an invalid format`);
        if (enabled && !id) errors.push(`${k.toUpperCase()}: enter the ID before enabling it`);
        out.integrations[k] = { ...cur.integrations[k], enabled, id: k === 'meta' ? id.replace(/\D/g, '') : id };
        if (k === 'gtm' && i.category) { if (!['analytics', 'marketing'].includes(i.category)) errors.push('GTM category must be analytics or marketing'); else out.integrations.gtm.category = i.category; }
      }
      if (input.integrations.maps) out.integrations.maps = { enabled: input.integrations.maps.enabled !== false };
    }
    if (input.verification) {
      for (const k of ['google', 'bing']) {
        const v = String(input.verification[k] ?? '').trim();
        if (v && !ID_RULES[k].test(v)) errors.push(`${k === 'google' ? 'Google Search Console' : 'Bing'} verification code has an invalid format (paste only the content value)`);
        out.verification[k] = v;
      }
    }
    if (errors.length) throw new PrivacyError('Validation failed', 400, errors);
    settings.set('consent', out, user?.id);
    audit?.log('privacy.consent_settings', { user, details: { integrations: Object.fromEntries(Object.entries(out.integrations).map(([k, v]) => [k, v.enabled])) } });
    return getConsent();
  }

  /** Material change: a new version makes every visitor choose again. */
  function bumpConsentVersion(version, user) {
    const cur = getConsent();
    let v = String(version || '').trim();
    if (!v) { const [a, b] = String(cur.version).split('.').map(Number); v = `${Number.isFinite(a) ? a : 1}.${(Number.isFinite(b) ? b : 0) + 1}`; }
    if (!/^[0-9][0-9.]{0,9}$/.test(v)) throw new PrivacyError('Version must look like 1.1 or 2.0');
    if (v === cur.version) throw new PrivacyError('Choose a version different from the current one');
    settings.set('consent', { ...cur, version: v, version_date: new Date().toISOString().slice(0, 10) }, user?.id);
    audit?.log('privacy.consent_version', { user, details: { from: cur.version, to: v } });
    return getConsent();
  }

  /** What the public banner script needs. Never contains secrets. */
  function publicConsentConfig(lang) {
    const c = getConsent();
    const L = v => v?.[lang] || v?.en || '';
    const active = activeCategories(c);
    return {
      version: c.version, expiryDays: c.expiry_months * 30, lang,
      showBanner: c.show_banner_without_optional || active.length > 0,
      title: L(c.banner_title), text: L(c.banner_text),
      categories: ['essential', ...CONSENT_CATEGORIES].map(k => ({ key: k, description: L(c.categories[k]), active: k === 'essential' || active.includes(k), services: servicesIn(c, k, lang) })),
      record: c.record_consents,
      integrations: {
        ga4: c.integrations.ga4.enabled && c.integrations.ga4.id ? c.integrations.ga4.id : null,
        gtm: c.integrations.gtm.enabled && c.integrations.gtm.id ? { id: c.integrations.gtm.id, category: c.integrations.gtm.category } : null,
        meta: c.integrations.meta.enabled && c.integrations.meta.id ? c.integrations.meta.id : null,
      },
    };
  }
  function activeCategories(c = getConsent()) {
    const out = new Set(['functional']); // language preference
    if (c.integrations.ga4.enabled && c.integrations.ga4.id) out.add('analytics');
    if (c.integrations.gtm.enabled && c.integrations.gtm.id) out.add(c.integrations.gtm.category);
    if (c.integrations.meta.enabled && c.integrations.meta.id) out.add('marketing');
    if (c.integrations.maps.enabled) out.add('thirdparty');
    return [...out];
  }
  function servicesIn(c, k, lang) {
    const fr = lang === 'fr';
    const s = [];
    if (k === 'essential') s.push(fr ? 'Préférences de témoins (fmj_consent)' : 'Cookie choices (fmj_consent)', fr ? 'Session des administrateurs seulement' : 'Administrator session only');
    if (k === 'functional') s.push(fr ? 'Langue préférée (fmj_lang)' : 'Preferred language (fmj_lang)');
    if (k === 'analytics' && c.integrations.ga4.enabled && c.integrations.ga4.id) s.push('Google Analytics 4');
    if (c.integrations.gtm.enabled && c.integrations.gtm.id && c.integrations.gtm.category === k) s.push('Google Tag Manager');
    if (k === 'marketing' && c.integrations.meta.enabled && c.integrations.meta.id) s.push('Meta Pixel');
    if (k === 'thirdparty' && c.integrations.maps.enabled) s.push('Google Maps');
    return s;
  }

  /** Extra CSP sources needed by enabled integrations (only when enabled). */
  function cspSources() {
    const c = getConsent();
    const src = { script: [], connect: [], img: [], frame: [] };
    if ((c.integrations.ga4.enabled && c.integrations.ga4.id) || (c.integrations.gtm.enabled && c.integrations.gtm.id)) {
      src.script.push('https://www.googletagmanager.com');
      src.connect.push('https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://www.googletagmanager.com');
      src.img.push('https://*.google-analytics.com', 'https://www.googletagmanager.com');
    }
    if (c.integrations.meta.enabled && c.integrations.meta.id) {
      src.script.push('https://connect.facebook.net');
      src.connect.push('https://www.facebook.com');
      src.img.push('https://www.facebook.com');
    }
    if (c.integrations.maps.enabled) src.frame.push('https://maps.google.com', 'https://www.google.com');
    return src;
  }

  // ---------- Consent records (random ID only: no IP address, no name) ----------
  function recordConsent({ consent_id, version, action, categories }) {
    const c = getConsent();
    if (!c.record_consents) return { recorded: false };
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(String(consent_id || ''))) throw new PrivacyError('Invalid consent ID');
    if (!['accept-all', 'reject-all', 'custom', 'withdraw'].includes(action)) throw new PrivacyError('Invalid action');
    const cats = Object.fromEntries(CONSENT_CATEGORIES.map(k => [k, categories?.[k] === true]));
    db.prepare('INSERT INTO consent_records (consent_id, policy_version, action, categories_json) VALUES (?, ?, ?, ?)').run(consent_id, String(version || c.version).slice(0, 12), action, JSON.stringify(cats));
    return { recorded: true };
  }
  function consentStats() {
    const byAction = db.prepare('SELECT policy_version, action, COUNT(*) n FROM consent_records GROUP BY policy_version, action ORDER BY policy_version DESC').all();
    const recent = db.prepare('SELECT consent_id, policy_version, action, categories_json, created_at FROM consent_records ORDER BY id DESC LIMIT 50').all()
      .map(r => ({ ...r, consent_id: `${r.consent_id.slice(0, 8)}…`, categories: JSON.parse(r.categories_json), categories_json: undefined }));
    return { total: db.prepare('SELECT COUNT(*) n FROM consent_records').get().n, byAction, recent };
  }

  // ---------- Privacy settings ----------
  const getPrivacy = () => ({ ...PRIVACY_DEFAULTS, ...(settings.get('privacy') || {}) });
  function savePrivacy(input, user) {
    const cur = getPrivacy();
    const errors = [];
    const out = { ...cur };
    for (const [k, max] of [['officer_name', 100], ['officer_title', 100], ['officer_phone', 30], ['hosting_provider', 120], ['hosting_location', 160]]) if (input[k] !== undefined) out[k] = String(input[k]).trim().slice(0, max);
    if (input.officer_email !== undefined) {
      const e = String(input.officer_email).trim();
      if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) errors.push('Privacy officer email is not valid');
      out.officer_email = e;
    }
    for (const k of ['retention_quote_months', 'retention_career_months', 'retention_consent_months']) {
      if (input[k] === undefined) continue;
      if (input[k] === null || input[k] === '') { out[k] = null; continue; }
      const n = Number(input[k]);
      if (!Number.isInteger(n) || n < 1 || n > 120) errors.push(`${k}: 1 to 120 months, or empty for no automatic deletion`); else out[k] = n;
    }
    if (input.retention_login_days !== undefined) {
      if (input.retention_login_days === null || input.retention_login_days === '') out.retention_login_days = null;
      else { const n = Number(input.retention_login_days); if (!Number.isInteger(n) || n < 30 || n > 3650) errors.push('Login history retention: 30 to 3650 days'); else out.retention_login_days = n; }
    }
    if (input.providers !== undefined) {
      if (!Array.isArray(input.providers) || input.providers.length > 20) errors.push('Providers must be a list (max 20)');
      else out.providers = input.providers.map(p => ({ name: String(p?.name || '').trim().slice(0, 100), purpose: String(p?.purpose || '').trim().slice(0, 200), location: String(p?.location || '').trim().slice(0, 100) })).filter(p => p.name);
    }
    if (errors.length) throw new PrivacyError('Validation failed', 400, errors);
    settings.set('privacy', out, user?.id);
    audit?.log('privacy.settings', { user, details: { fields: Object.keys(input) } });
    return getPrivacy();
  }

  /** Values used in the legal pages' {{placeholders}}. Built from real settings; never invented. */
  function legalTokens(lang, { company, siteUrl, legalUrls = {} }) {
    const p = getPrivacy();
    const c = getConsent();
    const fr = lang === 'fr';
    const addr = [company.street, company.city, `${company.region} ${company.postal || ''}`.trim(), company.country === 'CA' ? (fr ? 'Canada' : 'Canada') : company.country].filter(Boolean).join(', ');
    const officer = p.officer_name
      ? `${p.officer_name}${p.officer_title ? `, ${p.officer_title}` : ''}.`
      : (fr ? `Conformément à la loi, la personne ayant la plus haute autorité au sein de ${company.legal_name} exerce la fonction de responsable de la protection des renseignements personnels.`
        : `As provided by law, the person with the highest authority within ${company.legal_name} acts as the person in charge of the protection of personal information.`);
    const months = (n, what) => (n
      ? (fr ? `Les ${what} sont conservées pendant ${n} mois après leur réception, puis supprimées automatiquement.` : `${what[0].toUpperCase()}${what.slice(1)} are kept for ${n} months after we receive them, then deleted automatically.`)
      : (fr ? `Les ${what} sont conservées seulement le temps nécessaire pour y donner suite, puis supprimées.` : `${what[0].toUpperCase()}${what.slice(1)} are kept only as long as needed to follow up on them, then deleted.`));
    const providers = [];
    providers.push(p.hosting_provider ? `- ${p.hosting_provider} – ${fr ? 'hébergement du site Web et des données' : 'website and data hosting'}${p.hosting_location ? ` (${p.hosting_location})` : ''}` : `- ${fr ? 'Notre hébergeur Web – hébergement du site et des données' : 'Our web hosting provider – website and data hosting'}`);
    if (mailer?.configured()) providers.push(`- ${fr ? 'Notre fournisseur de courriel – envoi des avis de nouvelles demandes' : 'Our email provider – sending notifications of new requests'}`);
    if (c.integrations.maps.enabled) providers.push(`- Google (Google Maps) – ${fr ? 'carte intégrée, seulement si vous acceptez les services tiers ou affichez la carte' : 'embedded map, only if you accept third-party services or choose to display the map'}`);
    if (c.integrations.ga4.enabled && c.integrations.ga4.id) providers.push(`- Google (Google Analytics 4) – ${fr ? 'mesure d\'audience, seulement avec votre consentement' : 'audience measurement, only with your consent'}`);
    if (c.integrations.gtm.enabled && c.integrations.gtm.id) providers.push(`- Google (Google Tag Manager) – ${fr ? 'gestion des balises, seulement avec votre consentement' : 'tag management, only with your consent'}`);
    if (c.integrations.meta.enabled && c.integrations.meta.id) providers.push(`- Meta (Meta Pixel) – ${fr ? 'mesure publicitaire, seulement avec votre consentement' : 'advertising measurement, only with your consent'}`);
    for (const x of p.providers) providers.push(`- ${x.name}${x.purpose ? ` – ${x.purpose}` : ''}${x.location ? ` (${x.location})` : ''}`);
    const analyticsOn = (c.integrations.ga4.enabled && c.integrations.ga4.id) || (c.integrations.gtm.enabled && c.integrations.gtm.id && c.integrations.gtm.category === 'analytics');
    const cookieRows = [
      `- **fmj_consent** – ${fr ? 'essentiel' : 'essential'} – ${fr ? `mémorise vos choix de témoins – ${c.expiry_months} mois` : `remembers your cookie choices – ${c.expiry_months} months`}`,
      `- **${config.cookieSecure ? '__Host-fmj_session' : 'fmj_session'}** – ${fr ? 'essentiel, administrateurs seulement' : 'essential, administrators only'} – ${fr ? `maintient la connexion à l'espace d'administration – au plus ${config.sessionTtlHours} heures` : `keeps administrators signed in – at most ${config.sessionTtlHours} hours`}`,
      `- **fmj_lang** – ${fr ? 'fonctionnel' : 'functional'} – ${fr ? 'mémorise votre langue préférée – 12 mois' : 'remembers your preferred language – 12 months'}`,
    ];
    if (c.integrations.ga4.enabled && c.integrations.ga4.id) cookieRows.push(`- **_ga, _ga_*** – ${fr ? 'analytique' : 'analytics'} – Google Analytics 4 – ${fr ? 'jusqu\'à 2 ans (selon Google)' : 'up to 2 years (set by Google)'}`);
    if (c.integrations.gtm.enabled && c.integrations.gtm.id) cookieRows.push(`- Google Tag Manager – ${c.integrations.gtm.category === 'marketing' ? 'marketing' : (fr ? 'analytique' : 'analytics')} – ${fr ? 'les témoins dépendent des balises configurées par FMJ Transport' : 'cookies depend on the tags configured by FMJ Transport'}`);
    if (c.integrations.meta.enabled && c.integrations.meta.id) cookieRows.push(`- **_fbp** – marketing – Meta Pixel – ${fr ? 'jusqu\'à 3 mois (selon Meta)' : 'up to 3 months (set by Meta)'}`);
    if (c.integrations.maps.enabled) cookieRows.push(`- Google Maps – ${fr ? 'services tiers' : 'third-party services'} – ${fr ? 'Google peut déposer ses propres témoins lorsque la carte est affichée' : 'Google may set its own cookies when the map is displayed'}`);
    return {
      company_name: company.legal_name, company_address: addr, company_email: company.email, company_phone: company.phone_display, site_url: siteUrl,
      privacy_officer: officer, privacy_email: p.officer_email || company.email,
      retention_quotes: months(p.retention_quote_months, fr ? 'demandes de soumission' : 'quotation requests'),
      retention_careers: months(p.retention_career_months, fr ? 'candidatures et les curriculum vitæ' : 'job applications and résumés').replace('Les candidatures et les curriculum vitæ sont conservées', 'Les candidatures et les curriculum vitæ sont conservés'),
      hosting_location: p.hosting_location
        ? (fr ? `Les renseignements sont conservés sur les serveurs de notre hébergeur, situés ${p.hosting_location}.` : `Information is stored on our hosting provider's servers, located in ${p.hosting_location}.`)
        : (fr ? 'Les renseignements sont conservés sur les serveurs de notre hébergeur.' : "Information is stored on our hosting provider's servers."),
      service_providers: providers.join('\n'),
      cookie_list: cookieRows.join('\n'),
      consent_months: String(c.expiry_months),
      analytics_statement: analyticsOn
        ? (fr ? 'Si vous acceptez les témoins analytiques, nous utilisons Google Analytics pour mesurer l\'utilisation du site.' : 'If you accept analytics cookies, we use Google Analytics to measure how the website is used.')
        : (fr ? 'Aucun outil d\'analyse d\'audience n\'est actuellement utilisé.' : 'No audience analytics tool is currently in use.'),
      privacy_policy_url: legalUrls.privacy || '#', cookie_policy_url: legalUrls.cookies || '#',
    };
  }

  // ---------- Submissions ----------
  const clean = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
  const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
  const PHONE = /^[+()0-9 .\-x]{7,30}$/i;

  function validateContact(input, errors) {
    const name = clean(input.name, 120), email = clean(input.email, 200).toLowerCase(), phone = clean(input.phone, 30);
    if (name.length < 2) errors.push('name');
    if (!EMAIL.test(email)) errors.push('email');
    if (!PHONE.test(phone)) errors.push('phone');
    return { name, email, phone };
  }

  function notify(type, id, summary) {
    const forms = content.getSingleton('forms');
    if (!mailer?.configured() || !forms.notify_email) return;
    const label = type === 'career' ? 'career application' : 'quote request';
    const text = `A new ${label} (#${id}) was received on the website.\n\nOpen it in the administration panel: ${config.siteUrl}/admin/#/requests/${id}\n${forms.notify_details && summary ? `\n${summary}\n` : ''}`;
    mailer.send({ to: forms.notify_email, subject: `New ${label} #${id}`, text }).catch(e => console.error('[fmj] notification email failed:', e.message));
  }

  function createQuote(input, { lang = 'fr', privacyVersion = '' } = {}) {
    const errors = [];
    const c = validateContact(input, errors);
    const data = {
      company: clean(input.company, 160), service: clean(input.service, 120), date: clean(input.date, 10), location: clean(input.location, 200), details: clean(input.details, 5000),
    };
    if (!data.service) errors.push('service');
    if (data.date && !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) errors.push('date');
    if (data.details.length < 5) errors.push('details');
    if (errors.length) throw new PrivacyError('Validation failed', 400, errors);
    const id = Number(db.prepare("INSERT INTO submissions (type, name, email, phone, lang, data_json, privacy_version) VALUES ('quote', ?, ?, ?, ?, ?, ?)")
      .run(c.name, c.email, c.phone, lang === 'en' ? 'en' : 'fr', JSON.stringify(data), privacyVersion).lastInsertRowid);
    notify('quote', id, `Service: ${data.service}\nName: ${c.name}\nPhone: ${c.phone}\nEmail: ${c.email}\nLocation: ${data.location || '-'}\nStart: ${data.date || '-'}\n\n${data.details}`);
    return { id };
  }

  async function createApplication(input, file, { lang = 'fr', privacyVersion = '', jobId = null } = {}) {
    const errors = [];
    const c = validateContact(input, errors);
    const forms = content.getSingleton('forms');
    const data = { position: clean(input.position, 160), license: clean(input.license, 40), message: clean(input.message, 5000) };
    if (data.license && !forms.license_classes.includes(data.license)) errors.push('license');
    if (forms.resume_required && !file) errors.push('resume');
    let stored = null;
    if (file) {
      if (file.size > config.uploads.maxResumeMb * 1048576) throw new PrivacyError(`The résumé is too large (maximum ${config.uploads.maxResumeMb} MB).`, 413);
      const buf = fs.readFileSync(file.path);
      const t = sniff(buf, file.originalname);
      if (!t || t.kind !== 'document') throw new PrivacyError('Résumé: please attach a PDF, DOCX or TXT file.', 415);
      const problem = extensionProblem(file.originalname, t) || documentProblem(buf, t);
      if (problem) throw new PrivacyError(`Résumé: ${problem}`, 415);
      const rel = path.posix.join('applications', new Date().toISOString().slice(0, 7), `${crypto.randomBytes(16).toString('hex')}.${t.ext}`);
      const abs = path.join(privDir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, buf, { flag: 'wx', mode: 0o600 });
      let scan = 'not-scanned';
      try { scan = scanner ? await scanner.assertClean(abs) : scan; } catch (e) { fs.rmSync(abs, { force: true }); throw new PrivacyError(e.message, e.status || 422); }
      stored = { rel, name: clean(file.originalname, 200).replace(/[\\/<>:"|?*]+/g, '-') || `resume.${t.ext}`, mime: t.mime, bytes: buf.length, sha: crypto.createHash('sha256').update(buf).digest('hex'), scan };
    }
    if (errors.length) { if (stored) fs.rmSync(path.join(privDir, stored.rel), { force: true }); throw new PrivacyError('Validation failed', 400, errors); }
    const id = tx(db, () => {
      const sid = Number(db.prepare("INSERT INTO submissions (type, name, email, phone, lang, job_id, data_json, privacy_version) VALUES ('career', ?, ?, ?, ?, ?, ?, ?)")
        .run(c.name, c.email, c.phone, lang === 'en' ? 'en' : 'fr', jobId, JSON.stringify(data), privacyVersion).lastInsertRowid);
      if (stored) db.prepare('INSERT INTO submission_files (submission_id, stored_path, original_name, mime_type, bytes, checksum_sha256, scan_status) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(sid, stored.rel, stored.name, stored.mime, stored.bytes, stored.sha, stored.scan);
      return sid;
    });
    notify('career', id, `Position: ${data.position || '-'}\nName: ${c.name}\nPhone: ${c.phone}\nEmail: ${c.email}`);
    return { id };
  }

  const hydrate = s => s && ({ ...s, data: JSON.parse(s.data_json || '{}'), data_json: undefined,
    files: db.prepare('SELECT id, original_name, mime_type, bytes, scan_status, created_at FROM submission_files WHERE submission_id = ?').all(s.id) });

  function listSubmissions({ type, status, q, limit = 50, offset = 0 } = {}) {
    const where = [], args = [];
    if (type) { where.push('type = ?'); args.push(String(type)); }
    if (status) { where.push('status = ?'); args.push(String(status)); } else where.push("status != 'archived'");
    if (q) { where.push('(name LIKE ? OR email LIKE ? OR phone LIKE ? OR data_json LIKE ?)'); args.push(...Array(4).fill(`%${String(q).slice(0, 100)}%`)); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = db.prepare(`SELECT COUNT(*) n FROM submissions ${w}`).get(...args).n;
    const items = db.prepare(`SELECT * FROM submissions ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, Math.min(Number(limit) || 50, 200), Math.max(Number(offset) || 0, 0)).map(hydrate);
    const counts = db.prepare("SELECT type, COUNT(*) n FROM submissions WHERE status = 'new' GROUP BY type").all();
    return { items, total, newCounts: Object.fromEntries(counts.map(r => [r.type, r.n])) };
  }

  function getSubmission(id) {
    const s = db.prepare('SELECT * FROM submissions WHERE id = ?').get(Number(id));
    if (!s) throw new PrivacyError('Not found', 404);
    return hydrate(s);
  }

  /** Status, internal notes and corrections of inaccurate information (correction requests). */
  function updateSubmission(id, input, user) {
    const s = getSubmission(id);
    const errors = [];
    const status = input.status ?? s.status;
    if (!['new', 'in-progress', 'done', 'archived'].includes(status)) errors.push('status');
    const fields = { name: s.name, email: s.email, phone: s.phone };
    const changed = [];
    for (const k of ['name', 'email', 'phone']) if (input[k] !== undefined && input[k] !== s[k]) { fields[k] = clean(input[k], k === 'email' ? 200 : 120); changed.push(k); }
    if (changed.includes('email') && !EMAIL.test(fields.email)) errors.push('email');
    const data = { ...s.data };
    if (input.data && typeof input.data === 'object') for (const k of Object.keys(s.data)) if (input.data[k] !== undefined && input.data[k] !== s.data[k]) { data[k] = clean(input.data[k], 5000); changed.push(k); }
    if (errors.length) throw new PrivacyError('Validation failed', 400, errors);
    db.prepare(`UPDATE submissions SET status = ?, name = ?, email = ?, phone = ?, data_json = ?, notes = ?, updated_at = datetime('now'), archived_at = CASE WHEN ? = 'archived' THEN COALESCE(archived_at, datetime('now')) ELSE NULL END WHERE id = ?`)
      .run(status, fields.name, fields.email, fields.phone, JSON.stringify(data), clean(input.notes ?? s.notes, 5000), status, s.id);
    audit?.log('submissions.update', { user, entity: `submission:${s.type}`, id: s.id, details: { status: status !== s.status ? { from: s.status, to: status } : undefined, corrected: changed } });
    return getSubmission(s.id);
  }

  function deleteSubmission(id, { reason = '', method = 'manual', user } = {}) {
    const s = getSubmission(id);
    const files = db.prepare('SELECT stored_path FROM submission_files WHERE submission_id = ?').all(s.id);
    tx(db, () => {
      db.prepare('DELETE FROM submissions WHERE id = ?').run(s.id);
      db.prepare('INSERT INTO deletion_log (entity, entity_id, reason, method, user_id, user_email) VALUES (?, ?, ?, ?, ?, ?)')
        .run(`submission:${s.type}`, String(s.id), clean(reason, 300), method, user?.id ?? null, user?.email || '');
    });
    for (const f of files) { const abs = path.join(privDir, f.stored_path); if (abs.startsWith(privDir + path.sep)) fs.rmSync(abs, { force: true }); }
    audit?.log('submissions.delete', { user, entity: `submission:${s.type}`, id: s.id, details: { method, files: files.length } });
    return { deleted: true };
  }

  function filePath(fileId) {
    const f = db.prepare('SELECT f.*, s.type FROM submission_files f JOIN submissions s ON s.id = f.submission_id WHERE f.id = ?').get(Number(fileId));
    if (!f) return null;
    const abs = path.join(privDir, f.stored_path);
    if (!abs.startsWith(privDir + path.sep) || !fs.existsSync(abs)) return null;
    return { ...f, abs };
  }

  /** Everything held about one email address (access / portability requests). Files are listed; download them separately. */
  function exportByEmail(email, user) {
    const e = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(e)) throw new PrivacyError('Enter a valid email address');
    const subs = db.prepare('SELECT * FROM submissions WHERE email = ? ORDER BY id').all(e).map(hydrate)
      .map(s => ({ id: s.id, type: s.type, status: s.status, received: s.created_at, name: s.name, email: s.email, phone: s.phone, language: s.lang, details: s.data, files: s.files.map(f => ({ name: f.original_name, type: f.mime_type, bytes: f.bytes })) }));
    audit?.log('privacy.export', { user, details: { records: subs.length } });
    return { generated_at: new Date().toISOString(), organisation: 'FMJ Transport Inc', email: e, submissions: subs };
  }

  const deletionLog = ({ limit = 100, offset = 0 } = {}) => db.prepare('SELECT * FROM deletion_log ORDER BY id DESC LIMIT ? OFFSET ?').all(Math.min(Number(limit) || 100, 500), Number(offset) || 0);

  /** Applies the configured retention periods. Nothing is deleted when a period is empty. */
  function purge({ user = null } = {}) {
    const p = getPrivacy();
    const out = { quote: 0, career: 0, consent: 0, logins: 0 };
    for (const [type, months] of [['quote', p.retention_quote_months], ['career', p.retention_career_months]]) {
      if (!months) continue;
      const ids = db.prepare(`SELECT id FROM submissions WHERE type = ? AND created_at < datetime('now', ?)`).all(type, `-${months} months`).map(r => r.id);
      for (const id of ids) { deleteSubmission(id, { reason: `Retention period (${months} months) reached`, method: 'retention', user }); out[type] += 1; }
    }
    if (p.retention_consent_months) out.consent = db.prepare("DELETE FROM consent_records WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)").run(`-${p.retention_consent_months} months`).changes;
    if (p.retention_login_days) out.logins = db.prepare("DELETE FROM login_events WHERE at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)").run(`-${p.retention_login_days} days`).changes;
    if (Object.values(out).some(Boolean)) audit?.log('privacy.retention_purge', { user, details: out });
    return out;
  }

  return {
    CONSENT_CATEGORIES, getConsent, saveConsent, bumpConsentVersion, publicConsentConfig, activeCategories, cspSources, recordConsent, consentStats,
    getPrivacy, savePrivacy, legalTokens,
    createQuote, createApplication, listSubmissions, getSubmission, updateSubmission, deleteSubmission, filePath, exportByEmail, deletionLog, purge,
  };
}

module.exports = { createPrivacyService, PrivacyError, CONSENT_DEFAULTS, PRIVACY_DEFAULTS };

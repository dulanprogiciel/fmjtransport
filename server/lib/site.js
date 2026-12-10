'use strict';
/** Per-request public website context: company data, navigation, legal links, SEO helpers and structured data. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { eventsBase } = require('../views/i18n');
const { DEFAULTS } = require('./schemas');

const ROUTES = {
  services: { en: '/en/services', fr: '/fr/services' },
  fleet: { en: '/en/fleet', fr: '/fr/flotte' },
  careers: { en: '/en/careers', fr: '/fr/carrieres' },
};
const LEGAL_KEYS = ['privacy', 'cookies', 'terms', 'accessibility'];

function createSite(ctx) {
  const { content, media, settings, privacy, config, events } = ctx;
  const L = content.L;

  /** Image/video field value (media ID or /assets path) → { src, srcset, width, height, alt, poster } */
  const staticDims = {};
  function resolve(value, lang = 'fr') {
    if (value == null || value === '') return null;
    if (typeof value === 'string') {
      if (!staticDims[value]) {
        staticDims[value] = { width: null, height: null };
        const abs = path.join(config.root, 'public', value);
        if (abs.startsWith(path.join(config.root, 'public') + path.sep) && fs.existsSync(abs) && /\.(png|jpe?g|webp|gif)$/i.test(value)) {
          try { Object.assign(staticDims[value], require('./files').imageSize(fs.readFileSync(abs)) || {}); } catch { /* ignore */ }
        }
      }
      const webp = value.endsWith('.png') && fs.existsSync(path.join(config.root, 'public', value.replace(/\.png$/, '.webp'))) ? value.replace(/\.png$/, '.webp') : null;
      return { src: value, srcset: '', webp, ...staticDims[value], alt: '', static: true };
    }
    const m = media.get(value);
    if (!m) return null;
    const p = media.toPublic(m, lang);
    return { src: p.src, srcset: p.srcset, width: p.width, height: p.height, alt: p.alt, poster: p.poster, mime: p.mime, title: p.title, filename: p.filename, bytes: p.bytes, type: p.type };
  }
  const abs = src => (src ? new URL(src, config.siteUrl).href : '');

  function legalLinks(lang) {
    const out = {};
    for (const k of LEGAL_KEYS) {
      const it = content.bySystemKey('legal', k);
      if (it && it.status === 'published') out[k] = { href: `/${lang}/${encodeURIComponent(lang === 'fr' ? it.slug_fr : it.slug_en)}`, label: L(it.data.title, lang), item: it };
    }
    return out;
  }

  const pageHref = (id, lang) => {
    const p = content.listPublic('pages').find(x => String(x.id) === String(id)) || content.findBySlug('pages', lang, String(id));
    return p ? `/${lang}/${encodeURIComponent(lang === 'fr' ? p.slug_fr : p.slug_en)}` : null;
  };

  /** Navigation tree from the CMS. base = '' on the homepage (anchors), '/fr/' elsewhere. */
  function navTree(lang, isHome) {
    const base = isHome ? '' : `/${lang}/`;
    const items = content.listPublic('nav');
    const href = it => {
      const t = it.data.target || '';
      switch (it.data.type) {
        case 'section': return `${base}#${(t || 'home').replace(/^#/, '')}`;
        case 'events': return eventsBase(lang);
        case 'services': return ROUTES.services[lang];
        case 'fleet': return ROUTES.fleet[lang];
        case 'careers': return ROUTES.careers[lang];
        case 'page': return pageHref(t, lang) || `/${lang}/`;
        default: return t || '#';
      }
    };
    const map = it => ({ id: it.id, label: L(it.data.label, lang), href: href(it), type: it.data.type, target: it.data.target, newTab: it.data.new_tab, button: it.data.button, parent: it.parent_id });
    const all = items.map(map);
    const top = all.filter(i => !i.parent || !all.some(p => p.id === i.parent));
    return {
      links: top.filter(i => !i.button).map(i => ({ ...i, children: all.filter(c => c.parent === i.id && !c.button) })),
      button: all.find(i => i.button) || null,
    };
  }

  const themeCss = () => {
    const t = content.getSingleton('theme');
    const d = DEFAULTS.theme;
    if (JSON.stringify(t) === JSON.stringify({ ...d, ...t }) && Object.keys(d).every(k => t[k] === d[k])) return null;
    const font = { Oswald: '"Oswald", "Arial Narrow", sans-serif', Inter: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif', System: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif' };
    const radius = { pill: '999px', rounded: '10px', square: '2px' }[t.buttons];
    const space = { compact: 0.8, normal: 1, spacious: 1.2 }[t.spacing];
    const css = `:root{--red:${t.red};--red-dark:${t.red_dark};--black:${t.black};--gray-100:${t.light_bg};--head:${font[t.heading_font]};--body:${font[t.body_font]};--btn-radius:${radius};--space:${space};--logo-h:${t.logo_height}px}
.btn{border-radius:var(--btn-radius)}.section{padding-block:calc(6.5rem * var(--space))}.brand img{height:var(--logo-h)}
${t.nav_style === 'plain' ? '.nav{background:none;border-color:transparent}' : ''}
${t.animations ? '' : '.reveal{opacity:1!important;transform:none!important;transition:none!important}.hero__glow{animation:none!important}'}`;
    return { css, version: crypto.createHash('sha256').update(css).digest('hex').slice(0, 10) };
  };

  const indexingAllowed = () => Boolean(settings.get('indexing')?.allow);
  /** Search engines may index only in production, on the approved domain, once an administrator switches indexing on. */
  const indexable = () => config.isProd && config.siteUrl === config.canonicalUrl && !/localhost|127\.0\.0\.1/.test(config.siteUrl) && indexingAllowed();

  function context(lang, { isHome = false, req } = {}) {
    const company = content.getSingleton('company');
    const footer = content.getSingleton('footer');
    const seo = content.getSingleton('seo');
    const consent = privacy.getConsent();
    const services = content.listPublic('services');
    return {
      lang, isHome, company, footer, seo, services, nav: navTree(lang, isHome), legal: legalLinks(lang), resolve, abs, L, ldScript: (...a) => ldScript(...a), organization: (...a) => organization(...a),
      credit: settings.get('developerCredit'), consentConfig: privacy.publicConsentConfig(lang), verification: consent.verification,
      theme: themeCss(), indexable: indexable(), asset: ctx.asset, siteUrl: config.siteUrl,
      eventsNav: content.listPublic('nav').some(n => n.data.type === 'events'),
      careersEnabled: content.getSingleton('forms').careers_form || content.listPublic('jobs').length > 0,
      isAdmin: Boolean(req?.user),
    };
  }

  // ---------- Structured data ----------
  function organization(lang) {
    const c = content.getSingleton('company');
    const logo = resolve(c.logo, lang);
    const sameAs = [...(c.social || []).map(s => s.url).filter(u => u && !/^https:\/\/www\.facebook\.com\/?$/.test(u)), c.google_business_url].filter(Boolean);
    const lb = {
      '@type': 'LocalBusiness', '@id': `${config.siteUrl}/#business`, name: c.name, legalName: c.legal_name, url: `${config.siteUrl}/${lang}/`,
      logo: logo ? abs(logo.src) : undefined, image: abs(resolve(content.getSingleton('home').hero_image, lang)?.src || '/assets/img/hero-truck.png'),
      telephone: c.phone_e164, email: c.email, foundingDate: c.founded || undefined,
      address: { '@type': 'PostalAddress', streetAddress: c.street, addressLocality: c.city, addressRegion: c.region, postalCode: c.postal || undefined, addressCountry: c.country },
      areaServed: (c.areas_served || []).map(a => ({ '@type': 'Place', name: a })),
      description: L(content.getSingleton('seo').home_description, lang),
      ...(c.geo_lat && c.geo_lng ? { geo: { '@type': 'GeoCoordinates', latitude: Number(c.geo_lat), longitude: Number(c.geo_lng) } } : {}),
      ...(c.hours_247 ? { openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], opens: '00:00', closes: '23:59' }] } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    };
    const org = { '@type': 'Organization', '@id': `${config.siteUrl}/#organization`, name: c.name, legalName: c.legal_name, url: config.siteUrl, logo: lb.logo, email: c.email, telephone: c.phone_e164, foundingDate: lb.foundingDate, ...(sameAs.length ? { sameAs } : {}) };
    const site = { '@type': 'WebSite', '@id': `${config.siteUrl}/#website`, url: config.siteUrl, name: content.getSingleton('seo').site_name, inLanguage: ['fr-CA', 'en-CA'], publisher: { '@id': `${config.siteUrl}/#organization` } };
    return [org, lb, site];
  }
  const breadcrumbLd = crumbs => ({ '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.label, ...(c.href ? { item: abs(c.href) } : {}) })) });
  const ldScript = graph => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph.filter(Boolean) }).replace(/</g, '\\u003c')}</script>`;

  /** Title with the site suffix, unless it already contains the brand. */
  function fullTitle(t) {
    const seo = content.getSingleton('seo');
    const s = String(t || seo.site_name);
    return /FMJ/i.test(s) ? s : `${s}${seo.title_suffix || ''}`;
  }

  return { resolve, abs, context, navTree, legalLinks, organization, breadcrumbLd, ldScript, fullTitle, themeCss, indexable, indexingAllowed, pageHref, ROUTES, LEGAL_KEYS };
}

module.exports = { createSite, ROUTES, LEGAL_KEYS };

'use strict';
const { h, jsonScript, ICONS } = require('./html');
const { t, fill, eventsBase } = require('./i18n');

const SOCIAL_ICONS = {
  facebook: ICONS.fb,
  instagram: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>',
  linkedin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9V21H9z"/></svg>',
  youtube: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.8 15.1V8.9l5.4 3.1z"/></svg>',
  tiktok: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.5 3c.4 2.2 1.8 3.7 4 3.9v3.2a7.3 7.3 0 0 1-4-1.2v6.3A5.8 5.8 0 1 1 10.7 9v3.3a2.6 2.6 0 1 0 2.6 2.6V3z"/></svg>',
  x: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.8 3h3.3l-7.2 8.2L22.4 21h-6.6l-5.2-6.8L4.7 21H1.4l7.7-8.8L1 3h6.8l4.7 6.2zm-1.2 16h1.8L7 4.9H5.1z"/></svg>',
};

/** Image tag for a resolved CMS image ({ src, srcset, width, height, webp }). */
function imgTag(img, { alt = '', cls = '', sizes = '100vw', lazy = true, priority = false, extra = '' } = {}) {
  if (!img) return '';
  const dims = img.width ? ` width="${img.width}" height="${img.height}"` : '';
  const tag = `<img src="${h(img.src)}"${img.srcset ? ` srcset="${h(img.srcset)}" sizes="${h(sizes)}"` : ''} alt="${h(alt)}"${dims}${cls ? ` class="${cls}"` : ''}${priority ? ' fetchpriority="high"' : lazy ? ' loading="lazy" decoding="async"' : ''}${extra}>`;
  return img.webp ? `<picture><source srcset="${h(img.webp)}" type="image/webp">${tag}</picture>` : tag;
}

function navLinks(site, o) {
  const s = t(o.lang);
  return site.nav.links.map(i => {
    const active = (o.isHome && i.type === 'section' && (i.target || 'home') === 'home') || (o.activeNav && o.activeNav === i.type && i.type !== 'section');
    const a = `<a href="${h(i.href)}" class="nav__link${active ? ' is-active' : ''}"${active && !o.isHome ? ' aria-current="page"' : ''}${i.newTab ? ' target="_blank" rel="noopener noreferrer"' : ''}>${h(i.label)}</a>`;
    if (!i.children.length) return a;
    return `<div class="nav__group">${a}<button class="nav__toggle" type="button" aria-expanded="false" aria-label="${h(`${i.label}: ${s.openMenu}`)}"><span aria-hidden="true">▾</span></button>
          <div class="nav__sub">${i.children.map(c => `<a href="${h(c.href)}"${c.newTab ? ' target="_blank" rel="noopener noreferrer"' : ''}>${h(c.label)}</a>`).join('')}</div></div>`;
  }).join('\n        ');
}

/**
 * Shared page shell: SEO head, top bar, header/nav, footer, cookie consent, floating call button.
 * o: { site, lang, title, description, path, altPath, isHome, noindex, ogImage, ogTitle, ogDescription, ogType, head, body, scripts, bodyClass, banner,
 *      seasonal, preview, clientsCss, activeNav, jsonLd: [] }
 */
function layout(o) {
  const site = o.site;
  const s = t(o.lang);
  const c = site.company;
  const L = v => site.L(v, o.lang);
  const base = o.isHome ? '' : `/${o.lang}/`;
  const seasonalOn = o.seasonal && (o.seasonal.active || o.preview?.seasonal);
  const canonical = `${site.siteUrl}${o.path}`;
  const other = s.otherLang;
  const enPath = o.lang === 'en' ? o.path : o.altPath;
  const frPath = o.lang === 'fr' ? o.path : o.altPath;
  const noindex = o.noindex || !site.indexable;
  const logo = site.resolve(c.logo, o.lang);
  const fav = site.resolve(site.seo.favicon, o.lang);
  const ogImg = o.ogImage || site.abs(site.resolve(site.seo.default_og_image, o.lang)?.src || '/assets/img/fmj-montreal-night.jpg');
  const social = (c.social || []).filter(x => x.url);
  const btn = site.nav.button;
  const legal = site.legal;
  const footerServices = site.services.filter(x => x.data.show_on_home !== false);
  const credit = site.credit;
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="${s.htmlLang}" class="no-js">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${h(o.title)}</title>
  <meta name="description" content="${h(o.description)}">
  ${noindex ? '<meta name="robots" content="noindex, nofollow">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
  <link rel="canonical" href="${h(canonical)}">
  ${enPath && frPath ? `<link rel="alternate" hreflang="fr-CA" href="${h(site.siteUrl + frPath)}">
  <link rel="alternate" hreflang="en-CA" href="${h(site.siteUrl + enPath)}">
  <link rel="alternate" hreflang="x-default" href="${h(site.siteUrl + frPath)}">` : ''}
  <meta property="og:site_name" content="${h(site.seo.site_name)}">
  <meta property="og:title" content="${h(o.ogTitle || o.title)}">
  <meta property="og:description" content="${h(o.ogDescription || o.description)}">
  <meta property="og:url" content="${h(canonical)}">
  <meta property="og:image" content="${h(ogImg)}">
  <meta property="og:locale" content="${s.ogLocale}">
  <meta property="og:locale:alternate" content="${t(other).ogLocale}">
  <meta property="og:type" content="${o.ogType || 'website'}">
  <meta name="twitter:card" content="summary_large_image">
  ${site.verification.google ? `<meta name="google-site-verification" content="${h(site.verification.google)}">` : ''}
  ${site.verification.bing ? `<meta name="msvalidate.01" content="${h(site.verification.bing)}">` : ''}
  <meta name="theme-color" content="#0b0b0c">
  <link rel="icon" type="${fav && /\.svg/.test(fav.src) ? 'image/svg+xml' : 'image/png'}" href="${h(fav?.src || '/favicon.png')}">
  <link rel="preload" href="/fonts/oswald-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="${o.asset('/css/fonts.css')}">
  <link rel="stylesheet" href="${o.asset('/styles.css')}">
  <link rel="stylesheet" href="${o.asset('/css/events.css')}">
  <link rel="stylesheet" href="${o.asset('/css/site.css')}">
  ${o.clientsCss ? `<link rel="stylesheet" href="${o.asset('/css/clients.css')}">` : ''}
  ${seasonalOn ? `<link rel="stylesheet" href="${o.asset('/css/seasonal.css')}">` : ''}
  ${site.theme ? `<link rel="stylesheet" href="/theme.css?v=${site.theme.version}">` : ''}
  ${o.head || ''}
  ${site.ldScript([...(o.isHome ? site.organization(o.lang) : []), ...(o.jsonLd || [])])}
</head>
<body class="${h(o.bodyClass || '')}">
  <a class="skip-link" href="#main">${h(s.skipToContent)}</a>
  <div class="topbar">
    <div class="container topbar__inner">
      <span class="topbar__item"><span class="dot" aria-hidden="true"></span> ${h(L(c.topbar_text))}</span>
      <div class="topbar__links">
        <a href="mailto:${h(c.email)}">${h(c.email)}</a>
        <a href="tel:${h(c.phone_e164)}">${h(c.phone_display)}</a>
        ${o.altPath ? `<a href="${h(o.altPath)}" class="lang-switch" hreflang="${other}" lang="${other}" data-lang="${other}">${s.otherLangShort}<span class="visually-hidden"> - ${h(s.otherLangLabel)}</span></a>` : ''}
        ${social.map(x => `<a href="${h(x.url)}" target="_blank" rel="noopener noreferrer" aria-label="${h(x.network[0].toUpperCase() + x.network.slice(1))}">${SOCIAL_ICONS[x.network] || ''}</a>`).join('\n        ')}
      </div>
    </div>
  </div>

  <header class="header" id="header">
    <div class="container header__inner">
      <a href="/${o.lang}/${o.isHome ? '#home' : ''}" class="brand" aria-label="${h(s.homeAria)}">
        ${logo ? `<img src="${h(logo.src)}" alt="${h(L(c.logo_alt))}" width="120" height="58">` : `<strong>${h(c.name)}</strong>`}
      </a>
      <nav class="nav" id="nav" aria-label="${h(s.mainNav)}">
        ${navLinks(site, o)}
        ${btn ? `<a href="${h(btn.href)}" class="btn btn--red nav__cta-mobile">${h(btn.label)}</a>` : ''}
      </nav>
      ${btn ? `<a href="${h(btn.href)}" class="btn btn--red header__cta">${h(btn.label)}</a>` : ''}
      <button class="burger" id="burger" aria-label="${h(s.openMenu)}" aria-expanded="false" aria-controls="nav">
        <span></span><span></span><span></span>
      </button>
    </div>
  </header>

  ${o.banner || ''}
  <main id="main" tabindex="-1">
${o.body}
  </main>

  <footer class="footer">
    <div class="container footer__inner">
      <div class="footer__brand">
        ${logo ? `<img src="${h(logo.src)}" alt="${h(L(c.logo_alt))}" width="130" height="63" loading="lazy">` : ''}
        <p>${h(L(c.tagline))}</p>
      </div>
      ${site.footer.show_services && footerServices.length ? `<div>
        <h2 class="footer__title">${h(L(site.footer.services_title))}</h2>
        ${footerServices.map(x => `<a href="${x.data.body && site.L(x.data.body, o.lang) ? `/${o.lang}/services/${encodeURIComponent(o.lang === 'fr' ? x.slug_fr : x.slug_en)}` : `${base}#services`}">${h(L(x.data.title))}</a>`).join('\n        ')}
      </div>` : ''}
      ${site.footer.show_company ? `<div>
        <h2 class="footer__title">${h(L(site.footer.company_title))}</h2>
        <a href="${base}#about">${h(s.nav.about)}</a>
        <a href="${base}#fleet">${h(s.nav.fleet)}</a>
        ${site.eventsNav ? `<a href="${eventsBase(o.lang)}">${h(s.eventsTitle)}</a>` : ''}
        ${site.careersEnabled ? `<a href="/${o.lang}/${o.lang === 'fr' ? 'carrieres' : 'careers'}">${h(s.nav.careers)}</a>` : `<a href="${base}#careers">${h(s.nav.careers)}</a>`}
        <a href="${base}#quote">${h(s.getQuote)}</a>
        ${(site.footer.company_links || []).map(l => `<a href="${h(l.href)}"${/^https?:/.test(l.href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${h(L(l.label))}</a>`).join('\n        ')}
      </div>` : ''}
      ${site.footer.show_contact ? `<div>
        <h2 class="footer__title">${h(L(site.footer.contact_title))}</h2>
        <a href="tel:${h(c.phone_e164)}">${h(c.phone_display)}</a>
        <a href="mailto:${h(c.email)}">${h(c.email)}</a>
        <span>${h(`${c.street}, ${c.city}, ${c.region}`)}</span>
      </div>` : ''}
    </div>
    <div class="container footer__bottom">
      <span class="footer__legal"><span>&copy; <span id="year">${year}</span> ${h(c.name)}. ${h(L(site.footer.copyright))}</span>${credit?.enabled ? `<span class="footer__sep" aria-hidden="true">·</span><span class="dev-credit">${h(o.lang === 'fr' ? credit.text_fr : credit.text_en)} <a href="${h(credit.url)}" target="_blank" rel="noopener noreferrer">${h(credit.name)}</a></span>` : ''}</span>
      <span class="footer__links">
        ${site.footer.show_legal ? Object.values(legal).map(l => `<a href="${h(l.href)}">${h(l.label)}</a>`).join('') : ''}
        <a href="${h(legal.cookies?.href || '#')}" class="cookie-settings-link" data-consent-open>${h(s.cookieSettings)}</a>
        ${site.footer.back_to_top ? `<a href="${o.isHome ? '#home' : '#main'}">${h(s.backTop)}</a>` : ''}
      </span>
    </div>
  </footer>

  <a href="tel:${h(c.phone_e164)}" class="call-fab" aria-label="${h(s.callAria)}">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>
  </a>

  <script type="application/json" id="fmj-i18n">${jsonScript({ lang: o.lang, required: s.form.required, thanks: fill(o.formThanks || s.form.thanks, { phone: c.phone_display }), sendFailed: fill(s.msg.sendFailed, { phone: c.phone_display }), offline: fill(s.msg.offline, { phone: c.phone_display }), prev: s.prev, next: s.next, close: s.close, of: s.of, delivery: o.quoteDelivery || 'server', email: c.email, phone: c.phone_display })}</script>
  <script type="application/json" id="fmj-consent-config">${jsonScript({ ...site.consentConfig, policyUrl: legal.cookies?.href || null, forceBanner: Boolean(o.consentPreview) })}</script>
  <script src="${o.asset('/js/consent.js')}" defer></script>
  ${seasonalOn ? `<script type="application/json" id="fmj-seasonal">${jsonScript({ ...o.seasonal, lang: o.lang, preview: Boolean(o.preview?.seasonal), page: o.isHome ? 'home' : 'other' })}</script>
  <script src="${o.asset('/js/seasonal.js')}" defer></script>` : ''}
  <script src="${o.asset('/main.js')}" defer></script>
  ${(o.scripts || []).map(src => `<script src="${o.asset(src)}" defer></script>`).join('\n  ')}
</body>
</html>`;
}

module.exports = { layout, imgTag, SOCIAL_ICONS };

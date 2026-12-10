'use strict';
const express = require('express');
const multer = require('multer');
const fs = require('node:fs');
const { layout } = require('../views/layout');
const { homeBody } = require('../views/home');
const { listBody, detailBody } = require('../views/events');
const P = require('../views/pages');
const { t, eventsBase } = require('../views/i18n');
const { h } = require('../views/html');
const { mdText } = require('../views/markdown');
const { clientsSection } = require('../views/clients');
const { publicChristmasPayload } = require('../lib/seasonal');
const { can, parseCookies } = require('../lib/auth');
const { hmac, rateLimit, safeEqual } = require('../lib/security');
const { ROUTES } = require('../lib/site');

function publicRoutes(ctx) {
  const { events, seasonal, settings, clients, config, asset, content, site, privacy, auth, key, audit, db } = ctx;
  const r = express.Router({ strict: true });
  const L = content.L;
  const LANGS = ['en', 'fr'];
  const other = l => (l === 'fr' ? 'en' : 'fr');

  // ---------- Redirects managed in the admin panel (and automatic ones created when a slug changes) ----------
  r.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const row = db.prepare('SELECT id, to_path, code FROM redirects WHERE from_path = ?').get(req.path);
    if (!row) return next();
    db.prepare('UPDATE redirects SET hits = hits + 1 WHERE id = ?').run(row.id);
    return res.redirect(row.code, row.to_path);
  });

  // ---------- Helpers ----------
  const formToken = () => { const ts = Date.now().toString(36); return `${ts}.${hmac(key, 'form', ts)}`; };
  function checkFormToken(tok) {
    const [ts, sig] = String(tok || '').split('.');
    if (!ts || !sig || !safeEqual(sig, hmac(key, 'form', ts))) return 'invalid';
    const age = Date.now() - parseInt(ts, 36);
    if (age < 2500) return 'too-fast';
    if (age > 24 * 3600e3) return 'expired';
    return null;
  }

  function seasonalFor(req, isHome) {
    const preview = req.query.seasonal_preview === '1' && can(req.user, 'admin:read');
    const payload = publicChristmasPayload(seasonal.get().settings);
    if (preview) return { seasonal: payload, preview: { seasonal: true } };
    if (!payload.active) return { seasonal: null, preview: {} };
    if (payload.displayLocation === 'homepage' && !isHome) return { seasonal: null, preview: {} };
    return { seasonal: payload, preview: {} };
  }

  function render(req, res, o, status = 200) {
    const sc = site.context(o.lang, { isHome: o.isHome, req });
    sc.home = sc.home || content.getSingleton('home');
    const { seasonal: sp, preview } = seasonalFor(req, o.isHome);
    const consentPreview = req.query.consent_preview === '1' && can(req.user, 'admin:read');
    res.set('Cache-Control', 'no-cache');
    const body = typeof o.body === 'function' ? o.body(sc) : o.body;
    res.status(status).type('html').send(layout({
      ...o, body, site: sc, seasonal: sp, preview, asset, consentPreview,
      title: site.fullTitle(o.title), noindex: o.noindex || preview.seasonal || consentPreview || req.query.preview === '1',
      quoteDelivery: content.getSingleton('forms').quote_delivery,
    }));
  }
  const crumbHome = lang => ({ label: lang === 'fr' ? 'Accueil' : 'Home', href: `/${lang}/` });
  const seoOf = (item, lang, fallbackTitle, fallbackDesc) => ({
    title: L(item.data.seo_title, lang) || fallbackTitle,
    description: L(item.data.seo_description, lang) || fallbackDesc,
    ogImage: item.data.og_image ? site.abs(site.resolve(item.data.og_image, lang)?.src) : undefined,
    noindex: Boolean(item.data.noindex),
  });

  // ---------- Language ----------
  r.get('/', (req, res) => {
    const pref = parseCookies(req.headers.cookie).fmj_lang;
    res.redirect(302, `/${pref === 'en' ? 'en' : 'fr'}/`); // French is the default public language
  });
  r.get(['/en', '/fr'], (req, res) => res.redirect(301, `${req.path}/`));

  // ---------- Homepage ----------
  r.get(['/en/', '/fr/'], (req, res) => {
    const lang = req.path.slice(1, 3);
    const home = content.getSingleton('home');
    const seo = content.getSingleton('seo');
    const sections = content.getHomeSections();
    const clientSettings = clients.getSettings();
    const clientList = clients.listPublic(lang);
    const showClients = sections.find(x => x.key === 'clients')?.visible && clientSettings.enabled && clientList.length > 0;
    const featured = events.listPublished(lang, { featured: true, limit: home.events_limit || 3 });
    const consent = privacy.getConsent();
    render(req, res, {
      lang, isHome: true, path: `/${lang}/`, altPath: `/${other(lang)}/`,
      title: L(seo.home_title, lang), description: L(seo.home_description, lang), ogTitle: L(seo.home_og_title, lang), ogDescription: L(seo.home_og_description, lang),
      clientsCss: showClients,
      body: sc => homeBody(lang, {
        site: sc, home, sections, events: featured, clients: clientList, clientSettings,
        services: content.listPublic('services').filter(x => x.data.show_on_home !== false), stats: content.listPublic('stats'),
        fleet: content.listPublic('fleet'), faqs: content.listPublic('faqs').filter(x => x.data.show_on_home !== false),
        formToken: formToken(), delivery: content.getSingleton('forms').quote_delivery, mapsEnabled: consent.integrations.maps.enabled,
      }),
    });
  });

  // ---------- Events ----------
  for (const lang of LANGS) {
    const base = eventsBase(lang);
    const seo = () => content.getSingleton('seo');
    r.get(base, (req, res) => {
      const s = t(lang);
      const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 90) : '';
      const cats = events.listCategories().filter(c => events.listPublished(lang, { category: c.slug, limit: 1 }).length);
      const list = events.listPublished(lang, { category: category || undefined });
      const crumbs = [crumbHome(lang), { label: s.eventsTitle, href: base }];
      render(req, res, {
        lang, path: base, altPath: eventsBase(other(lang)), noindex: Boolean(category),
        title: L(seo().events_title, lang), description: L(seo().events_description, lang), activeNav: 'events', bodyClass: 'page-events',
        body: listBody(lang, { events: list, categories: cats, activeCategory: category }).replace('<div class="container page-hero__inner">', `<div class="container page-hero__inner">${P.crumbsNav(lang, crumbs)}`),
        jsonLd: [site.breadcrumbLd(crumbs)],
      });
    });
    r.get(`${base}/:slug`, (req, res, next) => {
      const s = t(lang);
      const preview = req.query.preview === '1' && can(req.user, 'admin:read');
      const e = events.findBySlug(lang, req.params.slug, { allowUnpublished: preview });
      if (!e) return next();
      const banner = e.status !== 'published' ? `<div class="preview-banner" role="status">${h(e.status === 'archived' ? s.archivedBanner : s.draftBanner)}</div>` : '';
      const crumbs = [crumbHome(lang), { label: s.eventsTitle, href: base }, { label: e.title, href: `${base}/${encodeURIComponent(e.slug)}` }];
      render(req, res, {
        lang, path: `${base}/${encodeURIComponent(e.slug)}`, altPath: e.alternateSlug ? `${eventsBase(other(lang))}/${encodeURIComponent(e.alternateSlug)}${preview ? '?preview=1' : ''}` : eventsBase(other(lang)),
        title: e.seoTitle, description: e.seoDescription, ogImage: e.cover ? site.abs(e.cover.src) : undefined, ogType: 'article',
        activeNav: 'events', bodyClass: 'page-event', noindex: e.status !== 'published', banner,
        body: detailBody(lang, e).replace(/(<section class="page-hero[^>]*>[\s\S]*?<div class="container[^"]*">)/, `$1${P.crumbsNav(lang, crumbs)}`), scripts: ['/js/gallery.js'],
        jsonLd: e.status === 'published' ? [site.breadcrumbLd(crumbs), {
          '@type': 'Article', headline: e.title, description: e.seoDescription, image: e.images.slice(0, 3).map(m => site.abs(m.src)),
          publisher: { '@id': `${config.siteUrl}/#organization` }, inLanguage: lang === 'fr' ? 'fr-CA' : 'en-CA', ...(e.date ? { datePublished: e.date } : {}),
        }] : [],
      });
    });
  }

  // ---------- Services ----------
  for (const lang of LANGS) {
    const listPath = ROUTES.services[lang];
    const label = lang === 'fr' ? 'Services' : 'Services';
    r.get(listPath, (req, res) => {
      const seo = content.getSingleton('seo');
      const services = content.listPublic('services');
      const crumbs = [crumbHome(lang), { label, href: listPath }];
      render(req, res, {
        lang, path: listPath, altPath: ROUTES.services[other(lang)], activeNav: 'services', bodyClass: 'page-services',
        title: L(seo.services_title, lang), description: L(seo.services_description, lang),
        body: sc => P.servicesListBody(lang, { site: sc, services, crumbs }),
        jsonLd: [site.breadcrumbLd(crumbs), ...services.map(sv => ({ '@type': 'Service', name: L(sv.data.title, lang), description: L(sv.data.summary, lang), provider: { '@id': `${config.siteUrl}/#business` }, areaServed: L(content.getSingleton('company').service_area, lang) }))],
      });
    });
    r.get(`/${lang}/services/:slug`, (req, res, next) => {
      const preview = req.query.preview === '1' && can(req.user, 'admin:read');
      const sv = content.findBySlug('services', lang, req.params.slug, { allowUnpublished: preview });
      if (!sv || (!L(sv.data.body, lang) && !preview)) return next();
      const path = `/${lang}/services/${encodeURIComponent(lang === 'fr' ? sv.slug_fr : sv.slug_en)}`;
      const crumbs = [crumbHome(lang), { label, href: listPath }, { label: L(sv.data.title, lang), href: path }];
      const meta = seoOf(sv, lang, L(sv.data.title, lang), L(sv.data.summary, lang) || mdText(L(sv.data.body, lang)));
      render(req, res, {
        lang, path, altPath: `/${other(lang)}/services/${encodeURIComponent(lang === 'fr' ? sv.slug_en : sv.slug_fr)}`, activeNav: 'services', bodyClass: 'page-service',
        ...meta, noindex: meta.noindex || sv.status !== 'published', ogImage: meta.ogImage || (sv.data.image ? site.abs(site.resolve(sv.data.image, lang)?.src) : undefined),
        banner: sv.status !== 'published' ? `<div class="preview-banner" role="status">${lang === 'fr' ? 'Aperçu : cette page n\'est pas publique.' : 'Preview: this page is not public.'}</div>` : '',
        body: sc => P.serviceDetailBody(lang, { site: sc, service: sv, crumbs }),
        jsonLd: [site.breadcrumbLd(crumbs), { '@type': 'Service', name: L(sv.data.title, lang), description: meta.description, provider: { '@id': `${config.siteUrl}/#business` }, areaServed: L(content.getSingleton('company').service_area, lang), url: site.abs(path) }],
      });
    });
  }

  // ---------- Fleet ----------
  for (const lang of LANGS) {
    const p = ROUTES.fleet[lang];
    r.get(p, (req, res) => {
      const seo = content.getSingleton('seo');
      const crumbs = [crumbHome(lang), { label: t(lang).nav.fleet, href: p }];
      render(req, res, {
        lang, path: p, altPath: ROUTES.fleet[other(lang)], activeNav: 'fleet', bodyClass: 'page-fleet',
        title: L(seo.fleet_title, lang), description: L(seo.fleet_description, lang),
        body: sc => P.fleetBody(lang, { site: sc, items: content.listPublic('fleet'), categories: content.listPublic('fleetCategories'), crumbs }),
        jsonLd: [site.breadcrumbLd(crumbs)],
      });
    });
  }

  // ---------- Careers ----------
  for (const lang of LANGS) {
    const p = ROUTES.careers[lang];
    const crumbsBase = () => [crumbHome(lang), { label: t(lang).nav.careers, href: p }];
    r.get(p, (req, res) => {
      const seo = content.getSingleton('seo');
      render(req, res, {
        lang, path: p, altPath: ROUTES.careers[other(lang)], activeNav: 'careers', bodyClass: 'page-careers',
        title: L(seo.careers_title, lang), description: L(seo.careers_description, lang),
        body: sc => P.careersBody(lang, { site: sc, jobs: content.listPublic('jobs'), crumbs: crumbsBase(), formToken: formToken(), forms: content.getSingleton('forms') }),
        jsonLd: [site.breadcrumbLd(crumbsBase())],
      });
    });
    r.get(`${p}/:slug`, (req, res, next) => {
      const preview = req.query.preview === '1' && can(req.user, 'admin:read');
      const job = content.findBySlug('jobs', lang, req.params.slug, { allowUnpublished: preview });
      if (!job) return next();
      const path = `${p}/${encodeURIComponent(lang === 'fr' ? job.slug_fr : job.slug_en)}`;
      const crumbs = [...crumbsBase(), { label: L(job.data.title, lang), href: path }];
      const meta = seoOf(job, lang, L(job.data.title, lang), L(job.data.summary, lang) || mdText(L(job.data.description, lang)));
      const c = content.getSingleton('company');
      const posting = !job.data.closed && job.status === 'published' ? {
        '@type': 'JobPosting', title: L(job.data.title, lang), description: L(job.data.description, lang) || L(job.data.summary, lang), datePosted: job.data.date_posted || (job.published_at || '').slice(0, 10),
        ...(job.data.valid_through ? { validThrough: job.data.valid_through } : {}), employmentType: job.data.employment_type,
        hiringOrganization: { '@type': 'Organization', name: c.legal_name, sameAs: config.siteUrl, logo: site.abs(site.resolve(c.logo)?.src) },
        jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', streetAddress: c.street, addressLocality: c.city, addressRegion: c.region, postalCode: c.postal, addressCountry: c.country } },
      } : null;
      render(req, res, {
        lang, path, altPath: `${ROUTES.careers[other(lang)]}/${encodeURIComponent(lang === 'fr' ? job.slug_en : job.slug_fr)}`, activeNav: 'careers', bodyClass: 'page-job',
        ...meta, noindex: meta.noindex || job.status !== 'published',
        body: sc => P.jobBody(lang, { site: sc, job, jobs: content.listPublic('jobs'), crumbs, formToken: formToken(), forms: content.getSingleton('forms') }),
        jsonLd: [site.breadcrumbLd(crumbs), posting],
      });
    });
  }

  // ---------- Forms (rate limited, honeypot, timing token; work with and without JavaScript) ----------
  const formLimit = rateLimit(auth.limiter, { name: 'forms', limit: 6, windowMs: 10 * 60e3, message: 'Too many submissions. Please wait a few minutes or call us.' });
  const formDaily = rateLimit(auth.limiter, { name: 'forms-day', limit: 30, windowMs: 24 * 3600e3, message: 'Too many submissions today. Please call us.' });
  const wantsJson = req => req.get('x-requested-with') === 'fetch' || (req.get('accept') || '').includes('application/json');
  function formResult(req, res, lang, ok, { status = 200, message, errors } = {}) {
    if (wantsJson(req)) return res.status(status).json(ok ? { ok: true, message } : { ok: false, error: message, errors });
    const fr = lang === 'fr';
    render(req, res, {
      lang, path: `/${lang}/`, title: ok ? (fr ? 'Merci' : 'Thank you') : (fr ? 'Erreur' : 'Error'), description: '', noindex: true,
      body: `${P.pageHero(lang, { title: ok ? (fr ? 'Merci!' : 'Thank you!') : (fr ? 'Votre envoi n\'a pas pu être traité' : 'Your submission could not be processed'), lead: message })}
        <section class="section"><div class="container"><p><a class="btn btn--red" href="/${lang}/">${fr ? "Retour à l'accueil" : 'Back to home'}</a></p></div></section>`,
    }, status);
  }
  function precheck(req, res, lang) {
    if (!auth.sameOrigin(req)) { formResult(req, res, lang, false, { status: 403, message: 'Cross-origin request refused' }); return false; }
    if (req.body?.website) { formResult(req, res, lang, true, { message: lang === 'fr' ? 'Merci, votre demande a été reçue.' : 'Thank you, your request was received.' }); return false; } // honeypot: pretend success
    const tokenProblem = checkFormToken(req.body?.ft);
    if (tokenProblem) {
      const msg = lang === 'fr' ? 'Le formulaire a expiré ou a été envoyé trop vite. Rechargez la page et réessayez.' : 'The form expired or was sent too quickly. Reload the page and try again.';
      formResult(req, res, lang, false, { status: 400, message: msg }); return false;
    }
    return true;
  }
  const privacyVersion = () => content.bySystemKey('legal', 'privacy')?.data.version || '';
  const fieldMsg = (lang, errors) => {
    const fr = lang === 'fr';
    const names = { name: fr ? 'nom' : 'name', email: fr ? 'courriel' : 'email', phone: fr ? 'téléphone' : 'phone', service: 'service', details: fr ? 'détails' : 'details', date: 'date', resume: fr ? 'curriculum vitæ' : 'résumé', license: fr ? 'permis' : 'licence' };
    return `${fr ? 'Vérifiez les champs suivants' : 'Please check these fields'}: ${errors.map(e => names[e] || e).join(', ')}.`;
  };

  r.post('/forms/quote', formLimit, formDaily, express.urlencoded({ extended: false, limit: '40kb' }), express.json({ limit: '40kb' }), (req, res) => {
    const lang = req.body?.lang === 'en' ? 'en' : 'fr';
    if (!precheck(req, res, lang)) return;
    try {
      const out = privacy.createQuote(req.body, { lang, privacyVersion: privacyVersion() });
      audit.log('submissions.received', { entity: 'submission:quote', id: out.id });
      const fr = lang === 'fr';
      formResult(req, res, lang, true, { message: fr ? `Merci! Votre demande a bien été reçue. Notre équipe vous répondra rapidement. Pour une urgence, appelez-nous au ${content.getSingleton('company').phone_display}.` : `Thank you! Your request was received. Our team will get back to you quickly. For urgent needs, call us at ${content.getSingleton('company').phone_display}.` });
    } catch (e) {
      if (e.status === 400 && e.errors) return formResult(req, res, lang, false, { status: 400, message: fieldMsg(lang, e.errors), errors: e.errors });
      throw e;
    }
  });

  const applyUpload = multer({ dest: config.tmpDir, limits: { fileSize: config.uploads.maxResumeMb * 1048576, files: 1, fields: 20, fieldSize: 20000 } });
  r.post('/forms/apply', formLimit, formDaily, (req, res, next) => applyUpload.single('resume')(req, res, err => {
    if (err) {
      const lang = req.body?.lang === 'en' ? 'en' : 'fr';
      return formResult(req, res, lang, false, { status: err.code === 'LIMIT_FILE_SIZE' ? 413 : 400, message: err.code === 'LIMIT_FILE_SIZE' ? (lang === 'fr' ? 'Le fichier est trop volumineux.' : 'The file is too large.') : (lang === 'fr' ? 'Envoi invalide.' : 'Invalid submission.') });
    }
    next();
  }), async (req, res, next) => {
    const lang = req.body?.lang === 'en' ? 'en' : 'fr';
    const cleanup = () => req.file && fs.rm(req.file.path, { force: true }, () => {});
    try {
      if (!precheck(req, res, lang)) return cleanup();
      const forms = content.getSingleton('forms');
      if (!forms.careers_form) { cleanup(); return formResult(req, res, lang, false, { status: 403, message: lang === 'fr' ? 'Les candidatures en ligne ne sont pas acceptées pour le moment.' : 'Online applications are not accepted at the moment.' }); }
      let job = null;
      if (req.body.job_id) {
        job = content.listPublic('jobs').find(j => String(j.id) === String(req.body.job_id) && !j.data.closed);
        if (!job) { cleanup(); return formResult(req, res, lang, false, { status: 400, message: lang === 'fr' ? 'Ce poste n\'est plus offert.' : 'This position is no longer available.' }); }
      }
      const out = await privacy.createApplication({ ...req.body, position: job ? L(job.data.title, 'fr') : '' }, req.file, { lang, privacyVersion: privacyVersion(), jobId: job?.id || null });
      audit.log('submissions.received', { entity: 'submission:career', id: out.id });
      cleanup();
      formResult(req, res, lang, true, { message: lang === 'fr' ? 'Merci! Votre candidature a bien été reçue. Nous communiquerons avec vous si votre profil correspond à nos besoins.' : 'Thank you! Your application was received. We will contact you if your profile matches our needs.' });
    } catch (e) {
      cleanup();
      if (e.status === 400 && e.errors) return formResult(req, res, lang, false, { status: 400, message: fieldMsg(lang, e.errors), errors: e.errors });
      if (e.status && e.status < 500) return formResult(req, res, lang, false, { status: e.status, message: e.message });
      next(e);
    }
  });

  // ---------- Theme stylesheet (only safe, validated values) ----------
  r.get('/theme.css', (req, res) => {
    const th = site.themeCss();
    res.type('text/css').set('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache').send(th ? th.css : '');
  });

  // ---------- SEO files ----------
  r.get('/index.html', (_req, res) => res.redirect(301, '/fr/'));
  r.get('/favicon.ico', (_req, res) => res.redirect(301, site.resolve(content.getSingleton('seo').favicon)?.src || '/favicon.png'));
  r.get('/robots.txt', (_req, res) => {
    res.type('text/plain').set('Cache-Control', 'public, max-age=3600');
    if (!site.indexable()) return res.send('# Indexing is disabled (development, preview or not approved for launch yet).\nUser-agent: *\nDisallow: /\n');
    res.send(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /forms/\nAllow: /\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
  });
  r.get('/sitemap.xml', (_req, res) => {
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600');
    res.send(sitemapXml());
  });

  /** Public URLs only: published, not hidden, not noindex. Each entry lists its French and English versions. */
  function sitemapUrls() {
    const seo = content.getSingleton('seo');
    const out = [];
    const pair = (fr, en, lastmod) => out.push({ fr, en, lastmod });
    pair('/fr/', '/en/');
    pair(ROUTES.services.fr, ROUTES.services.en);
    pair(ROUTES.fleet.fr, ROUTES.fleet.en);
    if (seo.sitemap_events && content.listPublic('nav').some(n => n.data.type === 'events')) {
      pair(eventsBase('fr'), eventsBase('en'));
      const fr = events.listPublished('fr', { limit: 500 });
      for (const e of fr) pair(`${eventsBase('fr')}/${encodeURIComponent(e.slug)}`, e.alternateSlug ? `${eventsBase('en')}/${encodeURIComponent(e.alternateSlug)}` : null, e.publishedAt);
    }
    const careers = content.getSingleton('forms').careers_form || content.listPublic('jobs').length;
    if (careers) pair(ROUTES.careers.fr, ROUTES.careers.en);
    const add = (it, frPath, enPath) => { if (!it.data.noindex) pair(frPath, enPath, it.updated_at); };
    if (seo.sitemap_services) for (const sv of content.listPublic('services')) if (L(sv.data.body, 'fr') || L(sv.data.body, 'en')) add(sv, `/fr/services/${encodeURIComponent(sv.slug_fr)}`, `/en/services/${encodeURIComponent(sv.slug_en)}`);
    if (seo.sitemap_jobs) for (const j of content.listPublic('jobs')) add(j, `${ROUTES.careers.fr}/${encodeURIComponent(j.slug_fr)}`, `${ROUTES.careers.en}/${encodeURIComponent(j.slug_en)}`);
    if (seo.sitemap_pages) for (const p of content.listPublic('pages')) if (p.data.in_sitemap !== false) add(p, `/fr/${encodeURIComponent(p.slug_fr)}`, `/en/${encodeURIComponent(p.slug_en)}`);
    for (const l of content.listPublic('legal')) add(l, `/fr/${encodeURIComponent(l.slug_fr)}`, `/en/${encodeURIComponent(l.slug_en)}`);
    return out;
  }
  function sitemapXml() {
    const u = p => h(config.siteUrl + p);
    const rows = [];
    for (const e of sitemapUrls()) {
      const alts = e.en && e.fr ? `\n    <xhtml:link rel="alternate" hreflang="fr-CA" href="${u(e.fr)}"/>\n    <xhtml:link rel="alternate" hreflang="en-CA" href="${u(e.en)}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${u(e.fr)}"/>` : '';
      const lm = e.lastmod ? `\n    <lastmod>${h(String(e.lastmod).replace(' ', 'T').slice(0, 10))}</lastmod>` : '';
      for (const p of [e.fr, e.en].filter(Boolean)) rows.push(`  <url>\n    <loc>${u(p)}</loc>${lm}${alts}\n  </url>`);
    }
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${rows.join('\n')}\n</urlset>\n`;
  }

  // ---------- Custom pages and legal pages: /fr/<slug>, /en/<slug> ----------
  r.get('/:lang(en|fr)/:slug', (req, res, next) => {
    const lang = req.params.lang;
    const preview = req.query.preview === '1' && can(req.user, 'admin:read');
    const page = content.findBySlug(['legal', 'pages'], lang, req.params.slug, { allowUnpublished: preview });
    if (!page) return next();
    const path = `/${lang}/${encodeURIComponent(lang === 'fr' ? page.slug_fr : page.slug_en)}`;
    const alt = `/${other(lang)}/${encodeURIComponent(lang === 'fr' ? page.slug_en : page.slug_fr)}`;
    const crumbs = [crumbHome(lang), { label: L(page.data.title, lang), href: path }];
    const banner = page.status !== 'published' ? `<div class="preview-banner" role="status">${lang === 'fr' ? 'Aperçu : cette page n\'est pas publique.' : 'Preview: this page is not public.'}</div>` : '';
    if (page.collection === 'legal') {
      const legalUrls = Object.fromEntries(Object.entries(site.legalLinks(lang)).map(([k, v]) => [k, v.href]));
      const tokens = privacy.legalTokens(lang, { company: content.getSingleton('company'), siteUrl: config.siteUrl.replace(/^https?:\/\//, ''), legalUrls });
      const meta = seoOf(page, lang, L(page.data.title, lang), mdText(L(page.data.body, lang)));
      return render(req, res, { lang, path, altPath: alt, bodyClass: 'page-legal', ...meta, noindex: meta.noindex || page.status !== 'published', banner, body: sc => P.legalBody(lang, { site: sc, page, tokens, crumbs }), jsonLd: [site.breadcrumbLd(crumbs)] });
    }
    const meta = seoOf(page, lang, L(page.data.title, lang), L(page.data.intro, lang));
    const extras = { section: key => sectionHtml(key, lang, req) };
    render(req, res, {
      lang, path, altPath: alt, bodyClass: 'page-custom', ...meta, noindex: meta.noindex || page.status !== 'published', banner,
      clientsCss: (page.data.blocks || []).some(b => b.type === 'section' && b.section === 'clients'),
      body: sc => P.customPageBody(lang, { site: sc, page, crumbs, extras }), scripts: ['/js/gallery.js'], jsonLd: [site.breadcrumbLd(crumbs)],
    });
  });

  /** Reusable homepage sections inside custom pages. */
  function sectionHtml(key, lang) {
    const sc = site.context(lang, {});
    sc.home = content.getSingleton('home');
    const home = sc.home;
    const sections = [{ key, visible: true }];
    if (key === 'clients') return clientsSection(lang, clients.getSettings(), clients.listPublic(lang));
    const data = { site: sc, home, sections, services: content.listPublic('services'), stats: [], fleet: content.listPublic('fleet'), faqs: content.listPublic('faqs'),
      events: events.listPublished(lang, { featured: true, limit: home.events_limit || 3 }), formToken: formToken(), delivery: content.getSingleton('forms').quote_delivery, mapsEnabled: privacy.getConsent().integrations.maps.enabled };
    return homeBody(lang, data).replace(/<div class="lightbox"[\s\S]*$/, '');
  }

  r.notFound = (req, res) => {
    const lang = req.path.startsWith('/en') ? 'en' : 'fr';
    const fr = lang === 'fr';
    render(req, res, {
      lang, path: req.path.replace(/[^\w\-/.]/g, ''), title: fr ? 'Page introuvable' : 'Page not found', description: '', noindex: true, bodyClass: 'notfound',
      body: `${P.pageHero(lang, { eyebrow: '404', title: fr ? 'Page introuvable' : 'Page not found', lead: fr ? "La page demandée n'existe pas ou a été déplacée." : 'The page you requested does not exist or has moved.' })}
    <section class="section"><div class="container"><p><a class="btn btn--red" href="/${lang}/">${fr ? "Retour à l'accueil" : 'Back to home'}</a></p></div></section>`,
    }, 404);
  };

  r.sitemapUrls = sitemapUrls;
  return r;
}

module.exports = { publicRoutes };

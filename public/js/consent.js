/* FMJ Transport cookie consent (Québec Law 25 / PIPEDA aware).
   - Nothing optional loads before the visitor chooses: analytics, marketing and embedded maps stay off until allowed.
   - Accept all, Reject all and Customize are equally prominent.
   - The choice is stored in the fmj_consent cookie with the consent version, categories and time.
   - A new consent version (changed in the admin panel) asks again. */
(function () {
  'use strict';
  var cfgEl = document.getElementById('fmj-consent-config');
  if (!cfgEl) return;
  var cfg;
  try { cfg = JSON.parse(cfgEl.textContent); } catch (e) { return; }
  var fr = cfg.lang === 'fr';
  var COOKIE = 'fmj_consent';
  var OPTIONAL = ['functional', 'analytics', 'marketing', 'thirdparty'];
  var T = fr ? {
    acceptAll: 'Tout accepter', rejectAll: 'Tout refuser', customize: 'Personnaliser mes préférences', save: 'Enregistrer mes choix',
    prefsTitle: 'Préférences de témoins', close: 'Fermer', policy: 'Politique relative aux témoins', alwaysOn: 'Toujours actifs',
    notUsed: "Aucun service de cette catégorie n'est utilisé actuellement.", services: 'Services : ', region: 'Consentement aux témoins',
    names: { essential: 'Essentiels', functional: 'Fonctionnels', analytics: 'Statistiques (analyse)', marketing: 'Marketing', thirdparty: 'Contenu de tiers' },
    preview: 'Aperçu administrateur : vos choix ne seront pas enregistrés.'
  } : {
    acceptAll: 'Accept All', rejectAll: 'Reject All', customize: 'Customize Preferences', save: 'Save my choices',
    prefsTitle: 'Cookie Settings', close: 'Close', policy: 'Cookie Policy', alwaysOn: 'Always on',
    notUsed: 'No service in this category is currently used.', services: 'Services: ', region: 'Cookie consent',
    names: { essential: 'Essential', functional: 'Functional', analytics: 'Analytics', marketing: 'Marketing', thirdparty: 'Third-party content' },
    preview: 'Administrator preview: your choices will not be saved.'
  };
  var preview = Boolean(cfg.forceBanner);
  var secure = location.protocol === 'https:' ? '; Secure' : '';

  function readCookie(name) {
    var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }
  function writeCookie(name, value, days) {
    document.cookie = name + '=' + encodeURIComponent(value) + '; Max-Age=' + Math.round(days * 86400) + '; Path=/; SameSite=Lax' + secure;
  }
  function deleteCookie(name) {
    var host = location.hostname;
    var domains = ['', '; Domain=' + host, '; Domain=.' + host.replace(/^www\./, '')];
    domains.forEach(function (d) { document.cookie = name + '=; Max-Age=0; Path=/' + d; });
  }
  function randomId() {
    var a = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  function current() {
    try {
      var c = JSON.parse(readCookie(COOKIE) || 'null');
      if (!c || c.v !== cfg.version || typeof c.c !== 'object') return null;
      return c;
    } catch (e) { return null; }
  }
  var state = current();
  var activeKeys = cfg.categories.filter(function (c) { return c.active && c.key !== 'essential'; }).map(function (c) { return c.key; });

  function allowed(cat) { return cat === 'essential' || Boolean(state && state.c[cat]); }

  // ---------- Loading optional services, only after consent ----------
  var loaded = {};
  function addScript(src) { var s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s); }
  function apply() {
    var I = cfg.integrations || {};
    if (I.ga4 && allowed('analytics') && !loaded.ga4) {
      loaded.ga4 = true;
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', I.ga4, { anonymize_ip: true });
      addScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(I.ga4));
    }
    if (I.gtm && allowed(I.gtm.category) && !loaded.gtm) {
      loaded.gtm = true;
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      addScript('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(I.gtm.id));
    }
    if (I.meta && allowed('marketing') && !loaded.meta) {
      loaded.meta = true;
      var f = window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
      if (!window._fbq) window._fbq = f;
      f.push = f; f.loaded = true; f.version = '2.0'; f.queue = [];
      f('init', I.meta); f('track', 'PageView');
      addScript('https://connect.facebook.net/en_US/fbevents.js');
    }
    if (allowed('thirdparty')) document.querySelectorAll('[data-consent-embed="thirdparty"]').forEach(loadEmbed);
    if (!allowed('functional')) deleteCookie('fmj_lang');
    document.dispatchEvent(new CustomEvent('fmj:consent', { detail: state }));
  }
  function loadEmbed(box) {
    if (box.getAttribute('data-loaded')) return;
    box.setAttribute('data-loaded', '1');
    var f = document.createElement('iframe');
    f.src = box.getAttribute('data-src');
    f.title = box.getAttribute('data-title') || 'Google Maps';
    f.loading = 'lazy';
    f.referrerPolicy = 'no-referrer-when-downgrade';
    f.setAttribute('allowfullscreen', '');
    box.textContent = '';
    box.classList.remove('map--consent');
    box.appendChild(f);
  }
  // Removes cookies set by optional services when consent is withdrawn.
  function clearOptional(prev) {
    if (prev.analytics && !state.c.analytics) document.cookie.split('; ').forEach(function (kv) { var n = kv.split('=')[0]; if (/^_ga|^_gid|^_gat/.test(n)) deleteCookie(n); });
    if (prev.marketing && !state.c.marketing) ['_fbp', '_fbc'].forEach(deleteCookie);
  }

  // ---------- Saving a choice ----------
  function save(choice, action) {
    var prev = state ? state.c : {};
    var c = {};
    OPTIONAL.forEach(function (k) { c[k] = Boolean(choice[k]); });
    if (preview) { closeBanner(); closeDialog(); return; }
    state = { v: cfg.version, id: (state && state.id) || randomId(), c: c, t: new Date().toISOString() };
    writeCookie(COOKIE, JSON.stringify(state), cfg.expiryDays || 180);
    if (cfg.record) {
      try {
        fetch('/api/public/consent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', keepalive: true,
          body: JSON.stringify({ consent_id: state.id, version: cfg.version, action: action, categories: c }) }).catch(function () {});
      } catch (e) { /* recording is best effort */ }
    }
    closeBanner(); closeDialog();
    clearOptional(prev);
    var withdrawn = OPTIONAL.some(function (k) { return prev[k] && !c[k] && (k === 'analytics' || k === 'marketing'); }) && (loaded.ga4 || loaded.gtm || loaded.meta);
    if (withdrawn) { location.reload(); return; } // scripts that already ran cannot be unloaded
    apply();
  }
  function all(v) { var o = {}; OPTIONAL.forEach(function (k) { o[k] = v && activeKeys.indexOf(k) !== -1; }); return o; }

  // ---------- Banner ----------
  var banner = null;
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function buttons(cls, onCustomize) {
    var wrap = el('div', { 'class': cls });
    var a = el('button', { type: 'button', 'class': 'consent__btn', 'data-consent-action': 'accept' }, T.acceptAll);
    var r = el('button', { type: 'button', 'class': 'consent__btn', 'data-consent-action': 'reject' }, T.rejectAll);
    var c = el('button', { type: 'button', 'class': 'consent__btn consent__btn--outline', 'data-consent-action': 'customize' }, onCustomize ? T.customize : T.save);
    a.addEventListener('click', function () { save(all(true), 'accept-all'); });
    r.addEventListener('click', function () { save(all(false), 'reject-all'); });
    wrap.appendChild(a); wrap.appendChild(r); wrap.appendChild(c);
    return { wrap: wrap, custom: c };
  }
  function showBanner() {
    if (banner) return;
    banner = el('section', { 'class': 'consent', role: 'region', 'aria-label': T.region, 'aria-labelledby': 'consentTitle' });
    banner.appendChild(el('h2', { id: 'consentTitle' }, cfg.title));
    var p = el('p', null, cfg.text + ' ');
    if (cfg.policyUrl) { var l = el('a', { href: cfg.policyUrl }, T.policy); p.appendChild(l); }
    banner.appendChild(p);
    var b = buttons('consent__actions', true);
    b.custom.addEventListener('click', function () { openDialog(); });
    banner.appendChild(b.wrap);
    if (preview) document.body.appendChild(el('div', { 'class': 'consent-preview-note', role: 'note' }, T.preview));
    document.body.appendChild(banner);
  }
  function closeBanner() { if (banner) { banner.remove(); banner = null; } }

  // ---------- Preferences dialog ----------
  var dialog = null, lastFocus = null;
  function openDialog() {
    if (dialog) return;
    lastFocus = document.activeElement;
    dialog = el('div', { 'class': 'consent-dialog' });
    var panel = el('div', { 'class': 'consent-dialog__panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'consentPrefsTitle', tabindex: '-1' });
    panel.appendChild(el('h2', { id: 'consentPrefsTitle' }, T.prefsTitle));
    panel.appendChild(el('p', null, cfg.text));
    var inputs = {};
    cfg.categories.forEach(function (cat) {
      var box = el('div', { 'class': 'consent-cat' });
      var head = el('div', { 'class': 'consent-cat__head' });
      var id = 'consent-' + cat.key;
      head.appendChild(el('label', { 'for': id }, T.names[cat.key] || cat.key));
      var input = el('input', { type: 'checkbox', role: 'switch', id: id, 'class': 'consent-switch', 'aria-describedby': id + '-d' });
      if (cat.key === 'essential') { input.checked = true; input.disabled = true; input.setAttribute('aria-label', T.names.essential + ' – ' + T.alwaysOn); }
      else if (!cat.active) { input.checked = false; input.disabled = true; }
      else input.checked = Boolean(state && state.c[cat.key]);
      inputs[cat.key] = input;
      head.appendChild(input);
      box.appendChild(head);
      box.appendChild(el('p', { id: id + '-d' }, cat.description + (cat.key === 'essential' ? ' (' + T.alwaysOn + ')' : '') + (!cat.active && cat.key !== 'essential' ? ' ' + T.notUsed : '')));
      if (cat.services && cat.services.length) box.appendChild(el('p', { 'class': 'consent-cat__services' }, T.services + cat.services.join(', ')));
      panel.appendChild(box);
    });
    var b = buttons('consent-dialog__actions', false);
    b.custom.addEventListener('click', function () {
      var o = {}; OPTIONAL.forEach(function (k) { o[k] = inputs[k] ? inputs[k].checked && !inputs[k].disabled : false; });
      save(o, state ? 'custom' : 'custom');
    });
    panel.appendChild(b.wrap);
    if (cfg.policyUrl) { var pp = el('p', { 'class': 'small' }); pp.appendChild(el('a', { href: cfg.policyUrl }, T.policy)); panel.appendChild(pp); }
    dialog.appendChild(panel);
    dialog.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closeDialog(); }
      if (e.key === 'Tab') { // keep focus inside the dialog
        var f = panel.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href]');
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDialog(); });
    document.body.appendChild(dialog);
    document.body.style.overflow = 'hidden';
    var firstInput = panel.querySelector('input:not([disabled])') || panel.querySelector('button');
    (firstInput || panel).focus();
  }
  function closeDialog() {
    if (!dialog) return;
    dialog.remove(); dialog = null;
    document.body.style.overflow = '';
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
    else if (banner) { var b = banner.querySelector('button'); if (b) b.focus(); }
  }

  // ---------- Page hooks ----------
  document.addEventListener('click', function (e) {
    var open = e.target.closest('[data-consent-open]');
    if (open) { e.preventDefault(); openDialog(); return; }
    var load = e.target.closest('[data-consent-load]');
    if (load) { // one-time: shows this map without storing a choice
      var box = load.closest('[data-consent-embed]');
      if (box) loadEmbed(box);
      return;
    }
    var sw = e.target.closest('.lang-switch');
    if (sw && allowed('functional')) writeCookie('fmj_lang', sw.getAttribute('data-lang') || '', 365);
  });

  window.FMJConsent = { open: openDialog, get: function () { return state; }, allowed: allowed };

  function start() {
    if (preview || (!state && cfg.showBanner)) showBanner();
    apply();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

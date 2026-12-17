/* FMJ Transport administration panel. Talks only to /api/admin (session cookie + CSRF header). */
(() => {
  'use strict';
  const app = document.getElementById('app');
  const S = { user: null, csrf: '', perms: [], system: null };
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const can = p => S.perms.includes(p);
  const fmtBytes = b => (b == null ? '—' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
  const fmtDate = s => (s ? new Date(s.replace(' ', 'T') + (s.includes('Z') || s.includes('+') ? '' : 'Z')).toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' }) : '—');

  // ---------- API ----------
  class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }
  const PUBLIC_AUTH = ['/auth/login', '/auth/mfa', '/auth/forgot', '/auth/reset', '/auth/password-check'];
  async function api(method, url, body, { retried = false } = {}) {
    const opts = { method, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (method !== 'GET') opts.headers['X-CSRF-Token'] = S.csrf;
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    const res = await fetch(`/api/admin${url}`, opts);
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !PUBLIC_AUTH.some(p => url.startsWith(p))) { S.user = null; renderLogin('Your session ended. Please sign in again.'); throw new ApiError('Your session expired. Please sign in again.', 401, data); }
    // Sensitive actions need a recent password confirmation: ask, then retry once.
    if (res.status === 403 && data.reauth && !retried) {
      if (await reauthPrompt()) return api(method, url, body, { retried: true });
      throw new ApiError('Cancelled: password confirmation is required for this action.', 403, data);
    }
    if (res.status === 403 && data.gate) { S.gate = data.gate; renderGate(); throw new ApiError(data.error, 403, data); }
    if (!res.ok) throw new ApiError(data.errors ? `${data.error}: ${data.errors.join('; ')}` : data.error || `Request failed (${res.status})`, res.status, data);
    return data;
  }

  function reauthPrompt() {
    return new Promise(resolve => {
      const m = modal(`<h2>Confirm it is you</h2><p class="muted">For your security, enter your password again to continue.</p>
        <form data-f><label class="f">Password<input type="password" name="password" required autocomplete="current-password"></label>
        ${S.user?.totp ? '<label class="f">Authenticator code<input type="text" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8"></label>' : ''}
        <div class="errors" data-err hidden></div>
        <div class="modal__foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn--red" type="submit">Confirm</button></div></form>`);
      let done = false;
      m.el.addEventListener('click', e => { if (!done && (e.target === m.el || e.target.closest('[data-close]'))) { done = true; resolve(false); } });
      $('[data-f]', m.el).addEventListener('submit', async e => {
        e.preventDefault();
        try {
          await api('POST', '/auth/reauth', Object.fromEntries(new FormData(e.target)), { retried: true });
          done = true; m.close(); resolve(true);
        } catch (err) { const box = $('[data-err]', m.el); box.hidden = false; box.textContent = err.message; }
      });
    });
  }

  /** Upload one file with progress (XHR), returns the server result for that file. */
  function uploadOne(file, { folder = 'media', accept, onProgress }) {
    return new Promise(resolve => {
      const fd = new FormData();
      fd.append('folder', folder);
      if (accept) fd.append('accept', accept);
      fd.append('files', file, file.name);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/media/upload');
      xhr.setRequestHeader('X-CSRF-Token', S.csrf);
      xhr.upload.onprogress = e => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* ignore */ }
        const r = data.results?.[0];
        if (r) resolve(r);
        else resolve({ ok: false, error: data.error || `Upload failed (${xhr.status})` });
      };
      xhr.onerror = () => resolve({ ok: false, error: 'Network error during upload' });
      xhr.send(fd);
    });
  }

  async function uploadMany(files, { folder, accept, progressEl }) {
    const out = [];
    const limits = S.system?.limits || {};
    for (const file of files) {
      const row = document.createElement('div');
      row.className = 'progress__row';
      row.innerHTML = `<span>${esc(file.name)}</span><span class="progress__bar"><i></i></span><span class="pct">0%</span>`;
      progressEl?.appendChild(row);
      const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'document';
      const max = { image: limits.maxImageMb, video: limits.maxVideoMb, document: limits.maxDocumentMb }[kind];
      if (max && file.size > max * 1048576) {
        row.classList.add('err'); $('.pct', row).textContent = 'Too big';
        out.push({ ok: false, filename: file.name, error: `${file.name}: larger than ${max} MB` });
        continue;
      }
      const r = await uploadOne(file, { folder, accept, onProgress: p => { $('i', row).style.width = `${Math.round(p * 100)}%`; $('.pct', row).textContent = `${Math.round(p * 100)}%`; } });
      row.classList.add(r.ok ? 'ok' : 'err');
      $('i', row).style.width = '100%';
      $('.pct', row).textContent = r.ok ? (r.duplicate ? 'Exists' : 'Done') : 'Failed';
      if (!r.ok) row.title = r.error;
      out.push(r);
    }
    const bad = out.filter(r => !r.ok);
    const dups = out.filter(r => r.ok && r.duplicate);
    if (bad.length) toast(bad.map(b => b.error).join(' · '), true);
    if (dups.length) toast(`${dups.length} file(s) were already in the media library, so the existing copy is used.`);
    setTimeout(() => { if (progressEl) progressEl.innerHTML = ''; }, 4000);
    return out.filter(r => r.ok).map(r => r.media);
  }

  // ---------- UI helpers ----------
  function toast(msg, err = false) {
    const t = document.createElement('div');
    t.className = `toast${err ? ' err' : ''}`;
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), err ? 7000 : 3500);
  }
  function showError(e) { toast(e.message || String(e), true); }

  function modal(html, { wide = false } = {}) {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `<div class="modal__box${wide ? ' wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(m);
    const close = () => { m.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) close(); });
    setTimeout(() => ($('input, textarea, select, button.btn--red', m) || $('button', m))?.focus(), 30);
    return { el: m, close };
  }

  /** Confirmation dialog. requireText makes the user type a word (e.g. DELETE). Resolves to null or { checks }. */
  function confirmBox({ title, text, confirmLabel = 'Confirm', danger = false, requireText, checks = [] }) {
    return new Promise(resolve => {
      const m = modal(`<h2>${esc(title)}</h2><div>${text}</div>
        ${checks.map((c, i) => `<label class="check"><input type="checkbox" data-check="${i}"${c.checked ? ' checked' : ''}> <span>${c.label}</span></label>`).join('')}
        ${requireText ? `<label class="f">Type <code>${esc(requireText)}</code> to confirm<input type="text" data-req autocomplete="off"></label>` : ''}
        <div class="modal__foot"><button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn--danger' : 'btn--red'}" data-ok${requireText ? ' disabled' : ''}>${esc(confirmLabel)}</button></div>`);
      const ok = $('[data-ok]', m.el);
      $('[data-req]', m.el)?.addEventListener('input', e => { ok.disabled = e.target.value.trim() !== requireText; });
      ok.addEventListener('click', () => {
        const res = { checks: $$('[data-check]', m.el).map(c => c.checked) };
        m.close(); resolve(res);
      });
      m.el.addEventListener('click', e => { if (e.target === m.el || e.target.closest('[data-close]')) resolve(null); });
    });
  }

  // ---------- Auth ----------
  const pwHint = 'At least 12 characters. A passphrase of several unrelated words works well. Common or placeholder passwords are refused.';
  function authCard(inner) {
    app.className = '';
    app.innerHTML = `<main class="login">${inner}</main>`;
    setTimeout(() => $('.login input:not([type=hidden])')?.focus(), 20);
  }
  function renderLogin(msg = '') {
    if (location.hash.startsWith('#/reset/')) return renderReset(location.hash.slice(8));
    authCard(`<form id="loginForm">
      <img src="/assets/img/logo.png" alt="FMJ Transport">
      <h1>Administration</h1>
      ${msg ? `<div class="errors" role="alert">${esc(msg)}</div>` : ''}
      <label class="f">Email<input type="email" name="email" required autocomplete="username"></label>
      <label class="f">Password<input type="password" name="password" required autocomplete="current-password"></label>
      <button class="btn btn--red" type="submit" style="width:100%;justify-content:center">Sign in</button>
      <p class="small" style="text-align:center;margin-top:1rem"><a href="#" id="forgot">Forgot your password?</a></p>
    </form>`);
    $('#forgot').addEventListener('click', e => { e.preventDefault(); renderForgot(); });
    $('#loginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const btn = $('button[type=submit]', e.target); btn.disabled = true;
      try {
        const r = await api('POST', '/auth/login', fd);
        if (r.mfaRequired) return renderMfa(r.mfaToken);
        S.csrf = r.csrfToken;
        await boot();
      } catch (err) { renderLogin(err.message); }
    });
  }
  function renderMfa(token, msg = '') {
    let useRecovery = false;
    const draw = () => authCard(`<form id="mfaForm">
      <img src="/assets/img/logo.png" alt="FMJ Transport">
      <h1>Two-step verification</h1>
      ${msg ? `<div class="errors" role="alert">${esc(msg)}</div>` : ''}
      ${useRecovery
        ? '<label class="f">Recovery code<input type="text" name="recoveryCode" required autocomplete="off" spellcheck="false"></label>'
        : '<label class="f">6-digit code from your authenticator app<input type="text" name="code" required inputmode="numeric" pattern="[0-9 ]{6,8}" autocomplete="one-time-code" maxlength="8"></label>'}
      <button class="btn btn--red" type="submit" style="width:100%;justify-content:center">Verify</button>
      <p class="small" style="text-align:center;margin-top:1rem"><a href="#" id="toggleRec">${useRecovery ? 'Use the authenticator app instead' : 'Use a recovery code instead'}</a> · <a href="#" id="back">Back</a></p>
    </form>`);
    const bind = () => {
      $('#toggleRec').addEventListener('click', e => { e.preventDefault(); useRecovery = !useRecovery; msg = ''; draw(); bind(); });
      $('#back').addEventListener('click', e => { e.preventDefault(); renderLogin(); });
      $('#mfaForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          const r = await api('POST', '/auth/mfa', { mfaToken: token, ...Object.fromEntries(new FormData(e.target)) });
          S.csrf = r.csrfToken;
          await boot();
        } catch (err) {
          if (err.status === 401 && /expired|Invalid sign-in/.test(err.message)) return renderLogin(err.message);
          msg = err.message; draw(); bind();
        }
      });
    };
    draw(); bind();
  }
  function renderForgot(msg = '') {
    authCard(`<form id="forgotForm">
      <img src="/assets/img/logo.png" alt="FMJ Transport">
      <h1>Reset your password</h1>
      ${msg ? `<div class="notice" role="status">${esc(msg)}</div>` : '<p class="muted small">Enter the email address of your administrator account. If email sending is configured on this server, you will receive a link valid for 60 minutes. Otherwise, ask another administrator to create a reset link for you, or run <code>npm run reset-password</code> on the server.</p>'}
      <label class="f">Email<input type="email" name="email" required autocomplete="username"></label>
      <button class="btn btn--red" type="submit" style="width:100%;justify-content:center">Send the reset link</button>
      <p class="small" style="text-align:center;margin-top:1rem"><a href="#" id="back">Back to sign in</a></p>
    </form>`);
    $('#back').addEventListener('click', e => { e.preventDefault(); renderLogin(); });
    $('#forgotForm').addEventListener('submit', async e => {
      e.preventDefault();
      try { await api('POST', '/auth/forgot', Object.fromEntries(new FormData(e.target))); renderForgot('If an active account uses this address and email sending is configured, a reset link is on its way. Check your inbox and spam folder.'); }
      catch (err) { renderForgot(err.message); }
    });
  }
  function passwordFields(email = '') {
    return `<label class="f">New password<input type="password" name="password" required minlength="12" autocomplete="new-password" data-pw data-email="${esc(email)}"><span class="hint">${pwHint}</span></label>
      <ul class="pwcheck small" data-pwout aria-live="polite"></ul>
      <label class="f">Confirm the new password<input type="password" name="confirm" required minlength="12" autocomplete="new-password"></label>`;
  }
  function bindPasswordCheck(root) {
    const input = $('[data-pw]', root);
    const out = $('[data-pwout]', root);
    if (!input || !out) return;
    let t = null;
    input.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        if (!input.value) { out.innerHTML = ''; return; }
        try {
          const r = await api('POST', '/auth/password-check', { password: input.value, email: input.dataset.email });
          out.innerHTML = r.problems.length ? r.problems.map(p => `<li class="bad">${esc(p)}</li>`).join('') : '<li class="good">This password meets the policy.</li>';
        } catch { /* ignore */ }
      }, 300);
    });
  }
  async function renderReset(token, msg = '') {
    let info = { valid: false };
    try { info = await api('GET', `/auth/reset/${encodeURIComponent(token)}`); } catch { /* invalid */ }
    if (!info.valid) {
      authCard(`<div><img src="/assets/img/logo.png" alt="FMJ Transport"><h1>Link expired</h1><p>This password link is invalid, was already used, or has expired. Ask an administrator for a new one.</p><p><a class="btn" href="#/">Back to sign in</a></p></div>`);
      return;
    }
    authCard(`<form id="resetForm">
      <img src="/assets/img/logo.png" alt="FMJ Transport">
      <h1>${info.purpose === 'setup' ? 'Choose your password' : 'Choose a new password'}</h1>
      <p class="muted small">Account: <strong>${esc(info.email)}</strong></p>
      ${msg ? `<div class="errors" role="alert">${esc(msg)}</div>` : ''}
      ${passwordFields(info.email)}
      <button class="btn btn--red" type="submit" style="width:100%;justify-content:center">Save the password</button>
    </form>`);
    bindPasswordCheck(app);
    $('#resetForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      if (f.password.value !== f.confirm.value) return renderReset(token, 'The two passwords do not match.');
      try {
        await api('POST', '/auth/reset', { token, password: f.password.value });
        history.replaceState(null, '', '/admin/#/');
        renderLogin();
        toast('Password saved. You can now sign in.');
      } catch (err) { renderReset(token, err.message); }
    });
  }

  /** Access gates: a password change (placeholder or reset-required password) or 2FA enrolment must happen first. */
  async function renderGate(msg = '') {
    if (S.gate === 'password') {
      authCard(`<form id="gateForm">
        <img src="/assets/img/logo.png" alt="FMJ Transport">
        <h1>Change your password</h1>
        <p class="muted small">Your password must be changed before you can continue (it is temporary, a known placeholder, or an administrator asked for a reset).</p>
        ${msg ? `<div class="errors" role="alert">${esc(msg)}</div>` : ''}
        <label class="f">Current password<input type="password" name="current" required autocomplete="current-password"></label>
        ${passwordFields(S.user.email)}
        <button class="btn btn--red" type="submit" style="width:100%;justify-content:center">Change the password</button>
        <p class="small" style="text-align:center;margin-top:1rem"><a href="#" id="out">Sign out</a></p>
      </form>`);
      bindPasswordCheck(app);
      $('#out').addEventListener('click', async e => { e.preventDefault(); await api('POST', '/auth/logout').catch(() => {}); S.user = null; S.gate = null; renderLogin(); });
      $('#gateForm').addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.target;
        if (f.password.value !== f.confirm.value) return renderGate('The two passwords do not match.');
        try {
          const r = await api('PUT', '/account/password', { current: f.current.value, next: f.password.value });
          S.csrf = r.csrfToken; S.gate = null;
          toast('Password changed.');
          await boot();
        } catch (err) { if (err.status !== 403 || !err.data?.gate) renderGate(err.message); }
      });
      return;
    }
    if (S.gate === '2fa') {
      let setup;
      try { setup = await api('POST', '/account/2fa/setup'); } catch (err) { return renderLogin(err.message); }
      authCard(`<form id="gateForm" style="max-width:460px">
        <h1>Set up two-step verification</h1>
        <p class="muted small">Administrator accounts on this website must use an authenticator app (for example Google Authenticator, Microsoft Authenticator or 1Password). Scan this code, then enter the 6-digit code it shows.</p>
        ${msg ? `<div class="errors" role="alert">${esc(msg)}</div>` : ''}
        <div class="qr">${setup.qrSvg}</div>
        <p class="small">Can't scan? Enter this key manually: <code class="secret">${esc(setup.secret)}</code></p>
        <label class="f">6-digit code<input type="text" name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="8"></label>
        <button class="btn btn--red" type="submit" style="width:100%;justify-content:center">Turn on two-step verification</button>
      </form>`);
      $('#gateForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          const r = await api('POST', '/account/2fa/enable', { code: e.target.code.value });
          S.gate = null;
          await showRecoveryCodes(r.recoveryCodes);
          await boot();
        } catch (err) { if (err.status !== 403 || !err.data?.gate) renderGate(err.message); }
      });
    }
  }
  function showRecoveryCodes(codes) {
    return new Promise(resolve => {
      const text = codes.join('\n');
      const m = modal(`<h2>Save your recovery codes</h2>
        <p>Each code works once if you lose access to your authenticator app. Store them somewhere safe (a password manager or a printed copy in a secure place). They will not be shown again.</p>
        <pre class="codes">${esc(text)}</pre>
        <div class="actions"><button class="btn" data-copy type="button">Copy</button><a class="btn" download="fmj-admin-recovery-codes.txt" href="data:text/plain;charset=utf-8,${encodeURIComponent(text)}">Download</a></div>
        <label class="check"><input type="checkbox" data-ok-check> <span>I saved these codes</span></label>
        <div class="modal__foot"><button class="btn btn--red" data-done disabled>Done</button></div>`);
      $('[data-copy]', m.el).addEventListener('click', () => navigator.clipboard?.writeText(text).then(() => toast('Copied')));
      $('[data-ok-check]', m.el).addEventListener('change', e => { $('[data-done]', m.el).disabled = !e.target.checked; });
      $('[data-done]', m.el).addEventListener('click', () => { m.close(); resolve(); });
    });
  }

  async function boot() {
    try {
      if (location.hash.startsWith('#/reset/')) return renderReset(location.hash.slice(8));
      const me = await fetch('/api/admin/auth/me', { credentials: 'same-origin' });
      const d = me.ok ? await me.json() : {};
      if (!d.user) return renderLogin();
      Object.assign(S, { user: d.user, csrf: d.csrfToken, perms: d.permissions || [], gate: d.gate || null });
      if (S.gate) return renderGate();
      S.system = await api('GET', '/system');
      route();
    } catch (e) { if (e.status !== 403) renderLogin(e.message); }
  }

  // ---------- Shell + routing ----------
  const NAV = [
    { href: '#/dashboard', label: 'Dashboard' },
    { group: 'Website Content' },
    { href: '#/content/home', label: 'Homepage' },
    { href: '#/content/services', label: 'Services' },
    { href: '#/content/fleet', label: 'Fleet' },
    { href: '#/content/stats', label: 'Statistics', sub: true },
    { href: '#/content/faqs', label: 'FAQs' },
    { href: '#/content/pages', label: 'Pages' },
    { href: '#/events', label: 'Company Events' },
    { href: '#/events/categories', label: 'Event categories', sub: true },
    { href: '#/clients', label: 'Clients' },
    { href: '#/ui-text', label: 'Website text & labels' },
    { href: '#/content/jobs', label: 'Careers' },
    { href: '#/media', label: 'Media Library' },
    { group: 'Requests' },
    { href: '#/requests', label: 'Quotes & applications', perm: 'submissions:read' },
    { group: 'Website Settings' },
    { href: '#/content/company', label: 'Company information' },
    { href: '#/content/nav', label: 'Navigation menu' },
    { href: '#/content/footer', label: 'Footer' },
    { href: '#/settings/navigation', label: 'Events link & section', sub: true },
    { href: '#/settings/footer', label: 'Developer credit', sub: true },
    { href: '#/content/forms', label: 'Forms' },
    { href: '#/content/theme', label: 'Theme & colours' },
    { href: '#/settings/seasonal', label: 'Seasonal Themes' },
    { href: '#/seo', label: 'SEO & Search Visibility' },
    { href: '#/privacy', label: 'Privacy & Cookies', perm: 'privacy:manage' },
    { href: '#/content/legal', label: 'Legal pages' },
    { group: 'Administration' },
    { href: '#/users', label: 'Users & roles', perm: 'users:manage' },
    { href: '#/security', label: 'Security', perm: 'security:manage' },
    { href: '#/backups', label: 'Backups', perm: 'backups:manage' },
    { href: '#/audit', label: 'Activity log', perm: 'audit:read' },
    { href: '#/readiness', label: 'Production readiness', perm: 'system:read' },
    { href: '#/trash', label: 'Trash' },
    { href: '#/account', label: 'My account' },
  ];
  function shell(content) {
    const h = location.hash || '#/dashboard';
    const active = NAV.filter(n => n.href && (h === n.href || h.startsWith(`${n.href}/`))).sort((a, b) => b.href.length - a.href.length)[0];
    app.className = '';
    app.innerHTML = `<div class="shell">
      <aside class="side">
        <div class="side__brand"><img src="/assets/img/logo.png" alt="FMJ Transport"><span>Admin</span></div>
        <form class="side__search" id="gsearch" role="search"><label class="visually-hidden" for="gq">Search the admin</label><input id="gq" type="search" placeholder="Search content, events, media…" value="${esc(S.lastSearch || '')}"></form>
        <nav aria-label="Administration">
        ${NAV.filter(n => !n.perm || can(n.perm)).map(n => (n.group ? `<div class="side__group">${esc(n.group)}</div>` : `<a href="${n.href}" class="${n.sub ? 'sub ' : ''}${n === active ? 'is-active' : ''}"${n === active ? ' aria-current="page"' : ''}>${esc(n.label)}</a>`)).join('')}
        <a href="/" target="_blank" rel="noopener">View website ↗</a>
        </nav>
        <div class="side__foot"><div><a href="#/account">${esc(S.user.name || S.user.email)}</a> · <span class="muted">${esc(S.user.role)}</span></div><button class="btn btn--sm" id="logout">Sign out</button></div>
      </aside>
      <main class="main" id="main" tabindex="-1">${content}</main>
    </div>`;
    $('#logout').addEventListener('click', async () => { await api('POST', '/auth/logout').catch(() => {}); S.user = null; renderLogin(); });
    $('#gsearch').addEventListener('submit', e => { e.preventDefault(); S.lastSearch = $('#gq').value.trim(); location.hash = `#/search?q=${encodeURIComponent(S.lastSearch)}`; });
    return $('#main');
  }

  let leaveGuard = null;
  window.addEventListener('hashchange', () => {
    if (leaveGuard && !leaveGuard()) return;
    leaveGuard = null;
    route();
  });
  window.addEventListener('beforeunload', e => { if (leaveGuard && leaveGuard(true)) { e.preventDefault(); e.returnValue = ''; } });

  const EXT_ROUTES = [];
  async function route() {
    if (location.hash.startsWith('#/reset/')) return renderReset(location.hash.slice(8));
    if (!S.user) return renderLogin();
    if (S.gate) return renderGate();
    const h = (location.hash || '#/dashboard').slice(1).split('?')[0];
    const parts = h.split('/').filter(Boolean);
    try {
      for (const r of EXT_ROUTES) if (r.match(parts)) return await r.view(parts);
      if (parts[0] === 'events' && parts[1] === 'categories') return await viewCategories();
      if (parts[0] === 'events' && parts[1]) return await viewEventEditor(parts[1]);
      if (parts[0] === 'events') return await viewEvents();
      if (parts[0] === 'media') return await viewMedia();
      if (parts[0] === 'clients') return await viewClients();
      if (parts[0] === 'settings' && parts[1] === 'footer') return await viewFooter();
      if (parts[0] === 'settings' && parts[1] === 'seasonal') return await viewSeasonal();
      if (parts[0] === 'settings' && parts[1] === 'navigation') return await viewNavigation();
      return await viewDashboard();
    } catch (e) { if (e.status !== 401) { shell(`<div class="errors">${esc(e.message)}</div>`); } }
  }

  // ---------- Dashboard ----------
  async function viewDashboard() {
    const [ev, xmas, md] = await Promise.all([api('GET', '/events'), api('GET', '/settings/seasonal/christmas'), api('GET', '/media?limit=1')]);
    const by = s => ev.items.filter(e => e.status === s).length;
    shell(`<div class="topline"><h1>Dashboard</h1></div>
      <div class="stats">
        <div class="stat"><strong>${by('published')}</strong><span>Published events</span></div>
        <div class="stat"><strong>${by('draft')}</strong><span>Draft events</span></div>
        <div class="stat"><strong>${md.total}</strong><span>Media files</span></div>
        <div class="stat"><strong>${xmas.status.active ? 'On' : 'Off'}</strong><span>Christmas Mode now</span></div>
      </div>
      <div class="grid2">
        <div class="card"><div class="card__head"><h2>Christmas Mode</h2><a class="btn btn--sm" href="#/settings/seasonal">Manage</a></div>
          <div class="status ${xmas.status.active ? 'on' : ''}"><span class="status__dot"></span>${xmas.status.active ? 'Showing on the website now' : 'Not showing right now'}</div>
          <p class="muted small">Mode: ${xmas.settings.enabled ? esc(xmas.settings.activationMode) : 'disabled'} · Toronto time ${esc(xmas.status.torontoNow.replace('T', ' '))}</p></div>
        <div class="card"><div class="card__head"><h2>Media storage</h2><a class="btn btn--sm" href="#/media">Open library</a></div>
          <p>All photos, logos, videos and documents are stored on this server and recorded in the database.</p>
          <p class="muted small">${S.system.media.total} file(s)${S.system.media.missing.length ? ` · <strong style="color:var(--red)">${S.system.media.missing.length} missing on disk</strong>` : ' · all present on disk'}</p></div>
      </div>
      <div class="card"><div class="card__head"><h2>Events needing attention</h2><a class="btn btn--sm btn--red" href="#/events/new">New event</a></div>
        ${ev.items.filter(e => e.status === 'draft').map(e => `<p><a href="#/events/${e.id}"><strong>${esc(e.title_en)}</strong></a> <span class="pill pill--draft">draft</span> ${e.photo_permission_confirmed ? '' : '<span class="muted small">· photo permission not confirmed</span>'}</p>`).join('') || '<p class="muted">Nothing waiting.</p>'}
      </div>`);
  }

  // ---------- Events list ----------
  async function viewEvents() {
    const filter = new URLSearchParams(location.hash.split('?')[1] || '').get('status') || '';
    const { items } = await api('GET', `/events${filter ? `?status=${filter}` : ''}`);
    const main = shell(`<div class="topline"><div><div class="crumbs">Content</div><h1>Company Events</h1></div>
        <div class="actions"><a class="btn" href="#/events/categories">Categories</a>${can('events:write') ? '<a class="btn btn--red" href="#/events/new">+ New event</a>' : ''}</div></div>
      <div class="card">
        <div class="tabs">${['', 'draft', 'published', 'archived'].map(s => `<button data-f="${s}" class="${s === filter ? 'is-on' : ''}">${s ? s[0].toUpperCase() + s.slice(1) : 'All'}</button>`).join('')}</div>
        ${items.length ? `<table class="list"><thead><tr><th></th><th>Event</th><th class="hide-sm">Category</th><th class="hide-sm">Date</th><th>Status</th><th class="hide-sm">Photos</th><th></th></tr></thead><tbody>
          ${items.map(e => `<tr>
            <td>${e.cover ? `<img class="thumb" src="${esc(e.cover.thumb || e.cover.url)}" alt="">` : '<div class="thumb"></div>'}</td>
            <td><a href="#/events/${e.id}"><strong>${esc(e.title_en)}</strong></a><div class="muted small">${esc(e.title_fr)}</div></td>
            <td class="hide-sm">${esc(e.category?.name_en || '—')}</td>
            <td class="hide-sm">${esc(e.event_date || e.event_year || '—')}</td>
            <td><span class="pill pill--${e.status}">${e.status}</span> ${e.featured ? '<span class="pill pill--feat">featured</span>' : ''}</td>
            <td class="hide-sm">${e.image_count}</td>
            <td><a class="btn btn--sm" href="#/events/${e.id}">Edit</a></td></tr>`).join('')}
        </tbody></table>` : '<p class="muted">No events here yet.</p>'}
      </div>`);
    $$('.tabs button', main).forEach(b => b.addEventListener('click', () => { location.hash = `#/events${b.dataset.f ? `?status=${b.dataset.f}` : ''}`; }));
  }

  // ---------- Categories ----------
  async function viewCategories() {
    const { items } = await api('GET', '/event-categories');
    const ro = !can('events:write');
    const main = shell(`<div class="topline"><div><div class="crumbs"><a href="#/events">Company Events</a></div><h1>Event categories</h1></div></div>
      <div class="card"><table class="list"><thead><tr><th>English</th><th>French</th><th class="hide-sm">Slug</th><th class="hide-sm">Order</th><th></th></tr></thead><tbody>
        ${items.map(c => `<tr data-id="${c.id}"><td><input type="text" data-k="name_en" value="${esc(c.name_en)}"${ro ? ' disabled' : ''}></td><td><input type="text" data-k="name_fr" value="${esc(c.name_fr)}"${ro ? ' disabled' : ''}></td>
          <td class="hide-sm muted small">${esc(c.slug)}</td><td class="hide-sm"><input type="number" data-k="sort_order" value="${c.sort_order}" style="width:80px"${ro ? ' disabled' : ''}></td>
          <td>${ro ? '' : '<div class="actions"><button class="btn btn--sm" data-save>Save</button><button class="btn btn--sm btn--danger" data-del>Delete</button></div>'}</td></tr>`).join('')}
      </tbody></table></div>
      ${ro ? '' : `<div class="card"><h2>Add a category</h2><form id="newCat" class="grid3">
        <label class="f">English name<input type="text" name="name_en" required maxlength="80"></label>
        <label class="f">French name<input type="text" name="name_fr" required maxlength="80"></label>
        <div style="align-self:end;margin-bottom:.9rem"><button class="btn btn--red">Add category</button></div></form></div>`}`);
    $$('tr[data-id]', main).forEach(tr => {
      $('[data-save]', tr)?.addEventListener('click', async () => {
        const body = Object.fromEntries($$('[data-k]', tr).map(i => [i.dataset.k, i.value]));
        try { await api('PUT', `/event-categories/${tr.dataset.id}`, body); toast('Category saved'); } catch (e) { showError(e); }
      });
      $('[data-del]', tr)?.addEventListener('click', async () => {
        if (!await confirmBox({ title: 'Delete category?', text: '<p>Events in this category keep their content but will have no category.</p>', confirmLabel: 'Delete', danger: true })) return;
        try { await api('DELETE', `/event-categories/${tr.dataset.id}`); toast('Category deleted'); route(); } catch (e) { showError(e); }
      });
    });
    $('#newCat')?.addEventListener('submit', async e => {
      e.preventDefault();
      try { await api('POST', '/event-categories', Object.fromEntries(new FormData(e.target))); toast('Category added'); route(); } catch (err) { showError(err); }
    });
  }

  // ---------- Event editor ----------
  async function viewEventEditor(id) {
    const isNew = id === 'new';
    const [cats, ev] = await Promise.all([api('GET', '/event-categories'), isNew ? null : api('GET', `/events/${id}`)]);
    const ro = !can('events:write');
    const blankTr = { title: '', slug: '', summary: '', description: '', seo_title: '', seo_description: '' };
    const E = ev ? structuredClone(ev) : { status: 'draft', featured: false, photo_permission_confirmed: false, category_id: cats.items[0]?.id || null, event_year: new Date().getFullYear(), event_date: null, location: null, translations: { en: { ...blankTr }, fr: { ...blankTr } }, images: [], videos: [], documents: [], cover_media_id: null };
    let dirty = false;
    const setDirty = v => { dirty = v; const d = $('#dirty'); if (d) d.textContent = v ? 'Unsaved changes' : ''; };
    leaveGuard = quiet => (dirty ? (quiet ? true : window.confirm('You have unsaved changes. Leave this page?')) : true);

    const trFields = loc => {
      const t = E.translations[loc] || blankTr;
      const L = loc.toUpperCase();
      return `<div data-loc="${loc}" class="${loc === 'en' ? '' : 'hidden'}">
        <label class="f">Title (${L}) *<input type="text" data-tr="title" maxlength="160" value="${esc(t.title)}"${ro ? ' disabled' : ''}></label>
        <label class="f">URL slug (${L})<input type="text" data-tr="slug" value="${esc(t.slug)}" placeholder="generated from the title"${ro ? ' disabled' : ''}><span class="hint">${loc === 'en' ? '/en/events/' : '/fr/evenements/'}<span data-slug-preview>${esc(t.slug)}</span></span></label>
        <label class="f">Short summary (${L}) <span class="counter" data-count="400"></span><textarea data-tr="summary" rows="2" maxlength="400"${ro ? ' disabled' : ''}>${esc(t.summary)}</textarea><span class="hint">Shown on event cards. If empty, the first paragraph is used.</span></label>
        <label class="f">Description (${L})<textarea data-tr="description" rows="12"${ro ? ' disabled' : ''}>${esc(t.description)}</textarea><span class="hint">Leave a blank line between paragraphs.</span></label>
      </div>`;
    };
    const seoFields = loc => {
      const t = E.translations[loc] || blankTr;
      const L = loc.toUpperCase();
      return `<div><h3>${loc === 'en' ? 'English' : 'French'}</h3>
        <label class="f">SEO title (${L}) <span class="counter" data-count="70"></span><input type="text" data-tr-seo="${loc}" data-k="seo_title" maxlength="70" value="${esc(t.seo_title)}"${ro ? ' disabled' : ''}></label>
        <label class="f">SEO description (${L}) <span class="counter" data-count="170"></span><textarea data-tr-seo="${loc}" data-k="seo_description" rows="3" maxlength="170"${ro ? ' disabled' : ''}>${esc(t.seo_description)}</textarea></label></div>`;
    };

    const main = shell(`<div class="topline"><div><div class="crumbs"><a href="#/events">Company Events</a></div>
        <h1>${isNew ? 'New event' : esc(E.translations.en?.title || 'Event')}</h1></div>
        <div class="actions">${isNew ? '' : `<span class="pill pill--${E.status}">${E.status}</span>`}</div></div>
      ${!isNew && !E.photo_permission_confirmed ? '<div class="note">This event stays in draft until you confirm permission to use the photographs (Details section) and publish it.</div>' : ''}
      <div id="formErrors"></div>
      <div class="card"><div class="card__head"><h2>Content</h2></div>
        <div class="tabs" data-tabs="content"><button class="is-on" data-t="en">English</button><button data-t="fr">Français</button></div>
        ${trFields('en')}${trFields('fr')}
      </div>
      <div class="card"><h2>Details</h2>
        <div class="grid2">
          <label class="f">Category<select id="fCat"${ro ? ' disabled' : ''}><option value="">No category</option>${cats.items.map(c => `<option value="${c.id}"${c.id === E.category_id ? ' selected' : ''}>${esc(c.name_en)} / ${esc(c.name_fr)}</option>`).join('')}</select><span class="hint"><a href="#/events/categories">Manage categories</a></span></label>
          <label class="f">Year<input type="number" id="fYear" min="1990" max="2100" value="${esc(E.event_year ?? '')}"${ro ? ' disabled' : ''}></label>
          <label class="f">Event date<input type="date" id="fDate" value="${esc(E.event_date || '')}"${ro ? ' disabled' : ''}><span class="hint">Optional. Leave empty until the exact date is confirmed.</span></label>
          <label class="f">Location<input type="text" id="fLoc" maxlength="200" value="${esc(E.location || '')}"${ro ? ' disabled' : ''}><span class="hint">Optional. Leave empty until confirmed.</span></label>
        </div>
        <label class="check"><input type="checkbox" id="fFeat"${E.featured ? ' checked' : ''}${ro ? ' disabled' : ''}> <span>Feature on the homepage (Latest Company Events), once published</span></label>
        <label class="check"><input type="checkbox" id="fPerm"${E.photo_permission_confirmed ? ' checked' : ''}${ro ? ' disabled' : ''}> <span>I confirm FMJ Transport has permission to publish these photographs and videos of the people shown. <span class="hint">Required before publishing. Do not name people in captions or alt text unless they agreed.</span></span></label>
      </div>
      <div class="card" id="cardImages"><div class="card__head"><h2>Photos</h2>
        ${ro ? '' : `<div class="actions"><label class="btn btn--sm btn--red">Upload photos<input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple hidden data-upload="image"></label>
          <button class="btn btn--sm" data-library="image">Select from library</button></div>`}</div>
        <p class="muted small">Drag to reorder (or use ← →). ★ sets the cover photo. Full-screen view shows the original file.</p>
        ${ro ? '' : '<div class="drop" data-drop="image">Drop photos here</div>'}
        <div class="progress" data-progress="image"></div>
        <div class="mgrid" data-grid="image"></div>
      </div>
      <div class="card"><div class="card__head"><h2>Videos</h2>
        ${ro ? '' : `<div class="actions"><label class="btn btn--sm">Upload video<input type="file" accept="video/mp4,video/webm,video/quicktime" multiple hidden data-upload="video"></label>
          <button class="btn btn--sm" data-library="video">Select from library</button></div>`}</div>
        <div class="progress" data-progress="video"></div><div class="mgrid" data-grid="video"></div></div>
      <div class="card"><div class="card__head"><h2>Documents</h2>
        ${ro ? '' : `<div class="actions"><label class="btn btn--sm">Attach PDF / Word<input type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple hidden data-upload="document"></label>
          <button class="btn btn--sm" data-library="document">Select from library</button></div>`}</div>
        <p class="muted small">Only attach approved documents meant for the public. Quotations, applications and resumes must never be uploaded here.</p>
        <div class="progress" data-progress="document"></div><div class="mgrid" data-grid="document"></div></div>
      <div class="card"><h2>SEO</h2><div class="grid2">${seoFields('en')}${seoFields('fr')}</div></div>
      ${ro ? '<p class="muted">You have read-only access.</p>' : `<div class="sticky-save">
        <button class="btn btn--dark" id="btnSave">${isNew ? 'Create draft' : 'Save'}</button>
        ${isNew ? '' : `<button class="btn" id="btnPreviewEn">Preview EN</button><button class="btn" id="btnPreviewFr">Preview FR</button>
        ${E.status === 'published' ? '<button class="btn" id="btnUnpublish">Unpublish</button>' : '<button class="btn btn--red" id="btnPublish">Publish</button>'}
        ${E.status === 'archived' ? '' : '<button class="btn" id="btnArchive">Archive</button>'}
        <button class="btn btn--danger" id="btnDelete">Delete</button>`}
        <span class="dirty" id="dirty"></span></div>`}`);

    // Tabs
    $$('[data-tabs="content"] button', main).forEach(b => b.addEventListener('click', () => {
      $$('[data-tabs="content"] button', main).forEach(x => x.classList.toggle('is-on', x === b));
      $$('[data-loc]', main).forEach(d => d.classList.toggle('hidden', d.dataset.loc !== b.dataset.t));
    }));
    // Counters
    const counters = () => $$('[data-count]', main).forEach(c => {
      const input = c.parentElement.querySelector('input, textarea');
      const n = input.value.length, max = +c.dataset.count;
      c.textContent = `${n}/${max}`; c.classList.toggle('over', n > max);
    });
    counters();
    main.addEventListener('input', e => { if (e.target.matches('input, textarea, select')) { setDirty(true); counters(); } });
    main.addEventListener('change', e => { if (e.target.matches('input[type=checkbox], select')) setDirty(true); });

    // ----- Media grids -----
    const lists = { image: E.images.map(m => m), video: E.videos.map(m => m), document: E.documents.map(m => m) };
    let coverId = E.cover_media_id || E.cover?.id || null;

    function mediaCard(m, kind, i) {
      const isCover = kind === 'image' && m.id === coverId;
      const visual = kind === 'image' ? `<div class="mitem__img"><img src="${esc(m.thumb || m.url)}" alt="" loading="lazy"></div>`
        : kind === 'video' ? `<div class="mitem__img"><video src="${esc(m.url)}" preload="metadata" muted></video></div>`
          : `<div class="mitem__doc">${esc((m.format || 'doc').toUpperCase())}</div>`;
      const noAlt = kind === 'image' && (!m.alt_en || !m.alt_fr);
      return `<div class="mitem${isCover ? ' is-cover' : ''}${noAlt ? ' warn' : ''}" data-i="${i}" data-id="${m.id}" ${ro ? '' : 'draggable="true"'}>
        ${ro ? '' : `<span class="mitem__handle" title="Drag to reorder">⠿ ${i + 1}</span>`}
        ${isCover ? '<span class="mitem__badge pill pill--feat">Cover</span>' : ''}
        ${visual}
        <div class="mitem__body"><div class="mitem__name" title="${esc(m.original_filename)}">${esc(m.caption_en || m.original_filename || `#${m.id}`)}</div>
          <div class="muted small">${m.width ? `${m.width}×${m.height} · ` : ''}${fmtBytes(m.bytes)}</div>
          ${ro ? '' : `<div class="mitem__bar">
            ${kind === 'image' ? `<button class="btn btn--sm btn--icon" data-act="cover" title="Set as cover" aria-label="Set as cover">★</button>` : ''}
            <button class="btn btn--sm btn--icon" data-act="left" aria-label="Move earlier">←</button><button class="btn btn--sm btn--icon" data-act="right" aria-label="Move later">→</button>
            <button class="btn btn--sm" data-act="edit">Text</button><button class="btn btn--sm" data-act="replace">Replace</button>
            <button class="btn btn--sm btn--danger btn--icon" data-act="remove" title="Remove from event" aria-label="Remove from event">✕</button></div>`}
        </div></div>`;
    }

    function renderGrid(kind) {
      const g = $(`[data-grid="${kind}"]`, main);
      if (kind === 'image' && coverId && !lists.image.some(m => m.id === coverId)) coverId = lists.image[0]?.id || null;
      if (kind === 'image' && !coverId && lists.image[0]) coverId = lists.image[0].id;
      g.innerHTML = lists[kind].map((m, i) => mediaCard(m, kind, i)).join('') || `<p class="muted">No ${kind === 'image' ? 'photos' : kind + 's'} yet.</p>`;
    }
    ['image', 'video', 'document'].forEach(renderGrid);

    const addMedia = (kind, items) => {
      for (const m of items) if (m && !lists[kind].some(x => x.id === m.id)) lists[kind].push(m);
      renderGrid(kind); setDirty(true);
    };

    main.addEventListener('click', async e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const card = b.closest('.mitem');
      const kind = card.parentElement.dataset.grid;
      const i = +card.dataset.i;
      const L = lists[kind];
      const act = b.dataset.act;
      if (act === 'cover') { coverId = L[i].id; setDirty(true); }
      if (act === 'left' && i > 0) { [L[i - 1], L[i]] = [L[i], L[i - 1]]; setDirty(true); }
      if (act === 'right' && i < L.length - 1) { [L[i + 1], L[i]] = [L[i], L[i + 1]]; setDirty(true); }
      if (act === 'remove') { L.splice(i, 1); setDirty(true); toast('Removed from this event. The file stays in the media library.'); }
      if (act === 'edit') { const upd = await editMediaText(L[i]); if (upd) L[i] = upd; }
      if (act === 'replace') {
        const choice = await replaceMedia(kind, L[i]);
        if (choice) { if (coverId === L[i].id) coverId = choice.id; L[i] = choice; setDirty(true); }
      }
      renderGrid(kind);
    });

    // Drag and drop reorder
    let dragFrom = null;
    main.addEventListener('dragstart', e => {
      const c = e.target.closest?.('.mitem');
      if (!c) return;
      dragFrom = { kind: c.parentElement.dataset.grid, i: +c.dataset.i };
      c.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(dragFrom.i));
    });
    main.addEventListener('dragend', () => { $$('.dragging, .drop-before', main).forEach(x => x.classList.remove('dragging', 'drop-before')); dragFrom = null; });
    main.addEventListener('dragover', e => {
      const c = e.target.closest?.('.mitem');
      if (dragFrom && c && c.parentElement.dataset.grid === dragFrom.kind) {
        e.preventDefault();
        $$('.drop-before', main).forEach(x => x.classList.remove('drop-before'));
        c.classList.add('drop-before');
      }
      const dz = e.target.closest?.('[data-drop]');
      if (dz && e.dataTransfer.types.includes('Files')) { e.preventDefault(); dz.classList.add('over'); }
    });
    main.addEventListener('dragleave', e => e.target.closest?.('[data-drop]')?.classList.remove('over'));
    main.addEventListener('drop', async e => {
      const dz = e.target.closest?.('[data-drop]');
      if (dz && e.dataTransfer.files.length) {
        e.preventDefault(); dz.classList.remove('over');
        const kind = dz.dataset.drop;
        addMedia(kind, await uploadMany([...e.dataTransfer.files], { folder: folderFor(), accept: kind, progressEl: $(`[data-progress="${kind}"]`, main) }));
        return;
      }
      const c = e.target.closest?.('.mitem');
      if (!dragFrom || !c || c.parentElement.dataset.grid !== dragFrom.kind) return;
      e.preventDefault();
      const L = lists[dragFrom.kind];
      const to = +c.dataset.i;
      const [moved] = L.splice(dragFrom.i, 1);
      L.splice(to, 0, moved);
      setDirty(true);
      renderGrid(dragFrom.kind);
    });

    const folderFor = () => {
      const t = $('[data-loc="en"] [data-tr="slug"]', main).value || $('[data-loc="en"] [data-tr="title"]', main).value || 'event';
      const year = $('#fYear', main).value;
      const base = t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
      return /christmas/.test(base) && year ? `events/christmas-${year}` : `events/${base}`;
    };

    $$('[data-upload]', main).forEach(inp => inp.addEventListener('change', async () => {
      const kind = inp.dataset.upload;
      const files = [...inp.files]; inp.value = '';
      addMedia(kind, await uploadMany(files, { folder: folderFor(), accept: kind, progressEl: $(`[data-progress="${kind}"]`, main) }));
    }));
    $$('[data-library]', main).forEach(b => b.addEventListener('click', async () => addMedia(b.dataset.library, await pickFromLibrary(b.dataset.library, lists[b.dataset.library].map(m => m.id)))));

    // ----- Save / status -----
    function collect() {
      const translations = {};
      for (const loc of ['en', 'fr']) {
        translations[loc] = Object.fromEntries($$(`[data-loc="${loc}"] [data-tr]`, main).map(i => [i.dataset.tr, i.value]));
        for (const i of $$(`[data-tr-seo="${loc}"]`, main)) translations[loc][i.dataset.k] = i.value;
      }
      return {
        translations, category_id: $('#fCat', main).value || null, event_year: $('#fYear', main).value || null, event_date: $('#fDate', main).value || null,
        location: $('#fLoc', main).value || null, featured: $('#fFeat', main).checked, photo_permission_confirmed: $('#fPerm', main).checked,
        media: { images: lists.image.map(m => m.id), videos: lists.video.map(m => m.id), documents: lists.document.map(m => m.id), cover_media_id: coverId },
      };
    }
    async function save() {
      $('#formErrors', main).innerHTML = '';
      try {
        const body = collect();
        const saved = isNew ? await api('POST', '/events', body) : await api('PUT', `/events/${E.id}`, body);
        setDirty(false);
        toast(isNew ? 'Draft created' : 'Event saved');
        if (isNew) { leaveGuard = null; location.hash = `#/events/${saved.id}`; } else if (saved.status !== E.status) route();
        return saved;
      } catch (e) {
        $('#formErrors', main).innerHTML = `<div class="errors">${esc(e.data?.error || e.message)}${e.data?.errors ? `<ul>${e.data.errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return null;
      }
    }
    async function setStatus(status, msg) {
      if (dirty && !(await save())) return;
      try { await api('POST', `/events/${E.id}/status`, { status }); toast(msg); leaveGuard = null; route(); } catch (e) { showError(e); }
    }
    $('#btnSave', main)?.addEventListener('click', save);
    const preview = async loc => {
      if (dirty && !(await save())) return;
      const fresh = await api('GET', `/events/${E.id}`);
      window.open(`/${loc}/${loc === 'fr' ? 'evenements' : 'events'}/${encodeURIComponent(fresh.translations[loc].slug)}?preview=1`, '_blank', 'noopener');
    };
    $('#btnPreviewEn', main)?.addEventListener('click', () => preview('en'));
    $('#btnPreviewFr', main)?.addEventListener('click', () => preview('fr'));
    $('#btnPublish', main)?.addEventListener('click', async () => {
      if (!$('#fPerm', main).checked) return toast('Confirm photo permission in the Details section before publishing.', true);
      if (!await confirmBox({ title: 'Publish this event?', text: '<p>It will appear on the public Events page right away, and on the homepage if featured.</p>', confirmLabel: 'Publish' })) return;
      setStatus('published', 'Event published');
    });
    $('#btnUnpublish', main)?.addEventListener('click', () => setStatus('draft', 'Event moved back to draft'));
    $('#btnArchive', main)?.addEventListener('click', async () => {
      if (!await confirmBox({ title: 'Archive this event?', text: '<p>It will be hidden from the website. You can restore it later by publishing it again.</p>', confirmLabel: 'Archive' })) return;
      setStatus('archived', 'Event archived');
    });
    $('#btnDelete', main)?.addEventListener('click', async () => {
      const ok = await confirmBox({ title: 'Delete this event permanently?', text: '<p>The event and its text are deleted. Photos, videos and documents stay in the media library. Archiving is usually the better choice.</p>', confirmLabel: 'Delete event', danger: true, requireText: 'DELETE' });
      if (!ok) return;
      try { await api('DELETE', `/events/${E.id}`, { confirm: 'DELETE' }); leaveGuard = null; toast('Event deleted'); location.hash = '#/events'; } catch (e) { showError(e); }
    });
  }

  // ---------- Media dialogs ----------
  async function editMediaText(m) {
    return new Promise(resolve => {
      const md = modal(`<h2>Photo text</h2>
        ${m.resource_type === 'image' ? `<img src="${esc(m.thumb || m.url)}" alt="" style="max-height:180px;border-radius:8px;margin-bottom:1rem">` : ''}
        <div class="grid2">
          <label class="f">Alt text (EN)<textarea name="alt_en" rows="3" maxlength="500">${esc(m.alt_en)}</textarea></label>
          <label class="f">Alt text (FR)<textarea name="alt_fr" rows="3" maxlength="500">${esc(m.alt_fr)}</textarea></label>
          <label class="f">Caption (EN)<textarea name="caption_en" rows="2" maxlength="500">${esc(m.caption_en)}</textarea></label>
          <label class="f">Caption (FR)<textarea name="caption_fr" rows="2" maxlength="500">${esc(m.caption_fr)}</textarea></label>
        </div>
        <p class="hint">Describe the scene. Do not name people unless they approved it.</p>
        <div class="modal__foot"><button class="btn" data-close>Cancel</button><button class="btn btn--red" data-ok>Save</button></div>`);
      md.el.addEventListener('click', e => { if (e.target === md.el || e.target.closest('[data-close]')) resolve(null); });
      $('[data-ok]', md.el).addEventListener('click', async () => {
        const body = Object.fromEntries(['alt_en', 'alt_fr', 'caption_en', 'caption_fr'].map(k => [k, $(`[name=${k}]`, md.el).value]));
        try {
          const out = await api('PUT', `/media/${m.id}`, body);
          toast('Saved'); md.close(); resolve(out);
        } catch (e) { showError(e); }
      });
    });
  }

  async function pickFromLibrary(kind, excludeIds = [], single = false) {
    return new Promise(resolve => {
      const md = modal(`<div class="card__head"><h2>Media library</h2><input type="search" placeholder="Search" style="max-width:260px" data-q></div>
        <div class="mgrid" data-lib style="max-height:60vh;overflow:auto"></div>
        <div class="modal__foot"><button class="btn" data-close>Cancel</button><button class="btn btn--red" data-ok>${single ? 'Use selected' : 'Add selected'}</button></div>`, { wide: true });
      const sel = new Map();
      const load = async () => {
        const r = await api('GET', `/media?type=${kind}&limit=200&q=${encodeURIComponent($('[data-q]', md.el).value)}`);
        $('[data-lib]', md.el).innerHTML = r.items.filter(m => !excludeIds.includes(m.id)).map(m => `<label class="mitem" data-id="${m.id}">
          <input type="${single ? 'radio' : 'checkbox'}" name="pick" class="mitem__sel"${sel.has(m.id) ? ' checked' : ''}>
          ${kind === 'image' ? `<div class="mitem__img"><img src="${esc(m.thumb || m.url)}" alt="" loading="lazy"></div>` : `<div class="mitem__doc">${esc((m.format || kind).toUpperCase())}</div>`}
          <div class="mitem__body"><div class="mitem__name">${esc(m.original_filename || `#${m.id}`)}</div><div class="muted small">${fmtBytes(m.bytes)}</div></div></label>`).join('') || '<p class="muted">Nothing found.</p>';
        $$('[data-lib] .mitem', md.el).forEach(el => $('input', el).addEventListener('change', ev => {
          const m = r.items.find(x => x.id === +el.dataset.id);
          if (single) sel.clear();
          if (ev.target.checked) sel.set(m.id, m); else sel.delete(m.id);
        }));
      };
      let tmr;
      $('[data-q]', md.el).addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(load, 250); });
      load().catch(showError);
      md.el.addEventListener('click', e => { if (e.target === md.el || e.target.closest('[data-close]')) resolve(single ? null : []); });
      $('[data-ok]', md.el).addEventListener('click', () => { md.close(); resolve(single ? [...sel.values()][0] || null : [...sel.values()]); });
    });
  }

  async function replaceMedia(kind, current) {
    return new Promise(resolve => {
      const md = modal(`<h2>Replace ${kind}</h2><p class="muted">The new file takes this position in the event. The old file stays in the media library.</p>
        <div class="actions"><label class="btn btn--red">Upload a new file<input type="file" hidden data-f></label><button class="btn" data-lib>Choose from library</button></div>
        <div class="progress" data-p></div>
        <div class="modal__foot"><button class="btn" data-close>Cancel</button></div>`);
      md.el.addEventListener('click', e => { if (e.target === md.el || e.target.closest('[data-close]')) resolve(null); });
      $('[data-f]', md.el).addEventListener('change', async e => {
        const [m] = await uploadMany([...e.target.files], { folder: (current.local_path || 'media/x').split('/').slice(0, -1).join('/') || 'media', accept: kind, progressEl: $('[data-p]', md.el) });
        if (m) { md.close(); resolve(m); }
      });
      $('[data-lib]', md.el).addEventListener('click', async () => { md.close(); resolve(await pickFromLibrary(kind, [current.id], true)); });
    });
  }

  // ---------- Media library page ----------
  async function viewMedia() {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const type = q.get('type') || '';
    const folder = q.get('folder') || '';
    const search = q.get('q') || '';
    const archived = q.get('archived') === '1';
    const qs = new URLSearchParams({ limit: '200', ...(type && { type }), ...(folder && { folder }), ...(search && { q: search }), ...(archived && { archived: '1' }) });
    const [r, folders] = await Promise.all([api('GET', `/media?${qs}`), api('GET', '/media/folders')]);
    const go = patch => {
      const n = new URLSearchParams({ ...(type && { type }), ...(folder && { folder }), ...(search && { q: search }), ...(archived && { archived: '1' }), ...patch });
      for (const [k, v] of [...n]) if (!v) n.delete(k);
      location.hash = `#/media${n.toString() ? `?${n}` : ''}`;
    };
    const main = shell(`<div class="topline"><div><div class="crumbs">Website Content</div><h1>Media Library</h1></div>
        ${can('media:upload') ? `<div class="actions"><label class="btn btn--red">Upload files<input type="file" multiple hidden id="libUpload"></label></div>` : ''}</div>
      <p class="muted">Public website media stored on this server (no external service). Accepted: JPG, PNG, WebP (photos), MP4, WebM (videos), PDF, DOCX, TXT (documents). Photos are re-encoded without location or camera data and get responsive sizes automatically. Private documents such as quotations or résumés never belong here.</p>
      <div class="card">
        <div class="toolbar">
          <div class="tabs">${[['', 'All'], ['image', 'Photos'], ['video', 'Videos'], ['document', 'Documents']].map(([k, l]) => `<button data-t="${k}" class="${k === type ? 'is-on' : ''}">${l}</button>`).join('')}</div>
          <form id="mSearch" class="toolbar__search" role="search"><label class="visually-hidden" for="mq">Search media</label><input id="mq" type="search" placeholder="Search name, title, alt text" value="${esc(search)}"></form>
          <label class="f f--inline">Folder<select id="mFolder"><option value="">All folders</option>${folders.items.map(f => `<option value="${esc(f.folder)}"${f.folder === folder ? ' selected' : ''}>${esc(f.folder || '(none)')} (${f.n})</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" id="mArch"${archived ? ' checked' : ''}> <span>Show archived</span></label>
        </div>
        ${can('media:upload') ? `<div class="drop" id="libDrop">Drop files here to upload${folder ? ` into “${esc(folder)}”` : ''}</div><div class="progress" id="libProg"></div>` : ''}
        <p class="muted small">${r.total} item(s)</p>
        <div class="mgrid">${r.items.map(m => `<button class="mitem${m.archived ? ' is-archived' : ''}" data-id="${m.id}" type="button">
          ${m.resource_type === 'image' ? `<div class="mitem__img"><img src="${esc(m.thumb || m.url)}" alt="" loading="lazy"></div>` : m.resource_type === 'video' ? `<div class="mitem__img"><video src="${esc(m.url)}" preload="metadata" muted></video></div>` : `<div class="mitem__doc">${esc((m.format || 'doc').toUpperCase())}</div>`}
          <div class="mitem__body"><div class="mitem__name">${esc(m.title || m.original_filename || `#${m.id}`)}</div><div class="muted small">${fmtBytes(m.bytes)}${m.archived ? ' · archived' : ''}${!m.alt_en && m.resource_type === 'image' ? ' · <span class="warn">no alt text</span>' : ''}</div></div></button>`).join('') || '<p class="muted">No media found.</p>'}</div>
      </div>`);
    $$('.tabs button', main).forEach(b => b.addEventListener('click', () => go({ type: b.dataset.t })));
    $('#mSearch', main).addEventListener('submit', e => { e.preventDefault(); go({ q: $('#mq', main).value.trim() }); });
    $('#mFolder', main).addEventListener('change', e => go({ folder: e.target.value }));
    $('#mArch', main).addEventListener('change', e => go({ archived: e.target.checked ? '1' : '' }));
    $$('.mgrid .mitem', main).forEach(b => b.addEventListener('click', () => mediaDetail(+b.dataset.id)));
    if (q.get('id')) mediaDetail(Number(q.get('id'))).catch(showError);
    const up = async files => { await uploadMany(files, { folder: folder || 'media', progressEl: $('#libProg', main) }); route(); };
    $('#libUpload', main)?.addEventListener('change', e => up([...e.target.files]));
    const dz = $('#libDrop', main);
    if (dz) {
      dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('over'));
      dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); up([...e.dataTransfer.files]); });
    }
  }

  const usageLink = u => {
    if (u.kind === 'client') return '#/clients';
    if (u.kind === 'event') return `#/events/${u.id}`;
    if (u.kind === 'settings') return `#/content/${String(u.id).replace(/^settings:/, '')}`;
    if (u.kind === 'video poster') return `#/media`;
    return `#/content/${u.kind}/${u.id}`;
  };

  async function mediaDetail(id) {
    const m = await api('GET', `/media/${id}`);
    const live = m.usage.filter(u => u.live);
    const md = modal(`<div class="card__head"><h2>${esc(m.title || m.original_filename || `Media #${m.id}`)}</h2><button class="btn btn--sm" data-close>Close</button></div>
      <div class="grid2">
        <div>${m.resource_type === 'image' ? `<a href="${esc(m.url)}" target="_blank" rel="noopener"><img src="${esc(m.src || m.url)}" alt="" style="width:100%;border-radius:8px"></a>` : m.resource_type === 'video' ? `<video src="${esc(m.url)}" controls style="width:100%;border-radius:8px"></video>` : `<a class="btn" href="${esc(m.url)}" target="_blank" rel="noopener">Open document</a>`}
          <dl class="kv" style="margin-top:1rem">
            <dt>Stored at</dt><dd>${esc(m.local_path || '—')}</dd><dt>URL</dt><dd>${esc(m.url)}</dd>
            <dt>Type</dt><dd>${esc(m.mime_type || m.format || '—')}</dd>
            <dt>Dimensions</dt><dd>${m.width ? `${m.width} × ${m.height}` : '—'}${m.hasVariants ? ' · responsive sizes ready' : ''}</dd><dt>Size</dt><dd>${fmtBytes(m.bytes)}</dd>
            <dt>Uploaded</dt><dd>${fmtDate(m.uploaded_at)}</dd>
            <dt>Used by</dt><dd>${m.usage.length ? m.usage.map(u => `<a href="${usageLink(u)}" data-close>${esc(u.title || `#${u.id}`)}</a>${u.live ? ' <span class="pill pill--on">live</span>' : ''}`).join(', ') : 'Not used'}</dd>
          </dl>
          <div class="actions">
            <a class="btn btn--sm" href="/api/admin/media/${m.id}/download">Download original</a>
            ${can('media:upload') ? `<label class="btn btn--sm">Replace file…<input type="file" hidden data-replace accept="${m.resource_type === 'image' ? 'image/jpeg,image/png,image/webp' : m.resource_type === 'video' ? 'video/mp4,video/webm' : '.pdf,.docx,.txt'}"></label>` : ''}
          </div>
          <p class="hint">Replacing keeps the same media ID, so every page that uses this file shows the new one.</p>
        </div>
        <div>
          <label class="f">Title (admin only)<input type="text" name="title" maxlength="200" value="${esc(m.title)}"></label>
          <label class="f">File name (used for downloads)<input type="text" name="original_filename" maxlength="200" value="${esc(m.original_filename)}"></label>
          <label class="f">Folder<input type="text" name="folder" maxlength="120" value="${esc(m.folder)}" placeholder="e.g. events/2026"></label>
          <label class="f">Alt text (EN)${m.resource_type === 'image' ? ' – describe the photo for people who cannot see it' : ''}<textarea name="alt_en" rows="2">${esc(m.alt_en)}</textarea></label>
          <label class="f">Alt text (FR)<textarea name="alt_fr" rows="2">${esc(m.alt_fr)}</textarea></label>
          <label class="f">Caption (EN)<textarea name="caption_en" rows="2">${esc(m.caption_en)}</textarea></label>
          <label class="f">Caption (FR)<textarea name="caption_fr" rows="2">${esc(m.caption_fr)}</textarea></label>
          ${m.resource_type === 'video' ? `<label class="f">Poster image (media ID)<span class="row"><input type="number" name="poster_media_id" value="${m.poster_media_id || ''}" style="max-width:140px"><button type="button" class="btn btn--sm" data-poster>Choose…</button></span></label>` : ''}
          <label class="check"><input type="checkbox" name="archived"${m.archived ? ' checked' : ''}${live.length && !m.archived ? ' disabled' : ''}> <span>Archived (hidden from pickers, kept on the server)${live.length && !m.archived ? ' – used on the live website, so it cannot be archived' : ''}</span></label>
        </div>
      </div>
      <div class="modal__foot">
        ${can('media:delete') ? '<button class="btn btn--danger" data-del style="margin-right:auto">Delete permanently…</button>' : ''}
        ${can('media:upload') ? '<button class="btn btn--red" data-save>Save</button>' : ''}</div>`, { wide: true });
    $('[data-poster]', md.el)?.addEventListener('click', async () => {
      const pick = await pickFromLibrary('image', [], true);
      if (pick) $('[name=poster_media_id]', md.el).value = pick.id;
    });
    $('[data-replace]', md.el)?.addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      const ok = await confirmBox({ title: 'Replace this file?', text: `<p>“${esc(file.name)}” will replace the current file everywhere it is used${live.length ? ` (including ${live.length} live page(s))` : ''}. The old file is deleted from the server.</p>`, confirmLabel: 'Replace' });
      if (!ok) return;
      const fd = new FormData(); fd.append('file', file, file.name);
      try {
        const res = await fetch(`/api/admin/media/${m.id}/replace`, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-CSRF-Token': S.csrf } });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || 'Replace failed');
        toast('File replaced'); md.close(); route();
      } catch (err) { showError(err); }
    });
    $('[data-save]', md.el)?.addEventListener('click', async () => {
      try {
        const body = Object.fromEntries(['title', 'original_filename', 'folder', 'alt_en', 'alt_fr', 'caption_en', 'caption_fr'].map(k => [k, $(`[name=${k}]`, md.el).value]));
        body.archived = $('[name=archived]', md.el).checked;
        const poster = $('[name=poster_media_id]', md.el);
        if (poster) body.poster_media_id = poster.value ? Number(poster.value) : null;
        await api('PUT', `/media/${m.id}`, body);
        toast('Saved'); md.close(); route();
      } catch (e) { showError(e); }
    });
    $('[data-del]', md.el)?.addEventListener('click', async () => {
      if (live.length) { toast(`This file is used on the live website (${live.map(u => u.title).join(', ')}). Replace it or remove it from those pages first.`, true); return; }
      const checks = [];
      if (m.usage.length) checks.push({ label: `This file is used by ${m.usage.length} draft or hidden item(s). Remove it from them and delete anyway.` });
      const ok = await confirmBox({ title: 'Delete this file permanently?', text: '<p>The file is removed from the media library and from this server. It stays in backups made before today. This cannot be undone.</p>', confirmLabel: 'Delete permanently', danger: true, requireText: 'DELETE', checks });
      if (!ok) return;
      try {
        const r = await api('DELETE', `/media/${m.id}`, { confirm: 'DELETE', force: m.usage.length ? ok.checks[0] : false });
        toast(r.deleted ? 'Deleted' : 'Done'); md.close(); route();
      } catch (e) { showError(e); }
    });
  }

  // ---------- Website Settings > Seasonal Themes ----------
  async function viewSeasonal() {
    const data = await api('GET', '/settings/seasonal/christmas');
    let st = structuredClone(data.settings);
    const ro = !can('settings:write');
    const dis = ro ? ' disabled' : '';
    let dirty = false;
    leaveGuard = quiet => (dirty ? (quiet ? true : window.confirm('You have unsaved Seasonal Theme changes. Leave this page?')) : true);
    const toLocal = s => s; // values are already America/Toronto wall-clock "YYYY-MM-DDTHH:mm"
    const range = (key, label, min, max, step, val, suffix = '×') => `<label class="f">${label}<div class="range"><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${val}"${dis}><output>${val}${suffix}</output></div></label>`;

    const main = shell(`<div class="topline"><div><div class="crumbs">Website Settings</div><h1>Seasonal Themes</h1></div></div>
      <div class="seasonal">
        <div>
          <div class="card"><div class="card__head"><h2>Christmas</h2><span class="pill ${data.status.active ? 'pill--on' : 'pill--off'}" id="activePill">${data.status.active ? 'Active now' : 'Inactive now'}</span></div>
            <div class="status ${data.status.active ? 'on' : ''}" id="statusBox"><span class="status__dot"></span><span id="statusText"></span></div>
            <label class="toggle toggle--master">Christmas Mode<input type="checkbox" data-k="enabled"${st.enabled ? ' checked' : ''}${dis}></label>
            <p class="hint">When off, all decorations are removed from the website and their animations stop.</p>
          </div>
          <div class="card"><h2>Effects</h2>
            <label class="toggle">Falling snow<input type="checkbox" data-k="effects.snow"${st.effects.snow ? ' checked' : ''}${dis}></label>
            <label class="toggle">Animated Santa hat<input type="checkbox" data-k="effects.santaHat"${st.effects.santaHat ? ' checked' : ''}${dis}></label>
            <label class="toggle">Christmas lights<input type="checkbox" data-k="effects.lights"${st.effects.lights ? ' checked' : ''}${dis}></label>
            <label class="toggle">Christmas greeting<input type="checkbox" data-k="effects.greeting"${st.effects.greeting ? ' checked' : ''}${dis}></label>
            <label class="toggle">Lightweight mobile mode<input type="checkbox" data-k="mobileLite"${st.mobileLite ? ' checked' : ''}${dis}></label>
            <p class="hint">Visitors who ask their device for reduced motion always get still decorations with no falling snow.</p>
          </div>
          <div class="card"><h2>Snow</h2>
            <div class="f">Snow intensity<div><div class="seg" data-seg="snow.intensity">${['light', 'medium', 'heavy'].map(v => `<button type="button" data-v="${v}" class="${st.snow.intensity === v ? 'is-on' : ''}"${dis}>${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div></div>
            ${range('snow.size', 'Snowflake size', 0.5, 2, 0.05, st.snow.size)}
            ${range('snow.speed', 'Snowfall speed', 0.25, 3, 0.05, st.snow.speed)}
            ${range('snow.opacity', 'Snowflake opacity', 0.1, 1, 0.05, st.snow.opacity, '')}
          </div>
          <div class="card"><h2>Santa hat</h2>${range('santaHat.speed', 'Animation speed', 0.25, 3, 0.05, st.santaHat.speed)}</div>
          <div class="card"><h2>Greeting</h2>
            <label class="f">English<textarea data-k="greeting.en" rows="2" maxlength="240"${dis}>${esc(st.greeting.en)}</textarea></label>
            <label class="f">French<textarea data-k="greeting.fr" rows="2" maxlength="240"${dis}>${esc(st.greeting.fr)}</textarea></label>
          </div>
          <div class="card"><h2>Where and when</h2>
            <div class="f">Display location<div><div class="seg" data-seg="displayLocation"><button type="button" data-v="homepage" class="${st.displayLocation === 'homepage' ? 'is-on' : ''}"${dis}>Homepage only</button><button type="button" data-v="all" class="${st.displayLocation === 'all' ? 'is-on' : ''}"${dis}>All public pages</button></div></div></div>
            <div class="f">Activation<div><div class="seg" data-seg="activationMode"><button type="button" data-v="manual" class="${st.activationMode === 'manual' ? 'is-on' : ''}"${dis}>Manual (on while enabled)</button><button type="button" data-v="scheduled" class="${st.activationMode === 'scheduled' ? 'is-on' : ''}"${dis}>Automatic schedule</button></div></div></div>
            <div id="schedBox">
              <div class="grid2">
                <label class="f">Start<input type="datetime-local" data-k="schedule.start" value="${esc(toLocal(st.schedule.start))}"${dis}></label>
                <label class="f">End<input type="datetime-local" data-k="schedule.end" value="${esc(toLocal(st.schedule.end))}"${dis}></label>
              </div>
              <label class="check"><input type="checkbox" data-k="schedule.repeatAnnually"${st.schedule.repeatAnnually ? ' checked' : ''}${dis}> <span>Repeat every year on the same dates</span></label>
              <p class="hint">Times are in America/Toronto (Montréal time). Suggested: December 1, 00:00 to January 2, 23:59.</p>
            </div>
          </div>
          <div id="seasonErrors"></div>
          ${ro ? '<p class="muted">Only administrators can change these settings.</p>' : `<div class="sticky-save"><button class="btn btn--red" id="sSave">Save settings</button><button class="btn" id="sReset">Reset to defaults</button><span class="dirty" id="sDirty"></span></div>`}
          <p class="muted small">Last saved ${fmtDate(data.updatedAt)}</p>
        </div>
        <div class="preview"><div class="card"><div class="card__head"><h2>Live preview</h2>
          <div class="actions"><div class="seg" id="pvDevice"><button type="button" data-v="desktop" class="is-on">Desktop</button><button type="button" data-v="mobile">Mobile</button></div>
          <div class="seg" id="pvLang"><button type="button" data-v="en" class="is-on">EN</button><button type="button" data-v="fr">FR</button></div></div></div>
          <div class="preview__frame" id="pvFrame"><iframe id="pv" title="Website preview" src="/en/?seasonal_preview=1"></iframe></div>
          <p class="hint">Preview shows your unsaved changes. Visitors see them after you save.</p></div></div>
      </div>`);

    const get = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
    const set = (o, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };
    const setDirty = v => { dirty = v; const d = $('#sDirty', main); if (d) d.textContent = v ? 'Unsaved changes' : ''; };
    const pv = $('#pv', main);
    const push = () => pv.contentWindow?.postMessage({ type: 'fmj:seasonal-preview', settings: st }, location.origin);
    window.addEventListener('message', function onReady(e) { if (e.origin === location.origin && e.data?.type === 'fmj:seasonal-preview-ready') push(); if (!document.body.contains(pv)) window.removeEventListener('message', onReady); });

    const statusText = (status) => {
      const where = st.displayLocation === 'all' ? 'all public pages' : 'the homepage';
      const sched = st.activationMode === 'manual' ? 'Manual mode' : `Scheduled ${st.schedule.start.replace('T', ' ')} → ${st.schedule.end.replace('T', ' ')}${st.schedule.repeatAnnually ? ', every year' : ''}`;
      return `${status.active ? `Showing on ${where}` : 'Not showing'} · ${sched} · Toronto time ${status.torontoNow.replace('T', ' ')}`;
    };
    $('#statusText', main).textContent = statusText(data.status);
    const syncSched = () => $('#schedBox', main).classList.toggle('hidden', st.activationMode !== 'scheduled');
    syncSched();

    main.addEventListener('input', e => {
      const k = e.target.dataset.k;
      if (!k) return;
      let v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' ? +e.target.value : e.target.value;
      set(st, k, v);
      if (e.target.type === 'range') e.target.nextElementSibling.textContent = `${v}${k === 'snow.opacity' ? '' : '×'}`;
      setDirty(true); push();
    });
    main.addEventListener('change', e => { if (e.target.type === 'checkbox' && e.target.dataset.k) { set(st, e.target.dataset.k, e.target.checked); setDirty(true); push(); } });
    $$('[data-seg]', main).forEach(seg => $$('button', seg).forEach(b => b.addEventListener('click', () => {
      $$('button', seg).forEach(x => x.classList.toggle('is-on', x === b));
      set(st, seg.dataset.seg, b.dataset.v); setDirty(true); syncSched(); push();
    })));
    $$('#pvDevice button', main).forEach(b => b.addEventListener('click', () => {
      $$('#pvDevice button', main).forEach(x => x.classList.toggle('is-on', x === b));
      $('#pvFrame', main).classList.toggle('mobile', b.dataset.v === 'mobile');
    }));
    $$('#pvLang button', main).forEach(b => b.addEventListener('click', () => {
      $$('#pvLang button', main).forEach(x => x.classList.toggle('is-on', x === b));
      pv.src = `/${b.dataset.v}/?seasonal_preview=1`;
    }));

    const applySaved = r => {
      st = structuredClone(r.settings); setDirty(false);
      const pill = $('#activePill', main);
      pill.className = `pill ${r.status.active ? 'pill--on' : 'pill--off'}`; pill.textContent = r.status.active ? 'Active now' : 'Inactive now';
      $('#statusBox', main).classList.toggle('on', r.status.active);
      $('#statusText', main).textContent = statusText(r.status);
    };
    $('#sSave', main)?.addEventListener('click', async () => {
      $('#seasonErrors', main).innerHTML = '';
      try { applySaved(await api('PUT', '/settings/seasonal/christmas', st)); toast('Seasonal settings saved. The website is updated.'); }
      catch (e) { $('#seasonErrors', main).innerHTML = `<div class="errors">${esc(e.data?.error || e.message)}${e.data?.errors ? `<ul>${e.data.errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`; }
    });
    $('#sReset', main)?.addEventListener('click', async () => {
      if (!await confirmBox({ title: 'Reset Christmas settings?', text: '<p>All Christmas options go back to the defaults (on, December 1 to January 2, every year, medium snow).</p>', confirmLabel: 'Reset to defaults' })) return;
      try { await api('POST', '/settings/seasonal/christmas/reset'); dirty = false; leaveGuard = null; toast('Defaults restored'); route(); } catch (e) { showError(e); }
    });
  }

  // ---------- Trusted Clients ----------
  async function viewClients() {
    const data = await api('GET', '/clients');
    let items = data.items;
    let st = structuredClone(data.settings);
    const roC = !can('clients:write');
    const roS = !can('settings:write');
    const disS = roS ? ' disabled' : '';
    let dirty = false;
    leaveGuard = quiet => (dirty ? (quiet ? true : window.confirm('You have unsaved section settings. Leave this page?')) : true);
    const POS = [['after-services', 'After Services'], ['after-about', 'After About us (before the video)'], ['after-video', 'After the video (before Fleet)'], ['after-fleet', 'After Fleet'], ['after-events', 'After Company Events'], ['before-quote', 'Before the quote form']];
    const seg = (key, opts) => `<div class="seg" data-cseg="${key}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${st[key] === v ? 'is-on' : ''}"${disS}>${l}</button>`).join('')}</div>`;

    const main = shell(`<div class="topline"><div><div class="crumbs">Content</div><h1>Clients</h1></div>
        ${roC ? '' : '<div class="actions"><button class="btn btn--red" id="addClient">+ Add client logo</button></div>'}</div>
      <div class="note note--info">The homepage section shows the label, heading, description and points set below. Client logos are optional: add one only for a client who agreed to appear and whose official logo you may use. Clients without a logo are never shown on the website, so no client is named as text.</div>
      <div class="card"><div class="card__head"><h2>Client logos (optional)</h2><span class="muted small">Drag rows (or use ↑ ↓) to change the order. Changes are saved immediately.</span></div>
        <div class="tabs"><button class="is-on" data-ct="active">Active</button><button data-ct="archived">Archived</button></div>
        <table class="list" id="clientTable"><thead><tr><th></th><th>Logo</th><th>Client</th><th class="hide-sm">Website</th><th>Visible</th><th></th></tr></thead><tbody></tbody></table>
      </div>
      <div class="seasonal">
        <div class="card"><h2>Section settings</h2>
          <label class="toggle toggle--master">Show the clients section<input type="checkbox" data-c="enabled"${st.enabled ? ' checked' : ''}${disS}></label>
          <p class="hint">When off, the section is removed from the homepage completely.</p>
          <div class="grid2" style="margin-top:1rem">
            <label class="f">Label (FR)<input type="text" data-c="eyebrow_fr" maxlength="60" value="${esc(st.eyebrow_fr || '')}"${disS}><span class="hint">Small red text above the heading. Leave empty to hide it.</span></label>
            <label class="f">Label (EN)<input type="text" data-c="eyebrow_en" maxlength="60" value="${esc(st.eyebrow_en || '')}"${disS}></label>
            <label class="f">Heading (FR) *<input type="text" data-c="heading_fr" maxlength="90" value="${esc(st.heading_fr)}"${disS}></label>
            <label class="f">Heading (EN) *<input type="text" data-c="heading_en" maxlength="90" value="${esc(st.heading_en)}"${disS}></label>
            <label class="f">Description (FR) *<textarea data-c="description_fr" rows="4" maxlength="400"${disS}>${esc(st.description_fr)}</textarea></label>
            <label class="f">Description (EN) *<textarea data-c="description_en" rows="4" maxlength="400"${disS}>${esc(st.description_en)}</textarea></label>
            <label class="f">Points (FR)<textarea data-c="points_fr" data-list rows="6"${disS}>${esc((st.points_fr || []).join('\n'))}</textarea><span class="hint">One point per line, up to 8 (for example “Municipalités”). Describe kinds of clients, not names.</span></label>
            <label class="f">Points (EN)<textarea data-c="points_en" data-list rows="6"${disS}>${esc((st.points_en || []).join('\n'))}</textarea></label>
          </div>
          <h3 class="grp">Client logos</h3>
          <p class="hint">These settings apply only when at least one client logo is visible.</p>
          <div class="f">Layout<div>${seg('layout', [['marquee', 'Scrolling marquee'], ['grid', 'Static grid']])}</div></div>
          <label class="toggle">Scrolling animation<input type="checkbox" data-c="animate"${st.animate ? ' checked' : ''}${disS}></label>
          <label class="f" style="margin-top:.6rem">Animation speed<div class="range"><input type="range" data-c="speed" min="0.25" max="3" step="0.05" value="${st.speed}"${disS}><output>${st.speed}×</output></div></label>
          <div class="f">Direction<div>${seg('direction', [['left', '← Right to left'], ['right', 'Left to right →']])}</div></div>
          <div class="f">Logo style<div>${seg('logoStyle', [['monochrome', 'Monochrome (colour on hover)'], ['original', 'Original colours']])}</div></div>
          <label class="f">Position on the homepage<select data-c="position"${disS}>${POS.map(([v, l]) => `<option value="${v}"${st.position === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          <p class="hint">Visitors who ask their device for reduced motion see a still, centred row instead of the scrolling marquee.</p>
          <div id="cErrors"></div>
          ${roS ? '<p class="muted">Only administrators can change section settings.</p>' : '<div class="sticky-save"><button class="btn btn--red" id="cSave">Save section settings</button><span class="dirty" id="cDirty"></span></div>'}
        </div>
        <div class="preview"><div class="card"><div class="card__head"><h2>Preview</h2><div class="seg" id="cLang"><button type="button" data-v="en" class="is-on">EN</button><button type="button" data-v="fr">FR</button></div></div>
          <div class="preview__frame" style="padding:0;background:#fff"><iframe id="cPreview" sandbox="allow-same-origin" title="Clients section preview" style="height:560px;border-radius:8px;background:#fff"></iframe></div>
          <p class="hint">Shows unsaved settings with the client logos that are currently visible.</p></div></div>
      </div>`);

    let tab = 'active';
    let lang = 'en';
    const setDirty = v => { dirty = v; const d = $('#cDirty', main); if (d) d.textContent = v ? 'Unsaved changes' : ''; };
    const tbody = $('#clientTable tbody', main);

    function renderRows() {
      const list = items.filter(c => (tab === 'archived' ? c.archived : !c.archived));
      tbody.innerHTML = list.map((c, i) => `<tr data-id="${c.id}"${roC || tab === 'archived' ? '' : ' draggable="true"'}>
        <td style="white-space:nowrap">${roC || tab === 'archived' ? '' : `<span class="mitem__handle" style="position:static;cursor:grab">⠿</span> <button class="btn btn--sm btn--icon" data-ca="up" aria-label="Move up"${i ? '' : ' disabled'}>↑</button><button class="btn btn--sm btn--icon" data-ca="down" aria-label="Move down"${i < list.length - 1 ? '' : ' disabled'}>↓</button>`}</td>
        <td>${c.logo ? `<img src="${esc(c.logo.url)}" alt="" style="height:36px;max-width:120px;object-fit:contain">` : '<span class="muted small">No logo: not shown</span>'}</td>
        <td><strong>${esc(c.name)}</strong><div class="muted small">Size ${c.logo_scale}×${c.link_enabled ? ' · link on' : ''}</div></td>
        <td class="hide-sm small">${c.website_url ? esc(c.website_url) : '<span class="muted">—</span>'}</td>
        <td>${tab === 'archived' ? '<span class="pill pill--archived">archived</span>' : `<label class="toggle" style="border:0;padding:0"><input type="checkbox" data-ca="visible"${c.visible ? ' checked' : ''}${roC ? ' disabled' : ''} aria-label="Visible on the website"></label>`}</td>
        <td>${roC ? '' : `<div class="actions"><button class="btn btn--sm" data-ca="edit">Edit</button>${tab === 'archived' ? '<button class="btn btn--sm" data-ca="restore">Restore</button><button class="btn btn--sm btn--danger" data-ca="delete">Delete</button>' : '<button class="btn btn--sm" data-ca="archive">Archive</button>'}</div>`}</td>
      </tr>`).join('') || `<tr><td colspan="6" class="muted">${tab === 'archived' ? 'No archived clients.' : 'No client logos yet. The section shows its heading, description and points only.'}</td></tr>`;
    }
    renderRows();

    async function refreshPreview() {
      try {
        const r = await api('POST', '/clients/preview', { settings: st, lang });
        const css = ['/styles.css', '/css/events.css', '/css/clients.css'].map(h => `<link rel="stylesheet" href="${h}">`).join('');
        $('#cPreview', main).srcdoc = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><link href="${location.origin}/css/fonts.css" rel="stylesheet">${css}<style>.reveal{opacity:1!important;transform:none!important}body{margin:0}</style></head><body>${r.html}</body></html>`;
      } catch (e) { $('#cErrors', main).innerHTML = `<div class="errors">${esc(e.message)}${e.data?.errors ? `<ul>${e.data.errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`; }
    }
    let pvT;
    const schedulePreview = () => { clearTimeout(pvT); pvT = setTimeout(refreshPreview, 250); };
    refreshPreview();

    const saveOrder = async () => {
      const active = items.filter(c => !c.archived).map(c => c.id);
      const archived = items.filter(c => c.archived).map(c => c.id);
      try { items = (await api('PUT', '/clients/order', { ids: [...active, ...archived] })).items; renderRows(); schedulePreview(); toast('Order saved'); } catch (e) { showError(e); }
    };
    const patch = async (c, body, msg) => {
      try { const u = await api('PUT', `/clients/${c.id}`, body); items = items.map(x => (x.id === u.id ? u : x)); renderRows(); schedulePreview(); if (msg) toast(msg); } catch (e) { showError(e); renderRows(); }
    };

    $$('[data-ct]', main).forEach(b => b.addEventListener('click', () => { tab = b.dataset.ct; $$('[data-ct]', main).forEach(x => x.classList.toggle('is-on', x === b)); renderRows(); }));
    tbody.addEventListener('click', async e => {
      const b = e.target.closest('[data-ca]');
      if (!b || b.dataset.ca === 'visible') return;
      const tr = b.closest('tr');
      const c = items.find(x => x.id === +tr.dataset.id);
      const act = b.dataset.ca;
      if (act === 'up' || act === 'down') {
        const active = items.filter(x => !x.archived);
        const i = active.indexOf(c), j = act === 'up' ? i - 1 : i + 1;
        [active[i], active[j]] = [active[j], active[i]];
        items = [...active, ...items.filter(x => x.archived)];
        return saveOrder();
      }
      if (act === 'edit') { const u = await editClient(c); if (u) { items = items.map(x => (x.id === u.id ? u : x)); renderRows(); schedulePreview(); } }
      if (act === 'archive') patch(c, { archived: true }, `${c.name} archived`);
      if (act === 'restore') patch(c, { archived: false }, `${c.name} restored`);
      if (act === 'delete') {
        if (!await confirmBox({ title: `Delete ${c.name}?`, text: '<p>The client is removed permanently. Its logo stays in the media library.</p>', confirmLabel: 'Delete client', danger: true, requireText: 'DELETE' })) return;
        try { await api('DELETE', `/clients/${c.id}`, { confirm: 'DELETE' }); items = items.filter(x => x.id !== c.id); renderRows(); schedulePreview(); toast('Client deleted'); } catch (err) { showError(err); }
      }
    });
    tbody.addEventListener('change', e => {
      if (e.target.dataset.ca !== 'visible') return;
      const c = items.find(x => x.id === +e.target.closest('tr').dataset.id);
      patch(c, { visible: e.target.checked }, e.target.checked ? `${c.name} is visible` : `${c.name} is hidden`);
    });
    let dragId = null;
    tbody.addEventListener('dragstart', e => { const tr = e.target.closest('tr'); dragId = +tr.dataset.id; tr.style.opacity = '.4'; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragId)); });
    tbody.addEventListener('dragend', e => { e.target.closest('tr').style.opacity = ''; $$('tr', tbody).forEach(r => { r.style.boxShadow = ''; }); });
    tbody.addEventListener('dragover', e => { const tr = e.target.closest('tr[draggable]'); if (dragId && tr) { e.preventDefault(); $$('tr', tbody).forEach(r => { r.style.boxShadow = ''; }); tr.style.boxShadow = 'inset 0 3px 0 var(--red)'; } });
    tbody.addEventListener('drop', e => {
      const tr = e.target.closest('tr[draggable]');
      if (!dragId || !tr) return;
      e.preventDefault();
      const active = items.filter(x => !x.archived);
      const from = active.findIndex(x => x.id === dragId), to = active.findIndex(x => x.id === +tr.dataset.id);
      const [m] = active.splice(from, 1); active.splice(to, 0, m);
      items = [...active, ...items.filter(x => x.archived)];
      dragId = null;
      saveOrder();
    });

    $('#addClient', main)?.addEventListener('click', async () => { const u = await editClient(null); if (u) { items.push(u); items = items.filter(x => !x.archived).concat(items.filter(x => x.archived)); renderRows(); schedulePreview(); } });

    // Section settings
    main.addEventListener('input', e => {
      const k = e.target.dataset.c;
      if (!k) return;
      st[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' ? +e.target.value : e.target.hasAttribute('data-list') ? e.target.value.split('\n').map(x => x.trim()).filter(Boolean) : e.target.value;
      if (e.target.type === 'range') e.target.nextElementSibling.textContent = `${st[k]}×`;
      setDirty(true); schedulePreview();
    });
    main.addEventListener('change', e => { const k = e.target.dataset.c; if (k && (e.target.type === 'checkbox' || e.target.tagName === 'SELECT')) { st[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; setDirty(true); schedulePreview(); } });
    $$('[data-cseg]', main).forEach(g => $$('button', g).forEach(b => b.addEventListener('click', () => {
      $$('button', g).forEach(x => x.classList.toggle('is-on', x === b)); st[g.dataset.cseg] = b.dataset.v; setDirty(true); schedulePreview();
    })));
    $$('#cLang button', main).forEach(b => b.addEventListener('click', () => { $$('#cLang button', main).forEach(x => x.classList.toggle('is-on', x === b)); lang = b.dataset.v; refreshPreview(); }));
    $('#cSave', main)?.addEventListener('click', async () => {
      $('#cErrors', main).innerHTML = '';
      try { st = await api('PUT', '/clients/settings', st); setDirty(false); toast('Clients section saved. The homepage is updated.'); }
      catch (e) { $('#cErrors', main).innerHTML = `<div class="errors">${esc(e.data?.error || e.message)}${e.data?.errors ? `<ul>${e.data.errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`; }
    });
  }

  function editClient(c) {
    return new Promise(resolve => {
      const isNew = !c;
      const v = c || { name: '', website_url: '', link_enabled: false, alt_en: '', alt_fr: '', logo_scale: 1, visible: true, logo: null, logo_media_id: null };
      let logo = v.logo;
      const md = modal(`<h2>${isNew ? 'Add client logo' : `Edit ${esc(v.name)}`}</h2>
        <label class="f">Client name * <span class="hint">For your reference and the logo's alternative text. Never shown as text on the website.</span><input type="text" name="name" maxlength="80" value="${esc(v.name)}"></label>
        <div class="f">Logo<div style="display:flex;gap:1rem;align-items:center;flex-wrap:wrap;margin-top:.4rem">
          <div id="logoBox" style="width:200px;height:90px;border:1px solid var(--g2);border-radius:10px;display:grid;place-items:center;background:var(--g1);overflow:hidden"></div>
          <div class="actions"><label class="btn btn--sm btn--red">${logo ? 'Replace logo' : 'Upload logo'}<input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" hidden data-logo></label>
            <button class="btn btn--sm" type="button" data-pick>From library</button><button class="btn btn--sm btn--danger" type="button" data-rmlogo>Remove logo</button></div>
        </div><div class="progress" data-lp></div><span class="hint">PNG or SVG with a transparent background works best. A client without a logo is not shown on the website.</span></div>
        <label class="f">Logo display size<div class="range"><input type="range" name="logo_scale" min="0.5" max="1.6" step="0.05" value="${v.logo_scale}"><output>${v.logo_scale}×</output></div></label>
        <div class="grid2"><label class="f">Alt text (EN)<input type="text" name="alt_en" maxlength="200" value="${esc(v.alt_en)}" placeholder="e.g. ${esc(v.name || 'Client')} logo"></label>
          <label class="f">Alt text (FR)<input type="text" name="alt_fr" maxlength="200" value="${esc(v.alt_fr)}" placeholder="ex. Logo de ${esc(v.name || 'client')}"></label></div>
        <label class="f">Website (optional)<input type="url" name="website_url" value="${esc(v.website_url || '')}" placeholder="https://"></label>
        <label class="check"><input type="checkbox" name="link_enabled"${v.link_enabled ? ' checked' : ''}> <span>Link the logo to this website (opens in a new tab)</span></label>
        <label class="check"><input type="checkbox" name="visible"${v.visible ? ' checked' : ''}> <span>Visible on the website</span></label>
        <div id="ceErr"></div>
        <div class="modal__foot"><button class="btn" data-close>Cancel</button><button class="btn btn--red" data-ok>${isNew ? 'Add client' : 'Save'}</button></div>`);
      const box = $('#logoBox', md.el);
      const drawLogo = () => { box.innerHTML = logo ? `<img src="${esc(logo.url)}" alt="" style="max-width:170px;max-height:70px;object-fit:contain">` : `<span style="font-family:var(--head);text-transform:uppercase;letter-spacing:.06em;color:var(--g5);font-size:1.2rem;text-align:center;padding:0 .5rem">${esc($('[name=name]', md.el).value || 'Name')}</span>`; };
      drawLogo();
      $('[name=name]', md.el).addEventListener('input', () => { if (!logo) drawLogo(); });
      $('[name=logo_scale]', md.el).addEventListener('input', e => { e.target.nextElementSibling.textContent = `${e.target.value}×`; });
      $('[data-logo]', md.el).addEventListener('change', async e => {
        const [m] = await uploadMany([...e.target.files], { folder: 'clients', accept: 'image', progressEl: $('[data-lp]', md.el) });
        e.target.value = '';
        if (m) { logo = m; drawLogo(); }
      });
      $('[data-pick]', md.el).addEventListener('click', async () => { const m = await pickFromLibrary('image', [], true); if (m) { logo = m; drawLogo(); } });
      $('[data-rmlogo]', md.el).addEventListener('click', () => { logo = null; drawLogo(); });
      md.el.addEventListener('click', e => { if (e.target === md.el || e.target.closest('[data-close]')) resolve(null); });
      $('[data-ok]', md.el).addEventListener('click', async () => {
        const f = n => $(`[name=${n}]`, md.el);
        const body = { name: f('name').value, website_url: f('website_url').value || null, link_enabled: f('link_enabled').checked, visible: f('visible').checked,
          alt_en: f('alt_en').value, alt_fr: f('alt_fr').value, logo_scale: +f('logo_scale').value, logo_media_id: logo ? logo.id : null };
        try {
          const out = isNew ? await api('POST', '/clients', body) : await api('PUT', `/clients/${v.id}`, body);
          toast(isNew ? 'Client added' : 'Client saved'); md.close(); resolve(out);
        } catch (e) { $('#ceErr', md.el).innerHTML = `<div class="errors">${esc(e.data?.error || e.message)}${e.data?.errors ? `<ul>${e.data.errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`; }
      });
    });
  }

  // ---------- Website Settings > Footer credit ----------
  async function viewFooter() {
    const c = await api('GET', '/settings/footer');
    const ro = !can('settings:write');
    const dis = ro ? ' disabled' : '';
    const main = shell(`<div class="topline"><div><div class="crumbs">Website Settings</div><h1>Footer credit</h1></div></div>
      <form class="card" id="credForm"><h2>Developer credit</h2>
        <label class="toggle">Show the developer credit in the footer of every public page<input type="checkbox" name="enabled"${c.enabled ? ' checked' : ''}${dis}></label>
        <div class="grid2" style="margin-top:1rem">
          <label class="f">Text before the name (EN)<input type="text" name="text_en" maxlength="60" value="${esc(c.text_en)}"${dis}></label>
          <label class="f">Text before the name (FR)<input type="text" name="text_fr" maxlength="60" value="${esc(c.text_fr)}"${dis}></label>
          <label class="f">Linked name<input type="text" name="name" maxlength="60" value="${esc(c.name)}"${dis}></label>
          <label class="f">Website address<input type="url" name="url" value="${esc(c.url)}"${dis}></label>
        </div>
        <p class="hint">Preview: <span id="credPrev"></span></p>
        <div id="credErr"></div>
        ${ro ? '<p class="muted">Only administrators can change this.</p>' : '<button class="btn btn--red">Save</button>'}
      </form>`);
    const f = $('#credForm', main);
    const prev = () => { $('#credPrev', main).innerHTML = `${esc(f.text_en.value)} <a href="${esc(f.url.value)}" target="_blank" rel="noopener noreferrer">${esc(f.name.value)}</a> · ${esc(f.text_fr.value)} ${esc(f.name.value)}`; };
    prev();
    f.addEventListener('input', prev);
    f.addEventListener('submit', async e => {
      e.preventDefault();
      $('#credErr', main).innerHTML = '';
      try {
        await api('PUT', '/settings/footer', { enabled: f.enabled.checked, text_en: f.text_en.value, text_fr: f.text_fr.value, name: f.name.value, url: f.url.value });
        toast('Footer credit saved');
      } catch (err) { $('#credErr', main).innerHTML = `<div class="errors">${esc(err.data?.error || err.message)}${err.data?.errors ? `<ul>${err.data.errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`; }
    });
  }

  // ---------- Website Settings > Navigation ----------
  async function viewNavigation() {
    const nav = await api('GET', '/settings/navigation');
    const ro = !can('settings:write');
    const dis = ro ? ' disabled' : '';
    const main = shell(`<div class="topline"><div><div class="crumbs">Website Settings</div><h1>Navigation</h1></div></div>
      <form class="card" id="navForm"><h2>Company Events link</h2>
        <label class="toggle">Show “Events” in the main menu and footer<input type="checkbox" name="ev_enabled"${nav.eventsLink.enabled ? ' checked' : ''}${dis}></label>
        <div class="grid2" style="margin-top:1rem"><label class="f">Label (EN)<input type="text" name="label_en" maxlength="30" value="${esc(nav.eventsLink.label_en)}"${dis}></label>
        <label class="f">Label (FR)<input type="text" name="label_fr" maxlength="30" value="${esc(nav.eventsLink.label_fr)}"${dis}></label></div>
        <h2 style="margin-top:1rem">Homepage section</h2>
        <label class="toggle">Show “Latest Company Events” on the homepage (featured, published events)<input type="checkbox" name="sec_enabled"${nav.homepageEventsSection.enabled ? ' checked' : ''}${dis}></label>
        <label class="f" style="margin-top:1rem">Number of events<input type="number" name="limit" min="1" max="6" value="${nav.homepageEventsSection.limit}"${dis} style="max-width:120px"></label>
        ${ro ? '' : '<button class="btn btn--red">Save</button>'}
      </form>`);
    $('#navForm', main).addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await api('PUT', '/settings/navigation', { eventsLink: { enabled: f.ev_enabled.checked, label_en: f.label_en.value, label_fr: f.label_fr.value }, homepageEventsSection: { enabled: f.sec_enabled.checked, limit: +f.limit.value } });
        toast('Navigation saved');
      } catch (err) { showError(err); }
    });
  }

  window.FMJA = {
    S, api, $, $$, esc, can, toast, showError, modal, confirmBox, shell, uploadMany, pickFromLibrary, fmtDate, fmtBytes, route,
    setGuard: g => { leaveGuard = g; }, addRoute: (match, view) => EXT_ROUTES.push({ match, view }),
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
})();

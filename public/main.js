(() => {
  document.documentElement.classList.remove('no-js');
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const i18n = (() => { try { return JSON.parse($('#fmj-i18n').textContent); } catch { return {}; } })();

  // Year
  const year = $('#year');
  if (year) year.textContent = new Date().getFullYear();

  // Header shadow + floating call button
  const header = $('#header');
  const fab = $('.call-fab');
  const onScroll = () => {
    const y = window.scrollY;
    if (header) header.classList.toggle('is-scrolled', y > 10);
    if (fab) fab.classList.toggle('is-visible', y > 600);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mobile menu
  const burger = $('#burger');
  const nav = $('#nav');
  if (burger && nav) {
    const closeMenu = () => { nav.classList.remove('is-open'); burger.setAttribute('aria-expanded', 'false'); };
    burger.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      burger.setAttribute('aria-expanded', String(open));
    });
    $$('a', nav).forEach(a => a.addEventListener('click', closeMenu));
  }

  // Scroll reveal
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
  $$('.reveal').forEach(el => io.observe(el));

  // Active nav link by section (homepage in-page anchors only)
  const links = $$('.nav__link').filter(l => (l.getAttribute('href') || '').startsWith('#'));
  const sections = links.map(l => $(l.getAttribute('href'))).filter(Boolean);
  const spy = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const id = '#' + e.target.id;
      links.forEach(l => l.classList.toggle('is-active', l.getAttribute('href') === id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach(s => spy.observe(s));

  // Counters
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const countIO = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target;
      countIO.unobserve(el);
      const end = +el.dataset.count;
      if (reduce) return;
      const start = el.hasAttribute('data-plain') ? end - 17 : 0;
      const t0 = performance.now();
      const dur = 1600;
      const tick = now => {
        const p = Math.min((now - t0) / dur, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(start + (end - start) * eased);
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, { threshold: 0.6 });
  $$('[data-count]').forEach(el => countIO.observe(el));

  // Hero truck parallax on mouse move
  const visual = $('#heroVisual');
  const pic = visual && $('picture', visual);
  if (pic && $('.hero') && !reduce && window.matchMedia('(pointer: fine)').matches) {
    $('.hero').addEventListener('mousemove', e => {
      const r = visual.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) / r.width;
      const y = (e.clientY - (r.top + r.height / 2)) / r.height;
      pic.style.transform = `rotateY(${x * 8}deg) rotateX(${-y * 5}deg) translate3d(${x * 14}px, ${y * 10}px, 0)`;
    });
    $('.hero').addEventListener('mouseleave', () => { pic.style.transform = ''; });
    pic.style.transition = 'transform .4s cubic-bezier(.2,.8,.2,1)';
  }

  // Navigation dropdowns (menu items with sub-items)
  $$('.nav__toggle').forEach(t => t.addEventListener('click', e => {
    e.preventDefault();
    const g = t.closest('.nav__group');
    const open = !g.classList.contains('is-open');
    $$('.nav__group.is-open').forEach(x => { x.classList.remove('is-open'); $('.nav__toggle', x).setAttribute('aria-expanded', 'false'); });
    g.classList.toggle('is-open', open);
    t.setAttribute('aria-expanded', String(open));
  }));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    $$('.nav__group.is-open').forEach(x => { x.classList.remove('is-open'); const b = $('.nav__toggle', x); b.setAttribute('aria-expanded', 'false'); b.focus(); });
    if (nav && nav.classList.contains('is-open') && burger) { nav.classList.remove('is-open'); burger.setAttribute('aria-expanded', 'false'); burger.focus(); }
  });

  // Lightbox (keyboard accessible: focus moves into it and back to the photo when closed)
  const lb = $('#lightbox');
  const lbImg = lb && $('img', lb);
  if (lb) {
    let opener = null;
    const closeBtn = $('.lightbox__close', lb);
    $$('.gallery__item').forEach(btn => btn.addEventListener('click', () => {
      opener = btn;
      lbImg.src = btn.dataset.full;
      lbImg.alt = ($('img', btn) || {}).alt || '';
      lb.hidden = false;
      if (closeBtn) closeBtn.focus();
    }));
    const closeLb = () => { lb.hidden = true; lbImg.src = 'data:,'; if (opener) opener.focus(); };
    lb.addEventListener('click', e => { if (e.target !== lbImg) closeLb(); });
    document.addEventListener('keydown', e => {
      if (lb.hidden) return;
      if (e.key === 'Escape') closeLb();
      if (e.key === 'Tab' && closeBtn) { e.preventDefault(); closeBtn.focus(); }
    });
  }

  // Pause decorative animations when the tab is hidden (saves battery and CPU).
  document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('is-hidden', document.hidden));

  // Forms: validated in the browser, then sent to the website's server (or the email app if an administrator chose that).
  const validate = form => {
    let ok = true;
    $$('[required]', form).forEach(f => {
      const bad = f.type === 'file' ? !f.files.length : (!f.value.trim() || (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(f.value)));
      f.classList.toggle('is-invalid', bad);
      f.setAttribute('aria-invalid', String(bad));
      if (bad) ok = false;
    });
    return ok;
  };
  const setNote = (note, text, ok) => { if (!note) return; note.textContent = text; note.className = `form__note ${ok ? 'ok' : 'err'}`; };
  async function send(form, note, body) {
    const btn = $('button[type="submit"]', form);
    if (btn) btn.disabled = true;
    try {
      const r = await fetch(form.action, { method: 'POST', body, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch', Accept: 'application/json' } });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) {
        setNote(note, j.message || i18n.thanks, true);
        form.reset();
        $$('input,select,textarea,button', form).forEach(el => { if (el.type !== 'hidden') el.disabled = true; });
        return;
      }
      setNote(note, j.error || (i18n.lang === 'fr' ? `L'envoi a échoué. Appelez-nous au ${i18n.phone}.` : `Sending failed. Please call us at ${i18n.phone}.`), false);
    } catch {
      setNote(note, i18n.lang === 'fr' ? `Connexion impossible. Appelez-nous au ${i18n.phone}.` : `Could not connect. Please call us at ${i18n.phone}.`, false);
    }
    if (btn) btn.disabled = false;
  }

  const form = $('#quoteForm');
  const note = $('#formNote');
  if (form) {
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!validate(form)) { setNote(note, i18n.required || 'Please fill in the required fields.', false); return; }
      const fd = new FormData(form);
      if ((form.dataset.delivery || i18n.delivery) === 'email-app') {
        const d = Object.fromEntries(fd);
        const body = [`Name: ${d.name}`, `Company: ${d.company || '-'}`, `Phone: ${d.phone}`, `Email: ${d.email}`, `Service: ${d.service}`, `Start date: ${d.date || '-'}`, `Location: ${d.location || '-'}`, '', d.details].join('\n');
        window.location.href = `mailto:${i18n.email}?subject=${encodeURIComponent(`Quote request: ${d.service} (${d.name})`)}&body=${encodeURIComponent(body)}`;
        setNote(note, i18n.thanks, true);
        return;
      }
      send(form, note, new URLSearchParams(fd));
    });
    $$('[required]', form).forEach(f => f.addEventListener('input', () => f.classList.remove('is-invalid')));
  }

  const apply = $('#applyForm');
  if (apply) {
    const n = $('.form__note', apply);
    apply.addEventListener('submit', e => {
      e.preventDefault();
      if (!validate(apply)) { setNote(n, i18n.required || 'Please fill in the required fields.', false); return; }
      send(apply, n, new FormData(apply));
    });
  }
})();

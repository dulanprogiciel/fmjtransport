/* FMJ Transport seasonal theme (Christmas). Settings come from the admin panel via the database.
   Everything here is decorative: aria-hidden, pointer-events: none, and fully removed when disabled. */
(() => {
  'use strict';
  const cfgEl = document.getElementById('fmj-seasonal');
  if (!cfgEl) return;
  let cfg;
  try { cfg = JSON.parse(cfgEl.textContent); } catch { return; }

  const root = document.documentElement;
  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mqMobile = window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1100px)');
  const DENSITY = { light: 60, medium: 130, heavy: 240 }; // flakes per 1440x800 area
  let mounted = null;

  const stage = () => document.querySelector('[data-seasonal-stage]');

  function mount(c) {
    unmount();
    const el = stage();
    if (!c || !c.active || !el) return;
    const fx = c.effects || {};
    const lite = Boolean(c.mobileLite && mqMobile.matches);
    const reduce = mqReduce.matches;
    const parts = [];
    root.classList.add('seasonal-christmas');
    el.classList.add('seasonal-stage');
    if (reduce) root.classList.add('seasonal-reduced');
    if (fx.snow) parts.push(createSnow(el, c.snow || {}, { lite, reduce }));
    if (fx.santaHat) parts.push(createHat(el, c.santaHat || {}));
    if (fx.lights) parts.push(createLights(el, { lite }));
    if (fx.greeting) parts.push(createGreeting(el, c));
    mounted = { destroy() { parts.forEach(p => p && p.destroy()); root.classList.remove('seasonal-christmas', 'seasonal-reduced'); el.classList.remove('seasonal-stage'); } };
  }

  function unmount() { if (mounted) { mounted.destroy(); mounted = null; } }

  // ---------- Snow (canvas, behind page content so it never covers text, buttons or the truck) ----------
  function createSnow(el, s, { lite, reduce }) {
    const canvas = document.createElement('canvas');
    canvas.className = 'xmas-snow';
    canvas.setAttribute('aria-hidden', 'true');
    const bg = el.querySelector(':scope > .event-hero__shade, :scope > .hero__bg');
    if (bg) bg.after(canvas); else el.prepend(canvas);
    const ctx = canvas.getContext('2d', { alpha: true });
    const sizeK = clamp(+s.size || 1, 0.5, 2);
    const speedK = clamp(+s.speed || 1, 0.25, 3);
    const opacityK = clamp(+s.opacity || 0.85, 0.1, 1);
    const density = (DENSITY[s.intensity] || DENSITY.medium) * (lite ? 0.4 : 1);
    const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 1.75);
    // Three depth layers: far (small, faint, slow), mid, near (larger, soft blur, faster).
    const LAYERS = [
      { share: 0.5, r: [0.6, 1.2], v: [16, 28], a: [0.35, 0.6], sprite: 0, drift: 8 },
      { share: 0.35, r: [1.3, 2.3], v: [28, 46], a: [0.55, 0.85], sprite: 1, drift: 14 },
      { share: lite ? 0 : 0.15, r: [2.2, 3.4], v: [46, 70], a: [0.45, 0.75], sprite: 2, drift: 22 },
    ];
    const sprites = [0.55, 0.35, 0.12].map(core => makeSprite(core));
    let w = 0, h = 0, flakes = [], raf = 0, last = 0, visible = true, running = false, t = 0;

    function makeSprite(core) {
      const c = document.createElement('canvas');
      const R = 32;
      c.width = c.height = R * 2;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(R, R, 0, R, R, R);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(core, 'rgba(255,255,255,0.9)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, R * 2, R * 2);
      return c;
    }

    function spawn(layer, anywhere) {
      return {
        x: Math.random() * w, y: anywhere ? Math.random() * h : -10 - Math.random() * 40,
        r: rand(layer.r) * sizeK, v: rand(layer.v) * speedK, a: rand(layer.a) * opacityK,
        sprite: layer.sprite, phase: Math.random() * Math.PI * 2, freq: 0.3 + Math.random() * 0.6, amp: layer.drift * (0.5 + Math.random()), layer,
      };
    }

    function resize() {
      const rect = el.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const total = Math.min(Math.round(density * (w * h) / (1440 * 800)), lite ? 90 : 320);
      flakes = [];
      for (const L of LAYERS) for (let i = 0; i < Math.round(total * L.share); i++) flakes.push(spawn(L, true));
      if (!running) draw(0);
    }

    function draw(dt) {
      ctx.clearRect(0, 0, w, h);
      t += dt;
      const wind = Math.sin(t * 0.07) * 6 + Math.sin(t * 0.023) * 4; // slow, gentle gusts
      const fadeStart = h * 0.86;
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (dt) {
          f.y += f.v * dt;
          f.x += (wind * (f.layer.drift / 14) + Math.sin(t * f.freq + f.phase) * f.amp * 0.6) * dt;
          if (f.y - f.r > h) { flakes[i] = spawn(f.layer, false); continue; }
          if (f.x < -20) f.x = w + 20; else if (f.x > w + 20) f.x = -20;
        }
        const fade = f.y > fadeStart ? Math.max(0, 1 - (f.y - fadeStart) / (h - fadeStart)) : f.y < 0 ? 0.6 : 1;
        if (fade <= 0) continue;
        ctx.globalAlpha = f.a * fade;
        const d = f.r * (f.sprite === 2 ? 3.2 : 2.4);
        ctx.drawImage(sprites[f.sprite], f.x - d / 2, f.y - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      draw(dt);
      raf = requestAnimationFrame(frame);
    }
    function start() { if (running || reduce) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
    function stop() { running = false; cancelAnimationFrame(raf); raf = 0; }
    const update = () => (visible && !document.hidden ? start() : stop());

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }, { threshold: 0 });
    io.observe(el);
    const ro = new ResizeObserver(() => resize());
    ro.observe(el);
    document.addEventListener('visibilitychange', update);
    resize();
    update();

    return { destroy() { stop(); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', update); canvas.remove(); } };
  }

  // ---------- Santa hat (inline SVG on the hero label) ----------
  function createHat(el, h) {
    const anchor = el.querySelector('[data-santa-anchor]');
    if (!anchor) return null;
    const hat = document.createElement('span');
    hat.className = 'santa-hat';
    hat.setAttribute('aria-hidden', 'true');
    hat.style.setProperty('--hat-speed', String(clamp(+h.speed || 1, 0.25, 3)));
    hat.innerHTML = `<svg viewBox="0 0 64 56" width="64" height="56" focusable="false">
      <defs>
        <linearGradient id="fmjHatRed" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff2a1f"/><stop offset=".55" stop-color="#e10600"/><stop offset="1" stop-color="#9e0400"/></linearGradient>
        <radialGradient id="fmjHatFur" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#f3f1ee"/><stop offset="1" stop-color="#d9d5cf"/></radialGradient>
      </defs>
      <g class="santa-hat__swing">
        <path d="M12 44 C14 28 22 14 36 9 C44 6 52 9 55 16 C50 14 45 15 42 19 C39 24 40 34 44 44 Z" fill="url(#fmjHatRed)"/>
        <path d="M36 9 C44 6 52 9 55 16 C51 15 47 15.5 44 18 C42 14 39 11 36 9 Z" fill="#000" opacity=".12"/>
        <rect x="6" y="40" width="44" height="11" rx="5.5" fill="url(#fmjHatFur)"/>
        <g class="santa-hat__pom"><circle cx="55" cy="18" r="6" fill="url(#fmjHatFur)"/></g>
      </g>
    </svg>`;
    anchor.appendChild(hat);
    return { destroy() { hat.remove(); } };
  }

  // ---------- Warm-white decorative lights along the top of the stage ----------
  function createLights(el, { lite }) {
    const wrap = document.createElement('div');
    wrap.className = 'xmas-lights';
    wrap.setAttribute('aria-hidden', 'true');
    const n = lite ? 14 : 28;
    const sag = 14;
    let path = 'M0 2';
    const seg = 100 / (n / 2);
    for (let i = 0; i < n / 2; i++) path += ` Q${(i + 0.5) * seg} ${sag * 2} ${(i + 1) * seg} 2`;
    const bulbs = [];
    const palette = ['warm', 'warm', 'red', 'warm', 'gold', 'warm', 'warm', 'gold', 'warm', 'red'];
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * (100 / n);
      const local = ((x % seg) / seg); // position within a scallop, 0..1
      const y = 2 + sag * 2 * 2 * local * (1 - local); // quadratic sag
      bulbs.push(`<span class="xmas-bulb xmas-bulb--${palette[i % palette.length]}" style="left:${x.toFixed(2)}%;top:${(y + 1).toFixed(1)}px;--tw:${(2.4 + ((i * 7) % 10) / 4).toFixed(2)}s;--twd:${((i * 13) % 17 / 5).toFixed(2)}s"></span>`);
    }
    wrap.innerHTML = `<svg class="xmas-lights__wire" viewBox="0 0 100 ${sag * 2 + 4}" preserveAspectRatio="none"><path d="${path}" vector-effect="non-scaling-stroke"/></svg>${bulbs.join('')}`;
    el.appendChild(wrap);
    return { destroy() { wrap.remove(); } };
  }

  // ---------- Bilingual greeting ----------
  function createGreeting(el, c) {
    const text = (c.greeting || {})[c.lang === 'fr' ? 'fr' : 'en'];
    if (!text) return null;
    const p = document.createElement('p');
    p.className = 'xmas-greeting';
    p.lang = c.lang === 'fr' ? 'fr' : 'en';
    p.innerHTML = '<span class="xmas-greeting__star" aria-hidden="true">✦</span><span></span>';
    p.lastChild.textContent = text;
    const slot = el.querySelector('.hero__actions') || el.querySelector('.event-meta') || el.querySelector('.page-hero__lead') || el.querySelector('h1');
    if (slot) slot.insertAdjacentElement('afterend', p); else (el.querySelector('.container') || el).appendChild(p);
    return { destroy() { p.remove(); } };
  }

  function rand([a, b]) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  // ---------- Lifecycle ----------
  mount(cfg);
  const remount = () => mount(cfg);
  mqReduce.addEventListener?.('change', remount);
  let mobileWas = mqMobile.matches;
  mqMobile.addEventListener?.('change', () => { if (mqMobile.matches !== mobileWas) { mobileWas = mqMobile.matches; remount(); } });

  if (cfg.preview) {
    // Live preview from the admin panel (same origin only).
    window.addEventListener('message', e => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'fmj:seasonal-preview') return;
      const s = e.data.settings || {};
      cfg = { ...cfg, active: Boolean(s.enabled), effects: s.effects, snow: s.snow, santaHat: s.santaHat, greeting: s.greeting, mobileLite: s.mobileLite };
      mount(cfg);
    });
    window.parent?.postMessage({ type: 'fmj:seasonal-preview-ready' }, location.origin);
  } else {
    // Pick up admin changes and schedule boundaries without a reload.
    setInterval(async () => {
      if (document.hidden) return;
      try {
        const r = await fetch('/api/public/seasonal', { credentials: 'omit' });
        if (!r.ok) return;
        const { christmas } = await r.json();
        const applies = christmas.active && (christmas.displayLocation === 'all' || cfg.page === 'home');
        const next = { ...christmas, active: applies, lang: cfg.lang, page: cfg.page };
        if (JSON.stringify(next) !== JSON.stringify(cfg)) { cfg = next; mount(cfg); }
      } catch { /* offline: keep current state */ }
    }, 10 * 60 * 1000);
  }
})();

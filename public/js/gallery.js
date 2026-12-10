/* Event gallery: fullscreen viewer with previous/next, keyboard and swipe. */
(() => {
  'use strict';
  const grid = document.querySelector('[data-gallery]');
  const lb = document.getElementById('evLightbox');
  if (!grid || !lb) return;
  const items = [...grid.querySelectorAll('.masonry__btn')];
  const img = lb.querySelector('.ev-lightbox__img');
  const cap = lb.querySelector('.ev-lightbox__caption');
  const count = lb.querySelector('.ev-lightbox__count');
  const closeBtn = lb.querySelector('.ev-lightbox__close');
  let index = 0, opener = null;

  function show(i) {
    index = (i + items.length) % items.length;
    const b = items[index];
    const thumb = b.querySelector('img');
    img.classList.add('is-loading');
    img.alt = thumb ? thumb.alt : '';
    img.onload = () => img.classList.remove('is-loading');
    img.src = b.dataset.full; // original quality
    cap.textContent = b.dataset.caption || '';
    count.textContent = `${index + 1} / ${items.length}`;
    // Preload neighbours
    [index + 1, index - 1].forEach(n => { const nb = items[(n + items.length) % items.length]; if (nb) new Image().src = nb.dataset.full; });
  }
  function open(i) {
    opener = document.activeElement;
    lb.hidden = false;
    document.body.classList.add('lb-open');
    show(i);
    closeBtn.focus();
  }
  function close() {
    lb.hidden = true;
    document.body.classList.remove('lb-open');
    img.removeAttribute('src');
    if (opener) opener.focus();
  }

  items.forEach((b, i) => b.addEventListener('click', () => open(i)));
  lb.querySelector('.ev-lightbox__prev').addEventListener('click', () => show(index - 1));
  lb.querySelector('.ev-lightbox__next').addEventListener('click', () => show(index + 1));
  closeBtn.addEventListener('click', close);
  lb.addEventListener('click', e => { if (e.target === lb || e.target.classList.contains('ev-lightbox__stage')) close(); });
  document.addEventListener('keydown', e => {
    if (lb.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') show(index + 1);
    else if (e.key === 'ArrowLeft') show(index - 1);
    else if (e.key === 'Tab') {
      // Keep focus inside the dialog
      const f = [...lb.querySelectorAll('button')];
      const at = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });

  // Swipe
  let x0 = null, y0 = null;
  lb.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  lb.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) show(index + (dx < 0 ? 1 : -1));
    x0 = y0 = null;
  }, { passive: true });
})();

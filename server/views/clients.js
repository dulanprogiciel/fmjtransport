'use strict';
const { h } = require('./html');

/** Trusted Clients homepage section. Returns '' when disabled or empty so no blank space is left. */
function clientsSection(lang, s, clients, { preview = false } = {}) {
  if (!s || !s.enabled || !clients.length) return '';
  const heading = lang === 'fr' ? s.heading_fr : s.heading_en;
  const desc = lang === 'fr' ? s.description_fr : s.description_en;
  const eyebrow = lang === 'fr' ? 'Nos clients' : 'Our clients';
  const marquee = s.layout === 'marquee' && s.animate;

  const item = (c, hidden) => {
    const inner = c.logo
      ? `<img src="${h(c.logo.src)}" alt="${hidden ? '' : h(c.logo.alt)}"${c.logo.width ? ` width="${c.logo.width}" height="${c.logo.height}"` : ''} loading="lazy" decoding="async">`
      : `<span class="client__name">${h(c.name)}</span>`;
    const attrs = `class="client__inner${c.logo ? ' client__inner--logo' : ''}" style="--s:${c.scale}"`;
    return `<li class="client">${c.url
      ? `<a href="${h(c.url)}" ${attrs} target="_blank" rel="noopener noreferrer"${hidden ? ' tabindex="-1"' : ''}${c.logo || hidden ? '' : ` aria-label="${h(c.name)}"`}>${inner}</a>`
      : `<span ${attrs}>${inner}</span>`}</li>`;
  };

  let body;
  if (marquee) {
    // Each half of the track is wide enough to fill large screens; the second half is a visual duplicate for a seamless loop.
    const reps = Math.max(1, Math.ceil(12 / clients.length));
    const set = Array.from({ length: reps }, () => clients).flat();
    const dur = Math.round((set.length * 2.8) / s.speed * 10) / 10;
    body = `<div class="clients__marquee" style="--dur:${dur}s" data-direction="${s.direction}" tabindex="0" role="region" aria-label="${h(heading)}">
          <div class="clients__track">
            <ul class="clients__set" role="list">${set.map((c, i) => item(c, i >= clients.length)).join('')}</ul>
            <ul class="clients__set" aria-hidden="true">${set.map(c => item(c, true)).join('')}</ul>
          </div>
        </div>`;
  } else {
    body = `<ul class="clients__grid" role="list">${clients.map(c => item(c, false)).join('')}</ul>`;
  }

  return `
    <!-- Trusted clients (managed in the admin panel) -->
    <section class="section clients clients--${s.logoStyle}${marquee ? ' clients--marquee' : ' clients--static'}${preview ? ' clients--preview' : ''}" id="clients" aria-labelledby="clientsTitle">
      <div class="container">
        <div class="clients__head">
          <div>
            <p class="eyebrow reveal">${h(eyebrow)}</p>
            <h2 class="section__title clients__title reveal" id="clientsTitle" style="--d:.1s">${h(heading)}</h2>
          </div>
          <p class="clients__lead reveal" style="--d:.2s">${h(desc)}</p>
        </div>
      </div>
      <div class="clients__body reveal" style="--d:.25s">
        ${marquee ? body : `<div class="container">${body}</div>`}
      </div>
    </section>`;
}

module.exports = { clientsSection };

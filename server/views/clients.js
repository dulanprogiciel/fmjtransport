'use strict';
const { h } = require('./html');

/**
 * Homepage clients section: label, heading, short paragraph and generic points (kinds of clients, never names),
 * plus a strip of client logos when an administrator has added some. Returns '' when the section is switched off.
 */
function clientsSection(lang, s, clients = [], { preview = false } = {}) {
  if (!s || !s.enabled) return '';
  const pick = k => (lang === 'fr' ? s[`${k}_fr`] : s[`${k}_en`]);
  const eyebrow = pick('eyebrow');
  const heading = pick('heading');
  const desc = pick('description');
  const points = pick('points') || [];
  const hasLogos = clients.length > 0;
  const marquee = hasLogos && s.layout === 'marquee' && s.animate;

  const item = (c, hidden) => {
    const inner = `<img src="${h(c.logo.src)}" alt="${hidden ? '' : h(c.logo.alt)}"${c.logo.width ? ` width="${c.logo.width}" height="${c.logo.height}"` : ''} loading="lazy" decoding="async">`;
    const attrs = `class="client__inner client__inner--logo" style="--s:${c.scale}"`;
    return `<li class="client">${c.url
      ? `<a href="${h(c.url)}" ${attrs} target="_blank" rel="noopener noreferrer"${hidden ? ' tabindex="-1"' : ''}>${inner}</a>`
      : `<span ${attrs}>${inner}</span>`}</li>`;
  };

  let logos = '';
  if (marquee) {
    // Each half of the track is wide enough to fill large screens; the second half is a visual duplicate for a seamless loop.
    const reps = Math.max(1, Math.ceil(12 / clients.length));
    const set = Array.from({ length: reps }, () => clients).flat();
    const dur = Math.round((set.length * 2.8) / s.speed * 10) / 10;
    logos = `<div class="clients__marquee" style="--dur:${dur}s" data-direction="${s.direction}" tabindex="0" role="region" aria-label="${h(heading)}">
          <div class="clients__track">
            <ul class="clients__set" role="list">${set.map((c, i) => item(c, i >= clients.length)).join('')}</ul>
            <ul class="clients__set" aria-hidden="true">${set.map(c => item(c, true)).join('')}</ul>
          </div>
        </div>`;
  } else if (hasLogos) {
    logos = `<div class="container"><ul class="clients__grid" role="list">${clients.map(c => item(c, false)).join('')}</ul></div>`;
  }

  return `
    <!-- Clients (managed in the admin panel) -->
    <section class="section clients clients--${s.logoStyle}${marquee ? ' clients--marquee' : ' clients--static'}${hasLogos ? ' clients--has-logos' : ''}${preview ? ' clients--preview' : ''}" id="clients" aria-labelledby="clientsTitle">
      <div class="container">
        <div class="clients__head">
          <div>
            ${eyebrow ? `<p class="eyebrow reveal">${h(eyebrow)}</p>` : ''}
            <h2 class="section__title clients__title reveal" id="clientsTitle" style="--d:.1s">${h(heading)}</h2>
          </div>
          <p class="clients__lead reveal" style="--d:.2s">${h(desc)}</p>
        </div>
        ${points.length ? `<ul class="clients__points reveal" role="list" style="--d:.25s">
          ${points.map(p => `<li class="clients__point"><span class="clients__check" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span><span>${h(p)}</span></li>`).join('\n          ')}
        </ul>` : ''}
      </div>
      ${logos ? `<div class="clients__body reveal" style="--d:.3s">
        ${logos}
      </div>` : ''}
    </section>`;
}

module.exports = { clientsSection };

'use strict';
const { h, paragraphs, formatDate, ICONS } = require('./html');
const { t, eventsBase } = require('./i18n');

function img(m, { sizes, cls = '', eager = false, alt } = {}) {
  if (!m) return '';
  return `<img src="${h(m.src)}"${m.srcset ? ` srcset="${h(m.srcset)}" sizes="${h(sizes || '100vw')}"` : ''} alt="${h(alt ?? m.alt ?? '')}"${m.width ? ` width="${m.width}" height="${m.height}"` : ''} ${eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}${cls ? ` class="${cls}"` : ''}>`;
}

function dateLabel(e, lang) {
  const s = t(lang);
  return e.date ? `<time datetime="${h(e.date)}">${h(formatDate(e.date, s.dateLocale))}</time>` : e.year ? `<span>${h(e.year)}</span>` : '';
}

function eventCard(e, lang, { index = 0, large = false } = {}) {
  const s = t(lang);
  const href = `${eventsBase(lang)}/${encodeURIComponent(e.slug)}`;
  return `<article class="event-card reveal${large ? ' event-card--large' : ''}" style="--d:${(index % 3) * 0.1}s">
            <a href="${href}" class="event-card__link" aria-label="${h(e.title)}">
              <div class="event-card__media">
                ${e.cover ? img(e.cover, { sizes: large ? '(max-width: 900px) 100vw, 66vw' : '(max-width: 900px) 100vw, 33vw' }) : '<div class="event-card__placeholder" aria-hidden="true"></div>'}
                ${e.category ? `<span class="badge">${h(e.category.name)}</span>` : ''}
              </div>
              <div class="event-card__body">
                <p class="event-card__date">${ICONS.calendar} ${dateLabel(e, lang)}${e.images.length ? ` <span class="event-card__dot">·</span> ${h(s.photos(e.images.length))}` : ''}</p>
                <h3>${h(e.title)}</h3>
                ${e.summary ? `<p class="event-card__summary">${h(e.summary)}</p>` : ''}
                <span class="event-card__more">${h(s.readMore)} ${ICONS.arrow}</span>
              </div>
            </a>
          </article>`;
}

function pageHero(lang, { eyebrow, title, lead, back }) {
  return `
    <section class="page-hero" data-seasonal-stage="page" id="top">
      <div class="hero__bg" aria-hidden="true"><div class="hero__glow"></div><div class="hero__grid"></div></div>
      <div class="container page-hero__inner">
        ${back ? `<a href="${back.href}" class="page-hero__back">${h(back.label)}</a>` : ''}
        <p class="eyebrow reveal"><span class="eyebrow__text" data-santa-anchor>${h(eyebrow)}</span></p>
        <h1 class="page-hero__title reveal" style="--d:.1s">${h(title)}</h1>
        ${lead ? `<p class="page-hero__lead reveal" style="--d:.2s">${lead}</p>` : ''}
      </div>
    </section>`;
}

function listBody(lang, { events, categories, activeCategory }) {
  const s = t(lang);
  const base = eventsBase(lang);
  const chips = categories.length > 1 ? `
        <nav class="chips reveal" aria-label="${h(s.eventsTitle)}">
          <a href="${base}" class="chip${!activeCategory ? ' is-active' : ''}"${!activeCategory ? ' aria-current="page"' : ''}>${h(s.allEvents)}</a>
          ${categories.map(c => `<a href="${base}?category=${encodeURIComponent(c.slug)}" class="chip${activeCategory === c.slug ? ' is-active' : ''}"${activeCategory === c.slug ? ' aria-current="page"' : ''}>${h(lang === 'fr' ? c.name_fr : c.name_en)}</a>`).join('\n          ')}
        </nav>` : '';
  return `${pageHero(lang, { eyebrow: s.eventsEyebrow, title: s.eventsTitle, lead: h(s.eventsLead) })}
    <section class="section events-list">
      <div class="container">${chips}
        ${events.length ? `<div class="event-grid">
          ${events.map((e, i) => eventCard(e, lang, { index: i, large: i === 0 && !activeCategory && events.length % 3 !== 0 })).join('\n          ')}
        </div>` : `<p class="events-empty reveal">${h(s.noEvents)}</p>`}
      </div>
    </section>`;
}

function detailBody(lang, e) {
  const s = t(lang);
  const meta = [
    e.category ? `<span class="badge badge--solid">${h(e.category.name)}</span>` : '',
    e.date || e.year ? `<span class="event-meta__item">${ICONS.calendar} ${dateLabel(e, lang)}</span>` : '',
    e.location ? `<span class="event-meta__item">${ICONS.pin.replace(/20/g, '16')} ${h(e.location)}</span>` : '',
  ].filter(Boolean).join('');
  const gallery = e.images.length ? `
    <section class="section event-gallery-section" aria-labelledby="galleryTitle">
      <div class="container">
        <div class="section__head">
          <p class="eyebrow reveal">${h(s.photos(e.images.length))}</p>
          <h2 class="section__title reveal" id="galleryTitle" style="--d:.1s">${h(s.gallery)}</h2>
        </div>
        <div class="masonry" data-gallery>
          ${e.images.map((m, i) => `<figure class="masonry__item reveal" style="--d:${(i % 3) * 0.08}s">
            <button type="button" class="masonry__btn" data-index="${i}" data-full="${h(m.full)}" data-caption="${h(m.caption || '')}" aria-label="${h(`${s.viewPhoto} ${i + 1} ${s.of} ${e.images.length}${m.alt ? `: ${m.alt}` : ''}`)}">
              ${img(m, { sizes: '(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 33vw' })}
            </button>
            ${m.caption ? `<figcaption>${h(m.caption)}</figcaption>` : ''}
          </figure>`).join('\n          ')}
        </div>
      </div>
    </section>` : '';
  const videos = e.videos.length ? `
    <section class="section section--light">
      <div class="container">
        <h2 class="section__title reveal">${h(s.videos)}</h2>
        <div class="event-videos">
          ${e.videos.map(v => `<figure class="video reveal"><video controls preload="metadata" playsinline src="${h(v.url)}"${v.mime ? ` type="${h(v.mime)}"` : ''}></video>${v.caption ? `<figcaption>${h(v.caption)}</figcaption>` : ''}</figure>`).join('\n          ')}
        </div>
      </div>
    </section>` : '';
  const docs = e.documents.length ? `
    <section class="section">
      <div class="container">
        <h2 class="section__title reveal">${h(s.documents)}</h2>
        <ul class="event-docs reveal">
          ${e.documents.map(d => `<li><a href="${h(d.url)}" target="_blank" rel="noopener" download>${ICONS.file}<span>${h(d.caption || d.filename)}</span><small>${h(s.download)}${d.bytes ? ` · ${(d.bytes / 1048576).toFixed(1)} MB` : ''}</small></a></li>`).join('\n          ')}
        </ul>
      </div>
    </section>` : '';
  return `
    <article class="event-detail">
      <header class="event-hero" data-seasonal-stage="page" id="top">
        ${e.cover ? `<div class="event-hero__media">${img(e.cover, { sizes: '100vw', eager: true })}</div>` : ''}
        <div class="event-hero__shade" aria-hidden="true"></div>
        <div class="container event-hero__inner">
          <a href="${eventsBase(lang)}" class="page-hero__back">${h(s.backToEvents)}</a>
          <p class="eyebrow eyebrow--light reveal"><span class="eyebrow__text" data-santa-anchor>${h(s.eventsTitle)}</span></p>
          <h1 class="event-hero__title reveal" style="--d:.1s">${h(e.title)}</h1>
          ${meta ? `<div class="event-meta reveal" style="--d:.2s">${meta}</div>` : ''}
        </div>
      </header>
      <section class="section event-story">
        <div class="container event-story__inner">
          <div class="event-story__text reveal">${paragraphs(e.description)}</div>
        </div>
      </section>
      ${gallery}
      ${videos}
      ${docs}
    </article>

  <div class="ev-lightbox" id="evLightbox" hidden role="dialog" aria-modal="true" aria-label="${h(s.gallery)}">
    <div class="ev-lightbox__stage">
      <img class="ev-lightbox__img" src="" alt="">
    </div>
    <p class="ev-lightbox__caption"></p>
    <p class="ev-lightbox__count" aria-live="polite"></p>
    <button type="button" class="ev-lightbox__btn ev-lightbox__prev" aria-label="${h(s.prev)}"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>
    <button type="button" class="ev-lightbox__btn ev-lightbox__next" aria-label="${h(s.next)}"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
    <button type="button" class="ev-lightbox__close" aria-label="${h(s.close)}">&times;</button>
  </div>`;
}

module.exports = { eventCard, listBody, detailBody, img };

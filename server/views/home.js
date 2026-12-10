'use strict';
const { h, ICONS } = require('./html');
const { t, eventsBase } = require('./i18n');
const { eventCard } = require('./events');
const { clientsSection } = require('./clients');
const { imgTag } = require('./layout');
const { md } = require('./markdown');

const LAYOUT_CLASS = { wide: 'gallery__item--wide', tall: 'gallery__item--tall', half: 'gallery__item--half', normal: '' };

/** Google Maps embed that loads only after consent (or when the visitor chooses to show it once). */
function mapEmbed(lang, query, { title }) {
  const fr = lang === 'fr';
  const src = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed&hl=${lang}`;
  const link = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  return `<div class="map map--consent reveal" data-consent-embed="thirdparty" data-src="${h(src)}" data-title="${h(title)}">
          <div class="map__placeholder">
            <p><strong>${fr ? 'Carte Google Maps' : 'Google Maps'}</strong></p>
            <p>${fr ? 'La carte est fournie par Google, qui peut déposer des témoins. Elle ne se charge qu\'avec votre accord.' : 'The map is provided by Google, which may set cookies. It loads only with your permission.'}</p>
            <p class="map__actions"><button type="button" class="btn btn--red" data-consent-load>${fr ? 'Afficher la carte' : 'Show the map'}</button>
              <a class="btn btn--ghost-dark" href="${h(link)}" target="_blank" rel="noopener noreferrer">${fr ? 'Ouvrir dans Google Maps' : 'Open in Google Maps'}</a></p>
            <p class="map__address">${h(query)}</p>
          </div>
        </div>`;
}

function quoteForm(lang, { services, formToken, delivery }) {
  const s = t(lang);
  const fr = lang === 'fr';
  return `<form class="form reveal" id="quoteForm" style="--d:.2s" method="post" action="/forms/quote" data-delivery="${h(delivery)}" novalidate>
          <h3>${h(s.form.title)}</h3>
          <input type="hidden" name="lang" value="${lang}">
          <input type="hidden" name="ft" value="${h(formToken)}">
          <div class="hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
          <div class="form__row">
            <label>${h(s.form.name)}<input type="text" name="name" required autocomplete="name" maxlength="120"></label>
            <label>${h(s.form.company)}<input type="text" name="company" autocomplete="organization" maxlength="160"></label>
          </div>
          <div class="form__row">
            <label>${h(s.form.phone)}<input type="tel" name="phone" required autocomplete="tel" maxlength="30"></label>
            <label>${h(s.form.email)}<input type="email" name="email" required autocomplete="email" maxlength="200"></label>
          </div>
          <div class="form__row">
            <label>${h(s.form.service)}
              <select name="service" required>
                <option value="">${h(s.form.choose)}</option>
                ${services.map(x => `<option>${h(x)}</option>`).join('\n                ')}
                <option>${h(s.form.services[s.form.services.length - 1])}</option>
              </select>
            </label>
            <label>${h(s.form.date)}<input type="date" name="date"></label>
          </div>
          <label>${h(s.form.location)}<input type="text" name="location" placeholder="${h(s.form.locationPh)}" maxlength="200"></label>
          <label>${h(s.form.details)}<textarea name="details" rows="4" required placeholder="${h(s.form.detailsPh)}" maxlength="5000"></textarea></label>
          <p class="form__privacy">${fr ? 'Nous utilisons ces renseignements uniquement pour répondre à votre demande.' : 'We use this information only to respond to your request.'} <a href="${fr ? '/fr/politique-de-confidentialite' : '/en/privacy-policy'}">${fr ? 'Politique de confidentialité' : 'Privacy Policy'}</a></p>
          <button type="submit" class="btn btn--red btn--lg btn--block">${h(s.form.submit)}</button>
          <p class="form__note" id="formNote" role="status" aria-live="polite"></p>
        </form>`;
}

/** Homepage body. Markup mirrors the original site so the approved design is unchanged; every text comes from the CMS. */
function homeBody(lang, d) {
  const { site, home, sections, events = [], clients = [], clientSettings, services = [], stats = [], fleet = [], faqs = [], formToken, legal } = d;
  const s = t(lang);
  const L = v => site.L(v, lang);
  const c = site.company;
  const fr = lang === 'fr';
  const careersHref = `/${lang}/${fr ? 'carrieres' : 'careers'}`;

  const render = {
    hero: () => {
      const hero = site.resolve(home.hero_image, lang);
      const bg = site.resolve(home.hero_background, lang);
      return `
    <!-- Hero -->
    <section class="hero" id="home" data-seasonal-stage="hero">
      <div class="hero__bg" aria-hidden="true">
        ${bg ? `<div class="hero__photo">${imgTag(bg, { alt: '', priority: false, lazy: false, sizes: '100vw' })}</div>` : ''}
        <div class="hero__glow"></div>
        <div class="hero__grid"></div>
      </div>
      <div class="container hero__inner">
        <div class="hero__copy">
          <p class="eyebrow reveal"><span class="eyebrow__text" data-santa-anchor>${h(L(home.hero_eyebrow))}</span></p>
          <h1 class="hero__title">
            <span class="line"><span>${h(L(home.hero_line1))}</span></span>
            <span class="line"><span class="red">${h(L(home.hero_line2))}</span></span>
          </h1>
          <p class="hero__lead reveal" style="--d:.5s">${h(L(home.hero_lead))}</p>
          <ul class="hero__tags reveal" style="--d:.65s">
            ${L(home.hero_tags).map(x => `<li>${h(x)}</li>`).join('')}
          </ul>
          <div class="hero__actions reveal" style="--d:.8s">
            <a href="${h(home.primary_href || '#quote')}" class="btn btn--red btn--lg">${h(L(home.primary_label))}
              ${ICONS.arrow}
            </a>
            ${home.phone_button ? `<a href="tel:${h(c.phone_e164)}" class="btn btn--ghost btn--lg">
              ${ICONS.phone}
              ${h(c.phone_display)}
            </a>` : ''}
          </div>
        </div>
        <div class="hero__visual" id="heroVisual">
          ${home.badge_visible ? `<div class="hero__badge reveal" style="--d:1s">
            <strong>${h(home.badge_value)}</strong>
            <span><span class="stars" aria-hidden="true">★★★★★</span>${h(L(home.badge_label))}</span>
          </div>` : ''}
          ${hero ? imgTag(hero, { alt: L(home.hero_image_alt), cls: 'hero__truck', priority: true, sizes: '(max-width: 900px) 100vw, 60vw' }).replace('<img ', `<img${hero.width ? '' : ' width="1100" height="707"'} `) : ''}
          <div class="hero__shadow" aria-hidden="true"></div>
        </div>
      </div>

      ${stats.length ? `<div class="container">
        <div class="stats">
          ${stats.map((st, i) => {
            const v = String(st.data.value);
            const num = /^\d+$/.test(v) && st.data.animate;
            const plain = num && Number(v) > 1900;
            const inner = num ? (plain ? `<span class="stat__num" data-count="${h(v)}" data-plain>${h(v)}</span>` : `<span class="stat__num"><span data-count="${h(v)}">${h(v)}</span>${h(st.data.suffix || '')}</span>`)
              : `<span class="stat__num">${h(v)}${st.data.suffix ? (st.data.suffix === '★' ? `<small>${h(st.data.suffix)}</small>` : h(st.data.suffix)) : ''}</span>`;
            return `<div class="stat reveal"${i ? ` style="--d:.${i}s"` : ''}>${inner}<span class="stat__label">${h(L(st.data.label))}</span></div>`;
          }).join('\n          ')}
        </div>
      </div>` : ''}
    </section>`;
    },
    marquee: () => {
      const words = L(home.marquee);
      return words.length ? `
    <!-- Marquee -->
    <div class="marquee" aria-hidden="true">
      <div class="marquee__track">
        ${[0, 1].map(() => words.map(m => `<span>${h(m)}</span><i>✦</i>`).join('')).join('\n        ')}
      </div>
    </div>` : '';
    },
    services: () => (services.length ? `
    <!-- Services -->
    <section class="section" id="services">
      <div class="container">
        <div class="section__head">
          <p class="eyebrow reveal">${h(L(home.services_eyebrow))}</p>
          <h2 class="section__title reveal" style="--d:.1s">${h(L(home.services_title))}</h2>
          <p class="section__lead reveal" style="--d:.2s">${h(L(home.services_lead))}</p>
        </div>
        <div class="services">
          ${services.map((sv, i) => {
            const img = site.resolve(sv.data.image, lang);
            const page = L(sv.data.body) ? `/${lang}/services/${encodeURIComponent(fr ? sv.slug_fr : sv.slug_en)}` : null;
            return `<article class="service reveal"${i ? ` style="--d:.${i % 4}s"` : ''}>
            <div class="service__img">${img ? imgTag(img, { alt: L(sv.data.image_alt), sizes: '(max-width: 600px) 100vw, (max-width: 1100px) 50vw, 25vw' }) : ''}</div>
            <div class="service__body">
              <span class="service__num">${String(i + 1).padStart(2, '0')}</span>
              <h3>${page ? `<a href="${page}" class="service__link">${h(L(sv.data.title))}</a>` : h(L(sv.data.title))}</h3>
              <p>${h(L(sv.data.summary))}</p>
            </div>
          </article>`;
          }).join('\n          ')}
        </div>
      </div>
    </section>
` : ''),
    about: () => {
      const photo = site.resolve(c.owner_photo, lang);
      return `
    <!-- About -->
    <section class="section section--dark" id="about">
      <div class="container about">
        <div class="about__media reveal">
          ${photo ? imgTag(photo, { alt: L(c.owner_photo_alt), cls: 'about__photo', sizes: '(max-width: 900px) 100vw, 45vw' }) : ''}
          ${c.owner_name ? `<div class="about__card">
            <strong>${h(c.owner_name)}</strong>
            <span>${h(L(c.owner_role))}</span>
          </div>` : ''}
          ${c.founded ? `<div class="about__since"><span>${h(s.since)}</span><strong>${h(c.founded)}</strong></div>` : ''}
        </div>
        <div class="about__copy">
          <p class="eyebrow reveal">${h(L(home.about_eyebrow))}</p>
          <h2 class="section__title reveal" style="--d:.1s">${h(L(home.about_title_a))} <span class="red">${h(L(home.about_title_b))}</span> ${h(L(home.about_title_c))}</h2>
          ${L(home.about_p1) ? `<p class="reveal" style="--d:.2s">${h(L(home.about_p1))}</p>` : ''}
          ${L(home.about_p2) ? `<p class="reveal" style="--d:.3s">${h(L(home.about_p2))}</p>` : ''}
          ${L(c.owner_bio) ? `<div class="about__bio reveal" style="--d:.3s">${md(L(c.owner_bio), {}, { headingOffset: 1 })}</div>` : ''}
          ${L(home.about_checks).length ? `<ul class="checks reveal" style="--d:.4s">
            ${L(home.about_checks).map(x => `<li>${h(x)}</li>`).join('\n            ')}
          </ul>` : ''}
          ${L(home.about_button) ? `<a href="${h(home.about_href || '#quote')}" class="btn btn--red reveal" style="--d:.5s">${h(L(home.about_button))}</a>` : ''}
        </div>
      </div>
    </section>
`;
    },
    clients: () => (clientSettings ? clientsSection(lang, clientSettings, clients) : ''),
    video: () => {
      const v = site.resolve(home.video_file, lang);
      if (!v) return '';
      const poster = site.resolve(home.video_poster, lang) || (v.poster ? { src: v.poster } : null);
      const type = /\.webm$/i.test(v.src) || v.mime === 'video/webm' ? 'video/webm' : 'video/mp4';
      const desc = L(home.video_description);
      return `
    <!-- Video -->
    <section class="section video-section">
      <div class="container">
        <div class="section__head section__head--center">
          <p class="eyebrow reveal">${h(L(home.video_eyebrow))}</p>
          <h2 class="section__title reveal" style="--d:.1s">${h(L(home.video_title))}</h2>
        </div>
        <div class="video reveal" style="--d:.2s">
          <video controls preload="none" playsinline${poster ? ` poster="${h(poster.src)}"` : ''}${desc ? ' aria-describedby="videoDesc"' : ''} aria-label="${h(L(home.video_title))}">
            <source src="${h(v.src)}" type="${type}">
            ${h(s.noVideo)}
          </video>
        </div>
        ${desc ? `<p class="video__desc reveal" id="videoDesc">${h(desc)}</p>` : ''}
      </div>
    </section>
`;
    },
    fleet: () => (fleet.length ? `
    <!-- Fleet -->
    <section class="section section--light" id="fleet">
      <div class="container">
        <div class="section__head">
          <p class="eyebrow reveal">${h(L(home.fleet_eyebrow))}</p>
          <h2 class="section__title reveal" style="--d:.1s">${h(L(home.fleet_title))}</h2>
          <p class="section__lead reveal" style="--d:.2s">${h(L(home.fleet_lead))}</p>
        </div>
        <div class="gallery">
          ${fleet.map((f, i) => {
            const img = site.resolve(f.data.photos[0], lang);
            if (!img) return '';
            const alt = L(f.data.alt) || img.alt || L(f.data.title);
            const cls = LAYOUT_CLASS[f.data.layout] || '';
            const d = i ? `.${String(i * 5).padStart(2, '0')}`.replace(/^\.0/, '.').replace(/0$/, '') : '';
            return `<button class="gallery__item ${cls} reveal"${i ? ` style="--d:${[0, '.1s', '.15s', '.2s', '.25s', '.3s'][i] || `.${Math.min(i, 9)}s`}"` : ''} data-full="${h(img.src)}" type="button" aria-label="${h(`${s.viewPhoto || 'View photo'}: ${alt}`)}">${imgTag(img, { alt, sizes: '(max-width: 600px) 100vw, 33vw' })}</button>`;
          }).join('\n          ')}
        </div>
      </div>
    </section>
` : ''),
    events: () => (events.length ? `
    <!-- Latest company events (featured, published, from the database) -->
    <section class="section events-home" id="events">
      <div class="container">
        <div class="section__head events-home__head">
          <div>
            <p class="eyebrow reveal">${h(L(home.events_eyebrow))}</p>
            <h2 class="section__title reveal" style="--d:.1s">${h(L(home.events_title))}</h2>
          </div>
          <a href="${eventsBase(lang)}" class="btn btn--ghost-dark reveal" style="--d:.2s">${h(s.viewAllEvents)} ${ICONS.arrow}</a>
        </div>
        <div class="event-grid event-grid--home">
          ${events.map((e, i) => eventCard(e, lang, { index: i, large: i === 0 && events.length !== 3 })).join('\n          ')}
        </div>
      </div>
    </section>
` : ''),
    faq: () => (faqs.length ? `
    <!-- FAQ -->
    <section class="section faq" id="faq">
      <div class="container">
        <div class="section__head">
          <p class="eyebrow reveal">${h(L(home.faq_eyebrow))}</p>
          <h2 class="section__title reveal" style="--d:.1s">${h(L(home.faq_title))}</h2>
        </div>
        <div class="faq__list reveal">
          ${faqs.map(f => `<details class="faq__item"><summary>${h(L(f.data.question))}</summary><div class="faq__a">${md(L(f.data.answer))}</div></details>`).join('\n          ')}
        </div>
      </div>
    </section>
` : ''),
    careers: () => `
    <!-- Careers -->
    <section class="careers" id="careers">
      <div class="container careers__inner">
        <div>
          <p class="eyebrow eyebrow--light reveal">${h(L(home.careers_eyebrow))}</p>
          <h2 class="reveal" style="--d:.1s">${h(L(home.careers_title))}</h2>
          <p class="reveal" style="--d:.2s">${h(L(home.careers_text))}</p>
        </div>
        <div class="careers__actions reveal" style="--d:.3s">
          ${site.careersEnabled ? `<a href="${careersHref}" class="btn btn--white btn--lg">${h(L(home.careers_button))}</a>`
            : `<a href="mailto:${h(c.careers_email || c.email)}?subject=${encodeURIComponent(s.applySubject)}" class="btn btn--white btn--lg">${h(s.applyEmail)}</a>`}
          <a href="tel:${h(c.phone_e164)}" class="btn btn--outline-white btn--lg">${h(s.callUs)}</a>
        </div>
      </div>
    </section>
`,
    quote: () => `
    <!-- Quote + contact -->
    <section class="section" id="quote">
      <div class="container contact" id="contact">
        <div class="contact__info">
          <p class="eyebrow reveal">${h(L(home.quote_eyebrow))}</p>
          <h2 class="section__title reveal" style="--d:.1s">${h(L(home.quote_title))}</h2>
          <p class="reveal" style="--d:.2s">${h(L(home.quote_text))}</p>
          <ul class="contact__list reveal" style="--d:.3s">
            <li><span class="contact__icon">${ICONS.phone.replace(/18/g, '20')}</span><div><small>${h(s.phone)}</small><a href="tel:${h(c.phone_e164)}">${h(c.phone_display)}</a></div></li>
            ${(c.phones || []).map(p => `<li><span class="contact__icon">${ICONS.phone.replace(/18/g, '20')}</span><div><small>${h(L(p.label) || s.phone)}</small><a href="tel:${h(p.e164)}">${h(p.display)}</a></div></li>`).join('')}
            <li><span class="contact__icon">${ICONS.mail}</span><div><small>${h(s.email)}</small><a href="mailto:${h(c.email)}">${h(c.email)}</a></div></li>
            <li><span class="contact__icon">${ICONS.pin}</span><div><small>${h(s.address)}</small><span>${h(`${c.street}, ${c.city}, ${c.region}`)}</span></div></li>
            <li><span class="contact__icon">${ICONS.clock}</span><div><small>${h(s.hours)}</small><span>${h(L(c.hours_text))}</span></div></li>
          </ul>
        </div>

        ${quoteForm(lang, { services: services.filter(x => x.data.in_quote_form !== false).map(x => L(x.data.title)), formToken, delivery: d.delivery })}
      </div>

      ${home.map_visible && c.map_query && d.mapsEnabled ? `<div class="container">
        ${mapEmbed(lang, c.map_query, { title: s.mapTitle })}
      </div>` : ''}
    </section>
`,
  };

  const body = sections.filter(x => x.visible).map(x => (render[x.key] ? render[x.key]() : '')).join('\n');
  return `${body}
  <div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="${h(s.viewPhoto || 'Photo')}" hidden>
    <button class="lightbox__close" aria-label="${h(s.close)}">&times;</button>
    <img src="data:," alt="">
  </div>`;
}

module.exports = { homeBody, mapEmbed, quoteForm };

'use strict';
/** Inner pages built from the CMS: services, fleet, careers, custom pages (content blocks) and legal pages. */
const { h, ICONS, formatDate } = require('./html');
const { t } = require('./i18n');
const { md } = require('./markdown');
const { imgTag } = require('./layout');
const { mapEmbed } = require('./home');

function crumbsNav(lang, crumbs) {
  if (!crumbs?.length) return '';
  return `<nav class="crumbs-nav" aria-label="${h(t(lang).breadcrumb)}"><ol>${crumbs.map((c, i) => `<li>${c.href && i < crumbs.length - 1 ? `<a href="${h(c.href)}">${h(c.label)}</a>` : `<span aria-current="page">${h(c.label)}</span>`}</li>`).join('')}</ol></nav>`;
}

function pageHero(lang, { eyebrow, title, lead, crumbs }) {
  return `
    <section class="page-hero" data-seasonal-stage="page" id="top">
      <div class="hero__bg" aria-hidden="true"><div class="hero__glow"></div><div class="hero__grid"></div></div>
      <div class="container page-hero__inner">
        ${crumbsNav(lang, crumbs)}
        ${eyebrow ? `<p class="eyebrow reveal"><span class="eyebrow__text" data-santa-anchor>${h(eyebrow)}</span></p>` : ''}
        <h1 class="page-hero__title reveal" style="--d:.1s">${h(title)}</h1>
        ${lead ? `<p class="page-hero__lead reveal" style="--d:.2s">${h(lead)}</p>` : ''}
      </div>
    </section>`;
}

const fmtBytes = b => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
function docList(lang, site, ids, title) {
  const s = t(lang);
  const docs = (ids || []).map(id => site.resolve(id, lang)).filter(Boolean);
  if (!docs.length) return '';
  return `<div class="docs">${title ? `<h2>${h(title)}</h2>` : ''}<ul class="docs__list">${docs.map(d => `<li><a href="${h(d.src)}" download>${ICONS.file}<span><strong>${h(d.title || d.filename || 'Document')}</strong><small>${h((d.mime || '').split('/').pop().replace('vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx').toUpperCase())} · ${d.bytes ? fmtBytes(d.bytes) : ''}</small></span><span class="docs__dl">${h(s.download)}</span></a></li>`).join('')}</ul></div>`;
}

function faqList(lang, site, items, title) {
  const L = v => site.L(v, lang);
  if (!items?.length) return '';
  return `<div class="faq">${title ? `<h2>${h(title)}</h2>` : ''}<div class="faq__list">${items.map(f => `<details class="faq__item"><summary>${h(L(f.q))}</summary><div class="faq__a">${md(L(f.a))}</div></details>`).join('')}</div></div>`;
}

// ---------- Services ----------
function servicesListBody(lang, { site, services, crumbs, seoIntro }) {
  const L = v => site.L(v, lang);
  const s = t(lang);
  const home = site.home;
  return `${pageHero(lang, { eyebrow: L(home.services_eyebrow), title: L(home.services_title), lead: seoIntro || L(home.services_lead), crumbs })}
    <section class="section">
      <div class="container">
        <div class="services services--page">
          ${services.map((sv, i) => {
            const img = site.resolve(sv.data.image, lang);
            const page = L(sv.data.body) ? `/${lang}/services/${encodeURIComponent(lang === 'fr' ? sv.slug_fr : sv.slug_en)}` : null;
            return `<article class="service reveal"${i ? ` style="--d:.${i % 4}s"` : ''}>
            <div class="service__img">${img ? imgTag(img, { alt: L(sv.data.image_alt), sizes: '(max-width: 600px) 100vw, 25vw' }) : ''}</div>
            <div class="service__body"><span class="service__num">${String(i + 1).padStart(2, '0')}</span>
              <h2 class="service__h">${page ? `<a href="${page}" class="service__link">${h(L(sv.data.title))}</a>` : h(L(sv.data.title))}</h2><p>${h(L(sv.data.summary))}</p></div>
          </article>`;
          }).join('\n')}
        </div>
        <p class="page-cta"><a class="btn btn--red btn--lg" href="/${lang}/#quote">${h(s.requestQuotation)} ${ICONS.arrow}</a></p>
      </div>
    </section>`;
}

function serviceDetailBody(lang, { site, service, crumbs }) {
  const L = v => site.L(v, lang);
  const s = t(lang);
  const d = service.data;
  const img = site.resolve(d.image, lang);
  return `${pageHero(lang, { eyebrow: L(site.home.services_eyebrow), title: L(d.title), lead: L(d.summary), crumbs })}
    <section class="section">
      <div class="container prose-grid">
        <div class="prose">
          ${md(L(d.body))}
          ${L(d.benefits).length ? `<h2>${h(s.benefits)}</h2><ul class="checks checks--dark">${L(d.benefits).map(b => `<li>${h(b)}</li>`).join('')}</ul>` : ''}
          ${faqList(lang, site, d.faqs, s.faqTitle)}
          ${docList(lang, site, d.documents, s.documents)}
        </div>
        <aside class="prose-aside">
          ${img ? imgTag(img, { alt: L(d.image_alt), cls: 'prose-aside__img', sizes: '(max-width: 900px) 100vw, 35vw' }) : ''}
          <div class="aside-card"><h2>${h(s.form.title)}</h2><p>${h(L(site.home.quote_text))}</p>
            <a class="btn btn--red btn--block" href="/${lang}/#quote">${h(s.requestQuotation)}</a>
            <a class="btn btn--ghost-dark btn--block" href="tel:${h(site.company.phone_e164)}">${ICONS.phone} ${h(site.company.phone_display)}</a></div>
        </aside>
      </div>
    </section>`;
}

// ---------- Fleet ----------
function fleetBody(lang, { site, items, categories, crumbs }) {
  const L = v => site.L(v, lang);
  const home = site.home;
  const catName = id => L(categories.find(c => String(c.id) === String(id))?.data.name);
  return `${pageHero(lang, { eyebrow: L(home.fleet_eyebrow), title: L(home.fleet_title), lead: L(home.fleet_lead), crumbs })}
    <section class="section section--light">
      <div class="container fleet-list">
        ${items.map(f => {
          const photos = f.data.photos.map(p => site.resolve(p, lang)).filter(Boolean);
          return `<article class="fleet-item reveal">
          <div class="fleet-item__media gallery">${photos.map((p, i) => `<button class="gallery__item${i === 0 ? ' gallery__item--wide' : ''}" data-full="${h(p.src)}" type="button" aria-label="${h(L(f.data.alt) || L(f.data.title))}">${imgTag(p, { alt: i === 0 ? (L(f.data.alt) || p.alt || L(f.data.title)) : (p.alt || L(f.data.title)), sizes: '(max-width: 900px) 100vw, 50vw' })}</button>`).join('')}</div>
          <div class="fleet-item__body">
            ${f.data.category ? `<span class="badge badge--solid">${h(catName(f.data.category))}</span>` : ''}
            <h2>${h(L(f.data.title))}</h2>
            ${md(L(f.data.description))}
            ${f.data.specs?.length ? `<dl class="specs">${f.data.specs.map(sp => `<div><dt>${h(L(sp.label))}</dt><dd>${h(L(sp.value))}</dd></div>`).join('')}</dl>` : ''}
          </div>
        </article>`;
        }).join('\n')}
      </div>
    </section>
    <div class="lightbox" id="lightbox" role="dialog" aria-modal="true" hidden><button class="lightbox__close" aria-label="${h(t(lang).close)}">&times;</button><img src="data:," alt=""></div>`;
}

// ---------- Careers ----------
function applicationForm(lang, { site, jobs, job, formToken, forms }) {
  const s = t(lang).career;
  const privacyHref = site.legal?.privacy?.href || (lang === 'fr' ? '/fr/politique-de-confidentialite' : '/en/privacy-policy');
  const L = v => site.L(v, lang);
  const open = jobs.filter(j => !j.data.closed);
  return `<form class="form" id="applyForm" method="post" action="/forms/apply" enctype="multipart/form-data" novalidate>
      <h2 class="form__h">${h(s.applyOnline)}</h2>
      <input type="hidden" name="lang" value="${lang}"><input type="hidden" name="ft" value="${h(formToken)}">
      <div class="hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
      <div class="form__row">
        <label>${h(s.name)}<input type="text" name="name" required autocomplete="name" maxlength="120"></label>
        <label>${h(s.phone)}<input type="tel" name="phone" required autocomplete="tel" maxlength="30"></label>
      </div>
      <div class="form__row">
        <label>${h(s.email)}<input type="email" name="email" required autocomplete="email" maxlength="200"></label>
        <label>${h(s.position)}
          <select name="job_id">
            ${job ? '' : `<option value="">${h(s.general)}</option>`}
            ${open.map(j => `<option value="${j.id}"${job && job.id === j.id ? ' selected' : ''}>${h(L(j.data.title))}</option>`).join('')}
          </select></label>
      </div>
      ${forms.license_classes?.length ? `<label>${h(s.licence)}<select name="license"><option value="">—</option>${forms.license_classes.map(c => `<option>${h(c)}</option>`).join('')}</select></label>` : ''}
      <label>${h(s.message)}<textarea name="message" rows="4" maxlength="5000" placeholder="${h(s.messagePh)}"></textarea></label>
      <label>${h(s.resume)}${forms.resume_required ? ' *' : ''}<input type="file" name="resume" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"${forms.resume_required ? ' required' : ''}></label>
      <p class="form__privacy">${h(s.privacy)} <a href="${h(privacyHref)}">${h(t(lang).privacyLink)}</a></p>
      <button type="submit" class="btn btn--red btn--lg btn--block">${h(s.submit)}</button>
      <p class="form__note" role="status" aria-live="polite"></p>
    </form>`;
}

function careersBody(lang, { site, jobs, crumbs, formToken, forms }) {
  const fr = lang === 'fr';
  const s = t(lang).career;
  const L = v => site.L(v, lang);
  const home = site.home;
  const base = fr ? '/fr/carrieres' : '/en/careers';
  return `${pageHero(lang, { eyebrow: L(home.careers_eyebrow), title: L(home.careers_title), lead: L(home.careers_text), crumbs })}
    <section class="section">
      <div class="container prose-grid">
        <div>
          <h2 class="section__title section__title--sm">${h(s.openPositions)}</h2>
          ${jobs.length ? `<ul class="jobs">${jobs.map(j => `<li class="job${j.data.closed ? ' job--closed' : ''}"><a href="${base}/${encodeURIComponent(fr ? j.slug_fr : j.slug_en)}">
            <strong>${h(L(j.data.title))}</strong><span>${h([L(j.data.location), j.data.closed ? s.positionFilled : ''].filter(Boolean).join(' · '))}</span>
            ${L(j.data.summary) ? `<p>${h(L(j.data.summary))}</p>` : ''}</a></li>`).join('')}</ul>`
            : `<p class="muted">${h(s.noPositions)}</p>`}
          <p><a href="tel:${h(site.company.phone_e164)}" class="btn btn--ghost-dark">${ICONS.phone} ${h(site.company.phone_display)}</a></p>
        </div>
        ${forms.careers_form ? applicationForm(lang, { site, jobs, formToken, forms }) : `<div class="aside-card"><p>${h(s.applyByEmail)} <a href="mailto:${h(site.company.careers_email || site.company.email)}">${h(site.company.careers_email || site.company.email)}</a></p></div>`}
      </div>
    </section>`;
}

function jobBody(lang, { site, job, jobs, crumbs, formToken, forms }) {
  const fr = lang === 'fr';
  const s = t(lang).career;
  const types = t(lang).jobType;
  const L = v => site.L(v, lang);
  const d = job.data;
  return `${pageHero(lang, { eyebrow: L(site.home.careers_eyebrow), title: L(d.title), lead: [L(d.location), types[d.employment_type] || types.OTHER].filter(Boolean).join(' · '), crumbs })}
    <section class="section">
      <div class="container prose-grid">
        <div class="prose">
          ${d.closed ? `<p class="notice">${h(s.filledNotice)}</p>` : ''}
          ${md(L(d.description))}
          ${L(d.requirements).length ? `<h2>${h(s.requirements)}</h2><ul>${L(d.requirements).map(r => `<li>${h(r)}</li>`).join('')}</ul>` : ''}
          ${d.date_posted ? `<p class="muted small">${h(s.postedOn)} ${h(formatDate(d.date_posted, fr ? 'fr-CA' : 'en-CA'))}</p>` : ''}
        </div>
        ${forms.careers_form ? applicationForm(lang, { site, jobs, job: d.closed ? null : job, formToken, forms }) : ''}
      </div>
    </section>`;
}

// ---------- Custom pages (content blocks) ----------
function blocksHtml(lang, site, blocks, extras = {}) {
  const L = v => site.L(v, lang);
  return (blocks || []).map(b => {
    switch (b.type) {
      case 'heading': return `<h${b.level === '3' ? 3 : 2}>${h(L(b.text))}</h${b.level === '3' ? 3 : 2}>`;
      case 'paragraph': return md(L(b.text));
      case 'image': { const i = site.resolve(b.image, lang); return i ? `<figure class="block-figure">${imgTag(i, { alt: L(b.alt) || i.alt || '', sizes: '(max-width: 900px) 100vw, 800px' })}${L(b.caption) ? `<figcaption>${h(L(b.caption))}</figcaption>` : ''}</figure>` : ''; }
      case 'video': {
        const v = site.resolve(b.video, lang); if (!v) return '';
        const p = site.resolve(b.poster, lang) || (v.poster ? { src: v.poster } : null);
        return `<figure class="block-figure"><video controls preload="none" playsinline${p ? ` poster="${h(p.src)}"` : ''}><source src="${h(v.src)}" type="${/webm/.test(v.mime || v.src) ? 'video/webm' : 'video/mp4'}"></video>${L(b.caption) ? `<figcaption>${h(L(b.caption))}</figcaption>` : ''}</figure>`;
      }
      case 'gallery': { const imgs = (b.images || []).map(x => site.resolve(x, lang)).filter(Boolean); return imgs.length ? `<div class="gallery block-gallery">${imgs.map(i => `<button class="gallery__item" type="button" data-full="${h(i.src)}" aria-label="${h(i.alt || t(lang).viewPhoto)}">${imgTag(i, { alt: i.alt || '', sizes: '(max-width: 600px) 100vw, 33vw' })}</button>`).join('')}</div>` : ''; }
      case 'button': return `<p><a class="btn btn--${h(b.style || 'red')}" href="${h(b.href)}"${/^https?:/.test(b.href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${h(L(b.label))}</a></p>`;
      case 'documents': return docList(lang, site, b.documents, L(b.title));
      case 'faq': return faqList(lang, site, b.items, L(b.title));
      case 'map': return site.consentConfig.categories.find(c => c.key === 'thirdparty')?.active ? mapEmbed(lang, b.query, { title: b.query }) : '';
      case 'cta': return `<div class="block-cta"><h2>${h(L(b.title))}</h2>${L(b.text) ? `<p>${h(L(b.text))}</p>` : ''}${L(b.label) && b.href ? `<a class="btn btn--white btn--lg" href="${h(b.href)}">${h(L(b.label))}</a>` : ''}</div>`;
      case 'contact': { const c = site.company; return `<div class="aside-card">${L(b.title) ? `<h2>${h(L(b.title))}</h2>` : ''}<p><a href="tel:${h(c.phone_e164)}">${h(c.phone_display)}</a><br><a href="mailto:${h(c.email)}">${h(c.email)}</a><br>${h(`${c.street}, ${c.city}, ${c.region} ${c.postal || ''}`)}</p></div>`; }
      case 'section': return extras.section ? extras.section(b.section) : '';
      default: return '';
    }
  }).join('\n');
}

function customPageBody(lang, { site, page, crumbs, extras }) {
  const L = v => site.L(v, lang);
  return `${pageHero(lang, { title: L(page.data.title), lead: L(page.data.intro), crumbs })}
    <section class="section">
      <div class="container prose prose--page">
        ${blocksHtml(lang, site, page.data.blocks, extras)}
      </div>
    </section>
    <div class="lightbox" id="lightbox" role="dialog" aria-modal="true" hidden><button class="lightbox__close" aria-label="${h(t(lang).close)}">&times;</button><img src="data:," alt=""></div>`;
}

// ---------- Legal pages ----------
function legalBody(lang, { site, page, tokens, crumbs }) {
  const L = v => site.L(v, lang);
  const fr = lang === 'fr';
  const d = page.data;
  const date = d.effective_date ? formatDate(d.effective_date, fr ? 'fr-CA' : 'en-CA') : '';
  const s = t(lang).legal;
  const meta = `${h(s.version)} ${h(d.version)}${date ? ` · ${h(s.effective)} ${h(date)}` : ''}`;
  return `${pageHero(lang, { title: L(d.title), crumbs })}
    <section class="section">
      <div class="container prose prose--legal">
        <p class="legal-meta">${meta}</p>
        ${md(L(d.body), { ...tokens, version: d.version, effective_date: date || s.dateTbc })}
        ${page.system_key === 'cookies' ? `<p><button type="button" class="btn btn--red" data-consent-open>${h(t(lang).cookieSettings)}</button></p>` : ''}
      </div>
    </section>`;
}

module.exports = { pageHero, crumbsNav, servicesListBody, serviceDetailBody, fleetBody, careersBody, jobBody, customPageBody, blocksHtml, legalBody, docList };

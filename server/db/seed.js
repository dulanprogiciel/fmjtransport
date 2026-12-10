'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ensureUser } = require('../lib/auth');
const { imageSize } = require('../lib/files');
const { tx } = require('./index');
const { STRINGS } = require('../views/i18n');
const { LEGAL_PAGES } = require('../lib/legal-defaults');
const { isPlaceholderPassword, passwordProblems } = require('../lib/security');

const SEED_DIR = path.join(__dirname, '..', '..', 'seed', 'events', 'christmas-2026');

const CATEGORIES = [
  { slug: 'company-celebrations', name_en: 'Company Celebrations', name_fr: "Célébrations d'entreprise", sort_order: 1 },
  { slug: 'staff-appreciation', name_en: 'Staff Appreciation', name_fr: 'Reconnaissance du personnel', sort_order: 2 },
  { slug: 'corporate-activities', name_en: 'Corporate Activities', name_fr: 'Activités corporatives', sort_order: 3 },
];

// Neutral descriptions only: nobody in the photos is named.
const PHOTOS = [
  { file: 'christmas-2026-01-group-dinner.jpg', cover: true,
    alt_en: 'The FMJ Transport team gathered around a long dinner table at the 2026 Christmas celebration',
    alt_fr: "L'équipe de FMJ Transport réunie autour d'une grande table lors de la célébration de Noël 2026" },
  { file: 'christmas-2026-02.jpg', alt_en: 'Guests raising a toast during the FMJ Transport Christmas dinner', alt_fr: 'Des invités portent un toast pendant le souper de Noël de FMJ Transport' },
  { file: 'christmas-2026-03.jpg', alt_en: 'Four guests smiling at a table during the FMJ Transport Christmas celebration', alt_fr: 'Quatre invités souriants à une table lors de la célébration de Noël de FMJ Transport' },
  { file: 'christmas-2026-04.jpg', alt_en: 'Two guests sharing a moment at the FMJ Transport Christmas dinner', alt_fr: 'Deux invités partagent un moment au souper de Noël de FMJ Transport' },
  { file: 'christmas-2026-05.jpg', alt_en: 'Two guests posing together at the FMJ Transport Christmas celebration', alt_fr: 'Deux invités posent ensemble lors de la célébration de Noël de FMJ Transport' },
];

const EVENT = {
  en: {
    title: 'FMJ Transport — Christmas Celebration 2026',
    summary: 'An evening of friendship, appreciation and laughter with the FMJ Transport family.',
    description: `The festive season is a special opportunity to bring the FMJ Transport family together and celebrate the people who contribute to our journey.

Our 2026 Christmas celebration was an evening filled with friendship, appreciation, laughter and memorable moments. Beyond our daily operations, we value the relationships, teamwork and dedication that keep FMJ Transport moving forward.

As we celebrate the holiday season, we extend our warmest wishes to our team, customers, business partners and their families.

Merry Christmas and Happy Holidays from everyone at FMJ Transport.`,
    seo_title: 'Christmas Celebration 2026 | FMJ Transport',
    seo_description: 'Photos from the FMJ Transport 2026 Christmas celebration: an evening of friendship, appreciation and laughter with our team.',
  },
  fr: {
    title: 'FMJ Transport — Célébration de Noël 2026',
    summary: 'Une soirée de convivialité, de reconnaissance et de rires avec la grande famille de FMJ Transport.',
    description: `Le temps des Fêtes est une occasion privilégiée de réunir la grande famille de FMJ Transport et de célébrer les personnes qui contribuent à notre parcours.

Notre célébration de Noël 2026 a été une soirée remplie de convivialité, de reconnaissance, de rires et de moments mémorables. Au-delà de nos activités quotidiennes, nous accordons une grande importance aux relations humaines, au travail d'équipe et au dévouement qui permettent à FMJ Transport d'aller de l'avant.

En cette période festive, nous adressons nos meilleurs vœux à notre équipe, à nos clients, à nos partenaires d'affaires ainsi qu'à leurs familles.

Joyeux Noël et joyeuses Fêtes de la part de toute l'équipe de FMJ Transport.`,
    seo_title: 'Célébration de Noël 2026 | FMJ Transport',
    seo_description: 'Photos de la célébration de Noël 2026 de FMJ Transport : une soirée de convivialité, de reconnaissance et de rires avec notre équipe.',
  },
};

/** Idempotent: safe on every start. Seeds only what is missing and never overwrites admin edits. */
function seed({ db, config, seasonal, events, settings, clients, content, log = () => {} }) {
  seasonal.ensure();
  const addedClients = clients.seedInitial();
  if (addedClients) log(`Added ${addedClients} Trusted Clients.`);

  if (config.admin.email && config.admin.password) {
    // Only creates the account when it does not exist yet: an existing administrator password is never overwritten.
    const problems = passwordProblems(config.admin.password, { email: config.admin.email });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(String(config.admin.email).trim().toLowerCase())) { /* keep the existing account */ }
    else if (config.isProd && (problems.length || isPlaceholderPassword(config.admin.password))) log(`ADMIN_PASSWORD is too weak or is a placeholder (${problems.join('; ') || 'placeholder'}); admin user not created. Use npm run create-admin.`);
    else if (config.admin.password.length < 12) log('ADMIN_PASSWORD must be at least 12 characters; admin user not created.');
    else {
      const id = ensureUser(db, { email: String(config.admin.email).trim().toLowerCase(), password: config.admin.password, name: config.admin.name, role: 'admin' });
      if (isPlaceholderPassword(config.admin.password)) db.prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(id);
    }
  } else if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
    log('No admin user yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env, or run: npm run create-admin');
  }

  for (const c of CATEGORIES) {
    db.prepare('INSERT OR IGNORE INTO event_categories (slug, name_en, name_fr, sort_order) VALUES (?, ?, ?, ?)').run(c.slug, c.name_en, c.name_fr, c.sort_order);
  }

  if (content) seedContent({ db, settings, content, log });

  if (!config.seedDemoContent || settings.get('seed:christmas-2026')) return;
  if (!fs.existsSync(SEED_DIR)) return;

  tx(db, () => {
    const mediaIds = [];
    let coverId = null;
    const destDir = path.join(config.publicMediaDir, 'events', 'christmas-2026');
    fs.mkdirSync(destDir, { recursive: true });
    for (const p of PHOTOS) {
      const buf = fs.readFileSync(path.join(SEED_DIR, p.file));
      const checksum = crypto.createHash('sha256').update(buf).digest('hex');
      let row = db.prepare('SELECT id FROM media WHERE checksum_sha256 = ?').get(checksum);
      if (!row) {
        fs.copyFileSync(path.join(SEED_DIR, p.file), path.join(destDir, p.file));
        const dims = imageSize(buf) || {};
        const id = db.prepare(`INSERT INTO media (storage, resource_type, local_path, original_filename, mime_type, format, width, height, bytes, checksum_sha256, alt_en, alt_fr)
          VALUES ('local', 'image', ?, ?, 'image/jpeg', 'jpg', ?, ?, ?, ?, ?, ?)`)
          .run(`events/christmas-2026/${p.file}`, p.file, dims.width ?? null, dims.height ?? null, buf.length, checksum, p.alt_en, p.alt_fr).lastInsertRowid;
        row = { id: Number(id) };
      }
      mediaIds.push(row.id);
      if (p.cover) coverId = row.id;
    }
    const cat = db.prepare("SELECT id FROM event_categories WHERE slug = 'company-celebrations'").get();
    // Draft until an administrator confirms photo permission and publishes. Date and location left empty on purpose.
    events.create({
      category_id: cat?.id, event_year: 2026, event_date: null, location: null, featured: true, photo_permission_confirmed: false,
      translations: EVENT, media: { images: mediaIds, cover_media_id: coverId },
    }, null);
    settings.set('seed:christmas-2026', { seededAt: new Date().toISOString() });
  });
  log('Seeded the draft "Christmas Celebration 2026" event with 5 photos.');
}

/**
 * V4 content seed: copies the approved V3 homepage content (services, fleet, statistics, menu) into the CMS
 * and adds the four legal pages, so everything becomes editable without changing what visitors see.
 * Runs once (flag seed:content-v4) and per item checks for an existing system_key, so it never duplicates or overwrites.
 */
const SERVICE_IMAGES = ['fmj-truck-01-side.jpg', 'fmj-montreal-night-03.jpg', 'fmj-truck-01-rear-angle.jpg', 'fmj-montreal-night.jpg'];
const SERVICE_KEYS = ['bulk-transport', 'excavation', 'asphalt-milling', 'snow-removal'];
const SERVICE_SLUGS = [['bulk-heavy-transport', 'transport-lourd-et-en-vrac'], ['excavation', 'excavation'], ['asphalt-milling', 'asphalte-et-planage'], ['snow-removal', 'deneigement']];
const FLEET = [['wide', 'fmj-montreal-night-02.jpg'], ['tall', 'fmj-truck-01-front.jpg'], ['normal', 'fmj-black-truck.jpg'], ['normal', 'fmj-truck-01-rear.jpg'], ['half', 'fmj-montreal-night.jpg'], ['half', 'fmj-truck-01-side.jpg']];
const FLEET_TITLES = [['FMJ truck in Old Montreal at night', 'Camion FMJ dans le Vieux-Montréal la nuit'], ['FMJ dump truck, front view', 'Camion à benne FMJ, vue avant'], ['Black FMJ truck downtown', 'Camion FMJ noir au centre-ville'], ['FMJ dump truck, rear view', 'Camion à benne FMJ, vue arrière'], ['FMJ truck by the Jacques Cartier Bridge', 'Camion FMJ près du pont Jacques-Cartier'], ['FMJ dump truck, side view', 'Camion à benne FMJ, vue latérale']];

function seedContent({ db, settings, content, log }) {
  if (settings.get('seed:content-v4')) return;
  const EN = STRINGS.en, FR = STRINGS.fr;
  const has = (collection, key) => db.prepare('SELECT 1 FROM content_items WHERE collection = ? AND system_key = ?').get(collection, key);
  const add = (collection, key, data, opts = {}) => { if (!has(collection, key)) content.create(collection, data, null, { status: 'published', systemKey: key, ...opts }); };
  const tr = (en, fr) => ({ en, fr });
  tx(db, () => {
    EN.services.forEach((sv, i) => add('services', SERVICE_KEYS[i], {
      data: { title: tr(sv[0], FR.services[i][0]), summary: tr(sv[1], FR.services[i][1]), image: `/assets/img/${SERVICE_IMAGES[i]}`, image_alt: tr(sv[2], FR.services[i][2]), show_on_home: true, in_quote_form: true },
      slug_en: SERVICE_SLUGS[i][0], slug_fr: SERVICE_SLUGS[i][1],
    }, { sortOrder: i + 1 }));
    FLEET.forEach(([layout, img], i) => add('fleet', `fleet-${i + 1}`, {
      data: { title: tr(FLEET_TITLES[i][0], FLEET_TITLES[i][1]), photos: [`/assets/img/${img}`], alt: tr(EN.fleetAlts[i], FR.fleetAlts[i]), layout },
    }, { sortOrder: i + 1 }));
    const stats = [['2009', '', true], ['40', '+', true], ['24/7', '', false], ['4.5', '★', false]];
    stats.forEach(([value, suffix, animate], i) => add('stats', `stat-${i + 1}`, { data: { value, suffix, label: tr(EN.stats[i], FR.stats[i]), animate } }, { sortOrder: i + 1 }));

    const navSetting = settings.get('navigation');
    const nav = [
      ['home', { label: tr(EN.nav.home, FR.nav.home), type: 'section', target: 'home' }],
      ['services', { label: tr(EN.nav.services, FR.nav.services), type: 'section', target: 'services' }],
      ['about', { label: tr(EN.nav.about, FR.nav.about), type: 'section', target: 'about' }],
      ['fleet', { label: tr(EN.nav.fleet, FR.nav.fleet), type: 'section', target: 'fleet' }],
      ['events', { label: tr(navSetting.eventsLink.label_en, navSetting.eventsLink.label_fr), type: 'events', target: '' }, navSetting.eventsLink.enabled ? 'published' : 'hidden'],
      ['careers', { label: tr(EN.nav.careers, FR.nav.careers), type: 'section', target: 'careers' }],
      ['contact', { label: tr(EN.nav.contact, FR.nav.contact), type: 'section', target: 'contact' }],
      ['quote', { label: tr(EN.quoteCta, FR.quoteCta), type: 'section', target: 'quote', button: true }],
    ];
    nav.forEach(([key, data, status], i) => add('nav', key, { data }, { sortOrder: i + 1, ...(status ? { status } : {}) }));

    for (const page of LEGAL_PAGES) {
      add('legal', page.key, { data: { title: page.title, version: '1.0', effective_date: '', approved: false, body: page.body, seo_description: page.seo_description }, slug_en: page.slug_en, slug_fr: page.slug_fr });
    }

    // Homepage events section and limit follow the V3 navigation setting.
    if (!Array.isArray(settings.get('homeSections'))) {
      const sections = content.getHomeSections().map(s => (s.key === 'events' ? { ...s, visible: navSetting.homepageEventsSection.enabled !== false } : s));
      content.saveHomeSections(sections, null);
      const pos = settings.get('trustedClients')?.position;
      if (pos) content.moveClientsSection(pos);
    }
    const home = content.getSingleton('home');
    if (Number(home.events_limit) !== Number(navSetting.homepageEventsSection.limit)) content.saveSingleton('home', { events_limit: navSetting.homepageEventsSection.limit }, null, { note: 'From the V3 navigation setting' });
    settings.set('seed:content-v4', { seededAt: new Date().toISOString() });
  });
  log('Copied the approved homepage content into the content manager and added the legal pages (V4).');
}

module.exports = { seed, seedContent, CATEGORIES, PHOTOS };

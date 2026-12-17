'use strict';
/**
 * Content model for the CMS. The admin panel builds its editors from these definitions and the server validates every
 * save against them, so only known fields are stored (no mass assignment) and every field has a type and a size limit.
 *
 * Field types: text, textarea, markdown, number, bool, select, link, email, tel, image, images, video, documents, list,
 * repeater, blocks, color, date. "i18n: true" stores { en, fr }.
 */
const { STRINGS } = require('../views/i18n');

const EN = STRINGS.en, FR = STRINGS.fr;
const tr = (en, fr) => ({ en, fr });

const SEO_FIELDS = [
  { key: 'seo_title', type: 'text', i18n: true, max: 70, label: 'SEO title', help: 'Shown in Google results and the browser tab. About 50 to 60 characters. Leave empty to use the title.', group: 'SEO' },
  { key: 'seo_description', type: 'textarea', i18n: true, max: 170, label: 'Meta description', help: 'About 120 to 160 characters. Leave empty to use the summary.', group: 'SEO' },
  { key: 'og_image', type: 'image', label: 'Social sharing image', help: '1200 × 630 px recommended. Leave empty to use the main image or the website default.', group: 'SEO' },
  { key: 'noindex', type: 'bool', label: 'Hide this page from search engines (noindex)', group: 'SEO' },
];

const BLOCKS = {
  heading: { label: 'Heading', fields: [{ key: 'level', type: 'select', options: ['2', '3'], default: '2', label: 'Level' }, { key: 'text', type: 'text', i18n: true, max: 160, label: 'Text', required: true }] },
  paragraph: { label: 'Text', fields: [{ key: 'text', type: 'markdown', i18n: true, max: 20000, label: 'Text', help: '## heading, - list item, **bold**, [link](https://…). Blank line between paragraphs.' }] },
  image: { label: 'Image', fields: [{ key: 'image', type: 'image', label: 'Image', required: true }, { key: 'alt', type: 'text', i18n: true, max: 250, label: 'Alternative text' }, { key: 'caption', type: 'text', i18n: true, max: 250, label: 'Caption' }] },
  video: { label: 'Video', fields: [{ key: 'video', type: 'video', label: 'Video (MP4 or WebM)', required: true }, { key: 'poster', type: 'image', label: 'Poster image' }, { key: 'caption', type: 'text', i18n: true, max: 250, label: 'Caption / description' }] },
  gallery: { label: 'Image gallery', fields: [{ key: 'images', type: 'images', label: 'Images', required: true }] },
  button: { label: 'Button', fields: [{ key: 'label', type: 'text', i18n: true, max: 60, label: 'Label', required: true }, { key: 'href', type: 'link', label: 'Link', required: true }, { key: 'style', type: 'select', options: ['red', 'dark', 'ghost-dark'], default: 'red', label: 'Style' }] },
  documents: { label: 'Documents', fields: [{ key: 'title', type: 'text', i18n: true, max: 120, label: 'Title' }, { key: 'documents', type: 'documents', label: 'Approved public documents (PDF, DOCX, TXT)', required: true }] },
  faq: { label: 'FAQ', fields: [{ key: 'title', type: 'text', i18n: true, max: 120, label: 'Title' }, { key: 'items', type: 'repeater', label: 'Questions', fields: [{ key: 'q', type: 'text', i18n: true, max: 250, label: 'Question', required: true }, { key: 'a', type: 'markdown', i18n: true, max: 4000, label: 'Answer', required: true }] }] },
  map: { label: 'Map', fields: [{ key: 'query', type: 'text', max: 200, label: 'Address or place (Google Maps)', required: true, help: 'Loaded only after the visitor accepts third-party services.' }] },
  cta: { label: 'Call to action', fields: [{ key: 'title', type: 'text', i18n: true, max: 120, label: 'Title', required: true }, { key: 'text', type: 'textarea', i18n: true, max: 600, label: 'Text' }, { key: 'label', type: 'text', i18n: true, max: 60, label: 'Button label' }, { key: 'href', type: 'link', label: 'Button link' }] },
  contact: { label: 'Contact information', fields: [{ key: 'title', type: 'text', i18n: true, max: 120, label: 'Title' }] },
  section: { label: 'Reusable website section', fields: [{ key: 'section', type: 'select', options: ['services', 'clients', 'events', 'fleet', 'quote', 'careers', 'faq'], label: 'Section', required: true }] },
};

const COLLECTIONS = {
  services: {
    label: 'Services', singular: 'service', slugs: true, routes: { en: '/en/services/', fr: '/fr/services/' }, statuses: ['draft', 'published', 'hidden', 'archived'],
    titleField: 'title',
    fields: [
      { key: 'title', type: 'text', i18n: true, max: 120, required: true, label: 'Service name' },
      { key: 'summary', type: 'textarea', i18n: true, max: 400, label: 'Short description (homepage card)' },
      { key: 'body', type: 'markdown', i18n: true, max: 20000, label: 'Full description (service page)', help: 'When filled in, the service gets its own page with this text. Leave empty to show the card only.' },
      { key: 'image', type: 'image', label: 'Photo' },
      { key: 'image_alt', type: 'text', i18n: true, max: 250, label: 'Photo alternative text' },
      { key: 'benefits', type: 'list', i18n: true, max: 160, maxItems: 12, label: 'Benefits' },
      { key: 'faqs', type: 'repeater', label: 'Service FAQs', fields: [{ key: 'q', type: 'text', i18n: true, max: 250, label: 'Question', required: true }, { key: 'a', type: 'markdown', i18n: true, max: 4000, label: 'Answer', required: true }] },
      { key: 'documents', type: 'documents', label: 'Documents (approved public files)' },
      { key: 'show_on_home', type: 'bool', default: true, label: 'Show on the homepage' },
      { key: 'in_quote_form', type: 'bool', default: true, label: 'Offer in the quote form' },
      ...SEO_FIELDS,
    ],
  },
  fleet: {
    label: 'Fleet', singular: 'vehicle or photo', statuses: ['published', 'hidden', 'archived'], titleField: 'title',
    fields: [
      { key: 'title', type: 'text', i18n: true, max: 120, required: true, label: 'Name (e.g. Tri-axle dump truck)' },
      { key: 'category', type: 'select', optionsFrom: 'fleetCategories', label: 'Category' },
      { key: 'photos', type: 'images', label: 'Photos (the first one is shown in the homepage gallery)', required: true },
      { key: 'alt', type: 'text', i18n: true, max: 250, label: 'Main photo alternative text' },
      { key: 'layout', type: 'select', options: ['normal', 'wide', 'tall', 'half'], default: 'normal', label: 'Gallery tile shape' },
      { key: 'description', type: 'markdown', i18n: true, max: 6000, label: 'Description' },
      { key: 'specs', type: 'repeater', label: 'Specifications', fields: [{ key: 'label', type: 'text', i18n: true, max: 80, label: 'Specification', required: true }, { key: 'value', type: 'text', i18n: true, max: 120, label: 'Value', required: true }] },
    ],
  },
  fleetCategories: {
    label: 'Fleet categories', singular: 'category', statuses: ['published', 'hidden'], titleField: 'name',
    fields: [{ key: 'name', type: 'text', i18n: true, max: 80, required: true, label: 'Category name' }],
  },
  stats: {
    label: 'Homepage statistics', singular: 'statistic', statuses: ['published', 'hidden'], titleField: 'label',
    fields: [
      { key: 'value', type: 'text', max: 12, required: true, label: 'Number or text (e.g. 40, 24/7, 4.5)' },
      { key: 'suffix', type: 'text', max: 6, label: 'Suffix (e.g. +, ★)' },
      { key: 'label', type: 'text', i18n: true, max: 80, required: true, label: 'Label' },
      { key: 'animate', type: 'bool', default: false, label: 'Count up when it appears (numbers only)' },
    ],
  },
  faqs: {
    label: 'FAQs', singular: 'question', statuses: ['draft', 'published', 'hidden', 'archived'], titleField: 'question',
    fields: [
      { key: 'question', type: 'text', i18n: true, max: 250, required: true, label: 'Question' },
      { key: 'answer', type: 'markdown', i18n: true, max: 4000, required: true, label: 'Answer' },
      { key: 'show_on_home', type: 'bool', default: true, label: 'Show in the homepage FAQ section' },
    ],
  },
  jobs: {
    label: 'Careers', singular: 'job posting', slugs: true, routes: { en: '/en/careers/', fr: '/fr/carrieres/' }, statuses: ['draft', 'published', 'hidden', 'archived'], titleField: 'title',
    fields: [
      { key: 'title', type: 'text', i18n: true, max: 120, required: true, label: 'Job title' },
      { key: 'location', type: 'text', i18n: true, max: 120, label: 'Location' },
      { key: 'employment_type', type: 'select', options: ['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'TEMPORARY', 'SEASONAL', 'OTHER'], default: 'FULL_TIME', label: 'Employment type' },
      { key: 'summary', type: 'textarea', i18n: true, max: 400, label: 'Summary' },
      { key: 'description', type: 'markdown', i18n: true, max: 20000, label: 'Description' },
      { key: 'requirements', type: 'list', i18n: true, max: 200, maxItems: 20, label: 'Requirements' },
      { key: 'date_posted', type: 'date', label: 'Date posted' },
      { key: 'valid_through', type: 'date', label: 'Applications close on (optional)' },
      { key: 'closed', type: 'bool', default: false, label: 'Vacancy closed (keeps the page but stops applications)' },
      ...SEO_FIELDS,
    ],
  },
  pages: {
    label: 'Pages', singular: 'page', slugs: true, routes: { en: '/en/', fr: '/fr/' }, statuses: ['draft', 'published', 'hidden', 'archived'], titleField: 'title',
    fields: [
      { key: 'title', type: 'text', i18n: true, max: 120, required: true, label: 'Page title' },
      { key: 'intro', type: 'textarea', i18n: true, max: 600, label: 'Introduction' },
      { key: 'blocks', type: 'blocks', label: 'Content blocks' },
      { key: 'in_sitemap', type: 'bool', default: true, label: 'Include in the XML sitemap' },
      ...SEO_FIELDS,
    ],
  },
  legal: {
    label: 'Legal pages', singular: 'legal page', slugs: true, routes: { en: '/en/', fr: '/fr/' }, statuses: ['draft', 'published'], titleField: 'title', system: true,
    fields: [
      { key: 'title', type: 'text', i18n: true, max: 120, required: true, label: 'Title' },
      { key: 'version', type: 'text', max: 20, required: true, label: 'Version (e.g. 1.0)' },
      { key: 'effective_date', type: 'date', label: 'Effective date' },
      { key: 'approved', type: 'bool', default: false, label: 'Content approved by FMJ Transport (and legal counsel where required)' },
      { key: 'body', type: 'markdown', i18n: true, max: 80000, required: true, label: 'Text', help: 'Placeholders such as {{company_name}}, {{privacy_officer}}, {{privacy_email}}, {{retention_quotes}}, {{service_providers}} are filled in from the Privacy settings.' },
      ...SEO_FIELDS.filter(f => f.key !== 'og_image'),
    ],
  },
  nav: {
    label: 'Navigation menu', singular: 'menu item', statuses: ['published', 'hidden'], titleField: 'label', nested: true,
    fields: [
      { key: 'label', type: 'text', i18n: true, max: 40, required: true, label: 'Label' },
      { key: 'type', type: 'select', options: ['section', 'events', 'services', 'fleet', 'careers', 'page', 'url'], default: 'section', label: 'Links to' },
      { key: 'target', type: 'text', max: 300, label: 'Target', help: 'Section: homepage anchor (home, services, about, fleet, careers, contact, quote). Page: the page slug. URL: a full https:// address or a /path.' },
      { key: 'new_tab', type: 'bool', default: false, label: 'Open in a new tab' },
      { key: 'button', type: 'bool', default: false, label: 'Show as the red header button' },
    ],
  },
};

const SOCIAL_NETWORKS = ['facebook', 'instagram', 'linkedin', 'youtube', 'tiktok', 'x'];

const SINGLETONS = {
  home: {
    label: 'Homepage', fields: [
      { key: 'hero_eyebrow', type: 'text', i18n: true, max: 80, label: 'Hero label (above the heading)', group: 'Hero' },
      { key: 'hero_line1', type: 'text', i18n: true, max: 60, label: 'Hero heading, line 1', group: 'Hero' },
      { key: 'hero_line2', type: 'text', i18n: true, max: 60, label: 'Hero heading, line 2 (red)', group: 'Hero' },
      { key: 'hero_lead', type: 'textarea', i18n: true, max: 300, label: 'Hero subheading', group: 'Hero' },
      { key: 'hero_tags', type: 'list', i18n: true, max: 40, maxItems: 8, label: 'Hero tags', group: 'Hero' },
      { key: 'hero_image', type: 'image', label: 'Hero truck image', group: 'Hero', help: 'Upload to add or replace the image; Remove takes it off the homepage. A PNG with a transparent background looks best.' },
      { key: 'hero_image_alt', type: 'text', i18n: true, max: 200, label: 'Hero image alternative text', group: 'Hero' },
      { key: 'hero_background', type: 'image', label: 'Hero background photo (optional, shown behind the red glow)', group: 'Hero' },
      { key: 'primary_label', type: 'text', i18n: true, max: 40, label: 'Main button label', group: 'Hero' },
      { key: 'primary_href', type: 'link', label: 'Main button link', group: 'Hero' },
      { key: 'phone_button', type: 'bool', label: 'Show the phone button', group: 'Hero' },
      { key: 'badge_visible', type: 'bool', label: 'Show the rating badge on the truck', group: 'Hero', help: 'Only show a rating that matches your current public Google rating.' },
      { key: 'badge_value', type: 'text', max: 6, label: 'Rating badge value', group: 'Hero' },
      { key: 'badge_label', type: 'text', i18n: true, max: 40, label: 'Rating badge label', group: 'Hero' },
      { key: 'marquee', type: 'list', i18n: true, max: 40, maxItems: 12, label: 'Scrolling red band words', group: 'Red band' },
      { key: 'services_eyebrow', type: 'text', i18n: true, max: 60, label: 'Label', group: 'Services section' },
      { key: 'services_title', type: 'text', i18n: true, max: 120, label: 'Title', group: 'Services section' },
      { key: 'services_lead', type: 'textarea', i18n: true, max: 400, label: 'Introduction', group: 'Services section' },
      { key: 'about_eyebrow', type: 'text', i18n: true, max: 60, label: 'Label', group: 'Company introduction' },
      { key: 'about_title_a', type: 'text', i18n: true, max: 60, label: 'Title, part 1', group: 'Company introduction' },
      { key: 'about_title_b', type: 'text', i18n: true, max: 60, label: 'Title, part 2 (red)', group: 'Company introduction' },
      { key: 'about_title_c', type: 'text', i18n: true, max: 60, label: 'Title, part 3', group: 'Company introduction' },
      { key: 'about_photo', type: 'image', label: 'Photo beside the text', group: 'Company introduction', help: 'Shown as a square next to the “About us” text. Upload to add or replace it; Remove leaves the text on its own.' },
      { key: 'about_photo_alt', type: 'text', i18n: true, max: 200, label: 'Photo alternative text', group: 'Company introduction' },
      { key: 'about_p1', type: 'textarea', i18n: true, max: 1200, label: 'Paragraph 1', group: 'Company introduction' },
      { key: 'about_p2', type: 'textarea', i18n: true, max: 1200, label: 'Paragraph 2', group: 'Company introduction' },
      { key: 'about_checks', type: 'list', i18n: true, max: 80, maxItems: 8, label: 'Check list', group: 'Company introduction' },
      { key: 'about_button', type: 'text', i18n: true, max: 40, label: 'Button label', group: 'Company introduction' },
      { key: 'about_href', type: 'link', label: 'Button link', group: 'Company introduction' },
      { key: 'video_eyebrow', type: 'text', i18n: true, max: 60, label: 'Label', group: 'Advertisement video' },
      { key: 'video_title', type: 'text', i18n: true, max: 120, label: 'Title', group: 'Advertisement video' },
      { key: 'video_file', type: 'video', label: 'Video file (MP4 or WebM)', group: 'Advertisement video', help: 'Upload to add or replace the video. Remove it to hide the video section.' },
      { key: 'video_poster', type: 'image', label: 'Poster image (shown before playing)', group: 'Advertisement video', help: 'Upload to add or replace the image. Without one, the first frame of the video is shown.' },
      { key: 'video_description', type: 'textarea', i18n: true, max: 600, label: 'Text description of the video (accessibility)', group: 'Advertisement video', help: 'Describe what the video shows for people who cannot watch it.' },
      { key: 'fleet_eyebrow', type: 'text', i18n: true, max: 60, label: 'Label', group: 'Fleet showcase' },
      { key: 'fleet_title', type: 'text', i18n: true, max: 120, label: 'Title', group: 'Fleet showcase' },
      { key: 'fleet_lead', type: 'textarea', i18n: true, max: 400, label: 'Introduction', group: 'Fleet showcase' },
      { key: 'events_eyebrow', type: 'text', i18n: true, max: 60, label: 'Label', group: 'Company Events' },
      { key: 'events_title', type: 'text', i18n: true, max: 120, label: 'Title', group: 'Company Events' },
      { key: 'events_limit', type: 'number', min: 1, max: 6, label: 'Number of featured events', group: 'Company Events' },
      { key: 'faq_eyebrow', type: 'text', i18n: true, max: 60, label: 'Label', group: 'FAQ' },
      { key: 'faq_title', type: 'text', i18n: true, max: 120, label: 'Title', group: 'FAQ' },
      { key: 'careers_eyebrow', type: 'text', i18n: true, max: 60, label: 'Label', group: 'Careers' },
      { key: 'careers_title', type: 'text', i18n: true, max: 120, label: 'Title', group: 'Careers' },
      { key: 'careers_text', type: 'textarea', i18n: true, max: 600, label: 'Text', group: 'Careers' },
      { key: 'careers_button', type: 'text', i18n: true, max: 40, label: 'Button label', group: 'Careers' },
      { key: 'quote_eyebrow', type: 'text', i18n: true, max: 60, label: 'Label', group: 'Quote and contact' },
      { key: 'quote_title', type: 'text', i18n: true, max: 120, label: 'Title', group: 'Quote and contact' },
      { key: 'quote_text', type: 'textarea', i18n: true, max: 600, label: 'Text', group: 'Quote and contact' },
      { key: 'map_visible', type: 'bool', label: 'Show the map (loaded only after consent)', group: 'Quote and contact' },
    ],
  },
  company: {
    label: 'Company information', fields: [
      { key: 'name', type: 'text', max: 120, required: true, label: 'Company name (as displayed)', group: 'Identity' },
      { key: 'legal_name', type: 'text', max: 160, required: true, label: 'Legal name', group: 'Identity' },
      { key: 'logo', type: 'image', label: 'Logo', group: 'Identity' },
      { key: 'logo_alt', type: 'text', i18n: true, max: 120, label: 'Logo alternative text', group: 'Identity' },
      { key: 'founded', type: 'text', max: 4, label: 'Established (year)', group: 'Identity' },
      { key: 'tagline', type: 'textarea', i18n: true, max: 300, label: 'Short description (footer)', group: 'Identity' },
      { key: 'history', type: 'markdown', i18n: true, max: 8000, label: 'Company history', group: 'About' },
      { key: 'mission', type: 'textarea', i18n: true, max: 1000, label: 'Mission', group: 'About' },
      { key: 'vision', type: 'textarea', i18n: true, max: 1000, label: 'Vision', group: 'About' },
      { key: 'owner_name', type: 'text', max: 100, label: 'Owner name', group: 'Owner', help: 'Shown on the card over the “About us” photo. Leave empty to hide the card.' },
      { key: 'owner_role', type: 'text', i18n: true, max: 100, label: 'Owner title', group: 'Owner' },
      { key: 'owner_bio', type: 'markdown', i18n: true, max: 6000, label: 'Owner biography', group: 'Owner' },
      { key: 'leadership', type: 'repeater', label: 'Leadership profiles', group: 'Owner', fields: [
        { key: 'name', type: 'text', max: 100, label: 'Name', required: true }, { key: 'role', type: 'text', i18n: true, max: 100, label: 'Title' },
        { key: 'photo', type: 'image', label: 'Photo' }, { key: 'bio', type: 'textarea', i18n: true, max: 2000, label: 'Biography' }] },
      { key: 'phone_display', type: 'text', max: 30, required: true, label: 'Phone (as displayed)', group: 'Contact' },
      { key: 'phone_e164', type: 'tel', max: 20, required: true, label: 'Phone (international format, e.g. +14388897399)', group: 'Contact' },
      { key: 'phones', type: 'repeater', label: 'Other phone numbers', group: 'Contact', fields: [{ key: 'label', type: 'text', i18n: true, max: 40, label: 'Label' }, { key: 'display', type: 'text', max: 30, label: 'Displayed number', required: true }, { key: 'e164', type: 'tel', max: 20, label: 'International format', required: true }] },
      { key: 'email', type: 'email', max: 120, required: true, label: 'Main email', group: 'Contact' },
      { key: 'careers_email', type: 'email', max: 120, label: 'Careers email', group: 'Contact' },
      { key: 'street', type: 'text', max: 120, required: true, label: 'Street address', group: 'Address' },
      { key: 'city', type: 'text', max: 80, required: true, label: 'City / borough', group: 'Address' },
      { key: 'region', type: 'text', max: 20, required: true, label: 'Province', group: 'Address' },
      { key: 'postal', type: 'text', max: 10, label: 'Postal code', group: 'Address' },
      { key: 'country', type: 'text', max: 2, required: true, label: 'Country code', group: 'Address' },
      { key: 'map_query', type: 'text', max: 200, label: 'Map location (address searched in Google Maps)', group: 'Address' },
      { key: 'geo_lat', type: 'text', max: 20, label: 'Latitude (optional, for structured data)', group: 'Address' },
      { key: 'geo_lng', type: 'text', max: 20, label: 'Longitude (optional)', group: 'Address' },
      { key: 'hours_text', type: 'text', i18n: true, max: 120, label: 'Business hours (as displayed)', group: 'Hours and coverage' },
      { key: 'hours_247', type: 'bool', label: 'Open 24 hours a day, 7 days a week (used in structured data)', group: 'Hours and coverage', help: 'Leave unchecked unless FMJ confirms it. Search engines show this to customers.' },
      { key: 'topbar_text', type: 'text', i18n: true, max: 80, label: 'Top bar availability text', group: 'Hours and coverage' },
      { key: 'service_area', type: 'text', i18n: true, max: 160, label: 'Service coverage (as displayed)', group: 'Hours and coverage' },
      { key: 'areas_served', type: 'list', max: 80, maxItems: 30, label: 'Areas served (structured data)', group: 'Hours and coverage' },
      { key: 'social', type: 'repeater', label: 'Social media profiles', group: 'Social media', fields: [{ key: 'network', type: 'select', options: SOCIAL_NETWORKS, label: 'Network', required: true }, { key: 'url', type: 'link', label: 'Profile URL (https://…)', required: true }] },
      { key: 'google_business_url', type: 'link', label: 'Google Business Profile URL', group: 'Social media' },
    ],
  },
  footer: {
    label: 'Footer', fields: [
      { key: 'services_title', type: 'text', i18n: true, max: 40, label: 'Services column title' },
      { key: 'company_title', type: 'text', i18n: true, max: 40, label: 'Company column title' },
      { key: 'contact_title', type: 'text', i18n: true, max: 40, label: 'Contact column title' },
      { key: 'show_services', type: 'bool', label: 'Show the services column' },
      { key: 'show_company', type: 'bool', label: 'Show the company column' },
      { key: 'show_contact', type: 'bool', label: 'Show the contact column' },
      { key: 'company_links', type: 'repeater', label: 'Company column links', fields: [{ key: 'label', type: 'text', i18n: true, max: 40, label: 'Label', required: true }, { key: 'href', type: 'link', label: 'Link', required: true }] },
      { key: 'copyright', type: 'text', i18n: true, max: 120, label: 'Copyright text (after "© year Company")' },
      { key: 'show_legal', type: 'bool', label: 'Show legal links (privacy, cookies, terms, accessibility)' },
      { key: 'back_to_top', type: 'bool', label: 'Show "Back to top"' },
    ],
  },
  forms: {
    label: 'Forms', fields: [
      { key: 'quote_delivery', type: 'select', options: ['server', 'email-app'], label: 'Quote form delivery', help: 'server: requests are saved in the admin panel (and emailed when email is configured). email-app: opens the visitor\'s email program (V3 behaviour).' },
      { key: 'notify_email', type: 'email', max: 120, label: 'Send new request notifications to' },
      { key: 'notify_details', type: 'bool', label: 'Include the request details in notification emails', help: 'Off: the email only says a request arrived, with a link to the admin panel (recommended for privacy).' },
      { key: 'careers_form', type: 'bool', label: 'Accept online career applications' },
      { key: 'resume_required', type: 'bool', label: 'Résumé file required' },
      { key: 'license_classes', type: 'list', max: 40, maxItems: 10, label: 'Licence classes offered in the application form' },
    ],
  },
  theme: {
    label: 'Theme and appearance', fields: [
      { key: 'red', type: 'color', label: 'Brand red', help: 'White text on this colour must stay readable (contrast 4.5:1).' },
      { key: 'red_dark', type: 'color', label: 'Brand red (hover)' },
      { key: 'black', type: 'color', label: 'Dark background' },
      { key: 'light_bg', type: 'color', label: 'Light section background' },
      { key: 'heading_font', type: 'select', options: ['Oswald', 'Inter', 'System'], label: 'Heading font' },
      { key: 'body_font', type: 'select', options: ['Inter', 'System'], label: 'Body font' },
      { key: 'buttons', type: 'select', options: ['pill', 'rounded', 'square'], label: 'Button shape' },
      { key: 'spacing', type: 'select', options: ['compact', 'normal', 'spacious'], label: 'Section spacing' },
      { key: 'logo_height', type: 'number', min: 36, max: 64, label: 'Header logo height (px)' },
      { key: 'nav_style', type: 'select', options: ['pill', 'plain'], label: 'Navigation style' },
      { key: 'animations', type: 'bool', label: 'Scroll and hero animations (always off for visitors who prefer reduced motion)' },
    ],
  },
  seo: {
    label: 'SEO & Search Visibility', fields: [
      { key: 'site_name', type: 'text', max: 60, label: 'Website name', group: 'Website' },
      { key: 'title_suffix', type: 'text', max: 40, label: 'Title suffix added to page titles', group: 'Website' },
      { key: 'default_description', type: 'textarea', i18n: true, max: 170, label: 'Default meta description', group: 'Website' },
      { key: 'default_og_image', type: 'image', label: 'Default social sharing image', group: 'Website' },
      { key: 'favicon', type: 'image', label: 'Favicon (square PNG, 512 × 512 recommended)', group: 'Website' },
      { key: 'home_title', type: 'text', i18n: true, max: 70, label: 'Homepage SEO title', group: 'Pages' },
      { key: 'home_description', type: 'textarea', i18n: true, max: 170, label: 'Homepage meta description', group: 'Pages' },
      { key: 'home_og_title', type: 'text', i18n: true, max: 90, label: 'Homepage social title', group: 'Pages' },
      { key: 'home_og_description', type: 'textarea', i18n: true, max: 200, label: 'Homepage social description', group: 'Pages' },
      { key: 'events_title', type: 'text', i18n: true, max: 70, label: 'Events page SEO title', group: 'Pages' },
      { key: 'events_description', type: 'textarea', i18n: true, max: 170, label: 'Events page meta description', group: 'Pages' },
      { key: 'services_title', type: 'text', i18n: true, max: 70, label: 'Services page SEO title', group: 'Pages' },
      { key: 'services_description', type: 'textarea', i18n: true, max: 170, label: 'Services page meta description', group: 'Pages' },
      { key: 'fleet_title', type: 'text', i18n: true, max: 70, label: 'Fleet page SEO title', group: 'Pages' },
      { key: 'fleet_description', type: 'textarea', i18n: true, max: 170, label: 'Fleet page meta description', group: 'Pages' },
      { key: 'careers_title', type: 'text', i18n: true, max: 70, label: 'Careers page SEO title', group: 'Pages' },
      { key: 'careers_description', type: 'textarea', i18n: true, max: 170, label: 'Careers page meta description', group: 'Pages' },
      { key: 'sitemap_events', type: 'bool', label: 'Include published events', group: 'Sitemap' },
      { key: 'sitemap_services', type: 'bool', label: 'Include service pages', group: 'Sitemap' },
      { key: 'sitemap_jobs', type: 'bool', label: 'Include job postings', group: 'Sitemap' },
      { key: 'sitemap_pages', type: 'bool', label: 'Include custom pages', group: 'Sitemap' },
    ],
  },
};

// ---------- Defaults (the approved V3 content, so nothing changes until an administrator edits it) ----------
const both = k => tr(EN[k], FR[k]);
const DEFAULTS = {
  home: {
    hero_eyebrow: both('eyebrowHero'), hero_line1: both('heroLine1'), hero_line2: both('heroLine2'), hero_lead: both('heroLead'), hero_tags: tr(EN.tags, FR.tags),
    hero_image: '/assets/img/hero-truck.png', hero_image_alt: both('truckAlt'), hero_background: null,
    primary_label: both('requestQuotation'), primary_href: '#quote', phone_button: true,
    badge_visible: true, badge_value: '4.5', badge_label: both('googleRating'),
    marquee: tr(EN.marquee, FR.marquee),
    services_eyebrow: both('servicesEyebrow'), services_title: both('servicesTitle'), services_lead: both('servicesLead'),
    about_eyebrow: both('aboutEyebrow'), about_photo: '/assets/img/fmj-truck-01-front.jpg', about_photo_alt: both('aboutPhotoAlt'), about_title_a: both('aboutTitleA'), about_title_b: both('aboutTitleB'), about_title_c: both('aboutTitleC'),
    about_p1: both('aboutP1'), about_p2: both('aboutP2'), about_checks: tr(EN.checks, FR.checks), about_button: both('workWithUs'), about_href: '#quote',
    video_eyebrow: both('watch'), video_title: both('videoTitle'), video_file: '/assets/video/fmj-commercial.mp4', video_poster: '/assets/img/video-poster.jpg', video_description: tr('', ''),
    fleet_eyebrow: both('fleetEyebrow'), fleet_title: both('fleetTitle'), fleet_lead: both('fleetLead'),
    events_eyebrow: both('eventsEyebrow'), events_title: both('latestEvents'), events_limit: 3,
    faq_eyebrow: tr('FAQ', 'FAQ'), faq_title: tr('Frequently asked questions', 'Questions fréquentes'),
    careers_eyebrow: both('careersEyebrow'), careers_title: both('careersTitle'), careers_text: both('careersText'), careers_button: tr('Apply online', 'Postuler en ligne'),
    quote_eyebrow: both('quoteEyebrow'), quote_title: both('quoteTitle'), quote_text: both('quoteText'), map_visible: true,
  },
  company: {
    name: 'FMJ Transport Inc', legal_name: 'FMJ TRANSPORT INC', logo: '/assets/img/logo.png', logo_alt: both('logoAlt'), founded: '2009', tagline: both('footerText'),
    history: tr('', ''), mission: tr('', ''), vision: tr('', ''),
    owner_name: 'Pro Cooray', owner_role: both('ownerRole'), owner_bio: tr('', ''), leadership: [],
    phone_display: '(438) 889-7399', phone_e164: '+14388897399', phones: [], email: 'pro@fmjtransport.ca', careers_email: 'pro@fmjtransport.ca',
    street: '180 Rue Authier', city: 'Saint-Laurent', region: 'QC', postal: 'H4M 2C6', country: 'CA', map_query: '180 Rue Authier, Saint-Laurent, QC H4M 2C6', geo_lat: '', geo_lng: '',
    hours_text: both('hoursText'), hours_247: false, topbar_text: both('available'),
    service_area: tr('Greater Montreal and surrounding areas', 'Grand Montréal et environs'), areas_served: ['Greater Montreal', 'Montréal', 'Saint-Laurent'],
    social: [{ network: 'facebook', url: 'https://www.facebook.com/' }], google_business_url: '',
  },
  footer: {
    services_title: both('footerServices'), company_title: both('footerCompany'), contact_title: both('footerContact'),
    show_services: true, show_company: true, show_contact: true, company_links: [], copyright: both('rights'), show_legal: true, back_to_top: true,
  },
  forms: { quote_delivery: 'server', notify_email: 'pro@fmjtransport.ca', notify_details: false, careers_form: true, resume_required: false, license_classes: ['Classe 1 / Class 1', 'Classe 3 / Class 3', 'Autre / Other'] },
  theme: { red: '#e10600', red_dark: '#b00500', black: '#0b0b0c', light_bg: '#f4f4f6', heading_font: 'Oswald', body_font: 'Inter', buttons: 'pill', spacing: 'normal', logo_height: 50, nav_style: 'pill', animations: true },
  seo: {
    site_name: 'FMJ Transport', title_suffix: ' | FMJ Transport',
    default_description: tr(EN.metaDesc, FR.metaDesc), default_og_image: '/assets/img/fmj-montreal-night.jpg', favicon: '/favicon.png',
    home_title: tr('Trucking & Bulk Transport Company in Montreal | FMJ Transport', 'Compagnie de transport en vrac à Montréal | FMJ Transport'),
    home_description: tr(
      'Montreal trucking company in Saint-Laurent since 2009: bulk and heavy transport, excavation, asphalt and milling, and snow transportation across Greater Montreal. 40+ trucks.',
      'Compagnie de camionnage à Saint-Laurent depuis 2009 : transport en vrac et transport lourd, excavation, asphalte et planage, et transport de neige dans le Grand Montréal.'),
    home_og_title: both('ogTitle'), home_og_description: both('ogDesc'),
    events_title: tr('Company Events | FMJ Transport', "Événements de l'entreprise | FMJ Transport"), events_description: both('eventsMeta'),
    services_title: tr('Trucking Services in Greater Montreal | FMJ Transport', 'Services de transport dans le Grand Montréal | FMJ Transport'),
    services_description: tr('Bulk and heavy transport, excavation, asphalt and milling, and snow transportation by FMJ Transport, a trucking company in Saint-Laurent serving Greater Montreal.',
      'Transport en vrac et transport lourd, excavation, asphalte et planage, et transport de neige par FMJ Transport, entreprise de camionnage de Saint-Laurent au service du Grand Montréal.'),
    fleet_title: tr('Our Truck Fleet | FMJ Transport Montreal', 'Notre flotte de camions | FMJ Transport Montréal'),
    fleet_description: tr('Tandem and tri-axle dump trucks for bulk and heavy transport in Greater Montreal.', 'Camions à benne tandem et trois essieux pour le transport en vrac et le transport lourd dans le Grand Montréal.'),
    careers_title: tr('Truck Driver Jobs in Montreal | FMJ Transport Careers', 'Emplois de chauffeur de camion à Montréal | Carrières FMJ Transport'),
    careers_description: tr('Join FMJ Transport in Saint-Laurent. We are looking for experienced Class 1 and Class 3 drivers.', 'Joignez-vous à FMJ Transport à Saint-Laurent. Nous recherchons des chauffeurs expérimentés de classe 1 et de classe 3.'),
    sitemap_events: true, sitemap_services: true, sitemap_jobs: true, sitemap_pages: true,
  },
};

// Homepage sections, in their approved order. The clients section sits between the company introduction and the fleet.
const HOME_SECTIONS = ['hero', 'marquee', 'services', 'about', 'clients', 'video', 'fleet', 'events', 'faq', 'careers', 'quote'];
const HOME_SECTION_LABELS = {
  hero: 'Hero and statistics', marquee: 'Scrolling red band', services: 'Services', about: 'Company introduction (About us)', clients: 'Clients',
  video: 'Advertisement video', fleet: 'Fleet showcase', events: 'Company Events', faq: 'FAQ', careers: 'Careers banner', quote: 'Quote form, contact details and map',
};

module.exports = { COLLECTIONS, SINGLETONS, BLOCKS, DEFAULTS, HOME_SECTIONS, HOME_SECTION_LABELS, SOCIAL_NETWORKS, SEO_FIELDS };

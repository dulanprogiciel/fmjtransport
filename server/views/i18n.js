'use strict';
/** UI strings for the public website. Event content itself comes from the database. */
const STRINGS = {
  en: {
    htmlLang: 'en-CA', ogLocale: 'en_CA', otherLang: 'fr', otherLangLabel: 'Français', otherLangShort: 'FR',
    metaTitle: 'FMJ Transport Inc | Bulk Transport, Excavation, Asphalt & Snow Removal in Montreal',
    metaDesc: 'FMJ Transport Inc is a heavy-duty bulk transport company based in Saint-Laurent, serving Greater Montreal since 2009. Excavation, asphalt, milling and snow removal with a fleet of 40+ trucks, 24/7.',
    ogTitle: 'FMJ Transport Inc | Bulk Transport in Greater Montreal', ogDesc: 'Excavation, asphalt, milling and snow removal. 40+ trucks, 24/7, since 2009.',
    available: 'Available 24/7 · Greater Montreal', homeAria: 'FMJ Transport home', logoAlt: 'FMJ Transport logo', mainNav: 'Main',
    nav: { home: 'Home', services: 'Services', about: 'About', fleet: 'Fleet', careers: 'Careers', contact: 'Contact' },
    quoteCta: 'Request a quote', openMenu: 'Open menu',
    eyebrowHero: 'Since 2009 · Saint-Laurent, QC', heroLine1: 'Transport service', heroLine2: 'Bulk transport',
    heroLead: 'Heavy-duty hauling for the greater Montreal area and its surroundings, around the clock.',
    tags: ['Excavation', 'Asphalt', 'Milling', 'Snow removal'], requestQuotation: 'Request a quotation', googleRating: 'Google rating', truckAlt: 'FMJ Transport dump truck',
    stats: ['Serving Montreal since', 'Trucks in our fleet', 'Operations, every season', 'Rated by clients on Google'],
    marquee: ['Bulk transport', 'Excavation', 'Asphalt', 'Milling', 'Snow removal', 'Aggregates'],
    servicesEyebrow: 'Our services', servicesTitle: 'Specialized hauling and site services',
    servicesLead: 'We serve commercial, industrial, municipal and private clients with a fleet that runs around the clock.',
    services: [
      ['Bulk & heavy transport', 'Hauling heavy materials, aggregates and bulk loads across Greater Montreal, on schedule and by the load.', 'FMJ dump truck loaded for bulk transport'],
      ['Excavation', 'Dedicated trucks for excavation projects, from tight downtown sites to large commercial developments.', 'Excavator loading an FMJ truck downtown at night'],
      ['Asphalt & milling', 'Asphalt hauling and road planing (planage) support that keeps paving crews moving without downtime.', 'FMJ dump truck ready for asphalt hauling'],
      ['Snow removal', 'Commercial and municipal snow removal (déneigement), with trucks ready day and night all winter long.', 'FMJ truck at night under the Jacques Cartier Bridge'],
    ],
    aboutEyebrow: 'About us', aboutTitleA: 'Montréal roots.', aboutTitleB: 'Heavy‑duty', aboutTitleC: 'results.',
    ownerRole: 'Owner, FMJ Transport Inc', since: 'Since', aboutPhotoAlt: 'FMJ Transport dump truck, front view',
    aboutP1: 'FMJ Transport Inc is a logistics and heavy-duty bulk transport company based in Saint-Laurent. Since 2009, we have delivered professional transportation and heavy-duty solutions to builders, paving contractors and municipalities across Greater Montreal.',
    aboutP2: 'Under Pro Cooray, FMJ has grown through dedication into a fleet of more than 40 trucks that runs around the clock. Behind every successful project is a team that shows up on time, works safely and moves your business forward.',
    checks: ['Safety first on every site', 'Dispatch available 24/7', 'Local team that knows Montreal', 'Ready in every season'], workWithUs: 'Work with us',
    watch: 'Watch', videoTitle: 'We move businesses forward', noVideo: 'Your browser does not support video.',
    fleetEyebrow: 'Our fleet', fleetTitle: '40+ trucks, day and night', fleetLead: 'Modern tandem and tri-axle dump trucks, kept in top shape and ready for the job.',
    fleetAlts: ['FMJ truck working in Old Montreal at night', 'Front view of an FMJ dump truck', 'Black FMJ truck downtown', 'Rear view of an FMJ dump truck', 'FMJ truck by the Jacques Cartier Bridge', 'Side view of an FMJ dump truck'],
    careersEyebrow: 'Careers', careersTitle: 'Drive with FMJ', careersText: 'We are always looking for experienced Class 1 and Class 3 drivers who take pride in safe, reliable work. Join a growing Montreal team.',
    applyEmail: 'Apply by email', applySubject: 'Driver application', callUs: 'Call us',
    quoteEyebrow: 'Get a quote', quoteTitle: 'Tell us about your next project', quoteText: 'Send us the details and our team will get back to you quickly. Need a truck now? Call us, we answer 24/7.',
    phone: 'Phone', email: 'Email', address: 'Address', hours: 'Hours', hoursText: 'Open 24 hours, 7 days a week',
    form: { title: 'Request a quotation', name: 'Full name *', company: 'Company', phone: 'Phone *', email: 'Email *', service: 'Service *', choose: 'Choose a service',
      services: ['Bulk & heavy transport', 'Excavation', 'Asphalt & milling', 'Snow removal', 'Other'], date: 'Start date', location: 'Project location', locationPh: 'City or address',
      details: 'Project details *', detailsPh: 'Material, quantity, number of trucks, duration...', submit: 'Send my request', other: 'Other', privacy: 'We use this information only to respond to your request.',
      required: 'Please fill in the required fields.', thanks: 'Thank you! Your email app is opening with your request. You can also call us at {phone}.' },
    mapTitle: 'FMJ Transport location',
    footerText: 'Logistics and heavy-duty bulk transport in Greater Montreal since 2009.', footerServices: 'Services', footerCompany: 'Company', footerContact: 'Contact',
    footerServiceLinks: ['Bulk transport', 'Excavation', 'Asphalt & milling', 'Snow removal'], getQuote: 'Get a quote', rights: 'All rights reserved.', backTop: 'Back to top ↑', callAria: 'Call FMJ Transport',
    close: 'Close',
    // Events
    eventsTitle: 'Company Events', eventsPath: 'events', eventsEyebrow: 'Life at FMJ', latestEvents: 'Latest Company Events',
    eventsLead: 'Celebrations, staff appreciation and the moments that bring the FMJ Transport family together.',
    eventsMeta: 'Company culture, celebrations, staff appreciation events and corporate activities at FMJ Transport Inc.',
    allEvents: 'All', viewAllEvents: 'View all events', readMore: 'View the event', noEvents: 'No events have been published yet. Please check back soon.',
    backToEvents: '← All company events', gallery: 'Photo gallery', photoOne: '{n} photo', photoMany: '{n} photos', videos: 'Videos', documents: 'Documents', download: 'Download',
    draftBanner: 'Draft preview. This page is not visible to the public.', archivedBanner: 'Archived preview. This page is not visible to the public.',
    prev: 'Previous photo', next: 'Next photo', viewPhoto: 'View photo', of: 'of', dateLocale: 'en-CA', notFound: 'Event not found',
    // Header, footer and shared labels
    skipToContent: 'Skip to content', cookieSettings: 'Cookie Settings', breadcrumb: 'Breadcrumb', crumbHome: 'Home', privacyLink: 'Privacy Policy',
    mapHeading: 'Google Maps', mapNotice: 'The map is provided by Google, which may set cookies. It loads only with your permission.', mapShow: 'Show the map', mapOpen: 'Open in Google Maps',
    // Form messages ({phone} is replaced with the company phone number)
    msg: {
      received: 'Thank you! Your request was received. Our team will get back to you quickly. For urgent needs, call us at {phone}.',
      applicationReceived: 'Thank you! Your application was received. We will contact you if your profile matches our needs.',
      sendFailed: 'Sending failed. Please call us at {phone}.', offline: 'Could not connect. Please call us at {phone}.',
      formExpired: 'The form expired or was sent too quickly. Reload the page and try again.', checkFields: 'Please check these fields',
      fileTooLarge: 'The file is too large.', invalid: 'Invalid submission.', applicationsClosed: 'Online applications are not accepted at the moment.',
      positionGone: 'This position is no longer available.', thanksHeading: 'Thank you!', errorTitle: 'Error',
      errorHeading: 'Your submission could not be processed', backHome: 'Back to home',
      pageNotFound: 'Page not found', pageNotFoundLead: 'The page you requested does not exist or has moved.',
    },
    field: { name: 'name', email: 'email', phone: 'phone', details: 'details', resume: 'résumé', licence: 'licence' },
    // Careers
    career: {
      applyOnline: 'Apply online', name: 'Full name *', phone: 'Phone *', email: 'Email *', position: 'Position', general: 'General application',
      licence: 'Licence class', message: 'Message', messagePh: 'Experience, availability…', resume: 'Résumé (PDF, DOCX or TXT, 10 MB max.)',
      privacy: 'Your information and résumé are used only to assess your application and are kept in a private area.', submit: 'Send my application',
      openPositions: 'Open positions', noPositions: 'No positions are posted right now. You can still send us a general application.', positionFilled: 'Position filled',
      applyByEmail: 'Send your application by email:', filledNotice: 'This position has been filled. You can still send a general application.',
      requirements: 'Requirements', postedOn: 'Posted on',
    },
    jobType: { FULL_TIME: 'Full-time', PART_TIME: 'Part-time', CONTRACTOR: 'Contract', TEMPORARY: 'Temporary', SEASONAL: 'Seasonal', OTHER: 'Other' },
    // Service, custom and legal pages
    benefits: 'Benefits', faqTitle: 'Frequently asked questions', previewBanner: 'Preview: this page is not public.',
    legal: { version: 'Version', effective: 'Effective', dateTbc: 'date to be confirmed' },
  },
  fr: {
    htmlLang: 'fr-CA', ogLocale: 'fr_CA', otherLang: 'en', otherLangLabel: 'English', otherLangShort: 'EN',
    metaTitle: 'FMJ Transport Inc | Transport en vrac, excavation, asphalte et déneigement à Montréal',
    metaDesc: "FMJ Transport Inc est une entreprise de transport lourd en vrac établie à Saint-Laurent, au service du Grand Montréal depuis 2009. Excavation, asphalte, planage et déneigement avec une flotte de plus de 40 camions, 24 h sur 24, 7 jours sur 7.",
    ogTitle: 'FMJ Transport Inc | Transport en vrac dans le Grand Montréal', ogDesc: 'Excavation, asphalte, planage et déneigement. Plus de 40 camions, 24/7, depuis 2009.',
    available: 'Disponible 24/7 · Grand Montréal', homeAria: 'Accueil FMJ Transport', logoAlt: 'Logo de FMJ Transport', mainNav: 'Principal',
    nav: { home: 'Accueil', services: 'Services', about: 'À propos', fleet: 'Flotte', careers: 'Carrières', contact: 'Contact' },
    quoteCta: 'Demander une soumission', openMenu: 'Ouvrir le menu',
    eyebrowHero: 'Depuis 2009 · Saint-Laurent, QC', heroLine1: 'Service de transport', heroLine2: 'Transport en vrac',
    heroLead: 'Transport lourd pour le Grand Montréal et ses environs, jour et nuit.',
    tags: ['Excavation', 'Asphalte', 'Planage', 'Déneigement'], requestQuotation: 'Demander une soumission', googleRating: 'Note Google', truckAlt: 'Camion à benne FMJ Transport',
    stats: ['Au service de Montréal depuis', 'Camions dans notre flotte', 'Opérations, en toute saison', 'Note des clients sur Google'],
    marquee: ['Transport en vrac', 'Excavation', 'Asphalte', 'Planage', 'Déneigement', 'Agrégats'],
    servicesEyebrow: 'Nos services', servicesTitle: 'Transport spécialisé et services de chantier',
    servicesLead: 'Nous servons des clients commerciaux, industriels, municipaux et privés avec une flotte qui roule jour et nuit.',
    services: [
      ['Transport lourd et en vrac', "Transport de matériaux lourds, d'agrégats et de charges en vrac partout dans le Grand Montréal, à l'heure et au voyage.", 'Camion à benne FMJ chargé pour le transport en vrac'],
      ['Excavation', "Des camions dédiés aux projets d'excavation, des chantiers serrés du centre-ville aux grands projets commerciaux.", 'Excavatrice chargeant un camion FMJ au centre-ville la nuit'],
      ['Asphalte et planage', "Transport d'asphalte et soutien au planage qui permettent aux équipes de pavage d'avancer sans temps mort.", "Camion à benne FMJ prêt pour le transport d'asphalte"],
      ['Déneigement', 'Déneigement commercial et municipal, avec des camions prêts jour et nuit tout l’hiver.', 'Camion FMJ la nuit sous le pont Jacques-Cartier'],
    ],
    aboutEyebrow: 'À propos', aboutTitleA: 'Racines montréalaises.', aboutTitleB: 'Résultats', aboutTitleC: 'robustes.',
    ownerRole: 'Propriétaire, FMJ Transport Inc', since: 'Depuis', aboutPhotoAlt: 'Camion à benne FMJ Transport, vue avant',
    aboutP1: "FMJ Transport Inc est une entreprise de logistique et de transport lourd en vrac établie à Saint-Laurent. Depuis 2009, nous offrons des solutions de transport professionnelles aux constructeurs, aux entrepreneurs en pavage et aux municipalités du Grand Montréal.",
    aboutP2: "Sous la direction de Pro Cooray, FMJ est devenue, à force de dévouement, une flotte de plus de 40 camions qui roule jour et nuit. Derrière chaque projet réussi, il y a une équipe ponctuelle, sécuritaire et qui fait avancer votre entreprise.",
    checks: ['La sécurité avant tout sur chaque chantier', 'Répartition disponible 24/7', 'Une équipe locale qui connaît Montréal', 'Prêts en toute saison'], workWithUs: 'Travaillons ensemble',
    watch: 'Regarder', videoTitle: 'Nous faisons avancer les entreprises', noVideo: 'Votre navigateur ne prend pas en charge la vidéo.',
    fleetEyebrow: 'Notre flotte', fleetTitle: 'Plus de 40 camions, jour et nuit', fleetLead: 'Des camions à benne tandem et trois essieux modernes, bien entretenus et prêts pour le travail.',
    fleetAlts: ['Camion FMJ au travail dans le Vieux-Montréal la nuit', "Vue avant d'un camion à benne FMJ", 'Camion FMJ noir au centre-ville', "Vue arrière d'un camion à benne FMJ", 'Camion FMJ près du pont Jacques-Cartier', "Vue latérale d'un camion à benne FMJ"],
    careersEyebrow: 'Carrières', careersTitle: 'Conduisez avec FMJ', careersText: 'Nous recherchons toujours des chauffeurs expérimentés de classe 1 et de classe 3 qui ont à cœur un travail sécuritaire et fiable. Joignez-vous à une équipe montréalaise en pleine croissance.',
    applyEmail: 'Postuler par courriel', applySubject: 'Candidature chauffeur', callUs: 'Appelez-nous',
    quoteEyebrow: 'Obtenir une soumission', quoteTitle: 'Parlez-nous de votre prochain projet', quoteText: 'Envoyez-nous les détails et notre équipe vous répondra rapidement. Besoin d’un camion maintenant? Appelez-nous, nous répondons 24/7.',
    phone: 'Téléphone', email: 'Courriel', address: 'Adresse', hours: 'Heures', hoursText: 'Ouvert 24 heures sur 24, 7 jours sur 7',
    form: { title: 'Demander une soumission', name: 'Nom complet *', company: 'Entreprise', phone: 'Téléphone *', email: 'Courriel *', service: 'Service *', choose: 'Choisissez un service',
      services: ['Transport lourd et en vrac', 'Excavation', 'Asphalte et planage', 'Déneigement', 'Autre'], date: 'Date de début', location: 'Lieu du projet', locationPh: 'Ville ou adresse',
      details: 'Détails du projet *', detailsPh: 'Matériau, quantité, nombre de camions, durée...', submit: 'Envoyer ma demande', other: 'Autre', privacy: 'Nous utilisons ces renseignements uniquement pour répondre à votre demande.',
      required: 'Veuillez remplir les champs obligatoires.', thanks: 'Merci! Votre application de courriel s’ouvre avec votre demande. Vous pouvez aussi nous appeler au {phone}.' },
    mapTitle: 'Emplacement de FMJ Transport',
    footerText: 'Logistique et transport lourd en vrac dans le Grand Montréal depuis 2009.', footerServices: 'Services', footerCompany: 'Entreprise', footerContact: 'Contact',
    footerServiceLinks: ['Transport en vrac', 'Excavation', 'Asphalte et planage', 'Déneigement'], getQuote: 'Obtenir une soumission', rights: 'Tous droits réservés.', backTop: 'Retour en haut ↑', callAria: 'Appeler FMJ Transport',
    close: 'Fermer',
    eventsTitle: "Événements de l'entreprise", eventsPath: 'evenements', eventsEyebrow: 'La vie chez FMJ', latestEvents: "Derniers événements de l'entreprise",
    eventsLead: 'Célébrations, reconnaissance du personnel et moments qui rassemblent la grande famille de FMJ Transport.',
    eventsMeta: "Culture d'entreprise, célébrations, reconnaissance du personnel et activités corporatives chez FMJ Transport Inc.",
    allEvents: 'Tous', viewAllEvents: 'Voir tous les événements', readMore: "Voir l'événement", noEvents: "Aucun événement n'a encore été publié. Revenez bientôt.",
    backToEvents: "← Tous les événements de l'entreprise", gallery: 'Galerie photos', photoOne: '{n} photo', photoMany: '{n} photos', videos: 'Vidéos', documents: 'Documents', download: 'Télécharger',
    draftBanner: "Aperçu du brouillon. Cette page n'est pas visible par le public.", archivedBanner: "Aperçu archivé. Cette page n'est pas visible par le public.",
    prev: 'Photo précédente', next: 'Photo suivante', viewPhoto: 'Voir la photo', of: 'sur', dateLocale: 'fr-CA', notFound: 'Événement introuvable',
    skipToContent: 'Aller au contenu', cookieSettings: 'Préférences de témoins', breadcrumb: "Fil d'Ariane", crumbHome: 'Accueil', privacyLink: 'Politique de confidentialité',
    mapHeading: 'Carte Google Maps', mapNotice: "La carte est fournie par Google, qui peut déposer des témoins. Elle ne se charge qu'avec votre accord.", mapShow: 'Afficher la carte', mapOpen: 'Ouvrir dans Google Maps',
    msg: {
      received: 'Merci! Votre demande a bien été reçue. Notre équipe vous répondra rapidement. Pour une urgence, appelez-nous au {phone}.',
      applicationReceived: 'Merci! Votre candidature a bien été reçue. Nous communiquerons avec vous si votre profil correspond à nos besoins.',
      sendFailed: "L'envoi a échoué. Appelez-nous au {phone}.", offline: 'Connexion impossible. Appelez-nous au {phone}.',
      formExpired: 'Le formulaire a expiré ou a été envoyé trop vite. Rechargez la page et réessayez.', checkFields: 'Vérifiez les champs suivants',
      fileTooLarge: 'Le fichier est trop volumineux.', invalid: 'Envoi invalide.', applicationsClosed: 'Les candidatures en ligne ne sont pas acceptées pour le moment.',
      positionGone: "Ce poste n'est plus offert.", thanksHeading: 'Merci!', errorTitle: 'Erreur',
      errorHeading: "Votre envoi n'a pas pu être traité", backHome: "Retour à l'accueil",
      pageNotFound: 'Page introuvable', pageNotFoundLead: "La page demandée n'existe pas ou a été déplacée.",
    },
    field: { name: 'nom', email: 'courriel', phone: 'téléphone', details: 'détails', resume: 'curriculum vitæ', licence: 'permis' },
    career: {
      applyOnline: 'Postuler en ligne', name: 'Nom complet *', phone: 'Téléphone *', email: 'Courriel *', position: 'Poste', general: 'Candidature spontanée',
      licence: 'Classe de permis', message: 'Message', messagePh: 'Expérience, disponibilités…', resume: 'Curriculum vitæ (PDF, DOCX ou TXT, 10 Mo max.)',
      privacy: 'Vos renseignements et votre curriculum vitæ servent uniquement à évaluer votre candidature et sont conservés dans un espace privé.', submit: 'Envoyer ma candidature',
      openPositions: 'Postes offerts', noPositions: "Aucun poste n'est affiché pour le moment. Vous pouvez tout de même nous envoyer une candidature spontanée.", positionFilled: 'Poste pourvu',
      applyByEmail: 'Envoyez votre candidature par courriel :', filledNotice: 'Ce poste est pourvu. Vous pouvez tout de même envoyer une candidature spontanée.',
      requirements: 'Exigences', postedOn: 'Publié le',
    },
    jobType: { FULL_TIME: 'Temps plein', PART_TIME: 'Temps partiel', CONTRACTOR: 'Contractuel', TEMPORARY: 'Temporaire', SEASONAL: 'Saisonnier', OTHER: 'Autre' },
    benefits: 'Avantages', faqTitle: 'Questions fréquentes', previewBanner: "Aperçu : cette page n'est pas publique.",
    legal: { version: 'Version', effective: 'En vigueur le', dateTbc: 'date à confirmer' },
  },
};

/**
 * Buttons, form labels and short messages an administrator can change in "Website text & labels".
 * [path in STRINGS, group, label shown in the admin panel]. The values in STRINGS are the defaults:
 * clearing a field in the admin panel restores them. Longer page content lives in the content manager instead.
 */
const UI_TEXT = [
  // Header, menu and footer
  ['skipToContent', 'Header, menu & footer', 'Skip link (keyboard users)'],
  ['homeAria', 'Header, menu & footer', 'Logo link (screen readers)'],
  ['mainNav', 'Header, menu & footer', 'Main menu name (screen readers)'],
  ['openMenu', 'Header, menu & footer', 'Mobile menu button'],
  ['callAria', 'Header, menu & footer', 'Floating call button (screen readers)'],
  ['crumbHome', 'Header, menu & footer', 'Breadcrumb: home'],
  ['breadcrumb', 'Header, menu & footer', 'Breadcrumb name (screen readers)'],
  ['nav.services', 'Header, menu & footer', 'Breadcrumb: services'],
  ['nav.about', 'Header, menu & footer', 'Footer link: about'],
  ['nav.fleet', 'Header, menu & footer', 'Footer link and breadcrumb: fleet'],
  ['nav.careers', 'Header, menu & footer', 'Footer link and breadcrumb: careers'],
  ['getQuote', 'Header, menu & footer', 'Footer link: quote'],
  ['cookieSettings', 'Header, menu & footer', 'Cookie settings link and button'],
  ['backTop', 'Header, menu & footer', 'Back to top link'],
  // Homepage
  ['since', 'Homepage', 'Badge above the founding year'],
  ['viewPhoto', 'Homepage', 'Photo button (screen readers)'],
  ['close', 'Homepage', 'Close button (photo viewer)'],
  ['noVideo', 'Homepage', 'Message when the browser cannot play the video'],
  ['viewAllEvents', 'Homepage', 'Events section button'],
  ['applyEmail', 'Homepage', 'Careers button when online applications are off'],
  ['applySubject', 'Homepage', 'Email subject for applications by email'],
  ['callUs', 'Homepage', 'Careers banner: call button'],
  ['phone', 'Homepage', 'Contact details: phone'],
  ['email', 'Homepage', 'Contact details: email'],
  ['address', 'Homepage', 'Contact details: address'],
  ['hours', 'Homepage', 'Contact details: hours'],
  ['mapTitle', 'Homepage', 'Map title (screen readers)'],
  ['mapHeading', 'Homepage', 'Map placeholder: heading'],
  ['mapNotice', 'Homepage', 'Map placeholder: privacy notice'],
  ['mapShow', 'Homepage', 'Map placeholder: show button'],
  ['mapOpen', 'Homepage', 'Map placeholder: open in Google Maps button'],
  // Quote form
  ['form.title', 'Quote form', 'Form title'],
  ['form.name', 'Quote form', 'Full name'],
  ['form.company', 'Quote form', 'Company'],
  ['form.phone', 'Quote form', 'Phone'],
  ['form.email', 'Quote form', 'Email'],
  ['form.service', 'Quote form', 'Service'],
  ['form.choose', 'Quote form', 'Service list: first choice'],
  ['form.other', 'Quote form', 'Service list: other'],
  ['form.date', 'Quote form', 'Start date'],
  ['form.location', 'Quote form', 'Project location'],
  ['form.locationPh', 'Quote form', 'Project location: hint inside the field'],
  ['form.details', 'Quote form', 'Project details'],
  ['form.detailsPh', 'Quote form', 'Project details: hint inside the field'],
  ['form.privacy', 'Quote form', 'Privacy sentence under the form'],
  ['privacyLink', 'Quote form', 'Privacy policy link (quote and career forms)'],
  ['form.submit', 'Quote form', 'Send button'],
  ['requestQuotation', 'Quote form', 'Quote button on service pages'],
  // Messages after sending a form
  ['form.required', 'Form messages', 'Required fields missing'],
  ['form.thanks', 'Form messages', 'Quote sent with the email app'],
  ['msg.received', 'Form messages', 'Quote request received'],
  ['msg.applicationReceived', 'Form messages', 'Application received'],
  ['msg.sendFailed', 'Form messages', 'Sending failed'],
  ['msg.offline', 'Form messages', 'No connection'],
  ['msg.formExpired', 'Form messages', 'Form expired or sent too quickly'],
  ['msg.checkFields', 'Form messages', 'Invalid fields (followed by the field names)'],
  ['field.name', 'Form messages', 'Field name: name'],
  ['field.email', 'Form messages', 'Field name: email'],
  ['field.phone', 'Form messages', 'Field name: phone'],
  ['field.details', 'Form messages', 'Field name: details'],
  ['field.resume', 'Form messages', 'Field name: résumé'],
  ['field.licence', 'Form messages', 'Field name: licence'],
  ['msg.fileTooLarge', 'Form messages', 'File too large'],
  ['msg.invalid', 'Form messages', 'Invalid submission'],
  ['msg.applicationsClosed', 'Form messages', 'Online applications closed'],
  ['msg.positionGone', 'Form messages', 'Position no longer available'],
  ['msg.thanksHeading', 'Form messages', 'Confirmation page: heading and tab title'],
  ['msg.errorTitle', 'Form messages', 'Error page: browser tab title'],
  ['msg.errorHeading', 'Form messages', 'Error page: heading'],
  ['msg.backHome', 'Form messages', 'Back to home button'],
  ['msg.pageNotFound', 'Form messages', 'Page not found: heading'],
  ['msg.pageNotFoundLead', 'Form messages', 'Page not found: text'],
  // Careers
  ['career.applyOnline', 'Careers', 'Application form title'],
  ['career.name', 'Careers', 'Full name'],
  ['career.phone', 'Careers', 'Phone'],
  ['career.email', 'Careers', 'Email'],
  ['career.position', 'Careers', 'Position'],
  ['career.general', 'Careers', 'Position list: general application'],
  ['career.licence', 'Careers', 'Licence class'],
  ['career.message', 'Careers', 'Message'],
  ['career.messagePh', 'Careers', 'Message: hint inside the field'],
  ['career.resume', 'Careers', 'Résumé file'],
  ['career.privacy', 'Careers', 'Privacy sentence under the form'],
  ['career.submit', 'Careers', 'Send button'],
  ['career.openPositions', 'Careers', 'Open positions heading'],
  ['career.noPositions', 'Careers', 'No positions posted'],
  ['career.positionFilled', 'Careers', 'Position filled label'],
  ['career.filledNotice', 'Careers', 'Position filled notice (job page)'],
  ['career.applyByEmail', 'Careers', 'Apply by email (when the form is off)'],
  ['career.requirements', 'Careers', 'Requirements heading'],
  ['career.postedOn', 'Careers', 'Posted on (before the date)'],
  ['jobType.FULL_TIME', 'Careers', 'Employment type: full-time'],
  ['jobType.PART_TIME', 'Careers', 'Employment type: part-time'],
  ['jobType.CONTRACTOR', 'Careers', 'Employment type: contract'],
  ['jobType.TEMPORARY', 'Careers', 'Employment type: temporary'],
  ['jobType.SEASONAL', 'Careers', 'Employment type: seasonal'],
  ['jobType.OTHER', 'Careers', 'Employment type: other'],
  // Services, pages and legal pages
  ['benefits', 'Services, pages & legal', 'Service page: benefits heading'],
  ['faqTitle', 'Services, pages & legal', 'Service page: FAQ heading'],
  ['documents', 'Services, pages & legal', 'Documents heading'],
  ['download', 'Services, pages & legal', 'Download label'],
  ['previewBanner', 'Services, pages & legal', 'Preview banner (administrators only)'],
  ['legal.version', 'Services, pages & legal', 'Legal page: version'],
  ['legal.effective', 'Services, pages & legal', 'Legal page: effective date'],
  ['legal.dateTbc', 'Services, pages & legal', 'Legal page: date not set yet'],
  // Company events
  ['eventsTitle', 'Company events', 'Events page title'],
  ['eventsEyebrow', 'Company events', 'Events page label'],
  ['eventsLead', 'Company events', 'Events page introduction'],
  ['allEvents', 'Company events', 'Filter: all'],
  ['readMore', 'Company events', 'Event card button'],
  ['noEvents', 'Company events', 'No events published'],
  ['backToEvents', 'Company events', 'Back to all events link'],
  ['gallery', 'Company events', 'Photo gallery heading'],
  ['photoOne', 'Company events', 'Photo count, one ({n} is the number)'],
  ['photoMany', 'Company events', 'Photo count, several ({n} is the number)'],
  ['videos', 'Company events', 'Videos heading'],
  ['prev', 'Company events', 'Previous photo button'],
  ['next', 'Company events', 'Next photo button'],
  ['of', 'Company events', 'Photo position, e.g. 2 “of” 5'],
  ['draftBanner', 'Company events', 'Draft preview banner'],
  ['archivedBanner', 'Company events', 'Archived preview banner'],
].map(([key, group, label]) => ({ key, group, label }));

const getPath = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
function setPath(o, p, v) { const ks = p.split('.'); ks.slice(0, -1).reduce((x, k) => x[k], o)[ks[ks.length - 1]] = v; }
const UI_KEYS = new Set(UI_TEXT.map(e => e.key));

/** Default text of every editable entry: { key: { en, fr } }. */
const uiDefaults = () => Object.fromEntries(UI_TEXT.map(e => [e.key, { en: getPath(STRINGS.en, e.key), fr: getPath(STRINGS.fr, e.key) }]));

// Text saved in the admin panel ({ key: { en, fr } }); empty values fall back to the defaults above.
let overrides = {};
const cache = {};
function setUiOverrides(o) {
  overrides = o && typeof o === 'object' ? o : {};
  delete cache.en; delete cache.fr;
}

/** Replaces {name} placeholders, e.g. fill('Call {phone}', { phone: '…' }). */
const fill = (str, vars = {}) => String(str ?? '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));

function t(lang) {
  const l = STRINGS[lang] ? lang : 'en';
  if (cache[l]) return cache[l];
  const out = JSON.parse(JSON.stringify(STRINGS[l]));
  for (const [key, v] of Object.entries(overrides)) {
    const val = typeof v?.[l] === 'string' ? v[l].trim() : '';
    if (val && UI_KEYS.has(key)) setPath(out, key, val);
  }
  out.photos = n => fill((l === 'fr' ? n > 1 : n !== 1) ? out.photoMany : out.photoOne, { n });
  cache[l] = out;
  return out;
}
const eventsBase = lang => `/${lang}/${STRINGS[lang]?.eventsPath || STRINGS.en.eventsPath}`;

module.exports = { STRINGS, UI_TEXT, uiDefaults, setUiOverrides, t, fill, eventsBase };

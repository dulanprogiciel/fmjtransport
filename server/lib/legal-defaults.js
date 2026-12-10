'use strict';
/**
 * Initial drafts of the legal pages, written from the application's actual behaviour (V4).
 * {{placeholders}} are filled in at display time from Company information and Privacy settings.
 * These drafts must be reviewed and approved by FMJ Transport (and legal counsel where needed) before launch.
 */

const privacy = {
  en: `This privacy policy explains how {{company_name}} ("FMJ Transport", "we") collects, uses, shares and protects personal information through the website {{site_url}}. It was prepared with consideration of the Quebec *Act respecting the protection of personal information in the private sector* (as amended by Law 25) and applicable Canadian privacy legislation.

## 1. Who we are
{{company_name}}, {{company_address}}. Telephone: {{company_phone}}. Email: {{company_email}}.

## 2. Person in charge of the protection of personal information
{{privacy_officer}}

You can reach this person at {{privacy_email}} or by mail at the address above, marked "Confidential – Privacy".

## 3. Personal information we collect

### Quotation and contact requests
When you use the quotation form, we collect your name, company name (optional), telephone number, email address, the service requested, the planned start date (optional), the project location (optional) and the project details you write. We use this information only to answer you, prepare a quotation and follow up on your request.

### Career applications
When you apply online, we collect your name, email address, telephone number, the position you are applying for, your driver's licence class (optional), your message and, if you attach one, your résumé (PDF, DOCX or TXT). We use this information only to assess your application and contact you about it. Résumés are stored in a private area of our server that is not accessible from the website; only authorized FMJ Transport staff can open them.

### When you call or email us
If you contact us by telephone or email, we receive the information you choose to give us and use it to respond.

### Technical information
Like most websites, our web server and hosting provider process technical information such as your IP address, browser type and the pages requested, to deliver the website and protect it against abuse (for example, to limit repeated form submissions). The website does not use this information to identify you.

### Cookies and similar technologies
Essential cookies are used to operate the website and remember your cookie choices. Optional cookies (functional, analytics, marketing and third-party services) are used only if you accept them. Details are in our [Cookie Policy]({{cookie_policy_url}}). {{analytics_statement}}

## 4. Consent and use
We collect personal information directly from you, with your consent, for the purposes described above. We do not sell personal information. We do not use it to make decisions based exclusively on automated processing. We do not use technology that identifies, locates or profiles you unless you activate it through the cookie settings.

## 5. Who can access your information
Access is limited to FMJ Transport staff who need it for the purposes above, according to their role. We may communicate personal information without your consent only where the law allows or requires it.

## 6. Service providers
We use the following service providers, who may process personal information on our behalf, under agreements that protect it:

{{service_providers}}

## 7. Where your information is stored
{{hosting_location}} Before communicating personal information outside Quebec, FMJ Transport assesses the privacy-related factors required by law.

## 8. Retention
{{retention_quotes}}

{{retention_careers}}

When the purposes for which the information was collected are achieved, it is destroyed or anonymized, subject to any retention period required by law.

## 9. Security
We use security measures appropriate to the sensitivity of the information, including an encrypted HTTPS connection, role-based access for staff, hashed passwords, optional two-factor authentication for administrators, private storage for résumés and attached documents, protected backups and an activity log of administrative actions. No method of transmission or storage is completely secure; we work to correct and report incidents as required by law.

## 10. Confidentiality incidents
If a confidentiality incident involving your personal information presents a risk of serious injury, we will notify you and the Commission d'accès à l'information du Québec, as required by law. We keep a register of confidentiality incidents.

## 11. Your rights
Subject to the law, you may:

- ask whether we hold personal information about you and access it;
- ask us to correct incomplete, inaccurate or outdated information;
- withdraw your consent to the use or communication of your information;
- ask us to stop disseminating your information or to de-index any hyperlink attached to your name, where the law allows;
- ask for computerized personal information you provided to us, in a structured, commonly used technological format.

Send your request in writing to the person in charge of the protection of personal information (section 2). We may ask you to confirm your identity. We will answer within 30 days of receiving your request, as required by law.

## 12. Complaints
If you have a concern about how we handle your personal information, contact us first (section 2). You may also file a complaint with the Commission d'accès à l'information du Québec (www.cai.gouv.qc.ca) or, where applicable, the Office of the Privacy Commissioner of Canada (www.priv.gc.ca).

## 13. Minors
Our website is intended for businesses and adults. We do not knowingly collect personal information from children under 14.

## 14. Changes to this policy
We may update this policy. The version number and effective date appear at the top of this page. Significant changes are announced on this page.`,

  fr: `La présente politique de confidentialité explique comment {{company_name}} (« FMJ Transport », « nous ») recueille, utilise, communique et protège les renseignements personnels au moyen du site Web {{site_url}}. Elle a été préparée en tenant compte de la *Loi sur la protection des renseignements personnels dans le secteur privé* du Québec (modifiée par la Loi 25) et des lois canadiennes applicables en matière de protection de la vie privée.

## 1. Qui nous sommes
{{company_name}}, {{company_address}}. Téléphone : {{company_phone}}. Courriel : {{company_email}}.

## 2. Personne responsable de la protection des renseignements personnels
{{privacy_officer}}

Vous pouvez joindre cette personne à {{privacy_email}} ou par la poste à l'adresse ci-dessus, avec la mention « Confidentiel – Protection des renseignements personnels ».

## 3. Renseignements personnels que nous recueillons

### Demandes de soumission et de contact
Lorsque vous utilisez le formulaire de soumission, nous recueillons votre nom, le nom de votre entreprise (facultatif), votre numéro de téléphone, votre adresse courriel, le service demandé, la date de début prévue (facultative), le lieu du projet (facultatif) et les détails du projet que vous rédigez. Nous utilisons ces renseignements uniquement pour vous répondre, préparer une soumission et assurer le suivi de votre demande.

### Candidatures
Lorsque vous postulez en ligne, nous recueillons votre nom, votre adresse courriel, votre numéro de téléphone, le poste visé, votre classe de permis de conduire (facultative), votre message et, si vous en joignez un, votre curriculum vitæ (PDF, DOCX ou TXT). Nous utilisons ces renseignements uniquement pour évaluer votre candidature et communiquer avec vous à ce sujet. Les curriculum vitæ sont conservés dans une zone privée de notre serveur qui n'est pas accessible à partir du site Web; seuls les membres autorisés du personnel de FMJ Transport peuvent les consulter.

### Lorsque vous nous appelez ou nous écrivez
Si vous communiquez avec nous par téléphone ou par courriel, nous recevons les renseignements que vous choisissez de nous transmettre et les utilisons pour vous répondre.

### Renseignements techniques
Comme la plupart des sites Web, notre serveur et notre hébergeur traitent des renseignements techniques comme votre adresse IP, le type de navigateur et les pages demandées, afin de vous présenter le site et de le protéger contre les abus (par exemple, pour limiter les envois répétés de formulaires). Le site n'utilise pas ces renseignements pour vous identifier.

### Témoins (cookies) et technologies similaires
Des témoins essentiels servent au fonctionnement du site et à mémoriser vos choix en matière de témoins. Les témoins facultatifs (fonctionnels, analytiques, marketing et services tiers) ne sont utilisés que si vous les acceptez. Les détails figurent dans notre [Politique relative aux témoins]({{cookie_policy_url}}). {{analytics_statement}}

## 4. Consentement et utilisation
Nous recueillons les renseignements personnels directement auprès de vous, avec votre consentement, aux fins décrites ci-dessus. Nous ne vendons pas de renseignements personnels. Nous ne les utilisons pas pour prendre des décisions fondées exclusivement sur un traitement automatisé. Nous n'utilisons pas de technologie permettant de vous identifier, de vous localiser ou d'effectuer un profilage, à moins que vous ne l'activiez au moyen des préférences de témoins.

## 5. Qui a accès à vos renseignements
L'accès est limité aux membres du personnel de FMJ Transport qui en ont besoin aux fins mentionnées, selon leur rôle. Nous ne communiquons des renseignements personnels sans votre consentement que dans les cas où la loi le permet ou l'exige.

## 6. Fournisseurs de services
Nous faisons appel aux fournisseurs de services suivants, qui peuvent traiter des renseignements personnels pour notre compte, en vertu d'ententes qui les protègent :

{{service_providers}}

## 7. Lieu de conservation
{{hosting_location}} Avant de communiquer des renseignements personnels à l'extérieur du Québec, FMJ Transport évalue les facteurs relatifs à la vie privée exigés par la loi.

## 8. Conservation
{{retention_quotes}}

{{retention_careers}}

Lorsque les fins pour lesquelles les renseignements ont été recueillis sont accomplies, ils sont détruits ou anonymisés, sous réserve de toute durée de conservation prévue par la loi.

## 9. Sécurité
Nous appliquons des mesures de sécurité adaptées à la sensibilité des renseignements, notamment une connexion HTTPS chiffrée, un accès du personnel selon les rôles, des mots de passe hachés, une authentification à deux facteurs offerte aux administrateurs, un stockage privé pour les curriculum vitæ et documents joints, des sauvegardes protégées et un journal des actions administratives. Aucune méthode de transmission ou de stockage n'est entièrement sécuritaire; nous nous engageons à corriger et à déclarer les incidents comme l'exige la loi.

## 10. Incidents de confidentialité
Si un incident de confidentialité impliquant vos renseignements personnels présente un risque de préjudice sérieux, nous vous en aviserons, ainsi que la Commission d'accès à l'information du Québec, comme l'exige la loi. Nous tenons un registre des incidents de confidentialité.

## 11. Vos droits
Sous réserve de la loi, vous pouvez :

- demander si nous détenons des renseignements personnels vous concernant et y avoir accès;
- demander la rectification de renseignements inexacts, incomplets ou périmés;
- retirer votre consentement à l'utilisation ou à la communication de vos renseignements;
- demander que nous cessions de diffuser vos renseignements ou que nous désindexions tout hyperlien rattaché à votre nom, lorsque la loi le permet;
- obtenir les renseignements personnels informatisés que vous nous avez fournis, dans un format technologique structuré et couramment utilisé.

Transmettez votre demande par écrit à la personne responsable de la protection des renseignements personnels (section 2). Nous pourrions vous demander de confirmer votre identité. Nous répondrons dans les 30 jours suivant la réception de votre demande, comme l'exige la loi.

## 12. Plaintes
Si vous avez une préoccupation concernant le traitement de vos renseignements personnels, communiquez d'abord avec nous (section 2). Vous pouvez aussi déposer une plainte auprès de la Commission d'accès à l'information du Québec (www.cai.gouv.qc.ca) ou, s'il y a lieu, du Commissariat à la protection de la vie privée du Canada (www.priv.gc.ca).

## 13. Mineurs
Notre site Web s'adresse aux entreprises et aux adultes. Nous ne recueillons pas sciemment de renseignements personnels concernant des enfants de moins de 14 ans.

## 14. Modifications
Nous pouvons mettre à jour la présente politique. Le numéro de version et la date d'entrée en vigueur figurent en haut de cette page. Les changements importants sont annoncés sur cette page.`,
};

const cookies = {
  en: `This policy explains which cookies and similar technologies {{company_name}} uses on {{site_url}}, and how you can control them. A cookie is a small file stored by your browser.

## Your choices
On your first visit, a banner lets you **accept all**, **reject all** or **customize** optional cookies. Optional categories are off until you choose to turn them on. You can change or withdraw your choice at any time with the **Cookie Settings** link at the bottom of every page. Refusing optional cookies does not prevent you from using the website, contacting us or requesting a quotation. Your choice is kept for {{consent_months}} months, after which we ask again. We also ask again when this policy changes significantly.

## Categories

### Essential (always active)
Needed for the website to work and to stay secure. They cannot be turned off because the website, your cookie choices and the administration area would not work without them.

### Functional (optional)
Remember preferences you set, such as your preferred language.

### Analytics (optional)
Help us measure how the website is used so we can improve it.

### Marketing (optional)
Used to measure advertising campaigns.

### Third-party services (optional)
External services embedded in our pages, such as Google Maps. These providers may set their own cookies and process data under their own policies.

## Cookies currently used
{{cookie_list}}

## Browser settings
You can also delete or block cookies in your browser settings. Blocking essential cookies may prevent parts of the website from working.

## Contact
Questions about this policy: {{privacy_email}}. See also our [Privacy Policy]({{privacy_policy_url}}).`,

  fr: `La présente politique explique quels témoins (cookies) et technologies similaires {{company_name}} utilise sur {{site_url}}, et comment vous pouvez les contrôler. Un témoin est un petit fichier enregistré par votre navigateur.

## Vos choix
Lors de votre première visite, une bannière vous permet de **tout accepter**, de **tout refuser** ou de **personnaliser** les témoins facultatifs. Les catégories facultatives sont désactivées tant que vous ne choisissez pas de les activer. Vous pouvez modifier ou retirer votre choix en tout temps au moyen du lien **Préférences de témoins** au bas de chaque page. Le refus des témoins facultatifs ne vous empêche pas d'utiliser le site, de communiquer avec nous ou de demander une soumission. Votre choix est conservé pendant {{consent_months}} mois, après quoi nous vous le redemandons. Nous vous le redemandons aussi lorsque la présente politique change de façon importante.

## Catégories

### Essentiels (toujours actifs)
Nécessaires au fonctionnement et à la sécurité du site. Ils ne peuvent pas être désactivés, car le site, vos choix en matière de témoins et l'espace d'administration ne fonctionneraient pas sans eux.

### Fonctionnels (facultatifs)
Mémorisent les préférences que vous définissez, comme votre langue préférée.

### Analytiques (facultatifs)
Nous aident à mesurer l'utilisation du site afin de l'améliorer.

### Marketing (facultatifs)
Servent à mesurer les campagnes publicitaires.

### Services tiers (facultatifs)
Services externes intégrés à nos pages, comme Google Maps. Ces fournisseurs peuvent déposer leurs propres témoins et traiter des données selon leurs propres politiques.

## Témoins actuellement utilisés
{{cookie_list}}

## Paramètres du navigateur
Vous pouvez aussi supprimer ou bloquer les témoins dans les paramètres de votre navigateur. Le blocage des témoins essentiels peut empêcher certaines parties du site de fonctionner.

## Nous joindre
Questions sur la présente politique : {{privacy_email}}. Consultez aussi notre [Politique de confidentialité]({{privacy_policy_url}}).`,
};

const terms = {
  en: `These terms govern your use of the website {{site_url}}, operated by {{company_name}}, {{company_address}}. By using the website, you accept these terms.

## Information on the website
The website presents FMJ Transport and its services for information purposes. We make reasonable efforts to keep it accurate and up to date, but information may change without notice. A request sent through the website is not a contract: prices, availability and conditions are confirmed only in a written quotation or agreement from FMJ Transport.

## Forms
When you send a quotation request or a job application, you agree to provide accurate information and to have the right to share any document you attach. Do not send sensitive information that is not needed for your request. Our [Privacy Policy]({{privacy_policy_url}}) explains how we handle your information.

## Acceptable use
You agree not to misuse the website, including by attempting to gain unauthorized access, disrupting its operation, sending malicious files, automated mass requests or unsolicited advertising.

## Intellectual property
The content of the website, including text, photographs, videos, the FMJ Transport name and logo, is owned by FMJ Transport or used with permission, and is protected by law. You may view and share pages for personal or business reference, but you may not copy, modify or reuse the content for commercial purposes without written permission. Names and logos of other companies belong to their respective owners.

## External links
The website may contain links to third-party websites. We are not responsible for their content or practices.

## Limitation of liability
To the extent permitted by applicable law, FMJ Transport is not liable for indirect damages resulting from the use of, or the inability to use, the website. Nothing in these terms limits rights that cannot be limited under Quebec law.

## Governing law
These terms are governed by the laws of the Province of Quebec and the federal laws of Canada that apply there.

## Changes
We may update these terms. The version and effective date appear at the top of this page.

## Contact
{{company_email}} · {{company_phone}}`,

  fr: `Les présentes conditions régissent votre utilisation du site Web {{site_url}}, exploité par {{company_name}}, {{company_address}}. En utilisant le site, vous acceptez ces conditions.

## Information présentée sur le site
Le site présente FMJ Transport et ses services à titre informatif. Nous faisons des efforts raisonnables pour qu'il soit exact et à jour, mais l'information peut changer sans préavis. Une demande envoyée au moyen du site ne constitue pas un contrat : les prix, la disponibilité et les conditions ne sont confirmés que dans une soumission ou une entente écrite de FMJ Transport.

## Formulaires
Lorsque vous envoyez une demande de soumission ou une candidature, vous vous engagez à fournir des renseignements exacts et à avoir le droit de transmettre tout document joint. N'envoyez pas de renseignements sensibles qui ne sont pas nécessaires à votre demande. Notre [Politique de confidentialité]({{privacy_policy_url}}) explique comment nous traitons vos renseignements.

## Utilisation acceptable
Vous vous engagez à ne pas faire un usage abusif du site, notamment en tentant d'y accéder sans autorisation, en perturbant son fonctionnement, en transmettant des fichiers malveillants, des requêtes automatisées massives ou de la publicité non sollicitée.

## Propriété intellectuelle
Le contenu du site, notamment les textes, photographies, vidéos, le nom et le logo de FMJ Transport, appartient à FMJ Transport ou est utilisé avec autorisation, et il est protégé par la loi. Vous pouvez consulter et partager les pages à des fins de référence personnelle ou professionnelle, mais vous ne pouvez pas copier, modifier ou réutiliser le contenu à des fins commerciales sans autorisation écrite. Les noms et logos d'autres entreprises appartiennent à leurs propriétaires respectifs.

## Liens externes
Le site peut contenir des liens vers des sites de tiers. Nous ne sommes pas responsables de leur contenu ni de leurs pratiques.

## Limitation de responsabilité
Dans la mesure permise par la loi applicable, FMJ Transport n'est pas responsable des dommages indirects découlant de l'utilisation du site ou de l'impossibilité de l'utiliser. Rien dans les présentes conditions ne limite les droits qui ne peuvent l'être en vertu des lois du Québec.

## Droit applicable
Les présentes conditions sont régies par les lois de la province de Québec et les lois fédérales du Canada qui s'y appliquent.

## Modifications
Nous pouvons mettre à jour les présentes conditions. La version et la date d'entrée en vigueur figurent en haut de cette page.

## Nous joindre
{{company_email}} · {{company_phone}}`,
};

const accessibility = {
  en: `{{company_name}} wants its website to be usable by everyone, including people with disabilities.

## Our target
We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2, level AA.

## What we have done
- Every page works with a keyboard, with a visible focus indicator and a "skip to content" link.
- Text and buttons use colour contrasts chosen for readability.
- Images have text alternatives, and decorative images are hidden from screen readers.
- Animations (snowfall, moving logos, scroll effects) stop for visitors who ask their device to reduce motion, and they never block the content. Moving logo bands pause on hover and keyboard focus.
- Forms have labels, clear error messages and do not depend on colour alone.
- The cookie banner and dialogs can be used with a keyboard and a screen reader.
- The website is available in French and English.

## Known limitations
- The company video does not yet have captions or an audio description. A text description can be added by the website administrator.
- Embedded Google Maps are provided by Google and may not be fully accessible. The address is always available as text.
- Some downloadable documents (PDF) may not be fully accessible.

## Feedback and assistance
If you have difficulty using the website, or need information in another format, contact us at {{company_email}} or {{company_phone}}. We will try to help and to correct the problem.

## Review
This statement was prepared on {{effective_date}} after a review of the website with automated tools and manual keyboard testing.`,

  fr: `{{company_name}} souhaite que son site Web soit utilisable par tous, y compris les personnes en situation de handicap.

## Notre objectif
Nous visons la conformité aux Règles pour l'accessibilité des contenus Web (WCAG) 2.2, niveau AA.

## Ce que nous avons fait
- Chaque page s'utilise au clavier, avec un indicateur de focus visible et un lien « Aller au contenu ».
- Les textes et les boutons utilisent des contrastes de couleurs choisis pour la lisibilité.
- Les images ont des équivalents textuels, et les images décoratives sont masquées pour les lecteurs d'écran.
- Les animations (neige, logos défilants, effets au défilement) s'arrêtent pour les visiteurs qui demandent à leur appareil de réduire les animations, et elles ne bloquent jamais le contenu. Les bandes de logos défilants s'arrêtent au survol et au focus clavier.
- Les formulaires ont des étiquettes, des messages d'erreur clairs et ne dépendent pas uniquement de la couleur.
- La bannière de témoins et les fenêtres de dialogue s'utilisent au clavier et avec un lecteur d'écran.
- Le site est offert en français et en anglais.

## Limites connues
- La vidéo de l'entreprise n'a pas encore de sous-titres ni d'audiodescription. Une description textuelle peut être ajoutée par l'administrateur du site.
- Les cartes Google Maps intégrées sont fournies par Google et peuvent ne pas être entièrement accessibles. L'adresse est toujours offerte en texte.
- Certains documents téléchargeables (PDF) peuvent ne pas être entièrement accessibles.

## Commentaires et assistance
Si vous éprouvez des difficultés à utiliser le site, ou si vous avez besoin de l'information dans un autre format, écrivez-nous à {{company_email}} ou appelez-nous au {{company_phone}}. Nous tenterons de vous aider et de corriger le problème.

## Révision
Cette déclaration a été préparée le {{effective_date}} à la suite d'une révision du site à l'aide d'outils automatisés et de tests manuels au clavier.`,
};

const LEGAL_PAGES = [
  { key: 'privacy', title: { en: 'Privacy Policy', fr: 'Politique de confidentialité' }, slug_en: 'privacy-policy', slug_fr: 'politique-de-confidentialite', body: privacy,
    seo_description: { en: 'How FMJ Transport collects, uses and protects personal information on its website, and how to exercise your privacy rights.', fr: 'Comment FMJ Transport recueille, utilise et protège les renseignements personnels sur son site Web, et comment exercer vos droits.' } },
  { key: 'cookies', title: { en: 'Cookie Policy', fr: 'Politique relative aux témoins' }, slug_en: 'cookie-policy', slug_fr: 'politique-relative-aux-temoins', body: cookies,
    seo_description: { en: 'The cookies used on the FMJ Transport website and how to change your cookie settings.', fr: 'Les témoins utilisés sur le site de FMJ Transport et comment modifier vos préférences.' } },
  { key: 'terms', title: { en: 'Terms of Use', fr: "Conditions d'utilisation" }, slug_en: 'terms-of-use', slug_fr: 'conditions-utilisation', body: terms,
    seo_description: { en: 'Terms of use of the FMJ Transport website.', fr: "Conditions d'utilisation du site Web de FMJ Transport." } },
  { key: 'accessibility', title: { en: 'Accessibility Statement', fr: "Déclaration d'accessibilité" }, slug_en: 'accessibility', slug_fr: 'accessibilite', body: accessibility,
    seo_description: { en: 'Accessibility of the FMJ Transport website: our target, measures and known limitations.', fr: "Accessibilité du site Web de FMJ Transport : objectif, mesures et limites connues." } },
];

module.exports = { LEGAL_PAGES };

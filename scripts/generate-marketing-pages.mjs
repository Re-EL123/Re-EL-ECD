#!/usr/bin/env node
/**
 * Generate static, crawlable marketing pages and copy the SPA shell.
 * Essential page content is present in the initial HTML and needs no JS.
 */

import fs from 'node:fs';
import path from 'node:path';

const WEB = path.join(process.cwd(), 'apps', 'web');
const SITE = 'https://ecd.re-el.co.za';
const VERSION = '202611353';
const OLD_VERSION = '202611319';
const LAST_MODIFIED = '2026-12-13';

const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const asset = (name) => '/assets/branding/' + name + '?v=' + VERSION;

function mailto(subject) {
  return 'mailto:support@re-el.co.za?subject=' + encodeURIComponent(subject);
}

function actionButtons(context) {
  const whatsapp = 'Hi Re-EL ECD, I would like to ' + context + '. Please send me a short demonstration and trial details.';
  return '<div class="mk-actions">' +
    '<a class="mk-button" href="/app/#/signup">Start your 30-day free trial</a>' +
    '<a class="mk-button mk-secondary" href="' + mailto('Book a free Re-EL ECD demonstration') + '">Book a free demonstration</a>' +
    '<a class="mk-button mk-ghost" data-whatsapp-message="' + esc(whatsapp) + '" href="' + mailto('WhatsApp enquiry about Re-EL ECD') + '">WhatsApp us</a>' +
    '</div>';
}

function schemaFor(page) {
  const graph = [
    {
      '@type': 'Organization',
      '@id': SITE + '/#organization',
      name: 'Re-EL ECD',
      url: SITE + '/',
      description: 'ECD management software for South African early childhood development centres.',
      sameAs: ['https://www.facebook.com/reel.ecd', 'https://www.linkedin.com/company/re-el-ecd/']
    },
    {
      '@type': 'WebSite',
      '@id': SITE + '/#website',
      url: SITE + '/',
      name: 'Re-EL ECD',
      inLanguage: 'en-ZA',
      publisher: { '@id': SITE + '/#organization' }
    },
    {
      '@type': 'SoftwareApplication',
      name: 'Re-EL ECD',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web browser',
      url: page.canonical,
      description: page.description,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'ZAR',
        description: '30-day free trial. Paid plans start after the trial.'
      },
      featureList: [
        'SafeGate child collection verification',
        'Attendance and learner records',
        'Curriculum and assessment tools',
        'Parent communication',
        'Finance and PayFast checkout',
        'Public centre websites'
      ]
    }
  ];
  if (page.faq && page.faq.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': page.canonical + '#faq',
      mainEntity: page.faq.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a }
      }))
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

function shell(page, body) {
  const canonical = page.canonical;
  const ogImage = page.image || SITE + '/assets/branding/og-re-el-ecd.png';
  const schema = JSON.stringify(schemaFor(page)).replace(/</g, '\\u003c');
  return '<!DOCTYPE html>\n' +
    '<html lang="en" data-theme="light">\n<head>\n' +
    '<meta charset="UTF-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">\n' +
    '<title>' + esc(page.title) + '</title>\n' +
    '<meta name="description" content="' + esc(page.description) + '">\n' +
    '<meta name="keywords" content="' + esc(page.keywords || 'ECD management software South Africa, daycare management software, preschool management software, child collection verification') + '">\n' +
    '<meta name="author" content="Re-EL ECD Technologies (Pty) Ltd">\n' +
    '<meta name="robots" content="index, follow">\n' +
    '<link rel="canonical" href="' + esc(canonical) + '">\n' +
    '<meta name="google-site-verification" content="" id="reel-search-verification">\n' +
    '<meta name="theme-color" content="#0B534A">\n' +
    '<link rel="preconnect" href="https://fonts.googleapis.com">\n' +
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
    '<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">\n' +
    '<link rel="stylesheet" href="/assets/styles.css?v=' + VERSION + '">\n' +
    '<link rel="stylesheet" href="/assets/marketing.css?v=' + VERSION + '">\n' +
    '<link rel="icon" href="/assets/branding/favicon-32.png" sizes="32x32" type="image/png">\n' +
    '<link rel="apple-touch-icon" sizes="180x180" href="/assets/branding/apple-touch-icon.png">\n' +
    '<link rel="manifest" href="/manifest.webmanifest">\n' +
    '<meta name="mobile-web-app-capable" content="yes">\n' +
    '<meta name="apple-mobile-web-app-capable" content="yes">\n' +
    '<meta name="apple-mobile-web-app-title" content="Re-EL ECD">\n' +
    '<meta property="og:title" content="' + esc(page.title) + '">\n' +
    '<meta property="og:description" content="' + esc(page.description) + '">\n' +
    '<meta property="og:image" content="' + esc(ogImage) + '">\n' +
    '<meta property="og:image:alt" content="Re-EL ECD ECD management platform preview">\n' +
    '<meta property="og:url" content="' + esc(canonical) + '">\n' +
    '<meta property="og:type" content="website">\n' +
    '<meta property="og:site_name" content="Re-EL ECD">\n' +
    '<meta property="og:locale" content="en_ZA">\n' +
    '<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="twitter:title" content="' + esc(page.title) + '">\n' +
    '<meta name="twitter:description" content="' + esc(page.description) + '">\n' +
    '<meta name="twitter:image" content="' + esc(ogImage) + '">\n' +
    '<meta name="twitter:image:alt" content="Re-EL ECD ECD management platform preview">\n' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' \'unsafe-inline\' \'unsafe-eval\' https://www.googletagmanager.com https://www.google-analytics.com; style-src \'self\' \'unsafe-inline\' https://fonts.googleapis.com; font-src \'self\' https://fonts.gstatic.com data:; img-src \'self\' data: blob: https:; media-src \'self\' https:; connect-src \'self\' https: http:; frame-src \'self\' https: blob:; child-src \'self\' https: blob:; object-src \'self\'; base-uri \'self\'; form-action \'self\' https:; upgrade-insecure-requests">\n' +
    '<script type="application/ld+json">' + schema + '</script>\n' +
    '<script src="/config.js" defer></script>\n' +
    '<script src="/vendor/lucide.min.js?v=' + VERSION + '" defer></script>\n' +
    '<script src="/vendor/gsap.min.js?v=' + VERSION + '" defer></script>\n' +
    '<script src="/src/cookie-consent.js?v=' + VERSION + '" defer></script>\n' +
    '<script src="/src/analytics.js?v=' + VERSION + '" defer></script>\n' +
    '<script src="/src/magnetic.js?v=' + VERSION + '" defer></script>\n' +
    '<script src="/assets/marketing.js?v=' + VERSION + '" defer></script>\n' +
    '<script src="/assets/orbit-deck.js?v=' + VERSION + '" defer></script>\n' +
    '<script src="/assets/marketing-motion.js?v=' + VERSION + '" defer></script>\n' +
    '<script src="/src/boot.js?v=' + VERSION + '" defer></script>\n' +
    '</head>\n<body class="mk-body">\n' +
    '<a class="mk-skip" href="#main">Skip to main content</a>\n' +
    header() + '<main id="main">' + body + '</main>' + footer() +
    '</body>\n</html>\n';
}

function header() {
  return '<header class="mk-header">' +
    '<a class="mk-brand" href="/" aria-label="Re-EL ECD home">' +
      '<img src="' + asset('logo-re-el-ecd-192.png') + '" alt="" width="40" height="40">' +
      '<span>Re-EL ECD</span></a>' +
    '<nav class="mk-nav" aria-label="Primary navigation">' +
      '<a href="/#features">Features</a>' +
      '<a href="/features/safegate/">SafeGate</a>' +
      '<a href="/pricing/">Pricing</a>' +
      '<a href="/resources/">Resources</a>' +
      '<a href="/about/">About</a>' +
    '</nav>' +
    '<div class="mk-nav-actions">' +
      '<a href="/app/#/login">Sign in</a>' +
      '<a class="mk-button mk-small" href="/app/#/signup">Start free trial</a>' +
    '</div></header>';
}

function footer() {
  return '<footer class="mk-footer"><div class="mk-container mk-footer-grid">' +
    '<div><a class="mk-brand" href="/"><img src="' + asset('logo-re-el-ecd-192.png') + '" alt="" width="38" height="38"><span>Re-EL ECD</span></a>' +
    '<p>Early Childhood, Elevated. ECD management software built for South African early childhood development centres.</p></div>' +
    '<div><h3>Product</h3><a href="/features/safegate/">SafeGate</a><a href="/features/learner-management/">Learners</a><a href="/features/attendance/">Attendance</a><a href="/features/curriculum/">Curriculum</a><a href="/features/parent-communication/">Parents</a><a href="/features/financial-management/">Finance</a><a href="/features/website-builder/">Websites</a><a href="/ecd-app/">ECD app</a><a href="/ecd-management-app/">ECD management app</a><a href="/child-management-app/">Child management app</a><a href="/teaching-app/">Teaching app</a><a href="/nursery-rhymes-app/">Nursery rhymes app</a></div>' +
    '<div><h3>Company</h3><a href="/about/">About</a><a href="/pricing/">Pricing</a><a href="/contact/">Contact</a><a href="/resources/">Resources</a></div>' +
    '<div><h3>Legal</h3><a href="/app/#/legal/terms">Terms</a><a href="/app/#/legal/privacy">Privacy</a><a href="/app/#/legal/cookies">Cookies</a><a href="/app/#/legal/security">Security and anti-scam</a><a href="/app/#/legal/safeguarding-disclaimer">Safeguarding disclaimer</a><button type="button" data-cookie-settings>Cookie settings</button></div>' +
    '</div><div class="mk-container mk-footer-note">Using Re-EL ECD does not register an ECD centre or certify legal compliance. South African government ECD registration is a separate process. SafeGate supports verification workflows and does not replace staff supervision.</div></footer>';
}

function checkList(items) {
  return '<ul class="mk-checks">' + items.map((item) => '<li><span aria-hidden="true">✓</span><span>' + esc(item) + '</span></li>').join('') + '</ul>';
}

function faqBlock(faq) {
  return '<div class="mk-faq">' + faq.map((item, index) =>
    '<details' + (index === 0 ? ' open' : '') + '><summary>' + esc(item.q) + '</summary><p>' + esc(item.a) + '</p></details>'
  ).join('') + '</div>';
}

function sectionHead(eyebrow, title, intro) {
  return '<div class="mk-section-head"><span class="mk-eyebrow">' + esc(eyebrow) + '</span><h2>' + esc(title) + '</h2>' +
    (intro ? '<p>' + esc(intro) + '</p>' : '') + '</div>';
}

const HOME_FAQ = [
  { q: 'What is Re-EL ECD?', a: 'Re-EL ECD is an ECD management platform for South African daycare, preschool and early childhood development centres. It brings learner records, attendance, SafeGate collection, curriculum, parent communication, finance and centre websites together in one workspace.' },
  { q: 'How does SafeGate verify who collects a child?', a: 'An authorised collector scans the centre QR code and enters their name and PIN. Only children linked to that collector are shown. The collection is recorded and stays pending until a staff member releases the child. Holds block both the scan and the release.' },
  { q: 'Does SafeGate replace staff supervision?', a: 'No. A successful scan is a record of what the platform captured. It is not proof that the correct child was handed to the correct adult. Staff must still follow the centre supervision and verification procedures.' },
  { q: 'Does Re-EL ECD register ECD centres?', a: 'No. Re-EL ECD is software. It does not register, inspect or certify ECD centres and it does not confirm legal compliance.' },
  { q: 'Can parents pay fees through Re-EL ECD?', a: 'Centres can issue invoices and collect fees through PayFast checkout or their configured payment workflow. Re-EL ECD staff will never ask a parent to pay by phone, WhatsApp or into a personal account.' },
  { q: 'Does Re-EL ECD work offline?', a: 'After the first online visit, the app shell is installed and can open without mobile data. Only information a user explicitly downloads is available offline. There are no offline writes, so attendance and collection actions need a connection.' },
  { q: 'Is Re-EL ECD POPIA compliant?', a: 'The platform provides privacy controls, role permissions, audit trails and POPIA-aligned documentation. The Operator / Data Processing Agreement and Breach Response Procedure are drafts awaiting South African attorney and Information Officer review. Using the platform does not by itself make a centre compliant.' },
  { q: 'How much does Re-EL ECD cost?', a: 'A 30-day trial is included. Current monthly plans start at R200 for Seedling, R350 for Sprouting, R499 for Sapling and R1499 for Evergreen. The signup page shows current prices and the exact PayFast total before payment.' },
  { q: 'Is Re-EL ECD an ECD management app with everything in one place?', a: 'Yes. It combines learner and staff records, attendance, SafeGate collection verification, curriculum and assessments, nursery rhymes and books, parent communication and forms, finance with PayFast, reports and exports, and a public centre website in one installable app.' },
  { q: 'Can Re-EL ECD be used as a teaching app and nursery rhymes app?', a: 'Yes. Educators get lesson guides, whiteboards, live activities, observations and assessments, plus 33 nursery rhymes with a lyrics reader and audio where recordings are attached, and a Book Dash library.' },
  { q: 'Is Re-EL ECD an ECD app for South Africa?', a: 'Yes. It is built for South African early childhood development centres, priced in ZAR with PayFast, and installs on Android, iPhone and desktop. It works data-free with downloaded packs and syncs queued changes when you reconnect.' }
];

const FEATURE_CARDS = [
  { slug: 'safegate', label: 'SafeGate', headline: 'Every pickup verified.', copy: 'A centre QR, approved collector PINs, linked children only and a staff-controlled release. SafeGate records the collection trail for staff and families.', img: asset('safegate-screen.png') },
  { slug: 'learner-management', label: 'Learners', headline: 'Every learner, organised.', copy: 'Keep learner details, medical notes, classrooms and enrolment history together with role-based access and audited corrections.', img: asset('learners-screen.png') },
  { slug: 'attendance', label: 'Attendance', headline: 'Know who is present.', copy: 'Run the daily register, record arrivals and absences, and keep attendance evidence beside the rest of the centre day.', img: asset('attendance-screen.png') },
  { slug: 'curriculum', label: 'Curriculum', headline: 'Learning with purpose.', copy: 'Plan lessons, link learning objectives, capture evidence and use guides, whiteboards, nursery rhymes and books.', img: asset('curriculum-screen.png') },
  { slug: 'assessments', label: 'Assessments', headline: 'Track every milestone.', copy: 'Record observations and assessments so development conversations with families have real evidence behind them.', img: asset('curriculum-screen.png') },
  { slug: 'parent-communication', label: 'Parents', headline: 'Stronger parent connections.', copy: 'Share daily reports, announcements and moments, and keep messages and digital forms in one family-facing place.', img: asset('parents-screen.png') },
  { slug: 'financial-management', label: 'Finance', headline: 'Keep your finances organised.', copy: 'Issue fees, track payments, reconcile receipts and understand what is outstanding in ZAR.', img: asset('finance-screen.png') },
  { slug: 'staff-management', label: 'Staff', headline: 'Manage your entire team.', copy: 'Maintain staff records, shifts, attendance, leave and the people who keep your centre running.', img: asset('staff-screen.png') },
  { slug: 'website-builder', label: 'Website Builder', headline: 'Your centre deserves to be seen.', copy: 'Publish a public centre website with programmes, gallery, admissions forms and your own domain when configured.', img: '' },
  { slug: 'reporting', label: 'Reporting', headline: 'Turn centre activity into insight.', copy: 'Use reports and exports to see attendance, learning evidence, finance and operations clearly.', img: asset('reports-screen.png') }
];

function homeBody() {
  const cards = FEATURE_CARDS.map((card) =>
    '<article class="mk-card" data-orbit-card data-orbit-label="' + esc(card.label) + '"><a class="mk-card-link" href="/features/' + card.slug + '/">' +
    (card.img ? '<img src="' + card.img + '" alt="' + esc(card.label) + ' product preview" loading="lazy">' :
      '<div class="mk-browser"><span></span><span></span><span></span><strong>' + esc(card.label) + '</strong></div>') +
    '<span class="mk-eyebrow">' + esc(card.label) + '</span><h3>' + esc(card.headline) + '</h3><p>' + esc(card.copy) + '</p>' +
    '<span class="mk-text-link">Explore feature →</span></a></article>'
  ).join('');

  return '<section class="mk-hero" id="top"><div class="mk-container mk-hero-grid">' +
    '<div class="mk-hero-copy"><span class="mk-eyebrow">Built for South African ECD centres</span>' +
    '<h1>ECD Management Software Built for South African ECD Centres</h1>' +
    '<p class="mk-slogan">Early Childhood, Elevated.</p>' +
    '<p class="mk-lede">Everything your ECD centre needs to operate, educate and grow. One intelligent platform built for South African early childhood development centres.</p>' +
    checkList(['Keep children safe with SafeGate collection verification', 'Manage learners, teachers, attendance and finances', 'Connect parents, teachers and administrators']) +
    actionButtons('start a 30-day free trial') +
    '<p class="mk-note">No invoice during the trial. Current paid plans are in ZAR.</p></div>' +
    '<div class="mk-hero-visual" data-hero-visual>' +
      '<div class="mk-orbit" aria-hidden="true"></div>' +
      '<div class="mk-device" data-float="device">' +
        '<div class="mk-device-bar"><span class="mk-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="mk-url">ecd.re-el.co.za / app</span></div>' +
        '<div class="mk-device-screen"><img class="mk-dashboard" src="' + asset('dashboard-screen.png') + '" alt="Re-EL ECD Today dashboard showing the register, lesson plan and centre overview" width="1282" height="1050"></div>' +
      '</div>' +
      '<div class="mk-phone" data-float="phone">' +
        '<div class="mk-phone-top"><span>09:41</span><span>SafeGate</span></div>' +
        '<div class="mk-phone-screen"><img src="' + asset('safegate-card.png') + '" alt="SafeGate mobile collection verification screen" width="435" height="355"></div>' +
        '<div class="mk-phone-caption">Example collection screen</div>' +
      '</div>' +
      '<div class="mk-live-card" data-float="badge">' +
        '<span class="mk-live-dot" aria-hidden="true"></span>' +
        '<strong data-live-rotator>Collector verified at the gate</strong>' +
        '<span>Example flow, shown live in this demo</span>' +
      '</div>' +
    '</div></section>' +

    '<section class="mk-strip"><div class="mk-container mk-strip-inner">' +
    '<span>Custody-aware collection</span><span>Curriculum and evidence</span><span>Parent engagement</span><span>ZAR and PayFast ready</span>' +
    '</div></section>' +

    '<section class="mk-section mk-safegate" id="safegate"><div class="mk-container mk-split">' +
    '<div><span class="mk-eyebrow">SafeGate | Child collection verification</span>' +
    '<h2>Every pickup verified. Every child accounted for.</h2>' +
    '<p class="mk-lede">Your centre’s security starts at the gate. SafeGate helps ECD centres manage and verify child collections through a digital verification process, giving staff a more reliable way to manage authorised pickups and maintain collection records.</p>' +
    checkList(['QR-based collection verification', 'Authorised collector management', 'Digital pickup and drop-off records', 'Gate activity monitoring and collection history', 'Clear accountability for staff and administrators']) +
    '<div class="mk-actions"><a class="mk-button" href="/features/safegate/">Explore SafeGate</a>' +
    '<a class="mk-button mk-secondary" data-whatsapp-message="Hi Re-EL ECD, please show me how SafeGate works at a centre." href="' + mailto('See a SafeGate demonstration') + '">See a SafeGate demonstration</a></div>' +
    '<p class="mk-note">SafeGate records verification and controls the release workflow. It does not check ID documents, replace supervision or prove that the correct child was handed to the correct adult.</p></div>' +
    '<div class="mk-visual"><img src="' + asset('safegate-screen.png') + '" alt="SafeGate name and PIN collection verification screen" loading="lazy"><p>Collector signs in with a name and PIN before seeing linked children.</p></div>' +
    '</div></section>' +

    '<section class="mk-section mk-bg-layered" id="why"><div class="mk-container">' + sectionHead('Why Re-EL ECD', 'Three pillars for a calmer, safer centre', 'Sell outcomes first. The software supports the work your team already does.') +
    '<div class="mk-grid-3">' +
    '<article class="mk-pillar"><span>01</span><h3>Safety</h3><p>Protect every handover with SafeGate records, authorised collector controls and staff-release steps.</p><a href="/features/safegate/">Explore SafeGate →</a></article>' +
    '<article class="mk-pillar"><span>02</span><h3>Management</h3><p>Bring your centre together with learner, staff, attendance, finance and reporting tools.</p><a href="/features/learner-management/">Explore centre management →</a></article>' +
    '<article class="mk-pillar"><span>03</span><h3>Development</h3><p>Make every learning moment count with curriculum planning, observations and family evidence.</p><a href="/features/curriculum/">Explore learning tools →</a></article>' +
    '</div></div></section>' +

    '<section class="mk-section mk-alt mk-bg-wave" id="features"><div class="mk-container">' +
    sectionHead('Everything your centre needs', 'From the gate to the classroom to the family.', 'One platform, built around the real day. Step through the deck, drag it, or choose a dot.') +
    '<div class="mk-orbit-deck" data-orbit-deck data-orbit-autoplay="true" aria-roledescription="carousel">' +
      '<div class="mk-orbit-stage" data-orbit-stage tabindex="0" aria-label="Re-EL ECD feature deck">' + cards + '</div>' +
      '<div class="mk-orbit-controls"><button type="button" data-orbit-prev aria-label="Previous feature">←</button><button type="button" data-orbit-next aria-label="Next feature">→</button></div>' +
      '<div class="mk-orbit-dots" data-orbit-dots>' + FEATURE_CARDS.map((card, i) =>
        '<button type="button" data-orbit-go="' + i + '" aria-label="Show ' + esc(card.label) + '"></button>').join('') + '</div>' +
      '<p class="mk-orbit-live" data-orbit-live aria-live="polite">SafeGate</p>' +
    '</div></div></section>' +

    '<section class="mk-section mk-bg-blob-scatter" id="demo"><div class="mk-container">' + sectionHead('See the flow', 'A 20 second SafeGate storyboard', 'A short demonstration script you can use in a video, a poster or a walkthrough.') +
    '<ol class="mk-steps">' +
    '<li><strong>A parent arrives.</strong> The centre QR is visible at the gate.</li>' +
    '<li><strong>The authorised process begins.</strong> The collector enters their name and PIN.</li>' +
    '<li><strong>The QR code is scanned.</strong> Only linked children are shown.</li>' +
    '<li><strong>The collection is recorded.</strong> Staff can see the pending release.</li>' +
    '<li><strong>The centre views the activity.</strong> A staff member releases and the family is notified.</li>' +
    '</ol></div></section>' +

    '<section class="mk-section mk-alt mk-bg-layered" id="how"><div class="mk-container">' + sectionHead('How it works', 'From first visit to a calmer daily routine', 'Start with your centre details, then bring in your people and information.') +
    '<div class="mk-grid-3"><article class="mk-card"><h3>1. Start your trial</h3><p>Create your centre account, choose a plan and try Re-EL ECD for 30 days.</p></article>' +
    '<article class="mk-card"><h3>2. Set up your centre</h3><p>Add classrooms, learners, staff, guardians and authorised collectors. Print your centre QR.</p></article>' +
    '<article class="mk-card"><h3>3. Run the day</h3><p>Use the Today workspace for attendance, gate releases, learning, reports and family updates.</p></article></div></div></section>' +

    '<section class="mk-section mk-bg-wave" id="pricing"><div class="mk-container">' +
    sectionHead('Pricing', 'Simple ZAR plans, with a real 30-day trial', 'Start free. No invoice during the trial. Paid plans begin after it ends.') +
    '<div class="mk-price-grid">' +
    priceCard('Seedling', 'R200', '50 learners, 5 staff', 'A smaller centre starting with attendance, learning notes and the parent portal.') +
    priceCard('Sprouting', 'R350', '90 learners, 10 staff', 'A growing centre that needs more room for learners and staff.') +
    priceCard('Sapling', 'R499', '120 learners, 15 staff', 'An established centre with more capacity and finance workflows.') +
    priceCard('Evergreen', 'R1499', '300 learners, 40 staff', 'Larger and multi-branch operations that need more headroom.') +
    '</div><p class="mk-note">Optional R700 launch setup includes training, platform setup, website setup and templates. The signup page shows current prices, inclusions and the exact PayFast total before payment. Plans can be changed by the platform, so always confirm the live signup totals.</p>' +
    actionButtons('start a 30-day free trial') + '</div></section>' +

    '<section class="mk-section mk-alt mk-bg-blob-scatter" id="trust"><div class="mk-container">' + sectionHead('Built for the realities of South African ECD centres', 'Trust is part of the product', 'Only claims backed by the implementation appear here.') +
    '<div class="mk-grid-2">' + checkList(['Designed around ECD centre operations', 'Accessible through the web and mobile friendly', 'Centralised centre records and daily workflows', 'Role-based permissions and tenant isolation', 'Audited sensitive changes and reasoned corrections', 'Nightly backups, exports and scheduled export options', 'Published legal, security and safeguarding documents']) +
    '<div class="mk-card"><h3>Honest boundaries</h3><p>Re-EL ECD does not register or certify centres, replace supervision, verify identity documents or guarantee that a scan proves a correct handover. The Operator / Data Processing Agreement and Breach Response Procedure are drafts pending attorney and Information Officer review.</p><a href="/app/#/legal/security">Read the security and anti-scam page →</a></div></div></div></section>' +

    '<section class="mk-section mk-bg-blob-scene" id="testimonials"><div class="mk-container">' + sectionHead('Trusted by centres growing with Re-EL ECD', 'Real stories, only with permission') +
    '<p class="mk-lede">We do not publish invented testimonials, logos or ratings. If your centre uses Re-EL ECD and would like to share an honest experience, contact us and we will ask for written permission before publishing it.</p>' + actionButtons('share a centre story or book a demonstration') + '</div></section>' +

    '<section class="mk-section mk-alt mk-bg-wave" id="faq"><div class="mk-container">' + sectionHead('Frequently asked questions', 'Common questions from centre owners', 'These answers also appear as structured data for search engines.') + faqBlock(HOME_FAQ) + '</div></section>' +

    '<section class="mk-final"><div class="mk-container"><h2>Ready to bring your centre together?</h2><p>Start your 30-day trial, book a free demonstration or ask us a question on WhatsApp.</p>' + actionButtons('get started with Re-EL ECD') + '</div></section>';
}

function priceCard(name, price, limits, copy) {
  return '<article class="mk-card mk-price-card"><span class="mk-eyebrow">' + esc(name) + '</span><h3>' + esc(price) + '<small>/ month</small></h3><p>' + esc(copy) + '</p><p class="mk-limits">' + esc(limits) + '</p><a class="mk-text-link" href="/app/#/signup">Start free trial →</a></article>';
}

const FEATURES = {
  safegate: {
    title: 'SafeGate Child Collection Verification | Re-EL ECD',
    description: 'SafeGate helps South African ECD centres verify authorised collectors, record collections and control staff release with a centre QR and collector PIN.',
    h1: 'Every pickup verified. Every child accounted for.',
    eyebrow: 'SafeGate | Child collection verification',
    lede: 'SafeGate is the Re-EL ECD name for the custody-aware Gate workflow. It gives centres a digital process for authorised pickups, gate activity and collection history.',
    paragraphs: [
      'Centre owners do not wake up thinking about software. They think about who collected a child, whether that person was authorised, when the collection happened and whether the record can be checked later.',
      'A collector scans the centre QR and enters their name and PIN. Only children linked to the authenticated collector are shown. A collection creates a pending gate scan. The collection stays pending until a staff member releases the child, and the register stays present until that release. Holds block both the scan and the release.'
    ],
    benefits: ['QR-based collection verification', 'Authorised collector management', 'Digital pickup records and collection history', 'Gate activity monitoring for staff', 'Clear accountability for staff and administrators'],
    workflow: ['Print the centre QR from Settings', 'Add guardians and approved collectors with codes', 'Collector scans the QR and enters name and PIN', 'Staff reviews pending releases and releases the child', 'Family is notified and the record remains auditable'],
    faq: [
      { q: 'Is SafeGate a replacement for supervision?', a: 'No. SafeGate does not replace supervision. It records verification and controls the release workflow. Staff supervision and the centre verification procedure remain essential. A successful scan is not proof that the correct child was handed to the correct adult.' },
      { q: 'Can a collector see children who are not linked to them?', a: 'No. The Gate only shows children linked to the authenticated collector.' },
      { q: 'Can a child be released while on hold?', a: 'No. Holds block collection at scan time and block staff release again.' },
      { q: 'Does SafeGate check identity documents?', a: 'No. SafeGate verifies a name and PIN against collector records. It does not scan or verify identity documents.' }
    ],
    image: asset('safegate-screen.png')
  },
  'learner-management': {
    title: 'Learner Management for ECD Centres | Re-EL ECD',
    description: 'Keep learner details, medical notes, enrolment and classroom information organised with role-based access and audited corrections.',
    h1: 'Every learner, organised.',
    eyebrow: 'Centre management',
    lede: 'A learner record should be easy to find, careful to change and useful to the people who work with the child each day.',
    paragraphs: ['Keep core learner details, medical information, classroom placement and enrolment history in one place. Staff access follows their role and branch.', 'Corrections keep the before and after values with a reason and approval, so records are improved without silently rewriting history.'],
    benefits: ['Learner profiles and classrooms', 'Medical information visibility controls', 'Admissions and enrolment workflow', 'Audited corrections with before and after values', 'Documents and learning evidence together'],
    workflow: ['Add a learner or enrol from an application', 'Link guardians and approved collectors', 'Record notes, evidence and attendance', 'Correct inaccuracies with a reason and approval', 'Export records when you need a portable copy'],
    faq: [{ q: 'Can every staff member see medical notes?', a: 'No. Medical access is restricted by role and centre configuration.' }, { q: 'Are changes silently overwritten?', a: 'No. Correctable records keep a reason, before and after values and an audit entry.' }],
    image: asset('learners-screen.png')
  },
  attendance: {
    title: 'ECD Attendance Management Software | Re-EL ECD',
    description: 'Run daily learner registers, record attendance and keep attendance evidence with the rest of your ECD centre records.',
    h1: 'Know who is present.',
    eyebrow: 'Attendance and register',
    lede: 'A register that the team can actually use during a busy day, with evidence that can be checked later.',
    paragraphs: ['Mark learners present, absent or late from the register. Attendance lives beside classroom, learning and gate records.', 'Today view highlights unmarked registers and pending gate releases so the team can act on what matters now.'],
    benefits: ['Daily class registers', 'Arrival and absence tracking', 'Gate release visibility', 'Attendance history and reports', 'Role-based recording'],
    workflow: ['Open the register for the class', 'Mark each learner', 'Review gate arrivals and pending releases', 'Use attendance reports for follow-up', 'Correct errors with an audited reason'],
    faq: [{ q: 'Can attendance be recorded offline?', a: 'No. Online access is required for attendance writes, so records stay current across devices.' }],
    image: asset('attendance-screen.png')
  },
  curriculum: {
    title: 'Preschool Curriculum Management | Re-EL ECD',
    description: 'Plan lessons, link learning objectives, capture evidence and use guides, whiteboards, nursery rhymes and books in one ECD workspace.',
    h1: 'Learning with purpose.',
    eyebrow: 'Learning and curriculum',
    lede: 'Planning, teaching and evidence belong together. Re-EL ECD helps educators move from an idea to a recorded learning moment.',
    paragraphs: ['Use curriculum frameworks, lesson plans, activities and modules to shape the week. Whiteboards and live activities support the classroom itself.', 'Learner observations, assessments and portfolio evidence sit beside the plan, and families can receive suitable reports and moments.'],
    benefits: ['Curriculum and lesson planning', 'NCF-aligned outcomes and age bands', 'Whiteboards and live activities', '33 nursery rhymes and Book Dash books', 'Evidence capture and reports'],
    workflow: ['Choose a framework or learning outcome', 'Plan the lesson and activities', 'Teach with guides and whiteboards', 'Capture observations and evidence', 'Share daily reports with families'],
    faq: [{ q: 'Is the NCF pack DBE approved?', a: 'No. The National Curriculum Framework is a framework, not an approval mark. Re-EL ECD does not claim DBE endorsement.' }],
    image: asset('curriculum-screen.png')
  },
  assessments: {
    title: 'ECD Learner Assessments and Development Records | Re-EL ECD',
    description: 'Record observations and assessments, track milestones and support real development conversations with families.',
    h1: 'Track every milestone.',
    eyebrow: 'Assessment and development',
    lede: 'Development conversations are stronger when they are backed by dated observations and real work samples.',
    paragraphs: ['Capture observations and link them to learning outcomes. Use assessment periods to review progress by child, class or domain.', 'Portfolio evidence gives teachers and families something concrete to discuss, without turning play into paperwork.'],
    benefits: ['Observations and assessment records', 'Development domains and age bands', 'Portfolio evidence', 'Progress snapshots', 'Parent-visible progress updates'],
    workflow: ['Record an observation after an activity', 'Link it to an outcome', 'Attach suitable evidence', 'Review progress by period', 'Share a report with the family'],
    faq: [{ q: 'Does an assessment define a child?', a: 'No. Records support conversation and planning. They are not a label or a clinical diagnosis.' }],
    image: asset('curriculum-screen.png')
  },
  'parent-communication': {
    title: 'Daycare Parent Communication App | Re-EL ECD',
    description: 'Share daily reports, announcements, messages and forms with families through a parent portal designed for ECD centres.',
    h1: 'Stronger parent connections.',
    eyebrow: 'Parent engagement',
    lede: 'Families want to know what happened today. Centres need a simple, safe way to tell them.',
    paragraphs: ['Send announcements, messages, daily reports, moments and forms. Parents see information relevant to their own child and centre.', 'Media sharing follows recorded consent and guardian access rules. Collection events and reports are available in the family-facing history.'],
    benefits: ['Daily learner reports', 'Announcements and conversations', 'Digital forms and consent records', 'Collection and pickup updates', 'Consent-aware media sharing'],
    workflow: ['Link guardians to the learner', 'Publish a report or announcement', 'Send a form or request consent', 'Notify families about collection events', 'Review delivery and acknowledgement records'],
    faq: [{ q: 'Can a parent see another child’s record?', a: 'No. Parent access is scoped to their linked children and centre permissions.' }],
    image: asset('parents-screen.png')
  },
  'financial-management': {
    title: 'Preschool Fee and Financial Management | Re-EL ECD',
    description: 'Issue fees, track payments, reconcile receipts and understand outstanding amounts with ZAR and PayFast checkout.',
    h1: 'Know where your centre stands.',
    eyebrow: 'Financial management',
    lede: 'Fee administration is part of running a centre, not a separate spreadsheet that never quite matches.',
    paragraphs: ['Create fee plans and invoices, record payments and reconcile receipts. PayFast checkout uses the amount shown to the payer, with fee-inclusive totals displayed in signup and billing.', 'Centres can use their own PayFast account or platform collection with EFT settlement. Financial records stay tied to the centre.'],
    benefits: ['Fee plans and invoices', 'Payment tracking and reconciliation', 'PayFast hosted checkout', 'Financial reports in ZAR', 'Platform-collected or own PayFast modes'],
    workflow: ['Create a fee plan', 'Issue invoices', 'Collect through the configured payment route', 'Reconcile payments', 'Export financial reports'],
    faq: [{ q: 'Will Re-EL ask a parent to pay by WhatsApp?', a: 'No. Re-EL staff never ask for payment by phone, WhatsApp, SMS or email. Payments go through PayFast or the centre workspace.' }],
    image: asset('finance-screen.png')
  },
  'staff-management': {
    title: 'ECD Staff Management Software | Re-EL ECD',
    description: 'Maintain staff records, shifts, attendance, leave and the people who keep your ECD centre running.',
    h1: 'Support the people who make your centre work.',
    eyebrow: 'Staff management',
    lede: 'Staff administration should help a principal see who is available, who is on leave and who is actually present.',
    paragraphs: ['Keep staff profiles, roles, shifts, attendance and leave requests in one place. Permissions follow the role assigned to each person.', 'Staff attendance reminders and schedules support daily routines without replacing centre policy.'],
    benefits: ['Staff records and roles', 'Shift calendar', 'Staff attendance and clock events', 'Leave requests and approvals', 'Reminders and reports'],
    workflow: ['Create a staff profile', 'Assign roles and branches', 'Publish shifts', 'Record attendance', 'Approve leave and review reports'],
    faq: [{ q: 'Can teachers access finance?', a: 'No. Teacher roles do not receive finance or access-management permissions.' }],
    image: asset('staff-screen.png')
  },
  'website-builder': {
    title: 'ECD Centre Website Builder | Re-EL ECD',
    description: 'Give your ECD centre a professional public website with programmes, gallery, admissions forms and custom domains when configured.',
    h1: 'Your centre deserves to be seen.',
    eyebrow: 'Digital presence',
    lede: 'Many smaller ECD centres need a credible online home. The website builder is a separate selling point inside Re-EL ECD.',
    paragraphs: ['Publish a centre website with your story, programmes, gallery, fees, contact details and enquiry forms. A verified custom domain can be connected when the centre owns it.', 'Centre-owned content is clearly separated from platform marketing. Re-EL ECD does not verify or certify registration claims entered by a centre.'],
    benefits: ['Public centre website', 'Page and gallery editing', 'Admission enquiry forms', 'SEO fields and social previews', 'Custom domain support when verified'],
    workflow: ['Enable the public website', 'Edit pages and programmes', 'Add photos and contact details', 'Publish', 'Connect and verify a domain'],
    faq: [{ q: 'Does a website prove registration?', a: 'No. Registration badges and numbers are user-supplied. Re-EL ECD does not verify or certify ECD registration.' }],
    image: ''
  },
  reporting: {
    title: 'ECD Centre Reporting and Exports | Re-EL ECD',
    description: 'Turn centre activity into clear reports and portable exports for attendance, learning, finance and operations.',
    h1: 'Turn centre activity into insight.',
    eyebrow: 'Reporting and exports',
    lede: 'Reports should answer real questions without becoming another admin burden.',
    paragraphs: ['Review attendance, learning, finance and operational activity in reports. Export a portable copy of centre records when you need one.', 'Exports contain sensitive information, so they are protected and should be stored securely.'],
    benefits: ['Attendance and learning reports', 'Finance and operational reports', 'Full centre ZIP exports', 'Scheduled export options', 'Audited report access'],
    workflow: ['Choose the report', 'Set the period and scope', 'Review or export', 'Store the copy securely', 'Use the result in planning conversations'],
    faq: [{ q: 'Are exports safe to email?', a: 'Exports contain personal information and may include children’s data. Store and share them securely.' }],
    image: asset('reports-screen.png')
  },
  'ecd-app': {
    path: '/ecd-app/',
    title: 'ECD App for South Africa | Re-EL ECD',
    description: 'Re-EL ECD is an installable ECD app for South African centres on Android, iPhone and desktop. Learners, attendance, SafeGate, curriculum, rhymes and fees in one workspace.',
    h1: 'The ECD app built for South African centres',
    eyebrow: 'ECD app South Africa',
    lede: 'One installable app for the whole centre day. Install Re-EL ECD on Android, iPhone or desktop and open it like any other app, with saved packs that keep working data-free.',
    paragraphs: ['Centres asked for one app instead of a pile of spreadsheets, chat threads and paper registers. Re-EL ECD brings attendance, SafeGate collection, teaching, family updates and fees together in one workspace that installs on the devices staff already carry.', 'It is a web app that installs to your home screen and works offline with saved data. There is no separate app store download to manage, and updates arrive with the next visit.'],
    benefits: ['Installs on Android, iPhone and desktop from the browser', 'Learners, attendance, SafeGate, curriculum and fees in one place', 'Works data-free with downloaded packs and queued changes that sync later', 'Parent portal for reports, messages and pickup codes', '30 day free trial, ZAR plans, PayFast ready'],
    workflow: ['Open ecd.re-el.co.za in your browser', 'Tap Install app, or use Add to Home Screen on iPhone', 'Sign in and download your offline packs', 'Run the day, even with no data'],
    faq: [
      { q: 'Is Re-EL ECD an app or a website?', a: 'Both. It is a web app that installs to your home screen on Android, iPhone and desktop and then behaves like an app, including offline saved data.' },
      { q: 'Does the ECD app work without data?', a: 'Yes, once signed in and synced online. Saved packs and automatically cached screens keep working data-free, and safe changes queue and sync when you reconnect.' },
      { q: 'Which devices does it support?', a: 'Android Chrome, iPhone and iPad Safari, and desktop Chrome or Edge. Installation steps are shown in the app for each platform.' }
    ],
    image: asset('dashboard-screen.png')
  },
  'ecd-management-app': {
    path: '/ecd-management-app/',
    title: 'ECD Management App With Everything | Re-EL ECD',
    description: 'An ECD management app with everything in one place: learners, staff, attendance, SafeGate collection, curriculum, parents, finance and a public website.',
    h1: 'An ECD management app with everything in one place',
    eyebrow: 'ECD management app',
    lede: 'Stop stitching together spreadsheets, chat groups and paper files. Re-EL ECD is the management app that covers the whole centre day.',
    paragraphs: ['Owners often start by searching for software for one problem, usually the register or fees. The real need is broader: records, people, safety, learning and money all touch each other during a normal day.', 'Re-EL ECD puts those workflows in one workspace with role-based access, audited corrections and tenant isolation, so each role sees what it should and nothing more.'],
    benefits: ['Learner, guardian and staff records in one place', 'Attendance register and SafeGate collection', 'Curriculum, assessments, rhymes and books', 'Parent communication, forms and consent records', 'Invoices, payments and reporting in ZAR', 'A public website for the centre included'],
    workflow: ['Start the 30 day trial and add your centre', 'Add classrooms, learners, staff and guardians', 'Set up SafeGate collectors and your centre QR', 'Download offline packs for data-free days', 'Run registers, lessons, reports and fees from one app'],
    faq: [
      { q: 'What does everything include?', a: 'Learner and staff records, attendance, SafeGate collection verification, curriculum and assessments, nursery rhymes and books, parent messages and forms, finance with PayFast, reports and exports, backups and a public centre website.' },
      { q: 'Do I need separate apps for parents and teachers?', a: 'No. Staff and parent roles live in the same workspace with different permissions, so families only ever see their own children.' },
      { q: 'Can it replace our spreadsheets?', a: 'For registers, learner records, fee tracking and reports, yes. Keep your official registration documents and statutory records as your own centre policy requires.' }
    ],
    image: asset('dashboard-screen.png')
  },
  'child-management-app': {
    path: '/child-management-app/',
    title: 'Child Management App for ECD Centres | Re-EL ECD',
    description: 'A child management app for ECD centres: learner profiles, attendance, medical visibility controls, guardians, authorised collectors and development records.',
    h1: 'A child management app for everyday centre care',
    eyebrow: 'Child management app',
    lede: 'Every child, carefully organised. Profiles, attendance, health notes, guardians and collectors stay accurate, permissioned and auditable.',
    paragraphs: ['A child record is more than a name. Teachers need allergies and routines, the office needs contacts and enrolments, and parents need progress they can trust. Re-EL ECD keeps each view behind the right role.', 'Medical information visibility is restricted by role. Corrections keep before and after values with a reason and approval, so records improve without rewriting history.'],
    benefits: ['Learner profiles with classrooms and enrolment history', 'Restricted medical and allergy visibility', 'Guardian links and authorised collector lists', 'Attendance and gate collection history', 'Observations and development records', 'Audited corrections with reasons'],
    workflow: ['Create or enrol a learner', 'Link guardians and approved collectors', 'Record attendance and the daily routine', 'Capture observations and evidence', 'Correct details with a reasoned, approved correction'],
    faq: [
      { q: 'Who can see a child’s medical notes?', a: 'Only staff whose role and centre settings allow it. Medical visibility is restricted by default and enforced on the server.' },
      { q: 'Can parents see other children?', a: 'No. Parent access is scoped to their own linked children only.' },
      { q: 'What happens when a record is wrong?', a: 'A correction is requested with a reason, approved by someone with permission, and stored with before and after values. Nothing is silently overwritten.' }
    ],
    image: asset('learners-screen.png')
  },
  'teaching-app': {
    path: '/teaching-app/',
    title: 'Teaching App for ECD Educators | Re-EL ECD',
    description: 'A teaching app for ECD educators: lesson plans, whiteboards, live activities, nursery rhymes, books, observations and assessments in one workspace.',
    h1: 'A teaching app for ECD educators',
    eyebrow: 'Teaching app',
    lede: 'Plan it, teach it, capture it. Lesson guides, whiteboards, rhymes and evidence live together so teaching time stays teaching time.',
    paragraphs: ['Educators move from the plan to the activity to the observation in the same workspace. Guides open instantly, whiteboards support live activities, and the saved guide stays available offline for the classroom.', 'Rhymes, stories and books are part of the teaching flow, and observations link evidence to outcomes families can actually follow.'],
    benefits: ['Lesson plans, frameworks and learning objectives', 'Interactive whiteboards and live activities', 'Nursery rhymes with lyrics and audio where recordings are attached', 'Book Dash library with attribution', 'Observations and assessments tied to outcomes', 'Guides available offline in the classroom'],
    workflow: ['Pick a framework, outcome or module', 'Open the lesson guide and whiteboard', 'Teach with rhymes, books and activities', 'Capture observations as you go', 'Share reports and moments with families'],
    faq: [
      { q: 'Is this only for ECD or also schools?', a: 'It is built for early childhood development and preschool teaching. The curriculum tools include an NCF aligned pack centres can switch on.' },
      { q: 'Can teachers work offline in class?', a: 'Yes. Downloaded guides, rhymes and books work data-free, and observations can be drafted offline and synced later.' },
      { q: 'Does it claim DBE approval?', a: 'No. The NCF is a national framework, not an approval mark, and Re-EL ECD does not claim endorsement.' }
    ],
    image: asset('curriculum-screen.png')
  },
  'nursery-rhymes-app': {
    path: '/nursery-rhymes-app/',
    title: 'Nursery Rhymes App | 33 Rhymes With Lyrics and Audio | Re-EL ECD',
    description: 'A nursery rhymes app with 33 traditional rhymes, full lyrics, a lyrics reader and audio where recordings are attached. Part of the Re-EL ECD teaching workspace.',
    h1: 'A nursery rhymes app with lyrics, audio and a reader',
    eyebrow: 'Nursery rhymes app',
    lede: 'Thirty-three traditional rhymes for singing, clapping and calm moments, with a large-print lyrics reader for class time.',
    paragraphs: ['Open a rhyme and the lyrics are ready to project, print or sing along to. Where a recording is attached, the player streams it in one shared transport bar that stays pinned while it plays.', 'Rhymes sit inside the teaching workspace alongside lesson guides, whiteboards and books, so a song is never more than a tap away from the lesson it supports. Downloaded rhymes and audio keep working data-free in the classroom.'],
    benefits: ['33 complete traditional rhymes with lyrics', 'Large, calm lyrics reader that highlights the sung line', 'Audio player with queue, loop and continue controls where recordings are attached', 'Print songbooks for classrooms', 'Works data-free once downloaded'],
    workflow: ['Choose a rhyme by topic, mood or length', 'Open the lyrics reader or press play', 'Sing along with the highlighted line', 'Queue the next song for circle time', 'Print a songbook for the classroom wall'],
    faq: [
      { q: 'Are all 33 rhymes available?', a: 'Yes. The library ships 33 complete rhymes with lyrics. Audio plays where a recording is attached to that rhyme.' },
      { q: 'Can I use the rhymes offline?', a: 'Yes. Download the rhyme pack and the recordings you use, and they keep working without data.' },
      { q: 'Can centres add their own recordings?', a: 'Platform admins can publish shared recordings for every centre. Centres can also request recordings for their own library.' }
    ],
    image: asset('curriculum-screen.png')
  }
};

function featureBody(key, feature) {
  const shortLabel = feature.eyebrow.split('|')[0].trim().toLowerCase();
  const related = Object.keys(FEATURES).filter((item) => item !== key).slice(0, 4)
    .map((slug) => '<a href="' + (FEATURES[slug].path || '/features/' + slug + '/') + '">' + esc(FEATURES[slug].h1) + '</a>').join('');
  return '<section class="mk-page-hero"><div class="mk-container">' +
    '<nav class="mk-crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>Features</span><span>' + esc(feature.eyebrow) + '</span></nav>' +
    '<span class="mk-eyebrow">' + esc(feature.eyebrow) + '</span><h1>' + esc(feature.h1) + '</h1>' +
    '<p class="mk-lede">' + esc(feature.lede) + '</p>' + actionButtons('see ' + shortLabel) +
    '</div></section>' +
    '<section class="mk-section mk-bg-wave"><div class="mk-container mk-split">' +
    '<div>' + feature.paragraphs.map((p) => '<p>' + esc(p) + '</p>').join('') +
    '<h2>What you can do</h2>' + checkList(feature.benefits) + '</div>' +
    '<div class="mk-visual">' + (feature.image ? '<img src="' + feature.image + '" alt="' + esc(feature.eyebrow) + ' product preview" loading="lazy">' :
      '<div class="mk-browser mk-browser-large"><span></span><span></span><span></span><strong>' + esc(feature.eyebrow) + '</strong></div>') +
    '<p>Product preview from the Re-EL ECD workspace.</p></div></div></section>' +
    '<section class="mk-section mk-alt mk-bg-layered"><div class="mk-container">' + sectionHead('How it works', 'A practical flow', 'Each step is part of the centre workflow, not a separate app.') +
    '<ol class="mk-steps">' + feature.workflow.map((step) => '<li>' + esc(step) + '</li>').join('') + '</ol></div></section>' +
    '<section class="mk-section mk-bg-blob-scatter"><div class="mk-container">' + sectionHead('Questions', 'Common questions about ' + shortLabel, '') + faqBlock(feature.faq) +
    '<div class="mk-related"><h2>Explore more</h2>' + related + '</div></div></section>' +
    '<section class="mk-final"><div class="mk-container"><h2>See it in your centre</h2><p>Try Re-EL ECD free for 30 days or ask us for a short demonstration.</p>' + actionButtons('try ' + shortLabel) + '</div></section>';
}

function writeHtml(rel, content) {
  const file = path.join(WEB, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const PRICING_FAQ = [
  { q: 'Is the trial really free?', a: 'The 30-day trial does not issue a payable invoice during the trial period. You can explore the workspace before paying.' },
  { q: 'What happens after the trial?', a: 'The centre moves onto its active plan and an invoice is issued. No automatic recurring card charge is added unless it is explicitly chosen.' },
  { q: 'Are prices inclusive of PayFast fees?', a: 'Signup and upgrade pages show the exact PayFast total before payment, including the estimated processing fee. The monthly table here shows the base plan price.' },
  { q: 'Can I change plans later?', a: 'Yes. Upgrades are available in Billing. Plan limits include a seven-day grace period for existing data, with hard blocks only for new learners, staff and uploads.' },
  { q: 'What is the R700 setup package?', a: 'It is an optional once-off launch package with training, platform setup, website setup and templates. It is separate from ongoing subscription fees.' }
];

function pricingBody() {
  return '<section class="mk-page-hero"><div class="mk-container"><span class="mk-eyebrow">Pricing</span>' +
    '<h1>Simple ZAR plans with a real 30-day trial</h1>' +
    '<p class="mk-lede">Start free, explore the workspace, then choose the plan that fits your centre. No invoice is issued during the trial.</p>' +
    actionButtons('start a free Re-EL ECD trial') + '</div></section>' +
    '<section class="mk-section mk-bg-wave"><div class="mk-container"><div class="mk-price-grid">' +
    priceCard('Seedling', 'R200', '50 learners, 5 staff', 'For smaller centres starting with attendance, learning notes and the parent portal.') +
    priceCard('Sprouting', 'R350', '90 learners, 10 staff', 'For growing centres that need more room for learners and staff.') +
    priceCard('Sapling', 'R499', '120 learners, 15 staff', 'For established centres with more capacity and finance workflows.') +
    priceCard('Evergreen', 'R1499', '300 learners, 40 staff', 'For larger and multi-branch operations that need more headroom.') +
    '</div><p class="mk-note">Prices shown are current public plan prices at implementation time. The live signup page is the source of truth for price, inclusions and the exact PayFast total. Plans may be changed by the platform.</p></div></section>' +
    '<section class="mk-section mk-alt mk-bg-layered"><div class="mk-container">' + sectionHead('Launch support', 'Optional R700 setup package', 'A practical start for centres that want help getting configured.') +
    checkList(['Three days of staff training', 'Platform setup', 'Public website setup', 'Curriculum, module and activity templates', 'Launch marketing guidance']) +
    '<p class="mk-note">The setup package is optional and separate from the monthly subscription.</p></div></section>' +
    '<section class="mk-section mk-bg-blob-scatter"><div class="mk-container">' + sectionHead('Questions', 'Pricing questions', '') + faqBlock(PRICING_FAQ) + '</div></section>';
}

function aboutBody() {
  return '<section class="mk-page-hero"><div class="mk-container"><span class="mk-eyebrow">About Re-EL ECD</span>' +
    '<h1>Early childhood, elevated.</h1><p class="mk-lede">Re-EL ECD builds practical software for South African early childhood development centres. We focus on the daily work of centres, families and educators.</p>' +
    actionButtons('speak to us about Re-EL ECD') + '</div></section>' +
    '<section class="mk-section mk-bg-wave"><div class="mk-container mk-split"><div>' + sectionHead('Our focus', 'Built for centre reality', '') +
    '<p>A centre day moves quickly. Children arrive, collectors come and go, teachers plan and adapt, and families need clear updates. Re-EL ECD brings those workflows into one workspace so the team can spend less time on admin.</p>' +
    '<p>We market outcomes, not paperwork. Safety, management and development guide everything we build.</p>' +
    '<h2>What we will not claim</h2>' + checkList(['We do not register or certify ECD centres', 'We do not replace supervision or centre policies', 'We do not verify identity documents at the gate', 'We do not claim attorney approval for draft legal documents', 'We do not publish invented testimonials or ratings']) +
    '</div><div class="mk-visual"><img src="' + asset('dashboard-screen.png') + '" alt="Re-EL ECD Today dashboard" loading="lazy"><p>The Today workspace, from the live demo centre.</p></div></div></section>' +
    '<section class="mk-final"><div class="mk-container"><h2>Work with us</h2><p>Try the platform or ask for a demonstration.</p>' + actionButtons('arrange a demonstration') + '</div></section>';
}

function contactBody() {
  return '<section class="mk-page-hero"><div class="mk-container"><span class="mk-eyebrow">Contact</span>' +
    '<h1>Let’s talk about your centre</h1><p class="mk-lede">Ask a question, book a free demonstration or start a 30-day trial. For support, use the in-app support case in your workspace.</p></div></section>' +
    '<section class="mk-section mk-bg-layered"><div class="mk-container mk-grid-3">' +
    '<article class="mk-card"><h2>Book a demonstration</h2><p>Email us with your centre name and a time that suits you.</p><a class="mk-text-link" href="' + mailto('Book a free Re-EL ECD demonstration') + '">Email support →</a></article>' +
    '<article class="mk-card"><h2>WhatsApp enquiry</h2><p>If a WhatsApp number is configured, this button opens a prefilled message. Otherwise it opens an email.</p><a class="mk-text-link" data-whatsapp-message="Hi Re-EL ECD, I would like a short demonstration for my centre." href="' + mailto('WhatsApp enquiry about Re-EL ECD') + '">Send a WhatsApp enquiry →</a></article>' +
    '<article class="mk-card"><h2>Start immediately</h2><p>Create your centre account and explore Re-EL ECD free for 30 days.</p><a class="mk-text-link" href="/app/#/signup">Start the trial →</a></article>' +
    '</div></section>' +
    '<section class="mk-section mk-alt mk-bg-blob-scatter"><div class="mk-container">' + sectionHead('Important', 'Security and anti-scam', 'Re-EL ECD staff will never ask for your password, authenticator code, collection PIN or payment by phone, WhatsApp, SMS or email. Verify support through your own workspace.') +
    '<p><a href="/app/#/legal/security">Read the full Security and Anti-Scam page →</a></p></div></section>';
}

const ARTICLES = [
  {
    slug: 'manage-an-ecd-centre-in-south-africa',
    title: 'How to Manage an ECD Centre in South Africa',
    description: 'A practical checklist for South African ECD centre operations, from registers and staff routines to records and parent communication.',
    intro: 'Running an ECD centre is a daily balancing act. A useful management routine does not need to be complicated, but it does need to be consistent.',
    sections: [
      { h: 'Start with a dependable daily register', p: ['Know who is expected, who is present and who has been collected. A single register is easier to check than notes spread across paper and phones.', 'Keep a clear process for late arrivals, absences and handovers.'], bullets: ['Mark attendance once each day', 'Record who brought and collected each child', 'Review exceptions before the day ends'] },
      { h: 'Keep people records current', p: ['Learner details, medical information, guardian contacts and authorised collectors should be reviewed regularly. Old information becomes a safety problem during a busy handover.'], bullets: ['Review collector permissions when family circumstances change', 'Restrict medical information to staff who need it', 'Correct inaccuracies with a reason and audit trail'] },
      { h: 'Make communication predictable', p: ['Families do not need constant noise. They need relevant, timely and accurate updates about their own child and the centre.'], bullets: ['Share daily reports when useful', 'Send announcements through one channel', 'Keep consent records for photos and media'] }
    ],
    cta: 'See how Re-EL ECD brings the register, records and family communication together.'
  },
  {
    slug: 'improve-child-safety-during-collection',
    title: 'How to Improve Child Safety During Collection at Daycare',
    description: 'Practical collection safeguards for ECD centres, including authorised collectors, clear records and staff-controlled release.',
    intro: 'Collection time is one of the busiest and highest-risk parts of the day. A good process reduces confusion and makes records easier to check.',
    sections: [
      { h: 'Know who is authorised', p: ['Keep an up-to-date list of guardians and approved collectors. A name and code should match a real, centre-approved record before a child is shown as available for collection.'], bullets: ['Add collectors with centre approval', 'Remove access when circumstances change', 'Never rely on a verbal claim alone'] },
      { h: 'Record the handover process', p: ['A record should capture what the centre actually did, when it happened and who handled the release. It should not be treated as proof of identity or supervision.'], bullets: ['Record the scan and pending release', 'Have staff release the child', 'Keep collection history available for review'] },
      { h: 'Keep people in the loop', p: ['Staff need to see pending releases. Families need a clear notification. Both help reduce uncertainty at the gate.'], bullets: ['Monitor gate activity', 'Notify families on release', 'Use holds when a child must not be released'] }
    ],
    cta: 'See how SafeGate supports authorised collection workflows without replacing supervision.'
  },
  {
    slug: 'digital-attendance-records',
    title: 'Why Every ECD Centre Needs Digital Attendance Records',
    description: 'How digital attendance records help ECD centres reduce guesswork, support follow-up and keep evidence together.',
    intro: 'Paper registers work until they get wet, go missing or disagree with a parent’s recollection. Digital attendance records make the day easier to check.',
    sections: [
      { h: 'Faster daily registers', p: ['A class register should be quick enough to complete during the real routine. If it takes too long, staff will avoid it or rush it.'], bullets: ['Mark the class in one place', 'Highlight unmarked learners', 'Keep attendance beside learner records'] },
      { h: 'Better follow-up', p: ['Attendance patterns help centres notice repeated absences or late arrivals and start a supportive conversation with families.'], bullets: ['Review patterns by week', 'Follow up consistently', 'Keep notes factual and respectful'] },
      { h: 'Evidence that stays connected', p: ['Attendance is more useful when linked to reports, learning evidence and gate records rather than stored separately.'], bullets: ['Connect register data to the daily overview', 'Review gate arrivals with attendance', 'Export records when needed'] }
    ],
    cta: 'Explore the Re-EL ECD attendance register.'
  },
  {
    slug: 'manage-preschool-learner-records',
    title: 'How to Manage Preschool Learner Records',
    description: 'A centre-friendly approach to learner profiles, medical notes, documents, consent and audited corrections.',
    intro: 'Learner records are not just admin. They help teachers respond to real needs and help centres keep information accurate.',
    sections: [
      { h: 'Keep the essentials clear', p: ['Learner details, guardian contacts, classroom placement and medical notes should be easy to find and protected by role.'], bullets: ['Use consistent names and contact details', 'Link the right guardians', 'Restrict sensitive medical notes'] },
      { h: 'Record consent properly', p: ['Photo, medication and collection permissions should be recorded and revisited. Withdrawal must stop future sharing and retract published media where the platform supports it.'], bullets: ['Record what was consented to and when', 'Withdraw consent when asked', 'Check published content'] },
      { h: 'Correct without erasing history', p: ['Mistakes happen. A good correction keeps the before and after values, the reason and who approved it.'], bullets: ['Never silently rewrite records', 'Require a reason for sensitive corrections', 'Keep an audit trail'] }
    ],
    cta: 'See how Re-EL ECD handles learner records and corrections.'
  },
  {
    slug: 'create-daily-report-for-ecd-parents',
    title: 'How to Create a Daily Report for ECD Parents',
    description: 'What to include in a useful ECD daily report, and how to keep it short, factual and respectful of family time.',
    intro: 'A daily report should help a family join the conversation about their child. It does not need to be a long document.',
    sections: [
      { h: 'Keep it short and useful', p: ['Families want to know a few meaningful things: how the day went, what the child engaged with, and anything the centre needs them to know.'], bullets: ['Mention one or two learning moments', 'Note routines only where relevant', 'Use plain, respectful language'] },
      { h: 'Add real evidence', p: ['A photo, observation or work sample can say more than a paragraph. Only share it when consent and centre policy allow.'], bullets: ['Link evidence to the child', 'Check consent before sharing', 'Avoid other children in shared images'] },
      { h: 'Make delivery predictable', p: ['Send reports through the channel the centre uses consistently. Families should know where to find them.'], bullets: ['Use one family-facing place', 'Notify when a report is ready', 'Avoid duplicating messages'] }
    ],
    cta: 'See how Re-EL ECD shares daily reports and moments with families.'
  },
  {
    slug: 'understanding-ecd-centre-administration',
    title: 'Understanding ECD Centre Administration in South Africa',
    description: 'A practical overview of ECD administration tasks and how digital workflows support, but do not replace, centre responsibility.',
    intro: 'ECD administration covers people, records, safety, learning and finance. It is broader than registration paperwork.',
    sections: [
      { h: 'The daily operational layer', p: ['Registers, gate handovers, classroom plans, staff availability and family messages are the work that happens every day.'], bullets: ['Keep the register current', 'Record handovers', 'Plan learning around real routines'] },
      { h: 'The records layer', p: ['Learner, staff, guardian and financial records need consistent care. Corrections should explain why a value changed.'], bullets: ['Use role-based access', 'Review sensitive records', 'Keep an audit trail'] },
      { h: 'The compliance boundary', p: ['Software can help a centre keep records, but it does not register, inspect or certify a centre. Government ECD registration and compliance remain separate processes.'], bullets: ['Do not claim platform certification', 'Keep original registration documents', 'Seek qualified advice where needed'] }
    ],
    cta: 'See how Re-EL ECD supports centre administration without replacing centre responsibility.'
  },
  {
    slug: 'manage-ecd-staff-attendance',
    title: 'How to Manage ECD Staff Attendance',
    description: 'A practical approach to staff shifts, clock events, leave and attendance reminders in busy ECD centres.',
    intro: 'Staff attendance affects ratios, classroom plans and the daily experience of children. It deserves a clear routine.',
    sections: [
      { h: 'Publish shifts early', p: ['A shared shift view helps staff know where they are needed. Last-minute changes should be visible to the people affected.'], bullets: ['Keep shifts in one calendar', 'Record changes with a reason', 'Review the week ahead'] },
      { h: 'Record attendance simply', p: ['Clock-in, break and clock-out routines should fit the real day. Reminders help, but staff still need to record accurately.'], bullets: ['Use clear start and end times', 'Review missed events', 'Correct entries with a reason'] },
      { h: 'Connect leave to planning', p: ['Leave requests should be visible before they disrupt a classroom. Planning around known absences is easier than reacting late.'], bullets: ['Request leave in advance', 'Approve with a clear record', 'Check classroom coverage'] }
    ],
    cta: 'Explore Re-EL ECD staff management and attendance tools.'
  },
  {
    slug: 'track-child-development-ecd',
    title: 'How to Track Children’s Development in an ECD Centre',
    description: 'Use observations, learning evidence and regular reviews to support child development conversations without reducing play to paperwork.',
    intro: 'Development tracking works best when it grows out of real learning moments, not separate paperwork done after the fact.',
    sections: [
      { h: 'Observe during real activity', p: ['Short, dated observations are more useful than vague end-of-term summaries. Capture what the child did, said or attempted.'], bullets: ['Be factual and specific', 'Link to a learning outcome', 'Avoid labels or fixed judgments'] },
      { h: 'Collect meaningful evidence', p: ['Work samples, photos and notes help teachers and families see progress. Use consent rules for media.'], bullets: ['Attach evidence to the observation', 'Check consent', 'Keep records tied to the child'] },
      { h: 'Review and discuss', p: ['Progress notes should support a conversation with families and planning for the next learning step.'], bullets: ['Review by term or period', 'Identify the next support step', 'Share suitable updates with families'] }
    ],
    cta: 'See how Re-EL ECD records observations and assessments.'
  },
  {
    slug: 'digitise-your-ecd-centre',
    title: 'How to Digitise Your ECD Centre',
    description: 'A staged approach to moving ECD records, registers and communication online without overwhelming staff.',
    intro: 'Digitisation does not need to happen in one weekend. A staged approach protects the routine while improving the records.',
    sections: [
      { h: 'Start with the daily register', p: ['Attendance is a good first step because it is used every day and immediately reduces duplicated notes.'], bullets: ['Add learners and classes', 'Mark attendance consistently', 'Review exceptions daily'] },
      { h: 'Move safety and family workflows next', p: ['Collection verification and parent communication benefit from the same learner and guardian records.'], bullets: ['Add authorised collectors', 'Print the centre QR', 'Link guardians to children'] },
      { h: 'Then connect learning and finance', p: ['Once the routine is stable, add curriculum evidence, reports and fee workflows.'], bullets: ['Plan lessons and capture evidence', 'Issue invoices and record payments', 'Review reports monthly'] }
    ],
    cta: 'Start a 30-day Re-EL ECD trial and work through the stages at your centre’s pace.'
  },
  {
    slug: 'professional-website-for-ecd-centre',
    title: 'How to Create a Professional Website for Your ECD Centre',
    description: 'What South African ECD centres should put on a public website, and what claims they should avoid.',
    intro: 'A centre website should help a family decide whether to visit. It does not need to be complicated, but it should be clear and current.',
    sections: [
      { h: 'Answer the family’s first questions', p: ['Where are you, what ages do you care for, how do visits work and how can a family contact you?'], bullets: ['Clear location and contact details', 'Programmes and age groups', 'Visit and enquiry call to action'] },
      { h: 'Show the centre honestly', p: ['Photos, programmes and values help families understand the environment. Only show images with proper permissions.'], bullets: ['Use current photos', 'Check photo consent', 'Keep pages updated'] },
      { h: 'Be careful with claims', p: ['Registration badges and inspection claims must be accurate and verifiable. Software cannot certify registration on your behalf.'], bullets: ['Only claim registration you can prove', 'Do not imply platform endorsement', 'Keep legal pages and contact details current'] }
    ],
    cta: 'See how the Re-EL ECD website builder helps centres publish a clear public site.'
  }
];

function resourcesBody() {
  return '<section class="mk-page-hero"><div class="mk-container"><span class="mk-eyebrow">Resources</span>' +
    '<h1>The ECD knowledge centre</h1><p class="mk-lede">Practical guides for centre owners, principals and educators. Each article connects a real operational problem to a useful workflow.</p></div></section>' +
    '<section class="mk-section mk-bg-layered"><div class="mk-container"><div class="mk-card-grid">' +
    ARTICLES.map((article) => '<article class="mk-card"><a class="mk-card-link" href="/resources/' + article.slug + '/"><span class="mk-eyebrow">Guide</span><h3>' + esc(article.title) + '</h3><p>' + esc(article.description) + '</p><span class="mk-text-link">Read the guide →</span></a></article>').join('') +
    '</div></div></section>';
}

function articleBody(article) {
  return '<section class="mk-page-hero"><div class="mk-container"><nav class="mk-crumbs" aria-label="Breadcrumb"><a href="/">Home</a><a href="/resources/">Resources</a><span>Guide</span></nav>' +
    '<span class="mk-eyebrow">ECD guide</span><h1>' + esc(article.title) + '</h1><p class="mk-lede">' + esc(article.intro) + '</p></div></section>' +
    '<section class="mk-section mk-bg-wave"><div class="mk-article">' + article.sections.map((section) =>
      '<h2>' + esc(section.h) + '</h2>' + section.p.map((p) => '<p>' + esc(p) + '</p>').join('') +
      (section.bullets ? checkList(section.bullets) : '')).join('') +
    '<div class="mk-callout"><h2>Next step</h2><p>' + esc(article.cta) + '</p>' + actionButtons('try Re-EL ECD after reading this guide') + '</div></div></section>' +
    '<section class="mk-section mk-alt mk-bg-blob-scatter"><div class="mk-container"><a class="mk-text-link" href="/resources/">← Back to all resources</a></div></section>';
}

function sitemap(urls) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((url) => '  <url><loc>' + esc(SITE + url) + '</loc><lastmod>' + LAST_MODIFIED + '</lastmod></url>').join('\n') + '\n' +
    '</urlset>\n';
}

function robots() {
  return 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /healthz\nDisallow: /app/\n\n' +
    'Sitemap: ' + SITE + '/sitemap.xml\n';
}

const homePage = {
  title: 'ECD Management Software South Africa | Re-EL ECD',
  description: 'Re-EL ECD is the ECD management app for South African centres: learners, attendance, SafeGate collection, curriculum, nursery rhymes, parents and fees in one place. Free 30-day trial.',
  keywords: 'ECD app, ECD app South Africa, ECD management app, ECD management software South Africa, daycare management software, preschool management software, child management app, teaching app, nursery rhymes app, child collection verification system',
  canonical: SITE + '/',
  faq: HOME_FAQ
};

const urls = ['/'];
writeHtml('index.html', shell(homePage, homeBody()));

for (const [slug, feature] of Object.entries(FEATURES)) {
  const pagePath = feature.path || '/features/' + slug + '/';
  const canonical = SITE + pagePath;
  writeHtml(pagePath.slice(1) + 'index.html', shell({
    title: feature.title,
    description: feature.description,
    keywords: feature.eyebrow + ', ECD software South Africa, ' + feature.h1,
    canonical,
    faq: feature.faq
  }, featureBody(slug, feature)));
  urls.push(pagePath);
}

writeHtml('pricing/index.html', shell({
  title: 'ECD Software Pricing South Africa | Re-EL ECD',
  description: 'Simple ZAR plans for South African ECD centres with a real 30-day trial. Seedling R200, Sprouting R350, Sapling R499 and Evergreen R1499.',
  canonical: SITE + '/pricing/',
  faq: PRICING_FAQ
}, pricingBody()));
urls.push('/pricing/');

writeHtml('about/index.html', shell({
  title: 'About Re-EL ECD | Early Childhood, Elevated',
  description: 'Learn why Re-EL ECD builds practical management software for South African early childhood development centres.',
  canonical: SITE + '/about/'
}, aboutBody()));
urls.push('/about/');

writeHtml('contact/index.html', shell({
  title: 'Contact Re-EL ECD | Book a Free Demonstration',
  description: 'Ask a question, book a free Re-EL ECD demonstration or send a WhatsApp enquiry about ECD management software.',
  canonical: SITE + '/contact/'
}, contactBody()));
urls.push('/contact/');

writeHtml('resources/index.html', shell({
  title: 'ECD Resources and Guides | Re-EL ECD',
  description: 'Practical guides for managing South African ECD centres, child collection safety, attendance, learner records, curriculum and websites.',
  canonical: SITE + '/resources/'
}, resourcesBody()));
urls.push('/resources/');

for (const article of ARTICLES) {
  const canonical = SITE + '/resources/' + article.slug + '/';
  writeHtml('resources/' + article.slug + '/index.html', shell({
    title: article.title + ' | Re-EL ECD',
    description: article.description,
    canonical
  }, articleBody(article)));
  urls.push('/resources/' + article.slug + '/');
}

for (const legacy of ['#/legal/privacy', '#/legal/terms', '#/legal/cookies', '#/legal/security', '#/legal/safeguarding-disclaimer', '#/legal/data-processing-agreement', '#/legal/breach-response', '#/legal/subprocessors']) {
  urls.push('/' + legacy);
}

const shellSource = fs.readFileSync(path.join(WEB, 'app-shell.html'), 'utf8')
  .split('v=' + OLD_VERSION).join('v=' + VERSION)
  .split('reel-shell-v211').join('reel-shell-v212')
  .replace(/src="(src\/|vendor\/|assets\/|config\.js)/g, 'src="/$1')
  .replace(/href="(assets\/|config\.js|manifest\.webmanifest)/g, 'href="/$1');
writeHtml('app.html', shellSource);
writeHtml('app/index.html', shellSource);

fs.writeFileSync(path.join(WEB, 'sitemap.xml'), sitemap(urls));
fs.writeFileSync(path.join(WEB, 'robots.txt'), robots());

console.log(JSON.stringify({
  level: 'info',
  message: 'Marketing pages generated',
  pages: urls.length,
  version: VERSION
}));

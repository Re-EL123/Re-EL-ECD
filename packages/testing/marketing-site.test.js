'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

const FEATURE_PAGES = [
  'safegate', 'learner-management', 'attendance', 'curriculum', 'assessments',
  'parent-communication', 'financial-management', 'staff-management',
  'website-builder', 'reporting'
];

const ARTICLE_PAGES = [
  'manage-an-ecd-centre-in-south-africa', 'improve-child-safety-during-collection',
  'digital-attendance-records', 'manage-preschool-learner-records',
  'create-daily-report-for-ecd-parents', 'understanding-ecd-centre-administration',
  'manage-ecd-staff-attendance', 'track-child-development-ecd',
  'digitise-your-ecd-centre', 'professional-website-for-ecd-centre'
];

test('public marketing pages are generated as static, crawlable HTML', () => {
  const home = read('apps/web/index.html');
  assert.match(home, /<h1>ECD Management Software Built for South African ECD Centres<\/h1>/);
  assert.match(home, /Early Childhood, Elevated\./);
  assert.match(home, /SafeGate \| Child collection verification/);
  assert.match(home, /Every pickup verified\. Every child accounted for\./);
  assert.match(home, /<section class="[^"]*" id="faq">/);
  assert.match(home, /<details/);
  assert.ok(!home.includes('id="public-root"'));

  for (const slug of FEATURE_PAGES) {
    const file = 'apps/web/features/' + slug + '/index.html';
    assert.ok(exists(file), file);
    const html = read(file);
    assert.match(html, /<title>.+<\/title>/);
    assert.match(html, /<meta name="description" content=".+">/);
    assert.match(html, /<h1>.+<\/h1>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/ecd\.re-el\.co\.za\/features\//);
  }
  for (const page of ['pricing', 'about', 'contact', 'resources']) {
    assert.ok(exists('apps/web/' + page + '/index.html'), page);
  }
  for (const slug of ARTICLE_PAGES) {
    assert.ok(exists('apps/web/resources/' + slug + '/index.html'), slug);
  }
});

test('SafeGate page markets only implemented collection controls', () => {
  const html = read('apps/web/features/safegate/index.html');
  assert.match(html, /QR-based collection verification/);
  assert.match(html, /Authorised collector management/);
  assert.match(html, /Digital pickup records and collection history/);
  assert.match(html, /Gate activity monitoring for staff/);
  assert.match(html, /Only children linked to the authenticated collector are shown/);
  assert.match(html, /stays pending until a staff member releases the child/);
  assert.match(html, /Holds block both the scan and the release/);
  assert.match(html, /does not scan or verify identity documents/);
  assert.match(html, /does not replace supervision/);
  assert.match(html, /not proof that the correct child was handed to the correct adult/i);
});

test('homepage and feature pages use honest conversion paths', () => {
  const home = read('apps/web/index.html');
  const contact = read('apps/web/contact/index.html');
  assert.match(home, /href="\/app\/#\/signup"/);
  assert.match(home, /Book a free demonstration/);
  assert.match(home, /data-whatsapp-message=/);
  assert.match(home, /mailto:support@re-el\.co\.za/);
  assert.match(home, /We do not publish invented testimonials, logos or ratings/);
  assert.match(contact, /If a WhatsApp number is configured/);
  assert.ok(!home.includes('AggregateRating'));
  assert.ok(!home.includes('5 stars'));
});

test('pricing follows current public plan prices and does not invent terms', () => {
  const pricing = read('apps/web/pricing/index.html');
  for (const price of ['R200', 'R350', 'R499', 'R1499']) assert.ok(pricing.includes(price), price);
  assert.match(pricing, /30-day trial/);
  assert.match(pricing, /No automatic recurring card charge/);
  assert.match(pricing, /exact PayFast total/);
  assert.match(pricing, /Optional R700/);
  assert.match(pricing, /Plans may be changed by the platform/);
});

test('SEO sitemap and deployment routes expose every static marketing page', () => {
  const sitemap = read('apps/web/sitemap.xml');
  const vercel = JSON.parse(read('vercel.json'));
  for (const slug of FEATURE_PAGES) {
    assert.ok(sitemap.includes('/features/' + slug + '/'), slug);
    assert.ok(vercel.routes.some((r) => r.src === '/features/' + slug + '/'), slug);
  }
  for (const slug of ARTICLE_PAGES) {
    assert.ok(sitemap.includes('/resources/' + slug + '/'), slug);
    assert.ok(vercel.routes.some((r) => r.src === '/resources/' + slug + '/'), slug);
  }
  for (const page of ['/pricing/', '/about/', '/contact/', '/resources/']) {
    assert.ok(sitemap.includes(page), page);
    assert.ok(vercel.routes.some((r) => r.src === page), page);
  }
  assert.ok(vercel.routes.some((r) => r.src === '/app'));
  const apiIndex = vercel.routes.findIndex((r) => r.src === '/api/(.*)');
  const catchAll = vercel.routes.findIndex((r) => r.src === '/(.*)');
  assert.ok(apiIndex < catchAll);
});

test('SPA shell is duplicated for /app while shared assets keep one version', () => {
  const shell = read('apps/web/app-shell.html');
  const appRoot = read('apps/web/app.html');
  const appDir = read('apps/web/app/index.html');
  const marketing = read('apps/web/index.html');
  assert.equal(appRoot.split('\n').length, appDir.split('\n').length);
  assert.match(appRoot, /<main class="main" id="main-content">/);
  assert.match(appDir, /src\/app\.js\?v=202611351/);
  assert.match(marketing, /\/assets\/marketing\.css\?v=202611351/);
  assert.ok(!marketing.includes('v=202611319'));
  const precache = JSON.parse(read('apps/web/precache.json'));
  assert.ok(precache.includes('/app/'));
  assert.ok(precache.includes('/features/safegate/'));
  assert.ok(precache.some((url) => url.startsWith('/src/app.js?v=')));
});

test('hero uses refined product mockups with motion and live demo animation', () => {
  const home = read('apps/web/index.html');
  const motion = read('apps/web/assets/marketing-motion.js');
  const styles = read('apps/web/assets/marketing.css');
  assert.match(home, /class="mk-device" data-float="device"/);
  assert.match(home, /class="mk-phone" data-float="phone"/);
  assert.match(home, /safegate-card\.png/);
  assert.match(home, /data-live-rotator/);
  assert.match(home, /Collector verified at the gate/);
  assert.match(home, /src="\/vendor\/gsap\.min\.js/);
  assert.match(home, /src="\/assets\/marketing-motion\.js/);
  assert.match(motion, /window\.gsap/);
  assert.match(motion, /IntersectionObserver/);
  assert.match(motion, /prefers-reduced-motion: reduce/);
  assert.match(motion, /setInterval/);
  assert.match(styles, /@keyframes mkPulse/);
  assert.match(styles, /@keyframes mkSheen/);
  assert.match(styles, /html\.mk-motion \.mk-reveal/);
  assert.match(styles, /\.mk-final h2 \{[^}]*color: #fff/);
  assert.match(styles, /\.mk-final \.mk-button:first-child \{[^}]*mk-sun/);
  for (const background of ['brand-blob-scatter.svg', 'brand-wave.svg', 'brand-layered-waves.svg', 'brand-blob-scene.svg']) {
    assert.ok(exists('apps/web/assets/backgrounds/' + background), background);
  }
  assert.match(styles, /brand-blob-scatter\.svg/);
  assert.match(styles, /brand-wave\.svg/);
  assert.match(styles, /brand-layered-waves\.svg/);
  assert.match(styles, /brand-blob-scene\.svg/);
  assert.match(styles, /@keyframes mkBgDrift/);
  for (const cls of ['mk-bg-wave', 'mk-bg-layered', 'mk-bg-blob-scatter', 'mk-bg-blob-scene']) {
    assert.match(styles, new RegExp('\\.' + cls + '::before'));
  }
  assert.match(home, /mk-bg-wave/);
  assert.match(home, /mk-bg-layered/);
  assert.match(home, /mk-bg-blob-scatter/);
  assert.match(home, /mk-bg-blob-scene/);
  assert.match(read('apps/web/features/safegate/index.html'), /mk-bg-wave/);
  assert.match(read('apps/web/pricing/index.html'), /mk-bg-layered/);
  assert.match(read('apps/web/resources/index.html'), /mk-bg-layered/);
  const precache = JSON.parse(read('apps/web/precache.json'));
  assert.ok(precache.includes('/assets/backgrounds/brand-blob-scatter.svg'));
  assert.ok(exists('apps/web/assets/branding/safegate-card.png'));
});

test('homepage features use an accessible orbit deck with all feature copy', () => {
  const home = read('apps/web/index.html');
  const shell = home;
  const source = read('apps/web/assets/orbit-deck.js');
  const styles = read('apps/web/assets/marketing.css');
  assert.match(shell, /src="\/assets\/orbit-deck\.js\?v=202611351"/);
  assert.match(home, /data-orbit-deck/);
  assert.match(home, /data-orbit-stage/);
  assert.match(home, /data-orbit-prev/);
  assert.match(home, /data-orbit-next/);
  assert.match(home, /data-orbit-live/);
  assert.equal((home.match(/data-orbit-card/g) || []).length, 10);
  for (const copy of [
    'Every pickup verified.',
    'Every learner, organised.',
    'Know who is present.',
    'Learning with purpose.',
    'Track every milestone.',
    'Stronger parent connections.',
    'Keep your finances organised.',
    'Manage your entire team.',
    'Your centre deserves to be seen.',
    'Turn centre activity into insight.'
  ]) assert.ok(home.includes(copy), copy);
  assert.match(source, /prefers-reduced-motion: reduce/);
  assert.match(source, /setInterval/);
  assert.match(source, /ArrowLeft/);
  assert.match(source, /pointerdown/);
  assert.match(styles, /perspective: 1200px/);
  assert.match(styles, /\[data-orbit-card\]\.is-active \.mk-card/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*data-orbit-card/);
});

test('marketing generator and asset pipeline are wired into scripts and deployment', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['marketing:build'], 'node scripts/generate-marketing-pages.mjs');
  assert.equal(pkg.scripts['pwa:precache'], 'node scripts/generate-precache.mjs');
  assert.match(read('.github/workflows/pages.yml'), /REEL_WHATSAPP_NUMBER/);
  assert.ok(exists('apps/web/assets/marketing.css'));
  assert.ok(exists('apps/web/assets/marketing.js'));
  assert.ok(exists('apps/web/assets/branding/og-re-el-ecd.png'));
  assert.ok(exists('apps/web/assets/branding/dashboard-screen.png'));
  assert.ok(exists('apps/web/assets/branding/safegate-screen.png'));
  assert.ok(exists('apps/web/assets/branding/safegate-card.png'));
});

test('search-intent landing pages exist for app-related queries', () => {
  const pages = {
    '/ecd-app/': ['ECD App for South Africa', 'installable app'],
    '/ecd-management-app/': ['ECD management app with everything', 'Stop stitching together spreadsheets'],
    '/child-management-app/': ['child management app', 'Medical information visibility is restricted'],
    '/teaching-app/': ['teaching app for ECD educators', 'Whiteboards'],
    '/nursery-rhymes-app/': ['nursery rhymes app', '33', 'lyrics reader']
  };
  const vercel = JSON.parse(read('vercel.json'));
  const sitemap = read('apps/web/sitemap.xml');
  for (const [path, needles] of Object.entries(pages)) {
    const file = 'apps/web' + path + 'index.html';
    assert.ok(exists(file), file);
    const html = read(file);
    for (const needle of needles) assert.ok(html.toLowerCase().includes(needle.toLowerCase()), path + ' missing: ' + needle);
    assert.ok(sitemap.includes('https://ecd.re-el.co.za' + path), path + ' not in sitemap');
    assert.ok(vercel.routes.some((r) => r.src === path), path + ' missing Vercel route');
    assert.ok(vercel.routes.some((r) => r.dest === '/apps/web' + path + 'index.html'), path + ' route dest');
  }
  const home = read('apps/web/index.html');
  assert.match(home, /ECD management app with everything/);
  assert.match(home, /teaching app and nursery rhymes app/i);
  assert.match(home, /ECD app for South Africa/);
  assert.match(home, /href="\/ecd-app\/"/);
  assert.match(home, /href="\/nursery-rhymes-app\/"/);
  const precache = JSON.parse(read('apps/web/precache.json'));
  for (const path of Object.keys(pages)) assert.ok(precache.includes(path), path + ' precache');
});

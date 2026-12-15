'use strict';

(function () {
  const R = window.Reel;
  const V = R.views;

  /**
   * The tenant's own logo, or a neutral initial chip while no logo has been
   * uploaded. Never borrow another tenant's artwork.
   */
  function logoMark(org, size) {
    const source = org || {};
    const name = source.name || 'Re-EL ECD';
    const dimension = size || 38;
    if (source.logoUrl) {
      return '<img class="public-brand-logo protect-image" src="' + R.attr(source.logoUrl) + '" alt="' + R.attr(name) +
        '" width="' + dimension + '" height="' + dimension + '" draggable="false" oncontextmenu="return false">';
    }
    return '<span class="brand-logo brand-logo-fallback" style="width:' + dimension + 'px;height:' + dimension +
      'px;flex:0 0 ' + dimension + 'px">' + R.esc(String(name).trim().charAt(0).toUpperCase()) + '</span>';
  }

  V.auth = {
    render(ctx) {
      const brand = (ctx && ctx.platformBrand) || null;
      const organisation = (brand && brand.organisation) || {};
      // The product is always Re-EL ECD; the platform organisation record is an
      // internal tenant and may carry a different administrative name.
      const name = R.PLATFORM_BRAND.name;
      const logo = organisation.logoUrl || R.PLATFORM_LOGO;
      const style = R.themeStyle((brand && brand.branding) || R.PLATFORM_BRAND.theme);
      const logoMark = '<span class="auth-brand-logo"><img src="' + R.attr(logo) + '" alt="' + R.attr(name) + '"></span>';
      return '' +
        '<div class="auth-screen" ' + style + '>' +
        '<div class="auth-art">' +
        '<video class="auth-art-video" src="/assets/branding/login-hero.mp4" type="video/mp4" autoplay muted loop playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video>' +
        '<div><div class="row" style="gap:10px">' + logoMark + '<div><div class="brand-name" style="color:#fff">' + R.esc(name) + '</div><div class="brand-sub" style="color:rgba(255,255,255,0.7)">' + R.esc(R.PLATFORM_BRAND.tagline) + '</div></div></div>' +
        '<h1 style="margin-top:56px">Every child\'s early years, held with care.</h1>' +
        '<p style="margin-top:16px">One calm workspace for enrolment, learning, attendance, families, finance and the everyday safety of the children in your care.</p></div>' +
        '<div><div class="auth-quote">“The way we care for our youngest children is the clearest statement of what we value.”</div>' +
        '<div class="row" style="margin-top:22px;gap:18px"><span class="chip" style="background:rgba(255,255,255,0.14);color:#fff">Multi-tenant</span><span class="chip" style="background:rgba(255,255,255,0.14);color:#fff">Role-based</span><span class="chip" style="background:rgba(255,255,255,0.14);color:#fff">Audit-ready</span></div></div>' +
        '</div>' +
        '<div class="auth-panel"><div class="auth-card">' +
        '<div class="row" style="margin-bottom:18px">' + logoMark + '<div><div class="brand-name">' + R.esc(name) + '</div><div class="brand-sub">Sign in to your workspace</div></div></div>' +
        '<h2>Welcome back</h2><div class="muted">Use your work email and password. Parents use the same sign-in.</div>' +
        '<div class="alert alert-danger" x-show="loginError" x-cloak style="margin-bottom:12px"><i data-lucide="alert-circle"></i><span x-text="loginError"></span>' +
          '<button type="button" class="link-strong small" style="margin-top:6px;display:block" x-show="loginNeedsVerification" @click="resendVerification()">Resend verification email</button></div>' +
        '<form id="login-form" @submit.prevent="login($event)" x-show="!mfaPending">' +
        '<div class="field"><label for="login-email">Email</label><div class="input-wrap"><span class="input-icon" aria-hidden="true"><i data-lucide="mail"></i></span><input class="input input-icon-left" id="login-email" name="email" type="email" autocomplete="username" required x-model="loginEmail" placeholder="you@centre.co.za"></div></div>' +
        '<div class="field"><label for="login-password">Password</label><div class="input-wrap"><span class="input-icon" aria-hidden="true"><i data-lucide="lock"></i></span><input class="input input-icon-left input-icon-right" id="login-password" name="password" :type="loginShowPassword ? \'text\' : \'password\'" autocomplete="current-password" required x-model="loginPassword" placeholder="Your password"><button type="button" class="password-toggle" @click.prevent="loginShowPassword = !loginShowPassword" :aria-label="loginShowPassword ? \'Hide password\' : \'Show password\'" :aria-pressed="loginShowPassword" :title="loginShowPassword ? \'Hide password\' : \'Show password\'"><i data-lucide="eye" x-show="!loginShowPassword" x-cloak></i><i data-lucide="eye-off" x-show="loginShowPassword" x-cloak></i></button></div></div>' +
        '<button class="btn btn-primary btn-block" type="submit" :disabled="loginBusy"><span class="spinner" x-show="loginBusy" style="width:15px;height:15px"></span><span x-text="loginBusy ? \'Signing in…\' : \'Sign in\'"></span></button>' +
        '</form>' +
        '<div x-show="mfaPending" x-cloak>' +
        '<h3 style="margin-top:0;font-size:1.05rem">Two-factor authentication</h3>' +
        '<p class="muted small">Enter the 6-digit code from your authenticator app, or one of the recovery codes you saved.</p>' +
        '<form @submit.prevent="submitMfaChallenge($event)">' +
        '<div class="field"><label for="mfa-code">Authentication code</label>' +
        '<input class="input" id="mfa-code" name="mfaCode" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="32" required x-model="mfaCode" placeholder="123456" autofocus>' +
        '</div>' +
        '<button class="btn btn-primary btn-block" type="submit" :disabled="loginBusy"><span class="spinner" x-show="loginBusy" style="width:15px;height:15px"></span><span x-text="loginBusy ? \'Verifying…\' : \'Verify and sign in\'"></span></button>' +
        '</form>' +
        '<div class="row" style="margin-top:10px;justify-content:center"><button type="button" class="link-strong small" @click="mfaPending = null; mfaCode = \'\'; loginError = null">← Back to sign in</button></div>' +
        '</div>' +
        '<div class="row" style="margin-top:10px;justify-content:center"><button type="button" class="link-strong small" @click="forgotOpen = !forgotOpen">Forgot password?</button></div>' +
        ((brand && brand.allowTenantSignup) ? '<div class="row" style="margin-top:10px;justify-content:center"><a class="link-strong small" href="#/signup">New centre? Create your account →</a></div>' : '') +
        '<div class="auth-legal-links"><a href="#/legal/terms">Terms</a><span aria-hidden="true">·</span><a href="#/legal/privacy">Privacy</a><span aria-hidden="true">·</span><a href="#/legal/cookies">Cookies</a><span aria-hidden="true">·</span><a href="#/legal/security">Security &amp; anti-scam</a><span aria-hidden="true">·</span><a href="#/legal">Legal hub</a></div>' +
        '<div x-show="forgotOpen" x-cloak style="margin-top:10px">' +
        '<div class="alert alert-success" x-show="resetSent" x-cloak><i data-lucide="check-circle"></i><span x-text="resetSent"></span></div>' +
        '<form @submit.prevent="sendPasswordReset($event)" x-show="!resetSent">' +
        '<div class="field"><label for="forgot-email">Email address</label><div class="input-wrap"><span class="input-icon" aria-hidden="true"><i data-lucide="mail"></i></span><input class="input input-icon-left" id="forgot-email" name="email" type="email" autocomplete="username" required placeholder="you@centre.co.za"></div></div>' +
        '<button class="btn btn-secondary btn-block" type="submit">Email me a reset link</button></form></div>' +
        '</div></div></div>';
    }
  };

  const SITE_PAGES = [
    { key: 'home', label: 'Home', path: '' },
    { key: 'about', label: 'About', path: 'about' },
    { key: 'programmes', label: 'Programmes', path: 'programmes' },
    { key: 'admissions', label: 'Admissions', path: 'admissions' },
    { key: 'forms', label: 'Forms', path: 'forms' },
    { key: 'gallery', label: 'Gallery', path: 'gallery' },
    { key: 'contact', label: 'Contact', path: 'contact' }
  ];

  function sitePage(key) {
    return SITE_PAGES.find((page) => page.key === key) || null;
  }

  function siteHref(slug, key) {
    const page = sitePage(key);
    return '#/site/' + encodeURIComponent(slug) + (page && page.path ? '/' + page.path : '');
  }

  /**
   * Turn an editor link into a real destination. Empty values keep the old
   * sensible default, known page keys and /paths stay inside this centre's
   * site, and full URLs, mailto: and tel: links pass through untouched.
   */
  function resolveSiteLink(slug, value, fallbackKey) {
    const raw = String(value || '').trim();
    if (!raw) {
      // The enquiry page is not one of the standard page keys, so it needs
      // its own fallback rather than going through siteHref.
      if (fallbackKey === 'apply') return '#/site/' + encodeURIComponent(slug) + '/apply';
      return siteHref(slug, fallbackKey);
    }
    if (/^(https?:\/\/|mailto:|tel:)/i.test(raw)) return raw;
    if (/^#\//.test(raw)) return raw;
    // Internal path. Keep any query string or fragment so links such as
    // /programmes?ref=home survive intact.
    const withoutLeading = raw.replace(/^\/+/, '');
    const hashIndex = withoutLeading.indexOf('#');
    const hash = hashIndex >= 0 ? withoutLeading.slice(hashIndex) : '';
    const pathWithQuery = hashIndex >= 0 ? withoutLeading.slice(0, hashIndex) : withoutLeading;
    const queryIndex = pathWithQuery.indexOf('?');
    const query = queryIndex >= 0 ? pathWithQuery.slice(queryIndex) : '';
    const path = (queryIndex >= 0 ? pathWithQuery.slice(0, queryIndex) : pathWithQuery).replace(/\/+$/, '');
    if (!path) return siteHref(slug, 'home') + query + hash;
    if (path === 'apply') return '#/site/' + encodeURIComponent(slug) + '/apply' + query + hash;
    const page = SITE_PAGES.find((entry) => entry.key === path || entry.path === path);
    const target = (page ? page.path : path).split('/').map(encodeURIComponent).join('/');
    return '#/site/' + encodeURIComponent(slug) + '/' + target + query + hash;
  }

  function linkTarget(href) {
    return /^https?:\/\//i.test(String(href || '')) ? ' target="_blank" rel="noopener"' : '';
  }

  /**
   * Staff sign-in always belongs to the product's own address. On a tenant's
   * custom domain the session cookie and CSRF token live on the platform
   * origin, so sending staff to the platform address avoids a confusing
   * cross-site login.
   */
  function staffHref() {
    if (!R.isPlatformHost || R.isPlatformHost()) return '#/login';
    const base = String(window.REEL_PLATFORM_URL || 'https://ecd.re-el.co.za').replace(/\/+$/, '');
    return base + '/#/login';
  }

  /** Only absolute http(s) URLs and same-site paths reach an attribute. */
  function safeImageUrl(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (/^https?:\/\//i.test(text)) return text;
    if (/^\/(?!\/)/.test(text)) return text;
    if (/^assets\//i.test(text)) return text;
    return '';
  }

  function imgTag(url, alt, className) {
    const source = safeImageUrl(url);
    if (!source) return '';
    return '<img class="' + R.attr((className || 'site-image') + ' protect-image') + '" src="' + R.attr(source) +
      '" alt="' + R.attr(alt || '') + '" loading="lazy" decoding="async" draggable="false" oncontextmenu="return false">';
  }

  function socialLinks(social) {
    const labels = { facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp', youtube: 'YouTube', tiktok: 'TikTok', x: 'X' };
    const links = Object.keys(labels).filter((key) => safeImageUrl(social && social[key]))
      .map((key) => '<a class="site-social" href="' + R.attr(social[key]) + '" target="_blank" rel="noopener">' +
        R.esc(labels[key]) + '</a>');
    return links.length ? '<div class="site-socials">' + links.join('') + '</div>' : '';
  }

  /**
   * Families sign in with the same credentials as staff, the portal decides
   * which workspace to show. The daycare website speaks to parents first, so
   * the prominent sign-in entry is the parent one; staff keep a smaller link.
   */
  function parentHref() {
    return staffHref();
  }

  /**
   * Signed-out pages (sign-in, sign-up, password reset, legal) all share one
   * platform lockup. The logo comes from Platform → Configuration when the
   * super admin has uploaded one, so every surface updates together instead of
   * some pages showing the bundled artwork and others a letter tile.
   */
  function platformBranding(ctx) {
    return (ctx && ctx.platformBrand && ctx.platformBrand.branding) || R.PLATFORM_BRAND.theme;
  }

  function platformLogo(ctx) {
    const organisation = (ctx && ctx.platformBrand && ctx.platformBrand.organisation) || {};
    return organisation.logoUrl || R.PLATFORM_LOGO;
  }

  function platformLockup(ctx, tagline) {
    const name = R.PLATFORM_BRAND.name;
    return '<span class="auth-brand-logo"><img src="' + R.attr(platformLogo(ctx)) + '" alt="' + R.attr(name) + '"></span>' +
      '<div><div class="brand-name">' + R.esc(name) + '</div><div class="brand-sub">' + R.esc(tagline || R.PLATFORM_BRAND.tagline) + '</div></div>';
  }

  function platformNav(ctx, links) {
    const brand = (ctx && ctx.platformBrand) || {};
    const canSignup = brand.allowTenantSignup === true || (ctx && ctx.signupEnabled === true);
    const home = (ctx && (ctx.route && ctx.route.view === 'platformHome' || location.hash === '#/' || location.hash === '#/home' || location.hash === ''));
    const defaultLinks = '<a href="#/">Home</a>' +
      '<a href="#/?section=setup">Setup &amp; launch</a>' +
      '<a href="#/legal">Legal</a>' +
      '<a href="#/login">Sign in</a>' +
      (canSignup ? '<a class="btn btn-primary btn-sm" href="#/signup">Get started</a>' : '<a class="btn btn-primary btn-sm" href="#/signup">Get started</a>');
    return '<nav class="public-nav site-nav">' +
      '<a class="site-brand" href="#/">' + platformLockup(ctx, R.PLATFORM_BRAND.tagline) + '</a>' +
      '<div class="links">' + (links || defaultLinks) + '</div></nav>';
  }

  function platformShell(ctx, body) {
    // `site` carries the shared page-width and lockup rules, so signed-out
    // platform pages line up with tenant websites instead of running to the
    // viewport edge.
    return '<div class="public site" ' + R.themeStyle(platformBranding(ctx)) + '>' + body + '</div>';
  }

  function missingSitePage(ctx, title, message, backHref, backLabel) {
    return '<div class="public site site-missing" ' + R.themeStyle(platformBranding(ctx)) + '><div class="site-missing-card">' +
      '<span class="auth-brand-logo" style="margin:0 auto 16px"><img src="' + R.attr(platformLogo(ctx)) + '" alt="' + R.attr(R.PLATFORM_BRAND.name) + '"></span>' +
      '<h1>' + R.esc(title) + '</h1>' +
      '<p class="lede">' + R.esc(message) + '</p>' +
      '<div class="site-actions" style="justify-content:center">' +
      '<a class="btn btn-primary" href="' + R.attr(parentHref()) + '">Parent sign-in</a>' +
      (backHref ? '<a class="btn btn-secondary" href="' + R.attr(backHref) + '">' + R.esc(backLabel || 'Back to website') + '</a>' : '') +
      '</div><p class="muted small" style="margin-top:12px">Centre staff? <a href="' + R.attr(staffHref()) + '">Sign in here</a>.</p></div></div>';
  }

  function siteNav(slug, current, org) {
    const links = SITE_PAGES.map((page) => '<a class="' + (page.key === current ? 'active' : '') + '" href="' +
      R.attr(siteHref(slug, page.key)) + '" @click="siteMenuOpen = false">' + R.esc(page.label) + '</a>').join('');
    return '<nav class="public-nav site-nav">' +
      '<a class="site-brand" href="' + R.attr(siteHref(slug, 'home')) + '">' + logoMark(org, 42) +
      '<span><span class="brand-name">' + R.esc(org.name || 'Early learning centre') + '</span>' +
      '<span class="brand-sub">Early learning centre</span></span></a>' +
      '<button type="button" class="site-nav-toggle" :aria-label="siteMenuOpen ? \'Close menu\' : \'Open menu\'" :aria-expanded="siteMenuOpen" @click="siteMenuOpen = !siteMenuOpen">' + R.icon('menu') + '</button>' +
      '<div class="links" :class="siteMenuOpen ? \'open\' : \'\'">' + links +
      '<a class="btn btn-secondary btn-sm" href="' + R.attr(parentHref()) + '" @click="siteMenuOpen = false">' + R.icon('users') + ' Parent sign-in</a>' +
      '<a class="btn btn-primary btn-sm" href="#/site/' + R.attr(slug) + '/apply" @click="siteMenuOpen = false">Enquire</a>' +
      '<a class="muted site-staff-link" href="' + R.attr(staffHref()) + '" @click="siteMenuOpen = false">Staff</a></div>' +
      '</nav>';
  }

  function siteFooter(slug, org, content) {
    const contact = (content && content.contact) || {};
    const social = (content && content.social) || {};
    const links = SITE_PAGES.map((page) => '<a href="' + R.attr(siteHref(slug, page.key)) + '">' +
      R.esc(page.label) + '</a>').join('');
    return '<footer class="public-footer site-footer">' +
      '<div class="site-wrap site-footer-grid">' +
      '<div class="site-footer-brand">' + logoMark(org, 46) +
      '<div><div class="strong">' + R.esc(org.name || 'Early learning centre') + '</div>' +
      R.richParagraphs((content && content.hero && content.hero.subheadline) || 'Play-based early learning, caring educators and a community where every child belongs.', 'muted small') +
      socialLinks(social) + '</div></div>' +
      '<div><div class="site-footer-title">Explore</div><div class="site-footer-links">' + links + '</div></div>' +
      '<div><div class="site-footer-title">Contact</div><div class="site-footer-links">' +
      (contact.address ? '<span>' + R.esc(contact.address) + '</span>' : '') +
      (contact.phone ? '<a href="tel:' + R.attr(String(contact.phone).replace(/[^\d+]/g, '')) + '">' + R.esc(contact.phone) + '</a>' : '') +
      (contact.email ? '<a href="mailto:' + R.attr(contact.email) + '">' + R.esc(contact.email) + '</a>' : '') +
      (contact.hours ? '<span>' + R.esc(contact.hours) + '</span>' : '') +
      '</div></div></div>' +
      '<div class="site-wrap site-footer-disclaimer">Using Re-EL ECD does not register an ECD centre or certify legal compliance. South African government ECD registration is separate. <a href="#/legal/safeguarding-disclaimer">Read the disclaimer</a></div>' +
      '<div class="site-wrap site-footer-base"><span>© ' + new Date().getFullYear() + ' ' + R.esc(org.name || '') + '. All rights reserved.</span>' +
      '<span class="spacer"></span><button type="button" data-cookie-settings>Cookie settings</button><a href="#/legal/terms">Terms</a><a href="#/legal/privacy">Privacy</a><a href="#/legal/cookies">Cookies</a><a href="#/legal/data-processing-agreement">Data processing</a><a href="#/legal/security">Security</a><a href="#/legal">Legal</a><a href="#/site/' + R.attr(slug) + '/apply">Enquire about a place</a>' +
      '<a class="site-parent-link" href="' + R.attr(parentHref()) + '">Parent sign-in</a><a href="' + R.attr(staffHref()) + '">Staff sign in</a></div>' +
      '</footer>';
  }

  function sectionHead(eyebrow, title, lede) {
    return '<div class="site-section-head">' + (eyebrow ? '<div class="site-eyebrow">' + R.esc(eyebrow) + '</div>' : '') +
      '<h2>' + R.richText(title || '') + '</h2>' + (lede ? R.richParagraphs(lede, 'lede') : '') + '</div>';
  }

  function pageHero(title, lede, image, eyebrow) {
    return '<header class="site-page-hero' + (safeImageUrl(image) ? ' has-image' : '') + '">' +
      (safeImageUrl(image) ? imgTag(image, '', 'site-page-hero-image') : '') +
      '<div class="site-wrap site-page-hero-inner">' +
      (eyebrow ? '<div class="site-eyebrow">' + R.esc(eyebrow) + '</div>' : '') +
      '<h1>' + R.richText(title || '') + '</h1>' + (lede ? R.richParagraphs(lede, 'lede') : '') +
      '</div></header>';
  }

  function programmeCards(programmes, limit) {
    const rows = (programmes || []).slice(0, limit || 99);
    if (!rows.length) {
      return '<div class="site-empty">Programme details are being updated. Please contact the centre for the current offering.</div>';
    }
    return '<div class="site-card-grid">' + rows.map((programme) =>
      '<article class="site-card site-programme-card">' +
      (safeImageUrl(programme.image) ? '<div class="site-card-media">' + imgTag(programme.image, programme.name, 'site-card-image') + '</div>' : '') +
      '<div class="site-card-body">' +
      (programme.ages ? '<div class="site-pill">' + R.esc(programme.ages) + '</div>' : '') +
      '<h3>' + R.esc(programme.name) + '</h3>' +
      (programme.description ? R.richParagraphs(programme.description) : '') +
      (programme.price ? '<div class="site-price">' + R.esc(programme.price) + '</div>' : '') +
      '</div></article>').join('') + '</div>';
  }

  function galleryGrid(gallery, limit) {
    const rows = (gallery || []).filter((item) => safeImageUrl(item.url)).slice(0, limit || 99);
    if (!rows.length) return '';
    return '<div class="site-gallery">' + rows.map((item) => {
      const url = item.url;
      const kind = item.kind || R.kindForUrl(url, 'image');
      const media = kind === 'video'
        ? '<video class="site-gallery-image protect-image" src="' + R.attr(url) +
          '" controls playsinline preload="metadata" draggable="false" oncontextmenu="return false"></video>'
        : imgTag(url, item.caption || 'Centre photo', 'site-gallery-image');
      return '<figure class="site-gallery-item">' + media +
        (item.caption ? '<figcaption>' + R.richText(item.caption) + '</figcaption>' : '') + '</figure>';
    }).join('') + '</div>';
  }

  function valueCards(values) {
    if (!values || !values.length) return '';
    return '<div class="site-card-grid site-values">' + values.map((value) =>
      '<article class="site-value"><div class="site-value-mark">' + R.icon('sparkles') + '</div>' +
      '<h3>' + R.richText(value.title) + '</h3>' + R.richParagraphs(value.description) + '</article>').join('') + '</div>';
  }

  function contactCards(contact) {
    const cards = [
      { label: 'Email', value: contact.email, href: contact.email ? 'mailto:' + contact.email : '', icon: 'mail' },
      { label: 'Phone', value: contact.phone, href: contact.phone ? 'tel:' + String(contact.phone).replace(/[^\d+]/g, '') : '', icon: 'phone' },
      { label: 'Visit', value: contact.address, href: contact.mapUrl, icon: 'map-pin' },
      { label: 'Hours', value: contact.hours, href: '', icon: 'clock' }
    ].filter((card) => card.value);
    if (!cards.length) return '';
    return '<div class="site-contact-grid">' + cards.map((card) =>
      '<div class="site-contact-card"><div class="site-contact-icon">' + R.icon(card.icon) + '</div>' +
      '<div class="site-contact-label">' + R.esc(card.label) + '</div>' +
      (card.href ? '<a href="' + R.attr(card.href) + '"' + (/^https?:/i.test(card.href) ? ' target="_blank" rel="noopener"' : '') + '>' + R.esc(card.value) + '</a>' : '<div class="strong">' + R.esc(card.value) + '</div>') +
      '</div>').join('') + '</div>';
  }

  function branchCards(branches) {
    if (!branches || !branches.length) return '';
    return '<div class="site-card-grid">' + branches.map((branch) =>
      '<article class="site-card">' +
      (safeImageUrl(branch.image_url) ? '<div class="site-card-media">' + imgTag(branch.image_url, branch.name, 'site-card-image') + '</div>' : '') +
      '<div class="site-card-body"><h3>' + R.esc(branch.name) + '</h3>' +
      (branch.address ? '<p>' + R.esc(branch.address) + '</p>' : '') +
      (branch.contact_phone ? '<p class="small"><a href="tel:' + R.attr(String(branch.contact_phone).replace(/[^\d+]/g, '')) + '">' + R.esc(branch.contact_phone) + '</a></p>' : '') +
      (branch.contact_email ? '<p class="small"><a href="mailto:' + R.attr(branch.contact_email) + '">' + R.esc(branch.contact_email) + '</a></p>' : '') +
      '</div></article>').join('') + '</div>';
  }

  function enquiryForm(slug, branches) {
    return '<div class="card glass site-form-card">' +
      '<h3>Send an enquiry</h3><p class="muted small">Share a few details and the admissions team will reply by email. There is no obligation.</p>' +
      '<div class="alert alert-success" x-show="publicResult" style="margin-bottom:12px"><i data-lucide="check-circle"></i><span x-text="publicResult"></span></div>' +
      '<div class="alert alert-danger" x-show="publicError" style="margin-bottom:12px"><i data-lucide="alert-circle"></i><span x-text="publicError"></span></div>' +
      '<form @submit.prevent="submitPublicEnquiry($event, ' + R.jsString(slug) + ')">' +
      '<div class="form-grid">' +
      '<div class="field"><label>Your name *</label><input class="input" name="guardianName" required x-model="publicEnquiry.guardianName"></div>' +
      '<div class="field"><label>Email *</label><input class="input" type="email" name="guardianEmail" required x-model="publicEnquiry.guardianEmail"></div>' +
      '<div class="field"><label>Phone</label><input class="input" type="tel" name="guardianPhone" x-model="publicEnquiry.guardianPhone"></div>' +
      '<div class="field"><label>Child\'s name</label><input class="input" name="childName" x-model="publicEnquiry.childName"></div>' +
      (branches && branches.length ? '<div class="field"><label>Preferred centre</label><select class="select" x-model="publicEnquiry.branchId"><option value="">Any centre</option>' +
        branches.map((branch) => '<option value="' + R.attr(branch.id) + '">' + R.esc(branch.name) + '</option>').join('') + '</select></div>' : '') +
      '<div class="field"><label>Child\'s date of birth</label><input class="input" type="date" name="childDateOfBirth" x-model="publicEnquiry.childDateOfBirth"></div>' +
      '<div class="field"><label>Preferred start</label><input class="input" type="date" name="preferredStartDate" x-model="publicEnquiry.preferredStartDate"></div>' +
      '<div class="field span-2"><label>Message</label><textarea class="textarea" name="message" x-model="publicEnquiry.message" placeholder="Tell us a little about your family and what you are looking for."></textarea></div>' +
      '<div class="field span-2" style="position:absolute;left:-9999px" aria-hidden="true"><label>Website</label><input class="input" name="website" tabindex="-1" autocomplete="off" x-model="publicEnquiry.website"></div>' +
      '</div><button class="btn btn-primary" type="submit">Send enquiry</button></form></div>';
  }

  function ctaBand(slug, admissions, org) {
    const title = (admissions && admissions.cta) || 'Come and see us';
    const ctaHref = resolveSiteLink(slug, admissions && admissions.ctaHref, 'apply');
    return '<section class="site-cta"><div class="site-wrap site-cta-inner">' +
      '<div><div class="site-eyebrow">Admissions</div><h2>' + R.richText(title) + '</h2>' +
      R.richParagraphs((admissions && admissions.intro) || ('Enquire about a place at ' + (org.name || 'our centre') + '. We will reply by email and arrange a visit.')) + '</div>' +
      '<div class="site-actions"><a class="btn btn-primary" href="' + R.attr(ctaHref) + '"' + linkTarget(ctaHref) + '>Enquire about a place</a>' +
      '<a class="btn btn-secondary" href="' + R.attr(siteHref(slug, 'forms')) + '">Forms and payments</a></div>' +
      '</div></section>';
  }

  V.publicSite = {
    async load(ctx, params) {
      // A custom domain is resolved from the hostname, so the address a family
      // types has no slug in it. The platform host still uses #/site/:slug.
      const requestedSlug = params.slug || null;
      ctx.publicSlug = requestedSlug;
      ctx.publicEnquiry = {
        guardianName: '', guardianEmail: '', guardianPhone: '', childName: '', childDateOfBirth: '',
        requestedAgeGroup: '', preferredStartDate: '', message: '', website: '', branchId: ''
      };
      ctx.publicResult = null;
      ctx.publicError = null;
      ctx.siteMenuOpen = false;

      try {
        let payload;
        if (requestedSlug) {
          // On a verified custom domain pass the host so the API can build the
          // canonical address. The API only honours hosts owned by this org.
          const customHost = R.isPlatformHost && !R.isPlatformHost() ? location.hostname : null;
          const suffix = customHost ? '?host=' + encodeURIComponent(customHost) : '';
          payload = await R.api('GET', '/public/daycares/' + encodeURIComponent(requestedSlug) + suffix);
        } else {
          payload = await R.api('GET', '/public/daycares/by-domain/' + encodeURIComponent(location.hostname));
        }
        const data = payload.data || {};
        ctx.publicSlug = (data.organisation && data.organisation.slug) || requestedSlug || null;
        return data;
      } catch (error) {
        if (error instanceof R.ApiError && error.code === 'NOT_FOUND') {
          const host = location.hostname;
          return {
            missing: true,
            requestedHost: host,
            seo: {
              title: 'Website not found | Re-EL ECD',
              description: 'No daycare website is published at this address.',
              keywords: ['Re-EL ECD', 'daycare website'],
              organisationName: 'Re-EL ECD',
              canonical: 'https://' + host + '/'
            }
          };
        }
        throw error;
      }
    },

    render(ctx, params, page) {
      if (page && page.missing) {
        return missingSitePage(
          ctx,
          'No website at this address',
          'We could not find a daycare website for ' + (page.requestedHost || 'this address') + '. The address may have changed, or the centre may not have published its site yet.',
          'https://ecd.re-el.co.za',
          'About Re-EL ECD'
        );
      }

      const content = (page && page.content) || {};
      const org = (page && page.organisation) || { name: R.titleCase((params && params.slug) || 'Early learning centre') };
      const branches = (page && page.branches) || [];
      const branding = (page && page.branding) || {};
      const slug = (params && params.slug) || org.slug || (ctx && ctx.publicSlug) || '';
      const current = sitePage((params && params.page) || 'home');
      const theme = (page && page.theme) || 'nature';
      const banner = page && page.published === false
        ? '<div class="site-banner">This daycare website is being prepared. Staff can sign in to manage it.</div>'
        : '';

      const wrapper = (body) => '<div class="public site" data-site-theme="' + R.attr(theme) + '" ' + R.themeStyle(branding) + '>' +
        banner + siteNav(slug, current ? current.key : 'home', org) + body + siteFooter(slug, org, content) + '</div>';

      if (!current) {
        return wrapper('<section class="site-section"><div class="site-wrap site-narrow site-empty-page">' +
          '<div class="site-eyebrow">404</div><h1>We could not find that page</h1>' +
          '<p class="lede">The page you followed may have moved. Use the menu above, or start again from the home page.</p>' +
          '<a class="btn btn-primary" href="' + R.attr(siteHref(slug, 'home')) + '">Back to home</a></div></section>');
      }

      if (page && page.published === false) {
        return wrapper('<section class="site-section"><div class="site-wrap site-narrow site-coming-soon">' +
          logoMark(org, 72) + '<div class="site-eyebrow">Coming soon</div><h1>' + R.esc(org.name) + '</h1>' +
          '<p class="lede">' + R.esc(content.hero.subheadline) + '</p>' +
          contactCards(content.contact) +
          '<div class="site-actions"><a class="btn btn-primary" href="#/site/' + R.attr(slug) + '/apply">Send an enquiry</a>' +
          '<a class="btn btn-secondary" href="' + R.attr(parentHref()) + '">Parent sign-in</a></div></div></section>');
      }

      const renderer = {
        home: this.renderHome,
        about: this.renderAbout,
        programmes: this.renderProgrammes,
        admissions: this.renderAdmissions,
        gallery: this.renderGallery,
        contact: this.renderContact
      }[current.key];
      return wrapper(renderer.call(this, slug, org, content, branches, page));
    },

    renderHome(slug, org, content, branches) {
      const hero = content.hero || {};
      const about = content.about || {};
      const admissions = content.admissions || {};
      const programmes = content.programmes || [];
      const gallery = content.gallery || [];
      const testimonials = content.testimonials || [];
      const stats = hero.stats || [];
      const heroImage = safeImageUrl(hero.image) || safeImageUrl(content.images && content.images.hero);
      const primaryHref = resolveSiteLink(slug, hero.ctaHref, 'apply');
      const secondaryHref = resolveSiteLink(slug, hero.secondaryHref, 'programmes');

      const heroBlock = '<header class="site-hero">' +
        (content.announcement ? '<div class="site-wrap"><div class="site-notice">' + R.icon('megaphone') + '<span>' + R.richText(content.announcement) + '</span></div></div>' : '') +
        '<div class="site-wrap site-hero-grid">' +
        '<div class="site-hero-copy">' +
        '<div class="site-eyebrow">' + R.icon('sprout') + ' ' + R.richText(hero.badge || 'Registered ECD centre') + '</div>' +
        '<h1>' + R.richText(hero.headline) + '</h1>' +
        R.richParagraphs(hero.subheadline, 'lede') +
        '<div class="site-actions">' +
        '<a class="btn btn-primary" href="' + R.attr(primaryHref) + '"' + linkTarget(primaryHref) + '>' + R.esc(hero.cta || 'Book a visit') + '</a>' +
        '<a class="btn btn-secondary" href="' + R.attr(secondaryHref) + '"' + linkTarget(secondaryHref) + '>' + R.esc(hero.secondaryCta || 'Explore programmes') + '</a>' +
        '</div>' +
        (stats.length ? '<div class="site-stats">' + stats.map((stat) =>
          '<div><div class="site-stat-value">' + R.esc(stat.value) + '</div><div class="site-stat-label">' + R.esc(stat.label) + '</div></div>').join('') + '</div>' : '') +
        '</div>' +
        '<div class="site-hero-media' + (heroImage ? '' : ' is-empty') + '">' +
        (heroImage ? imgTag(heroImage, hero.headline || org.name, 'site-hero-image') : '<div class="site-hero-pattern"></div>') +
        '<div class="site-hero-float"><div class="site-float-mark">' + R.icon('heart-handshake') + '</div>' +
        '<div><div class="strong">Our promise</div><div class="muted small">Safety, belonging and joyful discovery every single day.</div></div></div>' +
        '</div></div></header>';

      const aboutBlock = '<section class="site-section"><div class="site-wrap site-split">' +
        '<div class="site-split-media' + (safeImageUrl(about.image) ? '' : ' is-empty') + '">' +
        (safeImageUrl(about.image) ? imgTag(about.image, about.heading || org.name, 'site-split-image') : '<div class="site-hero-pattern"></div>') +
        '</div><div class="site-split-copy">' + sectionHead('About us', about.heading || ('About ' + org.name), '') +
        R.richParagraphs(about.body) +
        (about.approach ? '<div class="site-quote">' + R.richParagraphs(about.approach) + '</div>' : '') +
        '<a class="btn btn-secondary" href="' + R.attr(siteHref(slug, 'about')) + '">More about our centre</a>' +
        '</div></div></section>';

      const valuesBlock = about.values && about.values.length
        ? '<section class="site-section site-section-tint"><div class="site-wrap">' +
          sectionHead('Why families choose us', 'Care you can see, every day', 'The small things that make a centre feel like home.') +
          valueCards(about.values) + '</div></section>'
        : '';

      const programmeBlock = '<section class="site-section"><div class="site-wrap">' +
        sectionHead('Programmes', 'Rooms that grow with your child', 'Age-appropriate routines, caring educators and space to explore.') +
        programmeCards(programmes, 3) +
        '<div class="site-section-foot"><a class="btn btn-secondary" href="' + R.attr(siteHref(slug, 'programmes')) + '">See all programmes</a></div>' +
        '</div></section>';

      const galleryBlock = galleryGrid(gallery, 6)
        ? '<section class="site-section site-section-tint"><div class="site-wrap">' +
          sectionHead('Life at our centre', 'A little look around', 'Real rooms, real play and the everyday moments families tell us about.') +
          galleryGrid(gallery, 6) +
          '<div class="site-section-foot"><a class="btn btn-secondary" href="' + R.attr(siteHref(slug, 'gallery')) + '">Open the gallery</a></div>' +
          '</div></section>'
        : '';

      const testimonialBlock = testimonials.length
        ? '<section class="site-section"><div class="site-wrap">' +
          sectionHead('From our families', 'What parents tell us', '') +
          '<div class="site-card-grid site-testimonials">' + testimonials.map((item) =>
            '<blockquote class="site-testimonial"><p>“' + R.richText(item.quote) + '”</p>' +
            '<footer><span class="strong">' + R.esc(item.author) + '</span>' +
            (item.role ? '<span class="muted small">' + R.esc(item.role) + '</span>' : '') + '</footer></blockquote>').join('') +
          '</div></div></section>'
        : '';

      const contactBlock = '<section class="site-section site-section-tint"><div class="site-wrap site-split site-contact-split">' +
        '<div>' + sectionHead('Contact', 'Come and see us', 'Book a visit or ask a question. We will reply by email.') +
        contactCards(content.contact || {}) +
        (branches.length ? '<div class="site-branch-list">' + branchCards(branches) + '</div>' : '') +
        '</div><div>' + enquiryForm(slug, branches) + '</div>' +
        '</div></section>';

      return heroBlock + valuesBlock + aboutBlock + programmeBlock + galleryBlock + testimonialBlock + ctaBand(slug, admissions, org) + contactBlock;
    },

    renderAbout(slug, org, content) {
      const about = content.about || {};
      const facilities = content.facilities || [];
      const routine = content.routine || [];
      return pageHero(about.heading || ('About ' + org.name), 'A registered early learning centre built around play, relationships and the first six years.', about.image, 'About us') +
        '<section class="site-section"><div class="site-wrap site-split">' +
        '<div class="site-split-copy">' + sectionHead('Our story', 'A warm start for curious minds', '') +
        R.richParagraphs(about.body) +
        (about.mission ? R.richParagraphs(about.mission) : '') +
        '</div><div class="site-split-media' + (safeImageUrl(about.image) ? '' : ' is-empty') + '">' +
        (safeImageUrl(about.image) ? imgTag(about.image, about.heading || org.name, 'site-split-image') : '<div class="site-hero-pattern"></div>') +
        '</div></div></section>' +
        (about.approach ? '<section class="site-section site-section-tint"><div class="site-wrap site-narrow">' +
          sectionHead('Our approach', 'Learning through play, held with care', '') +
          R.richParagraphs(about.approach, 'site-large-copy') + '</div></section>' : '') +
        (about.values && about.values.length ? '<section class="site-section"><div class="site-wrap">' +
          sectionHead('What we value', 'The things we never compromise on', '') + valueCards(about.values) +
          '</div></section>' : '') +
        (facilities.length ? '<section class="site-section site-section-tint"><div class="site-wrap">' +
          sectionHead('Our spaces', 'Room to learn, play and rest', '') +
          '<div class="site-facility-grid">' + facilities.map((facility) =>
            '<div class="site-facility"><div class="site-facility-mark">' + R.icon('check') + '</div>' +
            '<div><div class="strong">' + R.esc(facility.name) + '</div>' +
            (facility.description ? R.richParagraphs(facility.description, 'muted small') : '') + '</div></div>').join('') +
          '</div></div></section>' : '') +
        (routine.length ? '<section class="site-section"><div class="site-wrap site-narrow">' +
          sectionHead('Our day', 'A rhythm children can trust', '') +
          '<div class="site-routine">' + routine.map((row) =>
            '<div class="site-routine-row"><span class="site-routine-time">' + R.esc(row.time) + '</span>' +
            '<span>' + R.esc(row.activity) + '</span></div>').join('') + '</div></div></section>' : '') +
        ctaBand(slug, content.admissions || {}, org);
    },

    renderProgrammes(slug, org, content) {
      const programmes = content.programmes || [];
      const fees = content.fees || {};
      const faqs = content.faqs || [];
      return pageHero('Programmes', 'Age-appropriate rooms and routines that grow with your child.', (programmes[0] && programmes[0].image) || (content.images && content.images.hero), 'Learning') +
        '<section class="site-section"><div class="site-wrap">' +
        programmeCards(programmes) + '</div></section>' +
        '<section class="site-section site-section-tint"><div class="site-wrap site-narrow">' +
        sectionHead('Fees', 'Simple, transparent fees', '') +
        (fees.summary ? R.richParagraphs(fees.summary, 'site-large-copy') : '') +
        (fees.items && fees.items.length ? '<div class="site-fee-table">' + fees.items.map((item) =>
          '<div class="site-fee-row"><div><div class="strong">' + R.esc(item.label) + '</div>' +
          (item.note ? '<div class="muted small">' + R.esc(item.note) + '</div>' : '') + '</div>' +
          '<div class="site-fee-amount">' + R.esc(item.amount) + '</div></div>').join('') + '</div>' : '') +
        (fees.note ? R.richParagraphs(fees.note, 'muted small') : '') +
        '</div></section>' +
        (faqs.length ? '<section class="site-section"><div class="site-wrap site-narrow">' +
          sectionHead('Questions', 'What families ask us', '') +
          '<div class="site-faqs">' + faqs.map((faq) =>
            '<details class="site-faq"><summary>' + R.richText(faq.question) + '</summary>' + R.richParagraphs(faq.answer) + '</details>').join('') +
          '</div></div></section>' : '') +
        ctaBand(slug, content.admissions || {}, org);
    },

    renderAdmissions(slug, org, content) {
      const admissions = content.admissions || {};
      const contact = content.contact || {};
      const steps = admissions.steps || [];
      const visitHref = resolveSiteLink(slug, admissions.ctaHref, 'apply');
      return pageHero(admissions.heading || 'Joining our centre', admissions.intro || 'A simple, personal admissions process.', '', 'Admissions') +
        '<section class="site-section"><div class="site-wrap">' +
        sectionHead('How it works', 'Three calm steps to a place', '') +
        '<div class="site-steps">' + steps.map((step, index) =>
          '<article class="site-step"><div class="site-step-number">' + (index + 1) + '</div>' +
          '<h3>' + R.richText(step.title) + '</h3>' + R.richParagraphs(step.description) + '</article>').join('') + '</div>' +
        '</div></section>' +
        (admissions.checklist && admissions.checklist.length ? '<section class="site-section site-section-tint"><div class="site-wrap site-split">' +
          '<div>' + sectionHead('Before you start', 'What to have ready', 'You do not need everything on day one. We will guide you through the forms.') +
          '<ul class="site-checklist">' + admissions.checklist.map((item) =>
            '<li>' + R.icon('check-circle') + '<span>' + R.esc(item) + '</span></li>').join('') + '</ul></div>' +
          '<div class="site-callout"><div class="site-eyebrow">Open days</div><h3>' + R.richText(admissions.openDays || 'Book a personal visit') + '</h3>' +
          '<p>Meet the educators, see the rooms and ask anything. Visits are booked directly with the centre.</p>' +
          '<a class="btn btn-primary" href="' + R.attr(visitHref) + '"' + linkTarget(visitHref) + '>Book a visit</a></div>' +
          '</div></section>' : '') +
        '<section class="site-section"><div class="site-wrap site-split site-contact-split">' +
        '<div>' + sectionHead('Talk to us', 'Questions about a place?', 'The admissions team replies by email, usually within one working day.') +
        contactCards(contact) + '</div><div>' + enquiryForm(slug, []) + '</div></div></section>' +
        ctaBand(slug, admissions, org);
    },

    renderGallery(slug, org, content) {
      const gallery = content.gallery || [];
      const visitHref = resolveSiteLink(slug, (content.admissions || {}).ctaHref, 'apply');
      return pageHero('Gallery', 'A little look at the rooms, the garden and the everyday joy of learning through play.', (gallery[0] && gallery[0].url) || '', 'Life at our centre') +
        '<section class="site-section"><div class="site-wrap">' +
        (galleryGrid(gallery) || '<div class="site-empty">Photos are on their way. In the meantime, book a visit and see the centre for yourself.</div>') +
        '<div class="site-section-foot"><a class="btn btn-primary" href="' + R.attr(visitHref) + '"' + linkTarget(visitHref) + '>Book a visit</a></div>' +
        '</div></section>' + ctaBand(slug, content.admissions || {}, org);
    },

    renderContact(slug, org, content, branches, page) {
      const contact = content.contact || {};
      const branding = (page && page.branding) || {};
      const seo = (page && page.seo) || {};
      const canonical = seo.canonical || R.siteUrl(slug, '');
      const primary = branding.primary || '#0B534A';
      const secondary = branding.secondary || '#2B9A58';
      const onPrimary = branding.onPrimary || '#FFFFFF';
      const name = org.name || 'Your centre';
      const logoUrl = org.logoUrl || '';
      const qrData = 'data-qr-data="' + R.attr(canonical) + '" data-brand-primary="' + R.attr(primary) +
        '" data-brand-secondary="' + R.attr(secondary) + '" data-on-primary="' + R.attr(onPrimary) +
        '" data-logo-url="' + R.attr(logoUrl) + '" data-name="' + R.attr(name) + '" data-size="150"';
      return pageHero('Contact us', 'Book a visit, ask a question or start an enquiry. We would love to meet your family.', '', 'Get in touch') +
        '<section class="site-section"><div class="site-wrap">' +
        contactCards(contact) +
        (branches.length ? '<div class="site-section-head" style="margin-top:32px"><h2>Our centres</h2></div>' + branchCards(branches) : '') +
        '</div></section>' +
        '<section class="site-section site-section-tint"><div class="site-wrap site-contact-qr-wrap">' +
          '<div class="site-contact-qr-card">' +
            '<div class="site-contact-qr-copy"><div class="site-eyebrow">' + R.icon('share-2') + ' Share this centre</div>' +
              '<h2>Scan to visit this website</h2>' +
              '<p class="muted">A QR code that opens ' + R.esc(name) + '. Perfect for the gate, the foyer or a printed flyer.</p>' +
              '<div class="site-contact-qr-url">' + R.esc(canonical) + '</div>' +
            '</div>' +
            '<div class="site-contact-qr-code" x-init="window.Reel.mountQr($el)" ' + qrData + '></div>' +
          '</div>' +
        '</div></section>' +
        '<section class="site-section site-section-tint"><div class="site-wrap site-split site-contact-split">' +
        '<div>' + sectionHead('Send a message', 'Tell us about your family', 'We reply by email. If you would rather talk, call the centre during office hours.') +
        socialLinks(content.social || {}) +
        (contact.mapUrl ? '<div class="site-section-foot"><a class="btn btn-secondary" href="' + R.attr(contact.mapUrl) + '" target="_blank" rel="noopener">Open directions</a></div>' : '') +
        '</div><div>' + enquiryForm(slug, branches) + '</div></div></section>' +
        ctaBand(slug, content.admissions || {}, org);
    }
  };

  V.publicApply = {
    async load(ctx, params) {
      ctx.publicSlug = params.slug;
      ctx.publicEnquiry = {
        guardianName: '', guardianEmail: '', guardianPhone: '', childName: '', childDateOfBirth: '',
        requestedAgeGroup: '', preferredStartDate: '', message: '', website: '', branchId: ''
      };
      ctx.publicResult = null;
      ctx.publicError = null;
      ctx.siteMenuOpen = false;
      try {
        const payload = await R.api('GET', '/public/daycares/' + encodeURIComponent(params.slug) +
          (R.isPlatformHost && !R.isPlatformHost() ? '?host=' + encodeURIComponent(location.hostname) : ''));
        const form = await R.api('GET', '/public/daycares/' + encodeURIComponent(params.slug) + '/enquiry-form');
        return { site: payload.data, form: form.data };
      } catch (error) {
        if (error instanceof R.ApiError && error.code === 'NOT_FOUND') {
          return { missing: true };
        }
        throw error;
      }
    },

    render(ctx, params, page) {
      if (page && page.missing) {
        return missingSitePage(
          ctx,
          'We could not load the enquiry form',
          'The daycare website at this address is unavailable or has not been published yet. Please try again later, or contact the centre directly.',
          siteHref(params.slug, 'home'),
          'Back to website'
        );
      }
      const site = page.site || {};
      const org = site.organisation || {};
      const branding = site.branding || {};
      const content = site.content || {};
      const branches = (page.form && page.form.branches) || [];
      const ageGroups = (page.form && page.form.ageGroups) || [];
      return '<div class="public site" ' + R.themeStyle(branding) + '>' +
        siteNav(params.slug, 'admissions', org) +
        '<section class="site-section"><div class="site-wrap site-narrow">' +
        '<a href="' + R.attr(siteHref(params.slug, 'home')) + '" class="muted small">← Back to website</a>' +
        '<div class="site-eyebrow" style="margin-top:20px">Admissions</div>' +
        '<h1>Enquire about a place</h1>' +
        '<p class="lede">Share a few details and the admissions team will be in touch. There is no obligation.</p>' +
        '<div class="alert alert-success" x-show="publicResult" style="margin-top:12px"><i data-lucide="check-circle"></i><span x-text="publicResult"></span></div>' +
        '<div class="alert alert-danger" x-show="publicError" style="margin-top:12px"><i data-lucide="alert-circle"></i><span x-text="publicError"></span></div>' +
        '<div class="card glass site-form-card" style="margin-top:16px">' +
        '<form @submit.prevent="submitPublicEnquiry($event, ' + R.jsString(params.slug) + ')"><div class="form-grid">' +
        '<div class="field"><label>Your name *</label><input class="input" name="guardianName" required x-model="publicEnquiry.guardianName"></div>' +
        '<div class="field"><label>Email *</label><input class="input" type="email" name="guardianEmail" required x-model="publicEnquiry.guardianEmail"></div>' +
        '<div class="field"><label>Phone</label><input class="input" type="tel" name="guardianPhone" x-model="publicEnquiry.guardianPhone"></div>' +
        '<div class="field"><label>Child\'s name</label><input class="input" name="childName" x-model="publicEnquiry.childName"></div>' +
        '<div class="field"><label>Child\'s date of birth</label><input class="input" type="date" name="childDateOfBirth" x-model="publicEnquiry.childDateOfBirth"></div>' +
        (branches.length ? '<div class="field"><label>Preferred centre</label><select class="select" x-model="publicEnquiry.branchId"><option value="">Any centre</option>' +
          branches.map((branch) => '<option value="' + R.attr(branch.id) + '">' + R.esc(branch.name) + '</option>').join('') + '</select></div>' : '') +
        (ageGroups.length ? '<div class="field"><label>Age group</label><select class="select" x-model="publicEnquiry.requestedAgeGroup"><option value="">Select…</option>' +
          ageGroups.map((group) => '<option value="' + R.attr(group) + '">' + R.esc(group) + '</option>').join('') + '</select></div>' : '') +
        '<div class="field"><label>Preferred start date</label><input class="input" type="date" x-model="publicEnquiry.preferredStartDate"></div>' +
        '<div class="field span-2"><label>Message</label><textarea class="textarea" x-model="publicEnquiry.message" placeholder="Tell us a little about your family and what you are looking for."></textarea></div>' +
        '<div class="field span-2" style="position:absolute;left:-9999px" aria-hidden="true"><label>Website</label><input class="input" tabindex="-1" autocomplete="off" x-model="publicEnquiry.website"></div>' +
        '</div><button class="btn btn-primary" type="submit">Send enquiry</button></form></div>' +
        (content.contact && content.contact.phone ? '<p class="muted small" style="margin-top:14px">Prefer to talk? Call <a href="tel:' +
          R.attr(String(content.contact.phone).replace(/[^\d+]/g, '')) + '">' + R.esc(content.contact.phone) + '</a>.</p>' : '') +
        '</div></section>' +
        siteFooter(params.slug, org, content) + '</div>';
    }
  };

  V.publicForms = {
    async load(ctx, params) {
      ctx.publicSlug = params.slug;
      ctx.siteMenuOpen = false;
      ctx.publicResult = null;
      ctx.publicError = null;
      try {
        const payload = await R.api('GET', '/public/daycares/' + encodeURIComponent(params.slug));
        return payload.data || {};
      } catch (error) {
        if (error instanceof R.ApiError && error.code === 'NOT_FOUND') {
          return { missing: true };
        }
        throw error;
      }
    },

    render(ctx, params, page) {
      if (page && page.missing) {
        return missingSitePage(
          ctx,
          'We could not load the forms',
          'The daycare website at this address is unavailable or has not been published yet. Please try again later, or contact the centre directly.',
          siteHref(params.slug, 'home'),
          'Back to website'
        );
      }
      const org = page.organisation || {};
      const branding = page.branding || {};
      const content = page.content || {};
      const forms = page.forms || [];
      const slug = params.slug || org.slug || '';
      const card = (form) => {
        const payment = form.payment || {};
        return '<article class="public-card site-form-card">' +
          '<div class="site-eyebrow">' + R.esc(R.titleCase(form.formType || 'form')) + '</div>' +
          '<h3>' + R.esc(form.name) + '</h3>' +
          '<div class="site-form-description muted small">' + R.richParagraphs(form.description || 'Complete this form online. The centre will review your response.') + '</div>' +
          (payment.enabled
            ? '<div class="site-pay-summary">' + R.icon('credit-card') + '<span>Pay ' +
              R.esc(R.money(payment.amount, payment.currency || 'ZAR')) + ' with PayFast</span></div>'
            : '<span class="badge badge-muted">No payment required</span>') +
          '<div class="site-form-foot"><a class="btn btn-primary" href="#/site/' + R.attr(slug) + '/forms/' +
            R.attr(form.slug) + '">Open form</a></div></article>';
      };
      return '<div class="public site" ' + R.themeStyle(branding) + '>' +
        siteNav(slug, 'forms', org) +
        '<section class="site-section"><div class="site-wrap">' +
        sectionHead('Forms', 'Complete a form online',
          'Enrolment, medical updates, consent and payments in one place. Everything you submit goes straight to the centre office.') +
        (forms.length
          ? '<div class="site-form-list">' + forms.map(card).join('') + '</div>'
          : '<div class="site-empty">There are no public forms available right now. Please contact the centre and the team will help you.</div>') +
        '<div class="site-section-foot"><a class="btn btn-secondary" href="' + R.attr(siteHref(slug, 'admissions')) + '">Admissions</a>' +
        '<a class="btn btn-primary" href="' + R.attr(siteHref(slug, 'home')) + '">Back to home</a></div>' +
        '</div></section>' + siteFooter(slug, org, content) + '</div>';
    }
  };

  V.publicForm = {
    async load(ctx, params) {
      try {
        const payload = await R.api('GET', '/public/forms/' + encodeURIComponent(params.slug) + '/' + encodeURIComponent(params.formSlug));
        const data = payload.data || {};
        const fields = ((data.form && data.form.schema_json) || {}).fields || [];
        ctx.publicFormData = {};
        ctx.publicFormSchema = fields;
        ctx.publicUploads = {};
        fields.forEach((f) => {
          ctx.publicFormData[f.key] = f.type === 'checkboxes' ? [] : '';
        });
        ctx.publicPayerEmail = '';
        ctx.publicPayerName = '';
        ctx.publicCheckout = null;
        ctx.publicResult = (ctx.query && ctx.query.payment === 'return')
          ? 'Thank you. If your payment completed, the centre will confirm it shortly.'
          : null;
        ctx.publicError = null;
        ctx.siteMenuOpen = false;
        return data;
      } catch (error) {
        if (error instanceof R.ApiError && error.code === 'NOT_FOUND') {
          return { missing: true };
        }
        throw error;
      }
    },
    render(ctx, params, page) {
      if (page && page.missing) {
        return missingSitePage(
          ctx,
          'We could not find that form',
          'This form is unavailable. It may not have been published yet, or the link may be incorrect. Please contact the centre and the team will help you.',
          siteHref(params.slug, 'forms'),
          'View all forms'
        );
      }
      const form = page.form || {};
      const fields = (form.schema_json && form.schema_json.fields) || [];
      const payment = form.payment || {};
      const branding = page.branding || {};
      const org = page.organisation || {};
      const input = (field) => {
        const safeKey = /^[A-Za-z0-9_-]{1,60}$/.test(String(field.key || '')) ? field.key : 'field';
        const model = 'publicFormData.' + safeKey;
        const required = field.required ? ' required' : '';
        const key = R.attr(safeKey);
        const jsKey = R.jsString(safeKey);
        if (field.type === 'textarea') return '<textarea class="textarea" x-model="' + model + '"' + required + '></textarea>';
        if (field.type === 'radio') {
          return '<div class="radio-group">' + (field.options || []).map((option, index) =>
            '<label class="check"><input type="radio" name="' + key + '" value="' + R.attr(option) + '" x-model="' + model + '"' + (field.required && index === 0 ? ' required' : '') + '><span>' + R.esc(option) + '</span></label>'
          ).join('') + '</div>';
        }
        if (field.type === 'checkboxes') {
          return '<div class="radio-group">' + (field.options || []).map((option) =>
            '<label class="check"><input type="checkbox" value="' + R.attr(option) + '" :checked="(publicFormData.' + field.key + ' || []).includes(' + R.attr(JSON.stringify(option)) + ')" @change="togglePublicChoice(\'' + key + '\', ' + R.attr(JSON.stringify(option)) + ', $event.target.checked)"><span>' + R.esc(option) + '</span></label>'
          ).join('') + '</div>';
        }
        if (field.type === 'select') return '<select class="select" x-model="' + model + '"' + required + '><option value="">Select…</option>' + (field.options || []).map((o) => '<option value="' + R.attr(o) + '">' + R.esc(o) + '</option>').join('') + '</select>';
        if (field.type === 'checkbox') {
          // Yes/no is a real choice, not a lone tick box. It stores "true" or
          // "false" so the API can coerce it to a boolean.
          return '<div class="radio-group">' +
            '<label class="check"><input type="radio" name="' + key + '" value="true" x-model="' + model + '"' + required + '><span>Yes</span></label>' +
            '<label class="check"><input type="radio" name="' + key + '" value="false" x-model="' + model + '"><span>No</span></label>' +
            '</div>';
        }
        if (field.type === 'date') return '<input class="input" type="date" x-model="' + model + '"' + required + '>';
        if (field.type === 'number') return '<input class="input" type="number" x-model="' + model + '"' + required + '>';
        if (field.type === 'email') return '<input class="input" type="email" x-model="' + model + '"' + required + '>';
        if (field.type === 'phone') return '<input class="input" type="tel" x-model="' + model + '" autocomplete="tel"' + required + '>';
        if (field.type === 'file') {
          return '<div class="file-field">' +
            '<input class="input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.txt,.csv" @change="uploadPublicFormFile($event, ' + jsKey + ', ' + R.jsString(params.slug) + ', ' + R.jsString(params.formSlug) + ')">' +
            '<div class="hint" x-show="publicUploads[' + jsKey + ']">Uploading…</div>' +
            '<div class="hint" x-show="publicFormData.' + safeKey + '"><a :href="publicFormData.' + field.key + '" target="_blank" rel="noopener">View uploaded file</a> · <button type="button" class="btn btn-sm btn-ghost" @click="removePublicFormFile(\'' + jsKey + '\')">Remove</button></div>' +
            '</div>';
        }
        if (field.type === 'signature') return '<input class="input" type="text" x-model="' + model + '" autocomplete="name" placeholder="Type your full name to sign"' + required + '>';
        return '<input class="input" type="text" x-model="' + model + '"' + required + '>';
      };
      const hasEmailField = fields.some((field) => field.type === 'email');
      return '<div class="public site" ' + R.themeStyle(branding) + '>' +
        siteNav(params.slug, 'forms', org) +
        '<section class="site-section"><div class="site-wrap site-narrow">' +
        '<a href="' + R.attr(siteHref(params.slug, 'forms')) + '" class="muted small">← All forms</a>' +
        '<div style="margin-top:20px"><div class="site-eyebrow">Form</div></div>' +
        '<h1>' + R.esc(form.name) + '</h1>' + (form.description ? '<div class="site-form-description lede">' + R.richParagraphs(form.description) + '</div>' : '') +
        (payment.enabled
          ? '<div class="site-pay-summary" style="margin-top:12px">' + R.icon('credit-card') +
            '<span>' + R.esc(R.money(payment.amount, payment.currency || 'ZAR')) +
            (payment.required === false ? ' · optional payment' : ' · payment required') + ' · secure PayFast checkout</span></div>'
          : '') +
        '<div class="alert alert-success" x-show="publicResult" style="margin-top:12px"><i data-lucide="check-circle"></i><span x-text="publicResult"></span></div>' +
        '<div class="alert alert-danger" x-show="publicError" style="margin-top:12px"><i data-lucide="alert-circle"></i><span x-text="publicError"></span></div>' +
        '<div class="card glass site-form-card" style="margin-top:16px"><form @submit.prevent="submitPublicForm($event, ' + R.jsString(params.slug) + ', ' + R.jsString(params.formSlug) + ')">' +
        (fields.length ? fields.map((f) => '<div class="field"><label>' + R.esc(f.label) + (f.required ? ' *' : '') + '</label>' + input(f) + (f.helpText ? '<div class="hint">' + R.esc(f.helpText) + '</div>' : '') + '</div>').join('') : '<p class="muted">This form has no fields yet.</p>') +
        (payment.enabled && payment.available && !hasEmailField
          ? '<div class="form-grid"><div class="field"><label>Email for the receipt</label><input class="input" type="email" x-model="publicPayerEmail" placeholder="you@example.com"></div>' +
            '<div class="field"><label>Name on the payment</label><input class="input" x-model="publicPayerName" placeholder="Your name"></div></div>'
          : '') +
        '<div class="field span-2" style="position:absolute;left:-9999px" aria-hidden="true"><label>Website</label><input class="input" tabindex="-1" autocomplete="off" x-model="publicFormData.website"></div>' +
        '<button class="btn btn-primary" type="submit">' + (payment.enabled && payment.available ? 'Submit and pay' : 'Submit') + '</button>' +
        '</form>' +
        (payment.enabled && !payment.available
          ? '<div class="alert alert-warning" style="margin-top:12px"><i data-lucide="alert-triangle"></i><span>Online payment is not available yet. Submit the form and the centre will send a payment link.</span></div>'
          : '') +
        '<div x-show="publicCheckout" style="margin-top:12px"><button type="button" class="btn btn-primary" @click="submitCheckout(publicCheckout)">' + R.icon('credit-card') + ' Pay now with PayFast</button></div>' +
        '</div>' +
        '</div></section>' + siteFooter(params.slug, org, {}) + '</div>';
    }
  };

  V.resetPassword = {
    load(ctx) {
      ctx.resetDone = false;
      ctx.resetError = null;
      return { token: (ctx.query && ctx.query.token) || '' };
    },
    render(ctx, params, page) {
      const body = page.token
        ? '<div class="alert alert-success" x-show="resetDone"><i data-lucide="check-circle"></i><span>Your password has been changed. You can now sign in.</span></div>' +
          '<div class="alert alert-danger" x-show="resetError" style="margin-top:10px"><i data-lucide="alert-circle"></i><span x-text="resetError"></span></div>' +
          '<form @submit.prevent="submitResetPassword($event)" x-show="!resetDone">' +
          '<div class="field"><label for="reset-password">New password</label><input class="input" id="reset-password" name="password" type="password" autocomplete="new-password" minlength="10" required placeholder="10+ chars, upper & lower case, number, symbol"></div>' +
          '<div class="field"><label for="reset-confirm">Confirm password</label><input class="input" id="reset-confirm" name="confirm" type="password" autocomplete="new-password" minlength="10" required></div>' +
          '<button class="btn btn-primary btn-block" type="submit">Choose new password</button></form>' +
          '<div class="row" style="margin-top:14px"><a class="muted small" href="#/login" x-show="resetDone">Go to sign in →</a></div>'
        : '<div class="alert alert-warning"><i data-lucide="alert-triangle"></i><span>This reset link is missing its token. Request a new link from the sign-in page.</span></div>' +
          '<a class="btn btn-primary" href="#/login">Back to sign in</a>';
      return platformShell(ctx, platformNav(ctx) +
        '<section class="public-section" style="max-width:520px;margin:40px auto"><h1>Choose a new password</h1><p class="lede">Use 10+ characters with upper and lower case, a number and a symbol. Signing in elsewhere will be required again.</p>' +
        '<div class="card glass" style="margin-top:16px">' + body + '</div></section>');
    }
  };

  V.acceptInvite = {
    load(ctx) {
      ctx.inviteDone = false;
      ctx.inviteError = null;
      return { token: (ctx.query && ctx.query.token) || '' };
    },
    render(ctx, params, page) {
      const body = page.token
        ? '<div class="alert alert-success" x-show="inviteDone"><i data-lucide="check-circle"></i><span>Your account is ready. Sign in with your email and new password.</span></div>' +
          '<div class="alert alert-danger" x-show="inviteError" style="margin-top:10px"><i data-lucide="alert-circle"></i><span x-text="inviteError"></span></div>' +
          '<form @submit.prevent="submitAcceptInvite($event)" x-show="!inviteDone">' +
          '<div class="field"><label for="invite-name">Your name</label><input class="input" id="invite-name" name="displayName" autocomplete="name" required placeholder="How your name appears in the centre"></div>' +
          '<div class="field"><label for="invite-password">Password</label><input class="input" id="invite-password" name="password" type="password" autocomplete="new-password" minlength="10" required placeholder="10+ chars, upper & lower case, number, symbol"></div>' +
          '<div class="field"><label for="invite-confirm">Confirm password</label><input class="input" id="invite-confirm" name="confirm" type="password" autocomplete="new-password" minlength="10" required></div>' +
          '<button class="btn btn-primary btn-block" type="submit">Accept invitation</button></form>' +
          '<div class="row" style="margin-top:14px"><a class="muted small" href="#/login" x-show="inviteDone">Go to sign in →</a></div>'
        : '<div class="alert alert-warning"><i data-lucide="alert-triangle"></i><span>This invitation link is missing its token. Ask the centre administrator to send a new invitation.</span></div>' +
          '<a class="btn btn-primary" href="#/login">Back to sign in</a>';
      return platformShell(ctx, platformNav(ctx) +
        '<section class="public-section" style="max-width:520px;margin:40px auto"><h1>Join your centre</h1><p class="lede">Set your name and a password to activate your Re-EL ECD account.</p>' +
        '<div class="card glass" style="margin-top:16px">' + body + '</div></section>');
    }
  };

  V.signup = {
    async load(ctx) {
      ctx.signupBusy = false;
      ctx.signupError = null;
      ctx.signupDone = false;
      ctx.signupStep = 1;
      ctx.signupForm = { centreName: '', ownerName: '', ownerEmail: '', password: '', confirm: '', planKey: '', includeSetup: false, agreed: false, website: '' };
      try {
        const payload = await R.api('GET', '/public/platform');
        const data = (payload && payload.data) || {};
        ctx.signupEnabled = data.allowTenantSignup === true;
        ctx.signupPlans = Array.isArray(data.plans) ? data.plans : [];
        // Always start on a plan, the trial and the plan limits need a real
        // subscription row from the first day.
        if (ctx.signupPlans.length && !ctx.signupForm.planKey) {
          ctx.signupForm.planKey = ctx.signupPlans[0].plan_key;
        }
      } catch {
        ctx.signupEnabled = false;
        ctx.signupPlans = [];
      }
      return {};
    },
    render(ctx, params, page) {
      const enabled = ctx.signupEnabled === true;
      const storageText = (bytes) => {
        const value = Number(bytes || 0);
        if (!value) return 'Unlimited storage';
        const gb = 1024 * 1024 * 1024;
        const mb = 1024 * 1024;
        if (value >= gb) return R.number(Math.round(value / gb * 10) / 10) + ' GB storage';
        if (value >= mb) return R.number(Math.round(value / mb * 10) / 10) + ' MB storage';
        return R.number(Math.round(value / 1024)) + ' KB storage';
      };
      const featureText = (key) => {
        const labels = { attendance: 'Attendance', assessments: 'Assessments', parent_portal: 'Parent portal', finance: 'Fees & finance' };
        return labels[key] || R.titleCase(String(key).replace(/_/g, ' '));
      };
      const planCards = (ctx.signupPlans || []).map((p) => {
        const key = R.attr(p.plan_key);
        const selected = "signupForm.planKey === '" + key + "'";
        const chips = [
          '<span class="upgrade-feature"><i data-lucide="users"></i><span>' + (p.max_learners ? R.number(p.max_learners) + ' learners' : 'Unlimited learners') + '</span></span>',
          '<span class="upgrade-feature"><i data-lucide="user-round"></i><span>' + (p.max_staff ? R.number(p.max_staff) + ' staff members' : 'Unlimited staff') + '</span></span>',
          '<span class="upgrade-feature"><i data-lucide="hard-drive"></i><span>' + R.esc(storageText(p.max_storage_bytes)) + '</span></span>'
        ].concat((p.features || []).map((f) =>
          '<span class="upgrade-feature"><i data-lucide="check"></i><span>' + R.esc(featureText(f)) + '</span></span>'));
        return '<button type="button" class="upgrade-plan" :class="{ selected: ' + selected + ' }" ' +
          '@click="signupForm.planKey = \'' + key + '\'" :aria-pressed="' + selected + '">' +
          '<div class="upgrade-plan-top"><div class="upgrade-plan-identity">' +
            '<div class="upgrade-plan-name"><span>' + R.esc(p.name) + '</span>' +
              '<span class="upgrade-check" x-show="' + selected + '"><i data-lucide="check"></i></span></div>' +
            '<p class="upgrade-plan-desc">' + R.esc(p.description || 'A calm, capable plan for growing centres.') + '</p>' +
          '</div><div class="upgrade-plan-price">' +
            '<div><strong>' + R.esc(R.money((p.checkout && p.checkout.monthly && p.checkout.monthly.total) || p.monthly_price, p.currency || 'ZAR')) + '</strong> <span>/ month</span></div>' +
            '<div class="upgrade-price-detail">' +
              (p.checkout && p.checkout.monthly && p.checkout.monthly.fee
                ? 'Includes ' + R.esc(R.money(p.checkout.monthly.fee, p.currency || 'ZAR')) + ' ' + R.esc(p.checkout.feeLabel || 'processing') + ' fee · base '
                : 'Base ') + R.esc(R.money(p.monthly_price, p.currency || 'ZAR')) +
            '</div></div></div>' +
          '<div class="upgrade-features">' + chips.join('') + '</div>' +
          '<div class="upgrade-plan-foot"><span x-text="' + selected + ' ? \'Selected plan\' : \'Choose ' + R.esc(p.name) + '\'"></span>' +
            '<i data-lucide="arrow-right"></i></div></button>';
      }).join('');

      const passwordRuleRows = [
        { label: 'At least 10 characters', expr: "(signupForm.password || '').length >= 10" },
        { label: 'One uppercase letter', expr: "/[A-Z]/.test(signupForm.password || '')" },
        { label: 'One lowercase letter', expr: "/[a-z]/.test(signupForm.password || '')" },
        { label: 'One number', expr: "/\\d/.test(signupForm.password || '')" },
        { label: 'One symbol (! @ # …)', expr: "/[^A-Za-z0-9]/.test(signupForm.password || '')" },
        { label: 'Not your email address', expr: "!(signupForm.ownerEmail && signupForm.password && signupForm.password.toLowerCase().includes(signupForm.ownerEmail.toLowerCase()))" }
      ].map((rule) =>
        '<div class="signup-strength" :class="{ ok: ' + rule.expr + ' }"><i data-lucide="check"></i><span>' + R.esc(rule.label) + '</span></div>').join('');

      const steps = [
        { n: 1, label: 'Your centre', icon: 'school' },
        { n: 2, label: 'Your account', icon: 'user' },
        { n: 3, label: 'Secure access', icon: 'lock' },
        { n: 4, label: 'Plan & confirm', icon: 'sparkles' }
      ];

      const stepper = '<div class="signup-stepper" aria-label="Signup progress">' +
        steps.map((st) => (
          '<div class="signup-step-item" :class="{ active: signupStep === ' + st.n + ', done: signupStep > ' + st.n + ' }">' +
            '<div class="signup-step-dot">' +
              '<span x-show="signupStep <= ' + st.n + '">' + st.n + '</span>' +
              '<i data-lucide="check" x-show="signupStep > ' + st.n + '" x-cloak></i>' +
            '</div>' +
            '<div class="signup-step-label">' + R.esc(st.label) + '</div>' +
          '</div>' + (st.n < 4 ? '<div class="signup-step-line" :class="{ done: signupStep > ' + st.n + ' }"></div>' : '')
        )).join('') +
      '</div>';

      const success = '' +
        '<div class="signup-success" x-show="signupDone" x-cloak>' +
          '<div class="signup-success-icon"><i data-lucide="party-popper"></i></div>' +
          '<h2>Your centre is ready</h2>' +
          '<p class="muted">Welcome to Re-EL ECD. Your workspace for <strong x-text="signupForm.centreName || \'your centre\'"></strong> has been created and a 30-day trial on your chosen plan has started. We sent a verification link to your email, open it before signing in.</p>' +
          '<div class="card" style="text-align:left;margin:16px 0;background:var(--surface-2)">' +
            '<div class="kpi-list">' +
              '<div class="kpi-row"><span class="kpi-label">Sign-in email</span><span class="kpi-value" x-text="signupForm.ownerEmail"></span></div>' +
              '<div class="kpi-row"><span class="kpi-label">Trial plan</span><span class="kpi-value" x-text="signupPlanName()"></span></div>' +
              '<div class="kpi-row"><span class="kpi-label">Role</span><span class="kpi-value">Owner / principal</span></div>' +
              '<div class="kpi-row"><span class="kpi-label">Next step</span><span class="kpi-value">Sign in and invite your team</span></div>' +
              '<div class="kpi-row" x-show="signupForm.includeSetup"><span class="kpi-label">Setup package</span><span class="kpi-value">R700 once-off launch package selected</span></div>' +
            '</div>' +
          '</div>' +
          '<a class="btn btn-primary btn-block" href="#/login"><i data-lucide="log-in"></i> Go to sign in</a>' +
          '<p class="muted small" style="margin-top:10px">A welcome email is on its way to <span x-text="signupForm.ownerEmail"></span>.</p>' +
        '</div>';

      const journey = '' +
        stepper +
        '<div class="alert alert-danger" x-show="signupError" style="margin-top:14px"><i data-lucide="alert-circle"></i><span x-text="signupError"></span></div>' +
        '<form @submit.prevent="submitSignup($event)" x-show="!signupDone" class="signup-form" novalidate>' +
          '<div style="position:absolute;left:-9999px" aria-hidden="true"><label>Website</label><input class="input" name="website" tabindex="-1" autocomplete="off" x-model="signupForm.website"></div>' +

          '<section class="signup-panel" x-show="signupStep === 1">' +
            '<h3>Tell us about your centre</h3>' +
            '<p class="muted small">This is how your workspace will be named. You can update details later in settings.</p>' +
            '<div class="field"><label for="signup-centre">Centre name <span class="req">*</span></label><input class="input" id="signup-centre" name="centreName" autocomplete="organization" required minlength="2" maxlength="200" placeholder="e.g. Little Sprouts Early Learning" x-model="signupForm.centreName"></div>' +
            '<div class="signup-hint"><i data-lucide="info"></i><span>We’ll create a secure workspace for attendance, learning, families and daily operations.</span></div>' +
          '</section>' +

          '<section class="signup-panel" x-show="signupStep === 2" x-cloak>' +
            '<h3>Create your account</h3>' +
            '<p class="muted small">You’ll be the owner of this workspace and can invite teachers and staff.</p>' +
            '<div class="field"><label for="signup-owner">Your full name <span class="req">*</span></label><input class="input" id="signup-owner" name="ownerName" autocomplete="name" required minlength="2" maxlength="120" placeholder="Owner / principal name" x-model="signupForm.ownerName"></div>' +
            '<div class="field"><label for="signup-email">Work email <span class="req">*</span></label><input class="input" id="signup-email" name="ownerEmail" type="email" autocomplete="email" required placeholder="you@centre.co.za" x-model="signupForm.ownerEmail"><div class="hint">You’ll use this to sign in.</div></div>' +
          '</section>' +

          '<section class="signup-panel" x-show="signupStep === 3" x-cloak>' +
            '<h3>Secure your access</h3>' +
            '<p class="muted small">Choose a strong password to protect your centre’s information.</p>' +
            '<div class="field"><label for="signup-password">Password <span class="req">*</span></label><input class="input" id="signup-password" name="password" type="password" autocomplete="new-password" minlength="10" required placeholder="10+ chars, upper & lower case, number, symbol" x-model="signupForm.password">' +
              '<div class="signup-rules">' + passwordRuleRows + '</div>' +
            '</div>' +
            '<div class="field"><label for="signup-confirm">Confirm password <span class="req">*</span></label><input class="input" id="signup-confirm" name="confirm" type="password" autocomplete="new-password" minlength="10" required placeholder="Re-enter password" x-model="signupForm.confirm">' +
              '<div class="signup-strength" :class="{ ok: signupForm.confirm && signupForm.password === signupForm.confirm, warn: signupForm.confirm && signupForm.password !== signupForm.confirm }"><i data-lucide="check-circle"></i><span x-text="signupForm.confirm && signupForm.password !== signupForm.confirm ? \'Passwords do not match yet\' : \'Passwords match\'"></span></div>' +
            '</div>' +
          '</section>' +

          '<section class="signup-panel" x-show="signupStep === 4" x-cloak>' +
            '<h3>Choose a plan & confirm</h3>' +
            '<p class="muted small">Every plan starts with a 30-day trial. You can change plans anytime in Settings.</p>' +
            '<div class="signup-plan-label">Plan (30-day trial)</div>' +
            '<div class="upgrade-plans signup-plans" role="group" aria-label="Choose a plan">' + planCards + '</div>' +
            '<p class="signup-price-note"><i data-lucide="info"></i> The amount shown is what PayFast charges for a month of the plan, including the online processing fee (base price shown underneath). You are not charged during the 30-day trial.</p>' +
            '<div class="card" style="margin-top:12px;background:var(--surface-2)">' +
              '<label class="check-row" style="align-items:flex-start;gap:10px;margin:0">' +
                '<input type="checkbox" name="includeSetup" x-model="signupForm.includeSetup" style="margin-top:3px">' +
                '<span>' +
                  '<span class="strong">Add the R700 once-off setup &amp; launch package <span class="badge badge-muted">Optional</span></span>' +
                  '<div class="muted small" style="margin-top:4px">Includes 3 days staff training, platform setup, public website setup, curriculum template, module templates, activities templates, and launch marketing. If selected, it will be added to your billing so you can pay it in-app (R700 base + secure online processing when paying by card).</div>' +
                  '<div class="muted small" style="margin-top:4px">Optional, your workspace is created either way. If you skip it now, contact support to arrange it later.</div>' +
                '</span>' +
              '</label>' +
            '</div>' +
            '<div class="card signup-review">' +
              '<div class="strong" style="margin-bottom:8px">Review your details</div>' +
              '<div class="kpi-list">' +
                '<div class="kpi-row"><span class="kpi-label">Centre</span><span class="kpi-value" x-text="signupForm.centreName || \', \'"></span></div>' +
                '<div class="kpi-row"><span class="kpi-label">Owner</span><span class="kpi-value" x-text="signupForm.ownerName || \', \'"></span></div>' +
                '<div class="kpi-row"><span class="kpi-label">Email</span><span class="kpi-value" x-text="signupForm.ownerEmail || \', \'"></span></div>' +
                '<div class="kpi-row"><span class="kpi-label">Plan</span><span class="kpi-value" x-text="signupPlanName()"></span></div>' +
                '<div class="kpi-row"><span class="kpi-label">R700 setup package</span><span class="kpi-value" x-text="signupForm.includeSetup ? \'Yes, R700 once-off (added to billing)\' : \'Not now (optional)\'"></span></div>' +
              '</div>' +
            '</div>' +
            '<label class="check-row" style="margin-top:12px"><input type="checkbox" name="agreed" x-model="signupForm.agreed"> <span>I accept the <a href="#/legal/terms" target="_blank">Terms of Service</a>, <a href="#/legal/privacy" target="_blank">Privacy Policy</a> and <a href="#/legal/data-processing-agreement" target="_blank">Operator / Data Processing Agreement</a>, and I confirm I may accept on behalf of this centre.</span></label>' +
          '</section>' +

          '<div class="signup-actions">' +
            '<button type="button" class="btn btn-secondary" @click="signupBack()" x-show="signupStep > 1"><i data-lucide="arrow-left"></i> Back</button>' +
            '<span class="row-end"></span>' +
            '<button type="button" class="btn btn-primary" @click="signupNext()" x-show="signupStep < 4">Continue <i data-lucide="arrow-right"></i></button>' +
            '<button type="submit" class="btn btn-primary" x-show="signupStep === 4" :disabled="signupBusy"><span class="spinner" x-show="signupBusy" style="width:15px;height:15px"></span><span x-text="signupBusy ? \'Creating your workspace…\' : \'Create my centre\'"></span></button>' +
          '</div>' +
        '</form>' + success;

      const body = enabled
        ? journey
        : '<div class="alert alert-info"><i data-lucide="info"></i><span>New centres are currently created by invitation. Contact Re-EL ECD and we will set up your workspace.</span></div>' +
          '<a class="btn btn-primary" href="#/login">Back to sign in</a>';

      return platformShell(ctx, platformNav(ctx) +
        '<div class="signup-page-bg">' +
          '<section class="public-section signup-section" style="max-width:860px;margin:0 auto">' +
            '<h1>Create your centre</h1><p class="lede">Set up your Re-EL ECD workspace in a few simple steps. Start a 30-day trial, you’ll be the owner and can invite your team.</p>' +
            '<div class="card glass signup-card" style="margin-top:16px">' + body + '</div>' +
            '<div class="row" style="margin-top:12px;justify-content:center"><a class="muted small signup-backlink" href="#/login">Already have an account? Sign in</a></div>' +
          '</section>' +
        '</div>');
    }
  };

  V.platformHome = {
    async load(ctx) {
      try {
        const payload = await R.api('GET', '/public/platform');
        const data = (payload && payload.data) || {};
        ctx.signupEnabled = data.allowTenantSignup === true;
        ctx.platformPlans = Array.isArray(data.plans) ? data.plans : [];
      } catch {
        ctx.signupEnabled = ctx.signupEnabled || false;
        ctx.platformPlans = ctx.platformPlans || [];
      }
      const site = String(window.REEL_SITE_BASE || 'https://ecd.re-el.co.za').replace(/\/+$/, '');
      const image = site + '/assets/branding/logo-re-el-ecd.png';
      return {
        seo: {
          title: 'Re-EL ECD | Run your ECD centre with calm, clarity and care',
          description: 'Re-EL ECD brings attendance and safe gate collection, teaching and curriculum, family communication, admissions and daily operations into one simple workspace for South African early childhood development centres.',
          keywords: ['early childhood development', 'ECD software', 'daycare management', 'preschool software', 'South Africa', 'learner attendance', 'parent communication'],
          image,
          organisationName: 'Re-EL ECD',
          canonical: site + '/',
          schema: {
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'Organization', name: 'Re-EL ECD', url: site + '/', logo: image,
                description: 'An early childhood development management platform for South African daycare centres.',
                sameAs: ['https://www.facebook.com/reel.ecd', 'https://www.linkedin.com/company/re-el-ecd/']
              },
              {
                '@type': 'WebSite', name: 'Re-EL ECD', url: site + '/',
                publisher: { '@type': 'Organization', name: 'Re-EL ECD' }, inLanguage: 'en-ZA'
              },
              {
                '@type': 'SoftwareApplication', name: 'Re-EL ECD', applicationCategory: 'BusinessApplication',
                operatingSystem: 'Web', url: site + '/', offers: { '@type': 'Offer', price: '0', priceCurrency: 'ZAR' }
              }
            ]
          }
        }
      };
    },
    render(ctx) {
      const canSignup = ctx.signupEnabled === true;
      const startHref = canSignup ? '#/signup' : '#/signup';
      const startLabel = 'Start your 30-day trial';

      const hero = '' +
        '<section class="home-hero home-hero-bg">' +
          '<div class="home-hero-copy">' +
            '<span class="badge badge-green">Built for South African ECD centres</span>' +
            '<h1>Run your ECD centre with calm, clarity and care.</h1>' +
            '<p class="lede">Re-EL ECD brings attendance and safe gate collection, teaching and curriculum, family communication, admissions and daily operations into one simple workspace, so you spend less time on admin and more time with children.</p>' +
            '<div class="site-actions" style="margin-top:18px">' +
              '<a class="btn btn-primary" href="' + startHref + '">' + R.icon('sparkles') + ' ' + startLabel + '</a>' +
              '<a class="btn btn-secondary" href="#/login">' + R.icon('log-in') + ' Sign in</a>' +
              '<a class="btn btn-ghost" href="#/?section=setup">See the R700 setup</a>' +
            '</div>' +
            '<div class="home-proof muted small"><span>' + R.icon('shield-check') + ' Custody-aware gate & register</span><span>' + R.icon('book-open') + ' Curriculum, guides & evidence</span><span>' + R.icon('users') + ' Parent engagement</span></div>' +
          '</div>' +
          '<div class="home-hero-art card glass">' +
            '<div class="home-mock">' +
              '<div class="home-mock-row"><span class="dot" style="background:#3A7D44"></span><span class="strong">Today at your centre</span><span class="row-end badge badge-green">Live</span></div>' +
              '<div class="home-mock-grid">' +
                '<div class="home-mock-stat"><div class="kpi-label">Present</div><div class="kpi-value">18 / 22</div></div>' +
                '<div class="home-mock-stat"><div class="kpi-label">Gate releases</div><div class="kpi-value">Verified</div></div>' +
                '<div class="home-mock-stat"><div class="kpi-label">Lesson blocks</div><div class="kpi-value">On track</div></div>' +
                '<div class="home-mock-stat"><div class="kpi-label">Family updates</div><div class="kpi-value">Ready</div></div>' +
              '</div>' +
              '<div class="home-mock-list">' +
                '<div class="home-mock-item">' + R.icon('door-open') + '<span>Secure check-in & collection at the gate</span></div>' +
                '<div class="home-mock-item">' + R.icon('presentation') + '<span>Interactive lessons, whiteboards & guides</span></div>' +
                '<div class="home-mock-item">' + R.icon('heart-handshake') + '<span>Daily reports and moments for families</span></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>';

      const features = [
        ['door-open', 'Safe attendance & gate', 'One centre QR for verified check-in, check-out and collection with audited custody and collector codes.'],
        ['sun', '“Today” teaching workspace', 'A single home for the day: timeline, people, up-next, in-flow evidence, wrap-up and report shortcuts.'],
        ['book-open', 'Curriculum & lesson guides', 'Plans, modules, activities and step-by-step guides ready to teach, plus objectives and evidence.'],
        ['presentation', 'Whiteboards & live activities', 'Infinite canvases and interactive polls, questions and activities for engaging lessons.'],
        ['users', 'Families in the loop', 'Parent portal for updates, daily reports, moments, forms and clear communication.'],
        ['wallet', 'Admissions & operations', 'Enquiries, enrolment, staff, tasks, finance basics and reports in one place.']
      ].map((f) => '<div class="card glass home-feature"><div class="home-feature-icon">' + R.icon(f[0]) + '</div><h3>' + R.esc(f[1]) + '</h3><p class="muted small">' + R.esc(f[2]) + '</p></div>').join('');

      const setupItems = [
        ['graduation-cap', '3 days staff training', 'Hands-on, practical training so your team is confident using Re-EL ECD in daily routines.'],
        ['settings', 'Platform setup', 'Your centre configured: branches, classrooms, roles, registers and day-to-day workflows ready to go.'],
        ['globe', 'Public website setup', 'A professional centre website set up for enquiries and families to find and trust you.'],
        ['book-open', 'Curriculum template', 'A structured curriculum framework to plan learning outcomes and guide teaching.'],
        ['blocks', 'Module templates', 'Ready-to-use learning modules you can adapt to your themes and age groups.'],
        ['puzzle', 'Activities templates', 'Activity templates to plan engaging, developmentally appropriate experiences.'],
        ['megaphone', 'Launch marketing', 'Launch support to introduce your centre and new digital experience to families.']
      ].map((i) => '<div class="home-setup-item"><div class="home-setup-icon">' + R.icon(i[0]) + '</div><div><div class="strong">' + R.esc(i[1]) + '</div><div class="muted small">' + R.esc(i[2]) + '</div></div></div>').join('');

      const setup = '' +
        '<section class="home-section" id="setup">' +
          '<div class="home-section-head"><span class="badge badge-sun">Once-off launch package</span><h2>Get set up properly for R700</h2><p class="lede">A once-off <strong>R700 setup fee</strong> covers everything you need to launch with confidence, training, configuration and ready-to-use content, so your centre is up and running from day one.</p></div>' +
          '<div class="home-setup card glass">' +
            '<div class="home-setup-price">' +
              '<div class="home-setup-price-bg" aria-hidden="true"></div>' +
              '<div class="home-setup-price-content">' +
                '<div class="home-price-tag"><span class="home-currency">R</span><span class="home-amount">700</span></div>' +
                '<div class="muted">once-off setup fee</div>' +
                '<div class="home-price-note">Everything included to launch your centre on Re-EL ECD</div>' +
                '<a class="btn btn-primary btn-block" style="margin-top:14px" href="' + startHref + '">' + R.icon('arrow-right') + ' ' + startLabel + '</a>' +
              '</div>' +
            '</div>' +
            '<div class="home-setup-list">' +
              '<div class="strong" style="margin-bottom:10px">What’s included</div>' +
              '<div class="home-setup-grid">' + setupItems + '</div>' +
            '</div>' +
          '</div>' +
          '<p class="muted small" style="margin-top:10px;text-align:center">The R700 is a once-off setup and launch fee. Ongoing platform access is billed separately on your chosen subscription plan (30-day trial available).</p>' +
        '</section>';

      const cta = '' +
        '<section class="home-section home-cta card glass">' +
          '<div><h2>Ready to simplify your ECD centre?</h2><p class="muted">Start a 30-day trial, set up with the R700 launch package, and bring your team, families and teaching into one place.</p></div>' +
          '<div class="site-actions"><a class="btn btn-primary" href="' + startHref + '">' + R.icon('sparkles') + ' ' + startLabel + '</a><a class="btn btn-secondary" href="#/login">Sign in</a></div>' +
        '</section>';

      const footer = '' +
        '<footer class="site-footer" style="margin-top:24px">' +
          '<div class="site-footer-grid">' +
            '<div><div class="row" style="gap:10px;margin-bottom:8px">' + platformLockup(ctx) + '</div><p class="muted small">A caring, all-in-one workspace for Early Childhood Development centres in South Africa.</p></div>' +
            '<div><div class="strong small">Product</div><div class="stack" style="margin-top:8px"><a href="#/">Home</a><a href="#/?section=setup">R700 setup &amp; launch</a><a href="#/signup">Get started</a><a href="#/login">Sign in</a></div></div>' +
            '<div><div class="strong small">Legal</div><div class="stack" style="margin-top:8px"><a href="#/legal/terms">Terms</a><a href="#/legal/privacy">Privacy</a><a href="#/legal/cookies">Cookies</a><a href="#/legal/safeguarding">Safeguarding</a></div></div>' +
          '</div>' +
          '<div class="muted small" style="margin-top:16px">© ' + new Date().getFullYear() + ' ' + R.esc(R.PLATFORM_BRAND.name) + '. All rights reserved.</div>' +
        '</footer>';

      const html = platformShell(ctx, platformNav(ctx) +
        '<main class="home-page">' + hero +
        '<section class="home-section"><div class="home-section-head"><h2>Everything your centre needs, in one place</h2><p class="lede">From the gate to the classroom to the family, built for the realities of South African ECD centres.</p></div><div class="home-features">' + features + '</div></section>' +
        setup + cta + footer +
        '</main>');

      // scroll to setup anchor if requested
      ctx.$nextTick && ctx.$nextTick(() => {
        const q = (location.hash.split('?')[1] || '');
        if (q.includes('section=setup')) { const el = document.getElementById('setup'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }
      });

      return html;
    }
  };


  /* --- Legal pages (South Africa) -----------------------------------------
   * Platform policies. These pages are templates for a South African SaaS
   * operator: POPIA, ECTA, CPA, PAIA and ECD-sector obligations are
   * referenced throughout. They are not legal advice. Before relying on
   * them in production the Information Officer details, registration
   * numbers and DSD/DOE registrations on a tenant site must be verified
   * by a South African attorney and kept current.
   */

  const LEGAL_ENTITY = 'Re-EL ECD Technologies (Pty) Ltd';
  const LEGAL_UPDATED = '5 December 2026';
  const LEGAL_NAV = [
    ['/legal', 'Legal hub'],
    ['/legal/terms', 'Terms of Service'],
    ['/legal/privacy', 'Privacy Policy'],
    ['/legal/cookies', 'Cookie Policy'],
    ['/legal/acceptable-use', 'Acceptable Use'],
    ['/legal/safeguarding', 'Safeguarding'],
    ['/legal/safeguarding-disclaimer', 'Safeguarding & operational disclaimer'],
    ['/legal/data-processing-agreement', 'Operator / Data Processing Agreement'],
    ['/legal/breach-response', 'Security incident & breach response'],
    ['/legal/security', 'Security & anti-scam'],
    ['/legal/subprocessors', 'Sub-processors']
  ];

  // Notices are rendered above the policy body. The DPA is deliberately
  // marked as an unreviewed draft until a South African attorney signs off.
  const LEGAL_NOTICES = {
    'breach-response': {
      tone: 'danger',
      text: 'OPERATIONAL TEMPLATE, not yet approved by a South African attorney or an appointed Information Officer. Use it as a prepared response plan, not as a substitute for legal advice or the Information Regulator’s current guidance.'
    },
    'data-processing-agreement': {
      tone: 'danger',
      text: 'DRAFT FOR LEGAL REVIEW, NOT YET REVIEWED BY A SOUTH AFRICAN ATTORNEY. This template must be reviewed, completed with the parties’ actual details and signed before it is relied on as an agreement. See the attorney review checklist in docs/legal-review.md.'
    },
    terms: {
      tone: 'info',
      text: 'Using Re-EL ECD does not register an ECD centre or certify legal compliance. South African government ECD registration is a separate process, see the Safeguarding & Operational Disclaimer.'
    },
    'safeguarding-disclaimer': {
      tone: 'info',
      text: 'This disclaimer forms part of the Terms of Service. The centre, not Re-EL ECD, remains responsible for supervising children and for meeting all regulatory requirements.'
    }
  };

  const LEGAL_PAGES = {
    terms: {
      title: 'Terms of Service',
      eyebrow: 'Terms',
      lede: 'The agreement between you, your centre and Re-EL ECD for using the platform.',
      intro: [
        'These Terms of Service (the “Terms”) govern your use of Re-EL ECD (the “Service”), provided by ' + LEGAL_ENTITY + ' (“we”, “us”). By creating an account, signing in, or using the Service you accept these Terms. If you use the Service for a centre, you warrant that you are authorised to bind that centre. If you do not agree, do not use the Service.',
        'This page is a general template in plain language for a South African operator. It is not legal advice. Have a South African attorney review these Terms for your exact facts before you rely on them.'
      ],
      sections: [
        ['1. The Service', ['Re-EL ECD is a multi-tenant software platform for early childhood development (ECD) centres: enrolments, attendance, learning records, parent communication, fees, media and a public website. Access is provided “as is” on a subscription basis. We do not provide childcare, medical advice, or early-learning assessment outcomes. All pedagogical, safeguarding, health and safety decisions remain those of the centre and its registered practitioners.', 'Re-EL ECD provides digital tools to support ECD administration and safeguarding procedures. The centre remains responsible for supervising children; for maintaining appropriate safeguarding policies and collection procedures; for ensuring that authorised collectors are correctly registered; and for ensuring that staff follow the centre’s established verification procedures. Re-EL ECD does not replace physical supervision, responsible staff or applicable regulatory requirements. The Safeguarding & Operational Disclaimer forms part of these Terms.',
        'Using Re-EL ECD does not automatically register an ECD centre or certify that it is legally compliant. South African Government requirements for ECD registration, including registration with the relevant provincial Department of Social Development or Department of Basic Education, and any other statutory approvals, are separate processes that remain the centre’s responsibility. Re-EL ECD is not a South African Government department and does not register, inspect or certify centres. Platform badges, registration-number fields and published website content are user-supplied and are not proof of registration. See the Safeguarding & Operational Disclaimer.', 'Where the centre determines why and how personal information is processed, the Operator / Data Processing Agreement applies in addition to the Privacy Policy.']],
        ['2. Who may use the Service', ['You must be 18 or older, or use the Service with a parent or guardian’s consent. Tenant staff must hold the role and permissions granted by the centre administrator. Parent accounts are limited to children linked to that account. Any use that breaches the Children’s Act 38 of 2005, the Domestic Violence Act, or applicable DSD/Department of Basic Education (DBE) requirements is prohibited (see Safeguarding).']],
        ['3. Accounts and security', ['You are responsible for keeping your credentials secret and for all activity under your account. Use a strong, unique password and enable MFA where offered. You must notify us and your centre administrator immediately if you suspect unauthorised use. We may suspend or terminate an account for a material breach, suspected fraud, unlawful use, or to protect children or the Service.']],
        ['4. Subscription, billing and taxes (South Africa)', ['Centres choose a plan (Seedling, Sapling or a custom plan) priced in rand (ZAR). Subscriptions are billed via PayFast or, where the centre collects fees through the platform, settled to the centre by EFT after deducting the platform fee disclosed in the centre’s fee settings. Prices are quoted exclusive of VAT; VAT, if applicable, will be charged at the prevailing rate (currently 15% for most domestic supplies) and reflected on a tax invoice. Past-due subscriptions may be suspended after reasonable notice. All fees are non-refundable once the billing period has started, except where the Consumer Protection Act 68 of 2008 (CPA) requires a refund or where we agree in writing.']],
        ['5. Your data and content', ['You own the data you enter (learner records, photos, documents). You grant us a limited licence to host, transmit and display it solely to operate the Service, provide support and comply with the law. We apply role-based access, tenant isolation and encryption, but you are the responsible party for the accuracy of the records you keep and for obtaining any required consents from parents/guardians (see Privacy Policy for POPIA processing). On termination you may export your data; we will delete residual copies within 30 days, subject to legal retention duties. Exports include sensitive personal information about children and families, store them securely.']],
        ['6. Acceptable use', ['You must not upload illegal, infringing or harmful content; attempt to access another tenant’s data; reverse-engineer, scrape or overload the Service; or use it to send spam or conduct fraud. Abusive behaviour may lead to immediate suspension and referral to the authorities. The Acceptable Use Policy gives the detailed rules.']],
        ['7. Platform support and “View as” access', ['To resolve a support case we may, on a short-lived and audited basis, impersonate a tenant user (“View as”). Every impersonation start and stop is written to the audit log with the acting administrator’s identity, and you can return to the platform console at any time. We do not read passwords, and we do not download data wholesale for our own purposes.']],
        ['8. Availability and liability', ['We aim for reliable service but do not guarantee uninterrupted availability. To the extent permitted by the CPA and the common law, our liability for any claim is limited to the fees you paid us in the three months before the claim, and we are not liable for indirect, consequential or loss-of-profit damages arising from use or non-use of the Service. Nothing in these Terms excludes liability for fraud, or for any liability that cannot be excluded under South African law.']],
        ['9. Termination', ['Either party may terminate a subscription on 30 days’ written notice (or immediately for a material breach). On termination, access ends, final fees fall due, and the export/delete duties in clause 5 apply. Survivals include amounts due, IP, confidentiality and liability clauses.']],
        ['10. Changes, law and disputes', ['We may update these Terms on reasonable notice; continued use is acceptance. These Terms are governed by the laws of the Republic of South Africa. Any dispute will first be addressed in good faith; if unresolved, it will be subject to the non-exclusive jurisdiction of the courts of the Republic of South Africa and, where the CPA applies, to the remedies it provides.']],
        ['11. Contact and company details', [LEGAL_ENTITY + ' · Registration 2026/000001/07 · South Africa. For legal notices: legal@re-el.co.za. For privacy: privacy@re-el.co.za (see Privacy Policy for the Information Officer). For billing: support@re-el.co.za.']]
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      eyebrow: 'POPIA',
      lede: 'How we process personal information in line with South Africa’s Protection of Personal Information Act (POPIA).',
      intro: [
        'This Privacy Policy explains how ' + LEGAL_ENTITY + ' (“we”) processes personal information as a responsible party under the Protection of Personal Information Act 4 of 2013 (POPIA). Centres using the Service are also responsible parties for the learner, guardian and staff information they enter; guardians and staff are data subjects for both. This policy is a template, not legal advice. Confirm the Information Officer details and keep this policy current with a South African attorney.'
      ],
      sections: [
        ['1. Who we are and who to contact', ['Responsible Party: ' + LEGAL_ENTITY + ' (registration 2026/000001/07), platform operator of Re-EL ECD. Information Officer (PAIA Manual s14): the Information Officer named in our PAIA Manual, reachable at privacy@re-el.co.za. We will respond to verified requests within a reasonable time and, where PAIA requires it, within the statutory period.']],
        ['2. What we process and why (POPIA s11–s12)', ['We process only what is needed for the purpose, under a lawful basis: consent, contract, legal obligation, legitimate interests, vital interests, or public interest. Categories: account identity (name, email, phone, avatar); centre and branch data; learner data (name, date of birth, learner reference, classroom, attendance, allergies/medical notes, photos); guardian and staff data; communications; financial data (invoices, PayFast references, never full card numbers); device, IP and audit logs; live lesson-slide answers given during interactive teaching (kept either anonymously as vote counts, or linked to a named child only for that child’s assessment evidence, at the teacher’s choice). Special personal information (health, biometrics, children’s data) is processed only with an applicable POPIA s27–s35 basis, normally explicit guardian consent, and with heightened safeguards.']],
        ['3. Children’s information', ['Children’s personal information is processed only where the parent/guardian has consented or another POPIA s35 basis applies, and only for enrolment, care, learning, safety and communication. Photos and videos are shared only with the consent recorded in the centre’s media settings. Guardians may withdraw consent at any time (withdrawal does not affect prior lawful processing). When a teacher runs a roster-named live check, each answer is treated as learning evidence for that child and feeds their development record, never shared with other families, never used to rank children; guardians may ask the centre to erase raw answers at any time (anonymous class aggregates cannot identify any child and are kept).']],
        ['4. Sharing and processors', ['We share information only as instructed by the centre or required by law. Service providers include Vercel and GitHub Pages (hosting), Neon PostgreSQL (database), Cloudflare R2 (media storage), Resend (email), textbee / Africa’s Talking / Twilio (opt-in SMS), PayFast (payments), browser push providers, Google Analytics 4 and Google Search Console (consent-gated aggregate analytics), Google Fonts and Open-Meteo (weather by configured location). Every operator is bound by contract to POPIA-grade confidentiality and security. We do not sell personal information. Cross-border transfers (s72) occur only under contract and for countries with substantially similar protection, or with your informed consent. The full list and the terms on which these providers process information are in the Operator / Data Processing Agreement.']],
        ['5. Security and breach notification (s19–s22)', ['We apply administrative, technical and physical safeguards proportionate to the risk: encryption in transit and at rest, role-based tenant isolation, audit logging, short-lived sessions and least-privilege access. If a breach is likely to cause serious harm we will notify the Information Regulator and affected data subjects without unreasonable delay, as POPIA requires.']],
        ['6. Retention', ['We keep information only as long as needed for the purpose or as required by law (for example tax and accounting records for five years under the Tax Administration Act, and ECD records under DSD requirements). Raw live-check answers in named sessions are deleted at most 24 months after they are captured; anonymous class aggregates are kept indefinitely and identify no one. Centres set their own retention; on termination we delete or anonymise residual copies within 30 days. Encrypted backups and nightly snapshots are retained for their ordinary cycle before they age out, and a full centre export can be requested from Settings → Data & backups at any time.']],
        ['7. Your POPIA rights', ['You may request access to, correction of, or deletion of your personal information; object to or restrict certain processing; request portability where applicable; and lodge a complaint with the Information Regulator (inforeg.org.za). To exercise a right contact the centre (for centre-held records) or privacy@re-el.co.za (for platform account data). We will verify identity before acting and may refuse a request only on a lawful POPIA ground.']],
        ['8. Marketing and cookies', ['We do not send marketing to parents without opt-in consent, and every message offers an opt-out. Cookies are described in our Cookie Policy. You can change your cookie choices at any time with the Cookie settings link in the footer, or clear cookies and storage in your browser.']],
        ['9. Changes', ['We will publish changes to this policy with a new “last updated” date and, for material changes, reasonable advance notice.']]
      ],
    },
    cookies: {
      title: 'Cookie Policy',
      eyebrow: 'Cookies',
      lede: 'Which cookies we use, why, and how to control them under POPIA.',
      intro: ['Re-EL ECD uses cookies and similar storage to keep you signed in, remember your workspace, and understand aggregate usage. This policy explains the categories, in line with POPIA s11 and the Electronic Communications and Transactions Act 25 of 2002 (ECTA).'],
      sections: [
        ['Essential (always on)', ['Session cookie (reel_session): keeps you signed in. CSRF cookie (reel_csrf): protects forms. Impersonation cookie (reel_impersonation, HttpOnly, 30 minutes): only present for audited support sessions. These are strictly necessary and do not require consent, but you can sign out to clear them.']],
        ['Functional (consent-based)', ['Preferences remembered on this device (theme, density and your last organisation) and downloads you explicitly save for offline use. These are stored only with your permission: choosing Essential only removes the stored preferences and cached offline data. Your queued offline changes are never deleted by this choice.']],
        ['Analytics (consent-based)', ['Anonymous, aggregate usage statistics that help us fix bugs and improve the product. We do not use advertising trackers, cross-site profiling, or sale of browsing data. You can allow or withdraw this consent at any time from Cookie settings in the footer, without affecting sign-in. Choosing Essential only turns analytics off immediately.']],
        ['Third-party and media', ['Videos and images load from our own hosted storage (Cloudflare R2 via media.re-el.co.za) or the centre’s configured public base. No social-media pixels are embedded on sign-in.']],
        ['Managing cookies', ['Most browsers let you block or delete cookies in Settings → Privacy. Blocking essential cookies will sign you out. Withdrawing consent for analytics is effective immediately; past lawful processing is unaffected. Use the Cookie settings link in the footer to reopen your choices at any time. Questions: privacy@re-el.co.za.']]
      ],
    },
    'acceptable-use': {
      title: 'Acceptable Use Policy',
      eyebrow: 'Acceptable use',
      lede: 'What you may and may not do on Re-EL ECD.',
      intro: ['This Acceptable Use Policy (AUP) forms part of the Terms of Service. It protects children, families and the shared platform. Breaches may lead to suspension and, where required, reporting to the authorities.'],
      sections: [
        ['1. Children and safeguarding come first', ['Never use the Service in a way that harms, exploits or sexualises a child, or that breaches the Children’s Act 38 of 2005. Do not attempt to access a child’s record unless you are that child’s parent/guardian or authorised staff. Report suspected abuse through your centre’s safeguarding lead and, where required, the Child Protection Register and SAPS processes, the Service does not replace those duties.']],
        ['2. Respect privacy and consent', ['Do not upload or share photos, medical details or other personal information without the required consent. Do not download bulk records for side purposes, scrape the Service, or share credentials. Treat POPIA special personal information (health, biometrics) as confidential.']],
        ['3. Platform integrity', ['Do not attempt to bypass tenant isolation or role-based permissions, reverse-engineer the Service, overload it (including bots and denial-of-service), or interfere with PayFast, email or storage providers. Do not upload malware, illegal content, or material that infringes copyright.']],
        ['4. Fair use of communication', ['Do not send spam, unsolicited marketing, or messages that misrepresent the centre. Parent communication must be truthful, non-discriminatory and respect opt-outs.']],
        ['5. Enforcement', ['We may warn, suspend, terminate or report breaches, and may preserve evidence for the authorities. You are liable for breaches by anyone using your account.']]
      ],
    },
    safeguarding: {
      title: 'Safeguarding and Child Protection Policy',
      eyebrow: 'Safeguarding',
      lede: 'How the platform and centres keep children safe, in line with South Africa’s Children’s Act and ECD duties.',
      intro: ['Re-EL ECD is software, not a childcare provider. This policy explains how the Service supports, but does not replace, a centre’s statutory safeguarding duties under the Children’s Act 38 of 2005, the Criminal Law (Sexual Offences) Act 32 of 2007, and applicable DSD/DBE Early Childhood Development requirements. Centres must adopt and publish their own safeguarding policy; this document is a platform template, not legal advice.'],
      sections: [
        ['1. Roles and responsibility', ['Each tenant centre must appoint a designated safeguarding lead and deputy, keep a current Child Protection Register check for all staff/volunteers, and ensure every adult working with children has been vetted and trained. Platform administrators enforce tenant-level access controls; they do not supervise children.']],
        ['2. Safe recruitment and training', ['Centres must verify identity, check the Child Protection Register and National Register for Sex Offenders where required, obtain police clearance where applicable, and complete induction covering abuse recognition, reporting, record-keeping and online safety. Re-EL ECD stores the resulting checks and expiry dates with role-gated visibility.']],
        ['3. Incident logging and reporting', ['The Health and Safety module logs incidents, corrective actions and follow-up with time-stamped audit trails. Suspected abuse must be reported immediately to the designated social worker and, where required, to SAPS and the DSD, not only recorded in the Service. The “View as” impersonation feature never delays a mandatory report.']],
        ['4. Health, food and premises safety', ['Centres must register and operate under DSD/DBE requirements for premises, staff-child ratios, nutrition (including the Regulations relating to Foodstuffs and the National Food Security duties), medication, transport, fire safety and emergency plans. The Service helps with checklists and records; compliance itself is the centre’s duty.']],
        ['5. Online and media safety', ['Photos and videos are shared only where the centre has recorded guardian consent, are stored on encrypted R2 with signed access, and are never used for platform marketing without separate written consent. Staff must not exchange private messages with children or store child images on personal devices.']],
        ['6. Review', ['This policy and each centre’s policy must be reviewed at least annually and after any incident. Workers who breach safeguarding rules may face disciplinary action, withdrawal of access, and referral to the authorities.']]
      ]
    },
    'safeguarding-disclaimer': {
      title: 'Safeguarding & Operational Disclaimer',
      eyebrow: 'Safeguarding',
      lede: 'Where the centre’s duties end and the Re-EL ECD platform begins, and what the platform does not do.',
      intro: [
        'Re-EL ECD provides digital tools to support ECD administration and safeguarding procedures. It is software used by a centre; it is not the centre, a childcare provider, a social worker, a regulator or a certifying authority.',
        'This disclaimer explains the relationship between the platform and the centre in plain language. It forms part of the Terms of Service and must be read with the Safeguarding and Child Protection Policy. It is not legal advice and does not replace a centre’s own policies or applicable law.'
      ],
      sections: [
        ['1. The centre remains responsible for supervising children', ['The ECD centre, its owner and its staff remain fully responsible for the physical supervision, care, safety and wellbeing of every child in their charge. No feature of Re-EL ECD, attendance registers, gate scans, authorised-collector records, incident logs, daily reports or alerts, constitutes supervision, and no notification sent by the platform should be treated as a substitute for an adult being present and attentive.']],
        ['2. The centre must maintain its own safeguarding policies and procedures', ['Each centre must adopt, publish, implement and regularly review appropriate safeguarding policies, child-protection procedures, health and safety rules, emergency plans and collection procedures, as required by the Children’s Act 38 of 2005 and applicable Department of Social Development (DSD) and Department of Basic Education (DBE) requirements. Re-EL ECD may store or display a centre’s procedures; it does not create, approve or enforce them.']],
        ['3. Authorised collectors must be correctly registered', ['The centre is responsible for keeping its list of authorised collectors accurate and current: names, relationship to the child, contact details, identity-verification policy and any expiry or withdrawal. A gate record showing a successful scan or sign-in is evidence of what the platform recorded, it is not proof that the correct person was handed the child, and it does not authorise a release on its own.']],
        ['4. Staff must follow the centre’s verification procedures', ['Staff must apply the centre’s established verification procedures every time, including checking identification, confirming collection permissions and following the centre’s escalation steps when a collector is unknown, unverified or disputed. The platform can prompt and log those steps; it cannot perform them. Staff must never bypass a verification step because the app shows a green check or a QR code.']],
        ['5. The platform does not replace people, supervision or the law', ['Re-EL ECD does not replace physical supervision, responsible and suitably vetted staff, professional judgement, mandatory reporting to the designated social worker, SAPS or the DSD, or any other applicable regulatory requirement. The Service does not make referrals, investigate allegations, determine whether abuse occurred, or decide whether a child is safe.']],
        ['6. No registration or compliance certification', ['Using Re-EL ECD does not automatically register an ECD centre, and does not certify that a centre is legally compliant. South African Government requirements for ECD registration, including registration with the relevant provincial Department of Social Development (DSD) or Department of Basic Education (DBE), compliance with registration regulations, and any municipal, health, fire or zoning approvals, are separate from this agreement and remain entirely the centre’s responsibility. Re-EL ECD is not a South African Government department, does not act for any department, and does not register, inspect or certify ECD centres. A badge, profile field, “registration number” entry or published website page created in the platform is user-supplied content; it is not a verification, endorsement or certificate issued by Re-EL ECD. Centres must verify their own registration status with the relevant authority and must not present platform content as proof of registration.']],
        ['7. What Re-EL ECD does provide', ['The platform provides record-keeping, reminders, audit trails, role-based access, notifications and reporting tools that can help a centre demonstrate its own procedures and identify gaps. Those tools are assists to administration, they are not a finding of compliance and do not shift any duty away from the centre.']],
        ['8. Reporting a safeguarding concern', ['Suspected abuse or an immediate risk to a child must be reported through the centre’s safeguarding lead and to the statutory authorities immediately, not only recorded in the platform. Re-EL ECD support staff can help restore access to records or investigate a technical fault, but cannot investigate a safeguarding allegation.']]
      ]
    },
    'data-processing-agreement': {
      title: 'Operator / Data Processing Agreement',
      eyebrow: 'POPIA · DRAFT',
      lede: 'The terms on which Re-EL ECD processes personal information on behalf of an ECD centre (POPIA “operator” agreement).',
      intro: [
        'This Operator / Data Processing Agreement (the “Agreement”) sets out how ' + LEGAL_ENTITY + ' (“Re-EL ECD”, “we”, “operator”) processes personal information on behalf of the ECD centre that subscribes to the Service (“the centre”, “responsible party”). It is entered into under the Protection of Personal Information Act 4 of 2013 (POPIA), in particular sections 19 and 20, and forms part of the Terms of Service.',
        'This document is a DRAFT TEMPLATE. It has not been reviewed by a South African attorney and is not legal advice. It must not be signed or relied upon until counsel has reviewed it against the parties’ actual facts, the sub-processor list has been confirmed, and the signature block has been completed.'
      ],
      sections: [
        ['1. Parties, roles and scope', ['The centre is the responsible party for the learner, guardian, staff and other personal information it captures into Re-EL ECD, and determines why and how that information is used. Re-EL ECD acts as operator (processor) and processes the information only on the centre’s documented instructions, as set out in this Agreement, the Terms of Service and the centre’s configured settings.', 'This Agreement applies to personal information processed through the Re-EL ECD web application and API, including information stored in the database, uploaded media, communications, audit logs and support access. Where Re-EL ECD determines the purpose of processing for its own account, for example platform account administration, security of its systems, billing and statutory record-keeping, it acts as an independent responsible party under the Privacy Policy.']],
        ['2. The centre’s lawful authority to collect children’s information', ['The centre warrants that it has the necessary permissions, lawful authority and POPIA basis to collect, use and disclose the personal information it enters into the Service, including information about children. This includes, where required, informed consent from a parent or guardian (or another basis permitted by POPIA section 35), compliance with the Children’s Act 38 of 2005, and any conditions attached to that consent.', 'The centre must collect only information it needs, tell data subjects (and guardians of children) what it is collecting and why, keep consent and withdrawal records current in the Service, and honour objections and withdrawals. The centre must not upload a child’s information where it lacks authority to do so, and must notify Re-EL ECD promptly if a consent or lawful basis falls away.', 'Re-EL ECD does not obtain consent on the centre’s behalf and does not verify the authenticity of a consent the centre records. The centre indemnifies Re-EL ECD against claims arising from a failure to obtain the required authority, to the extent permitted by law.']],
        ['3. Re-EL ECD’s responsibility for protecting information', ['Re-EL ECD must process personal information carefully, lawfully and only for the purposes in clause 4; keep it confidential; implement and maintain the security measures in clause 7; bind its personnel and sub-processors to equivalent confidentiality and security duties; and assist the centre, at the centre’s cost, with reasonable requests needed to comply with POPIA rights and obligations.', 'Re-EL ECD will not sell personal information, use it for its own marketing to children or families, or use it to train third-party artificial-intelligence models. Re-EL ECD will notify the centre without unreasonable delay if it becomes aware of a security compromise affecting centre information, and will cooperate with the centre’s investigation and any notification to the Information Regulator.']],
        ['4. Permitted purposes', ['Re-EL ECD may process personal information only to: (a) provide, host, operate and support the Service to the centre and its authorised users; (b) store, organise, display and transmit records the centre chooses to capture, including to parent/guardian accounts the centre has linked; (c) deliver operational messages the centre initiates (notifications, email and SMS) and record delivery status; (d) maintain security, prevent fraud and abuse, and investigate technical faults, including short-lived audited support impersonation; (e) process payments and subscriptions through the payment provider; (f) meet legal, tax, accounting and regulatory obligations; and (g) act on the centre’s further documented instructions.', 'Re-EL ECD will not process personal information for a materially different purpose without first notifying the centre and, where required by law, obtaining the centre’s agreement or a fresh lawful basis.']],
        ['5. Hosting providers and third-party services', ['The centre authorises Re-EL ECD to use the following categories of sub-processor to process personal information. The current list will be kept up to date by the operator and made available on request; the centre should check it before go-live.', ' Hosting and application: Vercel (API/serverless functions and scheduled jobs) and GitHub Pages or another static host for the web application; Neon PostgreSQL (managed database, including backups and point-in-time recovery).', ' File and media storage: Cloudflare R2. Media objects are served through signed, short-lived URLs; children’s photos are not exposed through a public bucket listing.', ' Communications: Resend (transactional email); textbee, Africa’s Talking or Twilio (SMS, used only where the centre has enabled opt-in notifications); Web Push via VAPID for browser notifications.', ' Payments: PayFast (hosted checkout and payment notifications). Re-EL ECD does not store complete card numbers; where a centre uses its own PayFast account, credentials are encrypted at rest.', ' Analytics and utilities: Google Analytics 4 (aggregated, consent-gated, with path sanitisation), Google Search Console verification, Google Fonts, and Open-Meteo (weather lookups by configured township; no child data is sent).', 'Sub-processors may process information in countries other than South Africa. Cross-border transfers will be governed by POPIA section 72 safeguards (for example contractual terms substantially similar to POPIA) or another lawful basis. The centre may object to a new sub-processor on reasonable grounds; the parties will then agree a workable alternative or the centre may terminate the affected Service on notice.']],
        ['6. Restrictions on access, sharing and disclosure', ['Access to personal information is limited to authorised Re-EL ECD personnel who need it for the purposes in clause 4, under role-based permissions and tenant isolation. Personnel are bound by written confidentiality obligations. Platform administrators do not have routine access to children’s records; where support requires access, it is time-limited, audited and attributed to the administrator.', 'Re-EL ECD will not disclose personal information to another tenant, to other parents, or to third parties except: on the centre’s instruction; to a sub-processor listed in clause 5 under an equivalent agreement; to law enforcement or a regulator where legally compelled; or to professional advisers under confidentiality, where necessary. Re-EL ECD will, where legally permitted, give the centre advance notice of a compelled disclosure. The centre must not share its credentials or allow another person to use its account.']],
        ['7. Security requirements', ['Re-EL ECD will maintain administrative, technical and physical safeguards appropriate to the risk, including: transport-layer security for data in transit; encryption at rest for secrets and encryption provided by managed database and storage services; role-based access control and tenant isolation; hashed passwords and optional multi-factor authentication; short-lived sessions, CSRF protection and login rate limiting; audit logging of material actions including impersonation; signed, short-lived URLs for stored objects; and restricted, monitored administrative access.', 'Re-EL ECD will review its controls at least annually, remediate material weaknesses without undue delay, and require sub-processors to maintain equivalent safeguards. The centre is responsible for its own device security, user training, password hygiene, permissions and the accuracy of the information it enters. Neither party will store personal information on unsecured personal devices or in unapproved third-party tools.']],
        ['8. Termination of a subscription', ['On expiry, cancellation or termination of a subscription, the centre’s active access to the Service ends and its data becomes unavailable through normal sign-in. Re-EL ECD will not delete the centre’s data immediately: it will keep it securely for a short transition window so the centre can export it, and will then delete or anonymise residual copies in accordance with clause 9, subject to legal retention duties.', 'Amounts due remain payable, and clauses relating to confidentiality, security, liability, data protection and dispute resolution survive termination. Suspension for non-payment or security reasons may be immediate where lawful and necessary to protect children or the Service.']],
        ['9. Export, retention and deletion', ['During the transition window the centre may export its records through Settings → Data & backups, which produces a full ZIP of CSV/JSON files for every record type plus a media manifest, with a signed link that expires after 24 hours. Per-resource CSV, XLSX and PDF exports remain available for quick one-off downloads. The centre may also schedule weekly or monthly exports. Exports contain sensitive personal information, including children’s records and medical notes, the centre must store them securely and delete them when no longer needed. Re-EL ECD will assist with a reasonable alternative export where the built-in tools are insufficient.', 'Retention is governed by the centre’s configured retention settings and by law. Tax and accounting records are retained for the statutory period (generally five years under the Tax Administration Act 28 of 2011); centre ECD records may be subject to DSD/DBE retention requirements. Anonymous aggregates that cannot identify a child may be kept. A centre may request erasure of a child’s live-check answers through the learner profile; audit and financial records are retained where law requires.',
        'Re-EL ECD will delete or anonymise residual personal information within 30 days after the end of the transition window, except for information it must keep by law or in immutable audit and backup copies, which will be deleted in the ordinary backup cycle. On written request, Re-EL ECD will confirm in writing when deletion is complete.']],
        ['10. Security incidents', ['A “security incident” means unauthorised access to, disclosure of, alteration or loss of personal information. The centre must notify Re-EL ECD without unreasonable delay at privacy@re-el.co.za if it suspects an incident involving the Service, and must provide the information Re-EL ECD reasonably needs to investigate.', 'Re-EL ECD will investigate promptly, take reasonable steps to contain and remediate the incident, keep the centre informed of material developments, and provide a written summary of the cause, scope and remediation when the investigation concludes. As operator, Re-EL ECD will immediately notify the affected centre of a suspected or confirmed compromise and provide the information the centre needs to meet its own POPIA duties. Where Re-EL ECD is itself the responsible party, it will notify the Information Regulator and affected data subjects without unreasonable delay as POPIA section 22 requires. The full Security Incident & Breach Response Procedure, including detection, containment, evidence preservation, notification and corrective actions, is published in the Legal hub. Re-EL ECD will not make public statements naming a centre without prior consultation, except where legally required.']],
        ['11. General', ['This Agreement is governed by the laws of the Republic of South Africa. It forms part of the Terms of Service; in the event of conflict on the processing of personal information, this Agreement prevails. Material changes will be notified in advance and published with a new “last updated” date.', 'The parties will attempt in good faith to resolve disputes before instituting proceedings. Nothing in this Agreement limits a data subject’s rights under POPIA or a party’s statutory duties.']],
        ['12. Signatures (complete after legal review)', ['centre: name ____________________ · role ____________________ · signature ____________________ · date __________', 'Re-EL ECD: name ____________________ · role ____________________ · signature ____________________ · date __________', 'Entity: ' + LEGAL_ENTITY + ' · Registration 2026/000001/07 (confirm with attorney) · Notices: legal@re-el.co.za · Privacy: privacy@re-el.co.za']]
      ]
    },
    'breach-response': {
      title: 'Security Incident & Breach Response Procedure',
      eyebrow: 'Security',
      lede: 'Exactly what happens if personal information is accessed without authorisation, and who must do what.',
      intro: [
        'This procedure explains how Re-EL ECD and an ECD centre respond when there are reasonable grounds to believe that learner, guardian or staff information has been accessed or acquired without authorisation (a “security compromise” under POPIA section 22).',
        'It is an operational template informed by the Information Regulator’s published guidance, including its Fact Sheet on Handling of Security Compromises (August 2025). It is not legal advice and must be approved by the centre’s Information Officer and reviewed by a South African attorney before adoption.'
      ],
      sections: [
        ['Who is responsible', ['The centre is the responsible party for the information it enters. Its Information Officer or Deputy must notify the Information Regulator and affected data subjects. Re-EL ECD is normally the operator: as soon as we are aware of a compromise affecting a centre, we notify that centre immediately and give it the information needed to report. Re-EL notifies the Regulator directly only where it is itself the responsible party, for example for its own account or billing data.', 'The clock starts when there are reasonable grounds to believe a compromise occurred, not when the investigation finishes. There is no risk threshold: the Regulator confirms that all security compromises must be reported.']],
        ['1. Detect and investigate', ['Record the time of discovery, who noticed it and what was observed. Appoint one incident lead and open an incident log. Establish what happened, which system and centre were involved, which categories of information were reachable, how many individuals could be affected and whether access is still active. Update the log as facts change, and investigate using read-only access so evidence is not contaminated.']],
        ['2. Restrict unauthorised access', ['Revoke the affected account’s sessions and any support impersonation, suspend the user (or the centre if scope is unclear), rotate exposed credentials and tokens, block the source at the edge, and patch the access path. Have a second person verify containment before declaring it closed. Do not delete records, wipe logs or rebuild systems before evidence is preserved.']],
        ['3. Preserve logs and evidence', ['Freeze and copy the relevant audit events, sessions, delivery logs, webhook events, telemetry, and application, database, storage and edge logs. Export them to dated immutable storage, record hashes and a chain of custody, and take a database snapshot before any destructive change. Access to evidence is limited to the incident team.']],
        ['4. Inform the affected centre', ['Re-EL writes to the centre’s owner/principal immediately, before the investigation is complete, with what happened and when, the systems involved, the categories of information that may have been accessed, the containment steps already taken, and what the centre must do next. We also confirm the centre’s Information Officer details and whether law enforcement or the DSD/DBE is involved.']],
        ['5. Determine affected individuals', ['Scope by centre, then by the records the unauthorised person could actually reach: learners, guardians, staff, medical and allergy notes, attendance, observations, documents, invoices and media. Decide per category whether there are reasonable grounds to believe it was accessed. Count and identify affected individuals where possible, note the likely consequences, and keep a restricted, timestamped schedule of the findings.']],
        ['6. POPIA notification requirements', ['The centre’s Information Officer must notify the Information Regulator as soon as reasonably possible using the current prescribed Security Compromise Notification Form via the Regulator’s eServices portal, and retain the acknowledgement and reference number. The form asks for dates, type and description of the compromise, categories of information, number of data subjects and method of notice, possible consequences, mitigation measures, recommended steps for individuals, the identity of the unauthorised person if known, and whether the compromise is confirmed or alleged.', 'Affected individuals must be notified in writing, by letter, email, prominent website notice or media, as the Regulator directs, with what happened and when, possible consequences, measures taken or planned, recommended protective steps, and the identity of the unauthorised person if known. Report with the information available and update as facts emerge; record the reason for any delay. A website notice is generally kept for 30 to 90 days.', 'Official guidance: Information Regulator Fact Sheet on Handling of Security Compromises (2025), Guidelines on completing a Security Compromise Notification in terms of section 22, and the eServices portal at eservices.inforegulator.org.za.']],
        ['7. Document corrective actions', ['Keep one incident record with the timeline, decisions, evidence register, containment steps, copies of every notification and proof of delivery. Within ten business days of containment, review root cause and lessons with the centre, assign corrective actions with owners and due dates, and verify completion. Update controls, permissions, sub-processor information and policies; retain the record under the centre’s retention policy and any legal hold. Repeated incidents with the same cause are escalated to Re-EL’s Information Officer.']],
        ['Contacts', ['Re-EL incident and privacy contact: privacy@re-el.co.za. Support: support@re-el.co.za. Information Regulator: enquiries@inforegulator.org.za, 010 023 5200, toll free 0800 017 160; notifications are lodged at eservices.inforegulator.org.za. Confirm current details in the Regulator’s latest guidance before each incident.']]
      ]
    },
    security: {
      title: 'Security & Anti-Scam',
      eyebrow: 'Trust & safety',
      lede: 'What we will never do, how to verify a Re-EL staff member, and how to report anything suspicious.',
      intro: [
        'This page is written for centre owners, principals and parents. Scammers impersonate software providers, so we set out exactly how Re-EL ECD does and does not contact you. If anything you receive differs from what is described here, treat it as suspicious.',
        'This is a trust commitment, not a substitute for the Terms or the Operator / Data Processing Agreement. Where those documents set out legal obligations, they still apply.'
      ],
      sections: [
        ['We will never ask for these', ['Re-EL ECD staff will never ask for your password, your TOTP / authenticator code, a collection PIN, or a payment by phone, WhatsApp, SMS or email. We do not need them to support you. If someone asks, do not share them and report it using the steps below.']],
        ['How support works', ['Support requests are handled through in-app support cases in your workspace. A Re-EL staff member will not cold-message a parent or centre owner asking to log in, install software, or hand over records.', 'To verify a Re-EL staff member, sign in to your own workspace and open Support → your case. If you did not open a case, contact us through the email address on this page rather than the number or link you received.', 'Where a support case genuinely requires us to view a workspace, we use time-limited “View as” access. It is started by a named platform super administrator, requires a support case reference and reason, expires automatically, and is written to a Platform access log in your Settings that you can see. We do not do this routinely and we do not download data wholesale for our own purposes.']],
        ['Payments', ['Payments are made only through PayFast checkout or through your own workspace, never to a personal bank account, never by EFT to an individual, and never in response to a phone call or WhatsApp message. Re-EL will not ask you to pay by gift card, voucher or cryptocurrency.', 'Your centre may collect fees from parents only through the payment methods you have configured yourself. We will never contact a parent directly to ask for money or for data outside the messages your centre has configured and sent through the platform.']],
        ['Reporting suspected impersonation or scams', ['If someone claims to be from Re-EL ECD and asks for credentials, codes, money or children’s data: stop, do not reply, and report it to **support@re-el.co.za** and **privacy@re-el.co.za** with the message, number or link. Check your Settings → Platform access log for any support access you do not recognise.', 'If you believe an account has been compromised, change your password immediately, enable two-factor authentication, and ask your centre administrator to revoke sessions. We will investigate and, where required, report a security compromise as described in the Breach Response Procedure.']],
        ['How we use data, honestly', ['We do not sell personal information, do not use it to market to children or families, and do not use it to train third-party AI models. Access to records is limited to what a user’s role allows, with tenant isolation and an audit trail.', 'We collect limited, consent-gated diagnostics (which screens are used, taps, scroll depth, device and browser type, and errors) to fix problems. We never put children’s names, medical notes, form answers or record identifiers into analytics. You can decline or change this at any time in Cookie settings.', 'Platform staff can search organisation and learner names to run the service and support centres; this is not routine monitoring of your day-to-day activity, and support access is logged and visible to you.']],
        ['Security basics', ['Data is hosted on Neon PostgreSQL in the selected region with point-in-time restore, media in private Cloudflare R2 with signed short-lived URLs, and encrypted nightly backups in a separate private bucket. Passwords are salted and hashed; MFA is available; sessions are short-lived; administrative actions are audited.', 'The current list of hosting providers and third parties who may process data is published on the **Sub-processors** page, with a 30-day notice and objection process for changes.']],
        ['Legal review status', ['We are honest about what has and has not been reviewed: the Operator / Data Processing Agreement and the Breach Response Procedure are published drafts awaiting review by a South African attorney and, where applicable, an appointed Information Officer. They are marked as drafts on those pages. Do not treat them as final legal advice.']],
        ['Contact', ['Support and scam reports: support@re-el.co.za. Privacy and data requests: privacy@re-el.co.za. Information Regulator: enquiries@inforegulator.org.za.']]
      ]
    },
    subprocessors: {
      title: 'Sub-processors',
      eyebrow: 'Transparency',
      lede: 'Who may process information on behalf of Re-EL ECD, where, and how we notify you of changes.',
      intro: [
        'A sub-processor is a third party that processes personal information on our instructions. The centre is the responsible party for the information it enters; Re-EL ECD is normally the operator. This register lists the providers currently used by the Service.',
        'Last updated: 4 December 2026. We give at least 30 days’ notice of a new sub-processor, and the centre may object on reasonable grounds or terminate the affected Service as set out in the Operator / Data Processing Agreement.'
      ],
      sections: [
        ['Hosting and database', ['Vercel, application and API hosting, scheduled jobs. Neon PostgreSQL, managed database, backups and point-in-time restore. GitHub Pages or another static host, web delivery.']],
        ['Storage and communications', ['Cloudflare R2, private object storage for media, backups and exports, served through signed short-lived URLs. Resend, transactional email. textbee, Africa’s Talking or Twilio, SMS where a centre has enabled opt-in. Web Push via VAPID, browser notifications where opted in.']],
        ['Payments and analytics', ['PayFast, hosted checkout and payment notifications; Re-EL never stores full card numbers. Google Analytics 4 and Google Search Console, consent-gated, aggregated usage and site verification. Google Fonts and Open-Meteo, presentation and weather by configured location; no child data is sent.']],
        ['How we govern them', ['Each provider is bound by written confidentiality and security terms appropriate to its role. Cross-border transfers rely on POPIA section 72 safeguards or another lawful basis. We review this register at least annually and when a provider changes.', 'To object to a sub-processor or request the current contract terms, email privacy@re-el.co.za.']]
      ]
    }
  };

  function legalNavHtml(current) {
    return '<nav class="legal-nav">' + LEGAL_NAV.map((entry) =>
      '<a class="' + (entry[0] === current ? 'active' : '') + '" href="#' + entry[0] + '">' + R.esc(entry[1]) + '</a>'
    ).join('') + '</nav>';
  }

  async function loadLegalDoc(slug) {
    // Legal pages are editable by the super admin in the database (see
    // Platform → Configuration → Documents). Fall back to the static
    // template below until the first edit is saved.
    try {
      const payload = await R.api('GET', '/public/documents/' + encodeURIComponent(slug));
      const doc = (payload && payload.data) || null;
      if (!doc || !doc.sections || !doc.sections.length) return null;
      return {
        title: doc.title,
        eyebrow: doc.category === 'legal' ? 'Legal' : 'Document',
        lede: doc.lede || '',
        intro: doc.intro || [],
        sections: (doc.sections || []).map((s) => [s.heading || 'Section', (s.paragraphs || []).concat((s.steps || []).map((step) => step))])
      };
    } catch { return null; }
  }

  function legalDocViews(slug) {
    return {
      async load(ctx) { return { override: await loadLegalDoc(slug) }; },
      render(ctx, params, page) {
        const base = LEGAL_PAGES[slug];
        const doc = (page && page.override) || base;
        return renderLegalPage(ctx, slug, doc);
      }
    };
  }

  function renderLegalPage(ctx, slug, docOverride) {
    const doc = docOverride || LEGAL_PAGES[slug];
    if (!doc) return '<section class="site-section"><div class="site-wrap site-narrow"><h1>Legal page not found</h1><p><a href="#/legal">Back to the legal hub</a></p></div></section>';
    const sections = doc.sections.map((section) =>
      '<h2>' + R.esc(section[0]) + '</h2><div class="legal-body">' + section[1].map((p) => '<p>' + R.esc(p) + '</p>').join('') + '</div>'
    ).join('');
    return platformShell(ctx, platformNav(ctx, '<a href="#/login">Sign in</a><a href="#/legal">Legal</a>') +
      '<header class="site-page-hero"><div class="site-wrap site-page-hero-inner"><div class="site-eyebrow">' + R.esc(doc.eyebrow) + '</div><h1>' + R.esc(doc.title) + '</h1><p class="lede">' + R.esc(doc.lede) + '</p><p class="small muted">Last updated ' + R.esc(LEGAL_UPDATED) + ' · ' + R.esc(LEGAL_ENTITY) + '</p></div></header>' +
      '<section class="public-section"><div class="site-wrap legal-layout">' + legalNavHtml('#/legal/' + slug) +
      '<article class="legal-article">' + (LEGAL_NOTICES[slug]
        ? '<div class="alert alert-' + (LEGAL_NOTICES[slug].tone === 'danger' ? 'danger' : 'info') + ' legal-notice"><i data-lucide="' +
          (LEGAL_NOTICES[slug].tone === 'danger' ? 'alert-triangle' : 'info') + '"></i><span>' + R.esc(LEGAL_NOTICES[slug].text) + '</span></div>'
        : '') + doc.intro.map((p) => '<p>' + R.esc(p) + '</p>').join('') + sections +
      '<hr><p class="small muted">Questions about this document? Email legal@re-el.co.za. For personal information requests use privacy@re-el.co.za (see Privacy Policy).</p>' +
      '</article></div></section>' +
      '<footer class="public-footer site-footer"><div class="site-wrap site-footer-base"><span>© ' + new Date().getFullYear() + ' ' + R.esc(LEGAL_ENTITY) + '. All rights reserved.</span><span class="spacer"></span><button type="button" data-cookie-settings>Cookie settings</button><a href="#/legal/terms">Terms</a><a href="#/legal/privacy">Privacy</a><a href="#/legal/cookies">Cookies</a><a href="#/legal/data-processing-agreement">Data processing</a><a href="#/legal/safeguarding-disclaimer">Safeguarding disclaimer</a><a href="#/legal/security">Security &amp; anti-scam</a><a href="#/login">Sign in</a></div></footer>');
  }

  function renderLegalIndex(ctx) {
    const cards = LEGAL_NAV.slice(1).map((entry) => {
      const slug = entry[0].replace('/legal/', '');
      const doc = LEGAL_PAGES[slug];
      return '<article class="site-card legal-card"><div class="site-card-body"><div class="site-pill">' + R.esc(doc.eyebrow) + '</div><h3>' + R.esc(doc.title) + '</h3><p>' + R.esc(doc.lede) + '</p><a href="#' + entry[0] + '">Read policy →</a></div></article>';
    }).join('');
    return platformShell(ctx, platformNav(ctx) +
      '<header class="site-page-hero"><div class="site-wrap site-page-hero-inner"><div class="site-eyebrow">Legal</div><h1>Legal hub</h1><p class="lede">Terms, privacy, cookies and the policies that govern Re-EL ECD in South Africa. Last updated ' + R.esc(LEGAL_UPDATED) + '.</p></div></header>' +
      '<section class="public-section"><div class="site-wrap">' + legalNavHtml('#/legal') + '<div class="site-card-grid" style="margin-top:18px">' + cards + '</div></div></section>' +
      '<footer class="public-footer site-footer"><div class="site-wrap site-footer-base"><span>© ' + new Date().getFullYear() + ' ' + R.esc(LEGAL_ENTITY) + '. All rights reserved.</span><span class="spacer"></span><button type="button" data-cookie-settings>Cookie settings</button><a href="#/legal/terms">Terms</a><a href="#/legal/privacy">Privacy</a><a href="#/legal/cookies">Cookies</a><a href="#/legal/data-processing-agreement">Data processing</a><a href="#/legal/safeguarding-disclaimer">Safeguarding disclaimer</a><a href="#/legal/security">Security &amp; anti-scam</a></div></footer>');
  }

  V.legalIndex = { render(ctx) { return renderLegalIndex(ctx); } };
  V.legalTerms = legalDocViews('terms');
  V.legalPrivacy = legalDocViews('privacy');
  V.legalCookies = legalDocViews('cookies');
  V.legalAcceptableUse = legalDocViews('acceptable-use');
  V.legalSafeguarding = legalDocViews('safeguarding');
  V.legalSafeguardingDisclaimer = legalDocViews('safeguarding-disclaimer');
  V.legalDataProcessingAgreement = legalDocViews('data-processing-agreement');
  V.legalBreachResponse = legalDocViews('breach-response');
  V.legalSecurity = legalDocViews('security');
  V.legalSubprocessors = legalDocViews('subprocessors');

  V.verifyEmail = {
    async load(ctx) {
      const token = String((ctx.query && ctx.query.token) || '');
      let state = 'working';
      let message = 'Checking your verification link…';
      if (!token) {
        state = 'error';
        message = 'This verification link is missing its token. Open the link in your email again.';
      } else {
        try {
          await R.api('POST', '/public/auth/verify-email', { token });
          state = 'done';
          message = 'Your email is verified. You can sign in now.';
        } catch (error) {
          state = 'error';
          message = error.message || 'We could not verify this link. It may have expired or been used already.';
        }
      }
      return { state, message, token };
    },

    render(ctx, params, page) {
      const success = page.state === 'done';
      const body = '<div class="card glass signup-card" style="max-width:520px;margin:0 auto;text-align:center">' +
        '<div class="signup-success-icon"><i data-lucide="' + (success ? 'check-circle' : 'alert-circle') + '"></i></div>' +
        '<h1>' + (success ? 'Email verified' : 'Verification problem') + '</h1>' +
        '<p class="muted">' + R.esc(page.message) + '</p>' +
        (success
          ? '<a class="btn btn-primary btn-block" href="#/login">Sign in</a>'
          : '<a class="btn btn-secondary" href="#/login">Back to sign in</a>') +
        '</div>';
      return platformShell(ctx, platformNav(ctx) + '<div class="signup-page-bg"><section class="public-section">' + body + '</section></div>');
    }
  };
})();

'use strict';

/* Settings: organisation profile, branches, classrooms, access and the audit log. */
/* Gate QR page: draws the scannable entrance code after the view mounts. */
window.Reel = window.Reel || {};
window.Reel.renderGateQr = function (targetId) {
  if (!window.QRCodeStyling || !document.getElementById(targetId)) return;
  const url = window.location.origin + '/#/gate/' + (window.__reelGateSlug || 'little-sprouts');
  try {
    const qr = new window.QRCodeStyling({
      width: 240,
      height: 240,
      margin: 4,
      data: url,
      dotsOptions: { color: '#111111', type: 'rounded' },
      backgroundOptions: { color: '#ffffff' }
    });
    qr.append(document.getElementById(targetId));
  } catch (e) {
    const holder = document.getElementById(targetId);
    if (holder) holder.innerHTML = '<p style="font-size:0.75rem;color:#666">QR failed to render in this browser.</p>';
  }
};
(function () {
  const R = window.Reel;
  const V = R.views;

  function yesNo(value) { return value ? '<span class="badge badge-green">Yes</span>' : '<span class="badge badge-muted">No</span>'; }

  function renderPushCard(myPush, canManage) {
    const prefs = (myPush && myPush.preferences) || { enabled: true, digest: true };
    const deviceLines = [
      R.detailItem('Push on this device', prefs.enabled
        ? '<span class="badge badge-green">Enabled</span>'
        : '<span class="badge badge-muted">Not enabled</span>')
    ];
    if (prefs.types && Array.isArray(prefs.types) && prefs.types.length) {
      deviceLines.push(R.detailItem('Which alerts', prefs.types.map((t) => '<span class="badge badge-muted">' + R.esc(t.replace(/_/g, ' ')) + '</span>').join(' ')));
    }
    return R.card('Push notifications', '<p class="muted small" style="margin-bottom:10px">Hear straight away when a report, observation or announcement is shared with you, right on this device.</p>' +
      '<div class="detail-list">' + deviceLines.join('') + '</div>' +
      '<div class="btn-group" style="margin-top:12px">' +
        '<button class="btn btn-sm ' + (prefs.enabled ? 'btn-secondary' : 'btn-primary') + '" @click="pushToggle()">' + (prefs.enabled ? 'Disable on this device' : R.icon('bell') + ' Enable on this device') + '</button>' +
      '</div>' +
      '<div class="section"></div>' + R.detailItem('Weekly digest email (every Friday)', prefs.digest !== false
        ? '<span class="badge badge-green">On</span>'
        : '<span class="badge badge-muted">Off</span>') +
      '<div class="btn-group" style="margin-top:10px">' +
        '<button class="btn btn-sm btn-ghost" @click="digestToggle()">' + (prefs.digest !== false ? 'Turn off weekly email' : 'Turn on weekly email') + '</button>' +
      '</div>');
  }

  function renderNcfCard(settings, canManage) {
    const enabled = Boolean(settings && settings.ncf && settings.ncf.enabled);
    const statusBadge = enabled
      ? '<span class="badge badge-green">Enabled for this centre</span>'
      : '<span class="badge badge-muted">Hidden</span>';
    const toggle = canManage
      ? '<div class="btn-group">' + (enabled
        ? '<button class="btn btn-sm btn-secondary" @click="act(\'PATCH\',\'/organisations/current/settings\',{settings:{ncf:{enabled:false}}},{successMessage:\'Official NCF curriculum hidden, your own content is unaffected\'})">Hide official pack</button>'
        : '<button class="btn btn-sm btn-primary" @click="act(\'PATCH\',\'/organisations/current/settings\',{settings:{ncf:{enabled:true}}},{successMessage:\'Official NCF curriculum enabled for this centre\'})">' + R.icon('badge-check') + ' Enable official pack</button>') + '</div>'
      : '';
    return R.card('Official NCF curriculum', '<div class="detail-list">' +
      R.detailItem('Status', statusBadge) +
      R.detailItem('Included in your plan', '<span class="badge badge-green">Yes, at no cost</span>') +
      '</div>' +
      '<div class="alert alert-info" style="margin:10px 0">' + R.icon('badge-check') + '<span>An official starter curriculum aligned to the <strong>South African National Curriculum Framework (Birth to Four)</strong>, official modules, play-based lesson plans and activities across the six ELDAs and three age bands. Optional: your own frameworks remain the centre of your practice. Adapt any piece into your workspace; it keeps its NCF attribution.</span></div>' +
      toggle);
  }

  V.settings = {
    async load(ctx) {
      const settled = await Promise.allSettled([
        R.api('GET', '/organisations/current'),
        R.api('GET', '/organisations/current/settings'),
        R.api('GET', '/onboarding/checklist'),
        R.api('GET', '/branches'),
        R.api('GET', '/organisation/themes'),
        R.api('GET', '/billing/summary'),
        R.api('GET', '/push/preferences').catch(() => null),
        ctx.has('reports.export.daycare') ? R.api('GET', '/data-exports').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        window.Reel && Reel.offline ? Reel.offline.listPacks().catch(() => []) : Promise.resolve([]),
        window.Reel && Reel.offline ? Reel.offline.getDataSaver().catch(() => false) : Promise.resolve(false),
        ctx.has('audit.read.daycare') ? R.api('GET', '/platform-access').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        R.api('GET', '/legal/acceptance').catch(() => ({ data: [] })),
        window.Reel && Reel.sync && Reel.sync.listOutbox ? Reel.sync.listOutbox().catch(() => []) : Promise.resolve([])
      ]);
      const [organisation, settings, onboarding, branches, themes, billing, push, dataExports, offlinePacks, dataSaver, platformAccess, legalAcceptance, outbox] = settled;
      return {
        organisation: organisation.status === 'fulfilled' ? organisation.value.data : null,
        settings: settings.status === 'fulfilled' ? settings.value.data : {},
        onboarding: onboarding.status === 'fulfilled' ? onboarding.value.data : null,
        branches: branches.status === 'fulfilled' ? branches.value.data : [],
        themes: themes.status === 'fulfilled' ? themes.value.data : { themes: [], current: null, appliedThemeId: null },
        billing: billing.status === 'fulfilled' ? billing.value.data : null,
        pushPreferences: push.status === 'fulfilled' && push.value ? (push.value.data || []) : [],
        dataExports: dataExports.status === 'fulfilled' && dataExports.value ? (dataExports.value.data || []) : [],
        offlinePacks: offlinePacks.status === 'fulfilled' && offlinePacks.value ? offlinePacks.value : [],
        dataSaver: dataSaver.status === 'fulfilled' ? dataSaver.value : false,
        platformAccess: platformAccess.status === 'fulfilled' && platformAccess.value ? (platformAccess.value.data || []) : [],
        legalAcceptance: legalAcceptance.status === 'fulfilled' && legalAcceptance.value ? (legalAcceptance.value.data || []) : [],
        outbox: outbox.status === 'fulfilled' && outbox.value ? outbox.value : []
      };
    },

    render(ctx, params, page) {
      const org = page.organisation || {};
      const settings = page.settings || {};
      const branches = page.branches || [];
      const onboarding = page.onboarding || { items: [], completed: 0, total: 0 };
      const tab = ctx.tab || 'organisation';
      const myPush = (page.pushPreferences || []).find((entry) => entry.organisationId === ((page.organisation || {}).id)) || { preferences: { enabled: true, digest: true } };
      const canUpdate = ctx.has('organisation.update.daycare');
      const canManageSettings = ctx.has('organisation.settings.manage');
      const canManageBranches = ctx.has('branches.manage.daycare');
      const hours = settings.operatingHours || {};
      const attendance = settings.attendancePolicy || {};
      const notifications = settings.notificationPreferences || {};
      const retention = settings.dataRetention || {};
      return R.pageHead('Settings', 'How the centre is configured, the details every other screen depends on.',
        (canUpdate ? '<button class="btn btn-secondary btn-sm" @click="openNamedModal(\'organisation\')">' + R.icon('building-2') + ' Edit organisation</button>' : '') +
        (canManageBranches ? '<button class="btn btn-primary btn-sm" @click="openNamedModal(\'branch\')">' + R.icon('plus') + ' Add branch</button>' : '')) +
        R.tabs([{ key: 'organisation', label: 'Organisation' }, { key: 'branding', label: 'Branding' }, { key: 'branches', label: 'Branches (' + branches.length + ')' }, { key: 'operations', label: 'Operations' }, { key: 'data', label: 'Data & backups' }, { key: 'accesslog', label: 'Platform access' }, { key: 'gateqr', label: 'Gate QR' }, { key: 'onboarding', label: 'Setup checklist' }, { key: 'billing', label: 'Billing & payments' }, { key: 'security', label: 'My security' }], tab) +
        (tab === 'branches' ? this.renderBranches(ctx, page) : tab === 'branding' ? this.renderBranding(ctx, page) : tab === 'operations' ? this.renderOperations(ctx, settings, hours, attendance, notifications, retention, canManageSettings, page, myPush) : tab === 'data' ? this.renderDataExports(ctx, page) : tab === 'accesslog' ? this.renderPlatformAccess(ctx, page) : tab === 'gateqr' ? this.renderGateQr(org) : tab === 'onboarding' ? this.renderOnboarding(onboarding) : tab === 'billing' ? this.renderBilling(ctx, page, canManageSettings) : tab === 'security' ? this.renderSecurity(ctx) : this.renderOrganisation(org, branches, settings));
    },

    renderSecurity(ctx) {
      const mfa = Boolean(ctx.session && ctx.session.user && ctx.session.user.mfaEnabled);
      const passwordCard = R.card('Password',
        '<p class="muted small">Change the password you use to sign in to Re-EL ECD. You will need your current password.</p>' +
        '<div class="btn-group" style="margin-top:12px"><button class="btn btn-secondary" @click="openNamedModal(\'changePassword\')">' + R.icon('lock') + ' Change password</button></div>');
      const mfaCard = '<div class="card section" x-data="{ step: \'idle\', secret: \'\', otpauthUri: \'\', code: \'\', backupCodes: [], busy: false, error: null, copied: false, startSetup: async function () { var self = this; self.busy = true; self.error = null; try { var res = await window.Reel.api(\'POST\', \'/auth/mfa/setup\', {}); self.secret = (res.data || {}).secret || \'\'; self.otpauthUri = (res.data || {}).otpauthUri || \'\'; self.step = \'setup\'; setTimeout(function () { var el = document.getElementById(\'mfa-qr\'); if (el && window.QRCodeStyling) { el.innerHTML = \'\'; try { new window.QRCodeStyling({ width: 176, height: 176, margin: 2, data: self.otpauthUri, dotsOptions: { color: \'#111111\', type: \'rounded\' }, backgroundOptions: { color: \'#ffffff\' } }).append(el); } catch (e) { el.innerHTML = \'<p>QR failed to render, use the secret below.</p>\'; } } }, 80); } catch (e) { self.error = e.message || \'Could not start setup.\'; } finally { self.busy = false; } }, confirmEnable: async function () { var self = this; self.busy = true; self.error = null; try { var res = await window.Reel.api(\'POST\', \'/auth/mfa/enable\', { code: self.code }); self.backupCodes = ((res.data || {}).backupCodes) || []; self.step = \'backup\'; } catch (e) { self.error = e.message || \'That code is not right.\'; } finally { self.busy = false; } }, disable: async function () { var self = this; self.busy = true; self.error = null; try { await window.Reel.api(\'POST\', \'/auth/mfa/disable\', { code: self.code }); window.ReelApp && window.ReelApp.toast ? window.ReelApp.toast(\'Two-factor authentication is off.\', \'success\') : null; window.location.reload(); } catch (e) { self.error = e.message || \'That code is not right.\'; } finally { self.busy = false; } } }">' +
        '<div class="card-head"><h3>' + R.icon('shield-check') + ' Two-factor authentication</h3>' +
          (mfa ? '<span class="badge badge-green">On</span>' : '<span class="badge badge-muted">Off</span>') + '</div>' +
        '<p class="muted small">After your password, a 6-digit code from an authenticator app on your phone. Stops a stolen password from ever opening the centre.</p>' +
        '<div class="alert alert-danger" x-show="error" x-cloak style="margin:10px 0"><i data-lucide="alert-circle"></i><span x-text="error"></span></div>' +
        (mfa
          ? '<div style="margin-top:10px"><button class="btn btn-secondary" @click="step = step === \'disable\' ? \'idle\' : \'disable\'">' + R.icon('shield-off') + ' Turn off two-factor authentication</button>' +
            '<div x-show="step === \'disable\'" x-cloak style="margin-top:12px"><div class="field"><label class="field-label">Enter a code from your app (or a recovery code)</label><input class="input" inputmode="numeric" autocomplete="one-time-code" maxlength="32" x-model="code" placeholder="123456"></div>' +
            '<button class="btn btn-danger" :disabled="busy" @click="$data.disable()">Turn it off</button></div></div>'
          : '<div style="margin-top:10px"><button class="btn btn-primary" :disabled="busy" x-show="step === \'idle\'" @click="$data.startSetup()">' + R.icon('shield-check') + ' Set up two-factor authentication</button>' +
            '<div x-show="step === \'setup\'" x-cloak><div class="split" style="gap:18px;align-items:center;margin-bottom:12px"><div id="mfa-qr" style="width:190px;height:190px;display:grid;place-items:center"></div><div><p class="muted small">Scan with Google Authenticator, Microsoft Authenticator, 1Password or Authy. Cannot scan? Enter the secret manually:</p>' +
            '<code class="mono" style="display:block;word-break:break-all;font-size:0.85rem;background:var(--surface-2);padding:8px 10px;border-radius:8px" x-text="secret"></code></div></div>' +
            '<div class="field"><label class="field-label">Enter the 6-digit code it shows</label><input class="input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" x-model="code" placeholder="123456"></div>' +
            '<div class="btn-group"><button class="btn btn-primary" :disabled="busy" @click="$data.confirmEnable()">Turn it on</button><button class="btn btn-ghost" @click="step = \'idle\'">Cancel</button></div></div>' +
            '<div x-show="step === \'backup\'" x-cloak><div class="alert alert-warn"><i data-lucide="alert-triangle"></i><span>These are your recovery codes, shown <strong>once</strong>. Save them somewhere safe (a manager password app, a printed card in the safe). Each works once.</span></div>' +
            '<div class="mono" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:12px 0">' +
              '<template x-for="code in backupCodes" :key="code"><code class="mono" style="background:var(--surface-2);padding:6px 8px;border-radius:6px;font-size:0.8rem" x-text="code"></code></template>' +
            '</div>' +
            '<button class="btn btn-primary" @click="window.location.reload()">I have saved them</button></div></div>') +
        '</div>';
      const whyCard = R.card('Why this matters',
        '<p class="muted small">Your account can unenroll incidents, release children from the gate, publish reports to families and move money. A password alone is not enough, two factors is the same standard banks use.</p>' +
        '<p class="muted small" style="margin-top:8px">Questions? Your principal can reset your password, but nobody can reset your authenticator, that is the point. If you lose your phone, use one of the recovery codes you saved when enabling MFA.</p>');
      const fb = window.Reel && Reel.feedback ? Reel.feedback.prefs() : { sound: false, haptics: false };
      const feedbackCard = R.card('Feedback & cues',
        '<p class="muted small">Small sounds and device taps confirm actions. Both are off when your device asks for reduced motion.</p>' +
        '<label class="check" style="margin-top:10px"><input type="checkbox" ' + (fb.sound ? 'checked' : '') + ' @change="toggleFeedback(\'sound\')"> Interface sounds</label>' +
        '<label class="check"><input type="checkbox" ' + (fb.haptics ? 'checked' : '') + ' @change="toggleFeedback(\'haptics\')"> Haptic taps (supported devices)</label>');
      return '<div class="split"><div class="stack">' + passwordCard + mfaCard + '</div><div class="stack">' + feedbackCard + whyCard + '</div></div>';
    },

    renderOrganisation(org, branches, settings) {
      return '<div class="split"><div class="stack">' +
        R.card('Organisation profile', '<div class="detail-list">' +
          R.detailItem('Trading name', R.esc(org.name || 'None')) +
          R.detailItem('Legal name', R.esc(org.legal_name || 'None')) +
          R.detailItem('Registration number', R.esc(org.registration_number || 'None')) +
          R.detailItem('Currency', R.esc(org.currency || 'ZAR')) +
          R.detailItem('Timezone', R.esc(org.timezone || 'Africa/Johannesburg')) +
          R.detailItem('Locale', R.esc(org.locale || 'en-ZA')) +
          R.detailItem('Public slug', '<span class="mono">' + R.esc(org.slug || 'None') + '</span>') +
          R.detailItem('Status', R.badge(org.status || 'active')) +
          '</div>') +
        R.card('Branches', R.table({ rows: branches, compact: true, columns: [
          { label: 'Branch', render: (b) => '<span class="cell-strong">' + R.esc(b.name) + '</span><span class="cell-sub">' + R.esc(b.address || '') + '</span>' },
          { label: 'Learners', align: 'right', render: (b) => R.number(b.learner_count) },
          { label: 'Classrooms', align: 'right', render: (b) => R.number(b.classroom_count) },
          { label: 'Hours', render: (b) => R.esc((b.opening_time || '') + ' – ' + (b.closing_time || '')) },
          { label: 'Status', render: (b) => R.badge(b.status || 'active') }
        ], emptyTitle: 'No branches yet', emptyMessage: 'Add a branch before configuring classrooms.' }), '<button class="btn btn-sm btn-ghost" @click="setTab(\'branches\')">Manage ' + R.icon('arrow-right') + '</button>') +
        '</div><div class="stack">' +
        R.card('Configuration at a glance', '<div class="kpi-list">' +
          '<div class="kpi-row"><span class="kpi-label">Academic year</span><span class="kpi-value">' + R.number(settings.academicYear) + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Opens</span><span class="kpi-value">' + R.esc((settings.operatingHours || {}).open || 'Not set') + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Closes</span><span class="kpi-value">' + R.esc((settings.operatingHours || {}).close || 'Not set') + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Public website</span><span class="kpi-value">' + yesNo((settings.publicWebsite || {}).enabled) + '</span></div>' +
          '<div class="kpi-row"><span class="kpi-label">Show fees publicly</span><span class="kpi-value">' + yesNo((settings.publicWebsite || {}).showFees) + '</span></div>' +
          '</div>') +
        R.card('Data and safety', '<p class="muted small">Learner records are retained for ' + R.number((settings.dataRetention || {}).learnerRecordsYears || 0) + ' years and financial records for ' + R.number((settings.dataRetention || {}).financeYears || 0) + ' years. Changes to these settings are audited.</p>') +
        R.card('Collection gate', '<p class="muted small" style="margin:0 0 10px">Collections after this time are tagged as late automatically, and a parent is told at the gate if anyone unapproved tries to collect.</p>' +
          '<div class="row" style="gap:10px;align-items:center"><input class="input" type="time" id="collection-cutoff" value="' + R.attr((settings['collection.lateCutoff'] || settings.collectionLateCutoff || '17:30')) + '" style="max-width:140px">' +
          '<button class="btn btn-secondary btn-sm" @click="act(\'PATCH\',\'/organisations/current/settings\',{settings:{\'collection.lateCutoff\': document.getElementById(\'collection-cutoff\').value}},{successMessage:\'Collection cutoff saved.\'})">' + R.icon('save') + ' Save cutoff</button></div>') +
        '</div></div>';
    },

    renderGateQr(org) {
      try { window.__reelGateSlug = (org && org.slug) || 'little-sprouts'; } catch (e) { /* ignore */ }
      const slug = (org && org.slug) || 'little-sprouts';
      const url = (function () {
        try {
          return window.location.origin + '/#/gate/' + encodeURIComponent(slug);
        } catch {
          return 'https://ecd.re-el.co.za/#/gate/' + encodeURIComponent(slug);
        }
      })();
      const orgName = R.esc((org && org.name) || 'Your centre');
      return '<div class="split"><div class="stack">' +
        R.card('Gate QR, print once, use every day',
          '<div class="stack" style="gap:12px">' +
            '<p class="muted small" style="margin:0">This is the QR your collectors scan at the entrance, the same QR we pin on our tablet. Print it, laminate it, tape it to the gate. It never changes unless your slug changes.</p>' +
            '<div class="row" style="gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px">' +
              '<code class="mono" style="background:var(--surface-2);padding:8px 12px;border-radius:8px;font-size:0.9rem;word-break:break-all">' + R.esc(url) + '</code>' +
              '<button class="btn btn-secondary btn-sm" @click="navigator.clipboard.writeText(\'' + url + '\').then(() => this.toast ? this.toast(\'Copied.\') : null)">' + R.icon('copy') + ' Copy link</button>' +
            '</div>' +
            '<div class="row" style="gap:10px;align-items:center;margin-top:6px">' +
              '<button class="btn btn-primary" @click="window.print()">' + R.icon('printer') + ' Print A4</button>' +
              '<span class="muted small">Prints on one A4 sheet, centred, high contrast.</span>' +
            '</div>' +
            '<p class="muted small" style="margin:10px 0 0">Your PIN never changes and is not printed here, only the centre entrance tablet or the gate URL encodes access. Collectors sign in with their own name and PIN once they scan.</p>' +
          '</div>') +
        '</div><div class="stack">' +
        '<div class="gate-print" id="gate-print-area" style="text-align:center;padding:32px 24px;background:#ffffff;border:2px solid #1a1a1a;border-radius:18px;max-width:540px;margin:0 auto">' +
          '<p style="font-size:0.75rem;letter-spacing:0.16em;text-transform:uppercase;color:#555;margin:0 0 8px">Collection gate</p>' +
          '<h1 style="font-family:Georgia,serif;font-size:2rem;margin:0 0 10px;color:#111">' + orgName + '</h1>' +
          '<p style="font-size:0.88rem;color:#333;margin:0 0 18px">Scan with a phone to collect your child.</p>' +
          '<div id="gate-qr-holder" x-cloak x-init="setTimeout(function(){window.Reel && window.Reel.renderGateQr && window.Reel.renderGateQr(\'gate-qr-holder\')}, 80)" style="margin:0 auto;width:260px;height:260px;display:flex;align-items:center;justify-content:center;border:1px solid #ddd;padding:12px;background:#fff"></div>' +
          '<ol style="text-align:left;font-size:0.88rem;color:#222;padding-left:22px;margin:18px 0 0;line-height:1.65">' +
            '<li>Point the phone camera at the QR, it opens instantly.</li>' +
            '<li>Type your first name and the 6-digit PIN the centre gave you.</li>' +
            '<li>Tap your child’s name, then <strong>I am here</strong>.</li>' +
          '</ol>' +
          '<p style="font-size:0.7rem;color:#888;margin:18px 0 0;word-break:break-all">' + R.esc(url) + '</p>' +
        '</div>' +
        '</div></div>';
    },

    renderBranding(ctx, page) {
      const org = page.organisation || {};
      const bundle = page.themes || {};
      const current = Object.assign({}, R.DEFAULT_THEME, bundle.current || org.theme_tokens || {});
      const themes = bundle.themes || [];
      const canUpdate = ctx.has('organisation.update.daycare');
      const swatch = (colour) => '<span class="swatch" style="background:' + R.attr(colour) + '"></span>';
      const logo = org.logo_url
        ? '<img class="logo-preview" src="' + R.attr(org.logo_url) + '" alt="Organisation logo">'
        : '<div class="logo-placeholder">' + R.icon('image') + '</div>';
      const themeCard = (theme) => {
        const tokens = Object.assign({}, R.DEFAULT_THEME, theme.tokens || {});
        const applied = bundle.appliedThemeId === theme.id;
        return '<div class="theme-card' + (applied ? ' applied' : '') + '">' +
          '<div class="row" style="justify-content:space-between"><strong>' + R.esc(theme.name) + '</strong>' +
          (applied ? '<span class="badge badge-green">Applied</span>' : (theme.is_default ? '<span class="badge badge-sky">Default</span>' : '')) + '</div>' +
          '<div class="theme-preview">' + ['primary', 'secondary', 'accent', 'background', 'surface'].map((key) =>
            '<span style="background:' + R.attr(tokens[key] || R.DEFAULT_THEME[key]) + '"></span>').join('') + '</div>' +
          '<div class="swatch-row">' + ['primary', 'secondary', 'accent'].map((key) => swatch(tokens[key])).join('') + '</div>' +
          (canUpdate ? '<div class="row" style="gap:8px;flex-wrap:wrap">' +
            (!applied ? '<button class="btn btn-sm btn-primary" @click="applyOrganisationTheme(\'' + R.attr(theme.id) + '\')">Apply</button>' : '') +
            '<button class="btn btn-sm btn-ghost" @click="confirmAction(\'Delete theme\',\'This removes the saved palette. The applied colours stay until another theme is applied.\',\'/organisation/themes/' + R.attr(theme.id) + '\',{method:\'DELETE\',submitLabel:\'Delete\',successMessage:\'Theme deleted\'})">Delete</button>' +
            '</div>' : '') +
          '</div>';
      };
      return '<div class="split"><div class="stack">' +
        R.card('Logo', '<div class="row" style="gap:16px;align-items:flex-start">' + logo +
          '<div style="flex:1"><p class="muted small">Your logo appears on the workspace, the public website and email accents. Images and videos are stored in Cloudflare R2; only the file URL is saved in the database.</p>' +
          (canUpdate ? '<div class="btn-group" style="margin-top:10px"><button class="btn btn-sm btn-primary" @click="openNamedModal(\'logo\')">' + R.icon('upload') + ' Upload logo</button>' +
            '<button class="btn btn-sm btn-secondary" @click="extractLogoPalette()">' + R.icon('palette') + ' Extract colours</button></div>' : '') +
          '</div></div>') +
        R.card('Current palette', '<div class="swatch-row" style="margin-bottom:12px">' +
          ['primary', 'secondary', 'accent', 'background', 'surface', 'text'].map((key) =>
            swatch(current[key]) + '<span class="mono small">' + R.esc(current[key]) + '</span>').join('') + '</div>' +
          '<div class="detail-list">' +
          R.detailItem('Primary', '<span class="mono">' + R.esc(current.primary) + '</span>') +
          R.detailItem('Secondary', '<span class="mono">' + R.esc(current.secondary) + '</span>') +
          R.detailItem('Accent', '<span class="mono">' + R.esc(current.accent) + '</span>') +
          R.detailItem('Text on primary', '<span class="mono">' + R.esc(current.onPrimary) + '</span>') +
          '</div>', canUpdate ? '<button class="btn btn-sm btn-secondary" @click="openNamedModal(\'branding\')">' + R.icon('pencil') + ' Edit colours</button>' : '') +
        '</div><div class="stack">' +
        R.card('Saved themes (' + themes.length + ')', themes.length ? '<div class="stack">' + themes.map(themeCard).join('') + '</div>' :
          R.emptyState('No saved themes', 'Create a palette or extract one from your logo.', canUpdate ? '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'theme\')">Create theme</button>' : '', 'palette'),
          canUpdate ? '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'theme\')">' + R.icon('plus') + ' New theme</button>' : '') +
        R.card('How branding works', '<p class="muted small">Colours are validated hex tokens, not free CSS. Applying a theme updates the workspace, the public website and email accents for this organisation only. Themes are tenant-scoped and audited.</p>') +
        '</div></div>';
    },

    renderBranches(ctx, page) {
      const canManage = ctx.has('branches.manage.daycare');
      const branches = page.branches || [];
      return '<div class="grid grid-2">' + branches.map((b) => R.card(b.name,
        (b.image_url ? '<img class="cover-image" src="' + R.attr(b.image_url) + '" alt="' + R.attr(b.name) + '" style="margin-bottom:12px">' : '') +
        '<div class="row" style="margin-bottom:8px">' + R.badge(b.status || 'active') +
        '<span class="badge badge-muted">' + R.esc(b.slug) + '</span></div>' +
        '<div class="detail-list">' +
        R.detailItem('Address', R.esc(b.address || 'None')) +
        R.detailItem('Email', R.esc(b.contact_email || 'None')) +
        R.detailItem('Phone', R.esc(b.contact_phone || 'None')) +
        R.detailItem('Hours', R.esc((b.opening_time || '06:30') + ' – ' + (b.closing_time || '18:00'))) +
        R.detailItem('Learners', R.number(b.learner_count)) +
        R.detailItem('Classrooms', R.number(b.classroom_count)) +
        '</div>',
        canManage ? '<button class="btn btn-sm btn-secondary" @click="openNamedModal(\'editBranch\',\'' + R.attr(b.id) + '\')">Edit</button>' : '')).join('') + '</div>' +
        (branches.length ? '' : R.emptyState('No branches', 'Every learner, classroom and invoice belongs to a branch.', canManage ? '<button class="btn btn-primary" @click="openNamedModal(\'branch\')">Add branch</button>' : '', 'building-2'));
    },

    renderOperations(ctx, settings, hours, attendance, notifications, retention, canManage, page, myPush) {
      return '<div class="split"><div class="stack">' +
        R.card('Operating hours', '<div class="detail-list">' +
          R.detailItem('Opens', R.esc(hours.open || 'Not set')) +
          R.detailItem('Closes', R.esc(hours.close || 'Not set')) +
          R.detailItem('Late after', R.esc(attendance.lateAfter || 'Not set')) +
          R.detailItem('Auto-absent after', R.esc(attendance.autoAbsentAfter || 'Not set')) +
          R.detailItem('Allow excused absence', yesNo(attendance.allowExcusedAbsence)) +
          R.detailItem('Academic year', R.number(settings.academicYear)) +
          '</div>', canManage ? '<button class="btn btn-sm btn-secondary" @click="openNamedModal(\'operations\')">Edit</button>' : '') +
        R.card('Notification preferences', '<div class="detail-list">' +
          R.detailItem('Email announcements', yesNo(notifications.emailAnnouncements)) +
          R.detailItem('Email invoices', yesNo(notifications.emailInvoices)) +
          R.detailItem('SMS incidents (high/critical)', yesNo(notifications.smsIncidents)) +
          R.detailItem('SMS pickup brief', yesNo(notifications.smsPickupBrief)) +
          '</div>') +
        renderPushCard(myPush, canManage) +
        '</div><div class="stack">' +
        R.card('Retention', '<div class="detail-list">' +
          R.detailItem('Learner records', R.number(retention.learnerRecordsYears) + ' years') +
          R.detailItem('Financial records', R.number(retention.financeYears) + ' years') +
          '</div><p class="muted small" style="margin-top:10px">Retention is a legal obligation, not a preference. Shortening it can destroy records you are required to keep.</p>') +
        R.card('Public website settings', '<div class="detail-list">' +
          R.detailItem('Website enabled', yesNo((settings.publicWebsite || {}).enabled)) +
          R.detailItem('Show fees', yesNo((settings.publicWebsite || {}).showFees)) +
          '</div>') +
        renderNcfCard(settings, canManage) +
        '</div></div>';
    },

    renderOnboarding(onboarding) {
      const items = onboarding.items || [];
      const pct = onboarding.total ? Math.round((onboarding.completed / onboarding.total) * 100) : 0;
      return R.card('Setup checklist', '<div class="metric-bar"><span>Completed</span><div class="bar"><span style="width:' + pct + '%"></span></div><span class="val">' + onboarding.completed + '/' + onboarding.total + '</span></div>' +
        '<div class="section"></div><div class="stack">' + items.map((item) => '<div class="row" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-subtle)">' +
          '<div class="row" style="gap:10px">' + R.icon(item.complete ? 'check-circle' : 'circle', item.complete ? 'text-green' : 'muted') + '<span>' + R.esc(item.label) + '</span></div>' +
          (item.complete ? '<span class="badge badge-green">Done</span>' : '<span class="badge badge-sun">To do</span>') + '</div>').join('') + '</div>');
    },

    renderPlatformAccess(ctx, page) {
      if (!ctx.has('audit.read.daycare')) {
        return R.emptyState('Not available', 'Ask an owner or principal for access to the platform access log.', '', 'shield');
      }
      const rows = page.platformAccess || [];
      const list = rows.length ? R.table({ rows, compact: true, columns: [
        { label: 'When', render: (row) => R.date(row.occurred_at) + ' ' + R.time(row.occurred_at) },
        { label: 'Event', render: (row) => R.esc(row.action === 'platform.impersonation_started' ? 'Support session started' : 'Support session ended') },
        { label: 'By', render: (row) => R.esc(row.metadata && row.metadata.adminEmail ? row.metadata.adminEmail : (row.actor_name || 'Re-EL')) },
        { label: 'Support case', render: (row) => row.supportCase ? R.esc(row.supportCase.subject) : R.esc((row.metadata && row.metadata.supportCaseId) || 'None') },
        { label: 'Reason', render: (row) => R.esc((row.metadata && row.metadata.reason) || 'None') },
        { label: 'Until', render: (row) => row.metadata && row.metadata.expiresAt ? R.time(row.metadata.expiresAt) : ', ' }
      ] }) : R.emptyState('No support access', 'No Re-EL staff member has opened a support session for this centre.', '', 'shield-check');

      return R.pageHead('Platform access',
        'Every time Re-EL support opened this workspace, who did it, why, and when it ended.') +
        '<div class="section"><div class="alert alert-info"><i data-lucide="shield-check"></i><span>' +
          'Support access is time-limited, requires an open support case and a stated reason, and is recorded here automatically. ' +
          'If you do not recognise an entry, email support@re-el.co.za immediately.' +
        '</span></div></div>' +
        '<div class="section">' + R.card('Support sessions', list) + '</div>' +
        '<div class="section">' + R.card('Our commitments', '<div class="detail-list">' +
          R.detailItem('Passwords and codes', 'Re-EL will never ask for your password, TOTP code, PIN or payment by phone or email.') +
          R.detailItem('Payments', 'Only through PayFast or your workspace, never to a personal account.') +
          R.detailItem('Full policy', '<a href="#/legal/security">Security &amp; anti-scam</a>') +
          '</div>') + '</div>';
    },

    renderDataExports(ctx, page) {
      if (!ctx.has('reports.export.daycare')) {
        return R.emptyState('Not available', 'Ask an owner or principal for access to data exports.', '', 'shield');
      }
      const rows = page.dataExports || [];
      const schedule = (page.settings || {}).exportSchedule || {};
      const list = rows.length ? R.table({ rows, compact: true, columns: [
        { label: 'Requested', render: (row) => R.date(row.created_at) },
        { label: 'Type', render: (row) => R.titleCase(row.reason) },
        { label: 'Status', render: (row) => R.badge(row.status) },
        { label: 'Records', render: (row) => R.number(row.entity_count || 0) },
        { label: 'Size', render: (row) => row.file_bytes ? R.number(Math.round(row.file_bytes / 1024)) + ' KB' : ', ' },
        { label: 'Link expires', render: (row) => row.expires_at ? R.date(row.expires_at) : ', ' },
        { label: '', render: (row) => row.status === 'ready'
          ? '<button class="btn btn-sm btn-secondary" @click="downloadExport(\'/data-exports/' + R.attr(row.id) + '/download\')">' + R.icon('download') + ' Download</button>'
          : row.error ? '<span class="muted small" title="' + R.attr(row.error) + '">Failed</span>' : '' }
      ] }) : R.emptyState('No exports yet', 'Create a full export to download a copy of your centre’s records.', '', 'database-backup');

      return R.pageHead('Data & backups', 'Keep a portable copy of your centre’s information and control scheduled exports.',
        '<button class="btn btn-primary btn-sm" @click="createDataExport()">' + R.icon('download') + ' Export my centre data</button>') +
        '<div class="section"><div class="alert alert-info"><i data-lucide="shield-check"></i><span>' +
          'The export is a ZIP of CSV/JSON files for every record type, plus a media manifest with 24-hour download links. ' +
          'It contains children’s personal information, medical notes and financial records, store it securely and delete it when no longer needed.' +
        '</span></div></div>' +
        '<div class="section">' + R.card('Legal acceptance', '<div class="detail-list">' +
          R.detailItem('Terms of Service', (page.legalAcceptance || []).some((a) => a.document_slug === 'terms')
            ? R.badge('accepted') : '<button class="btn btn-sm btn-secondary" @click="acceptLegal(\'terms\')">Accept</button>') +
          R.detailItem('Operator / Data Processing Agreement', (page.legalAcceptance || []).some((a) => a.document_slug === 'data-processing-agreement')
            ? R.badge('accepted') + ' <span class="muted small">Draft v1, pending attorney review</span>'
            : '<button class="btn btn-sm btn-secondary" @click="acceptLegal(\'data-processing-agreement\')">Accept draft</button>') +
          '</div><p class="muted small" style="margin-top:10px">Acceptances are timestamped and kept for audit. The DPA is a draft pending legal review, see the <a href="#/legal/security">legal review status</a>.</p>') + '</div>' +
        '<div class="grid grid-2 section">' +
          R.card('Scheduled exports', '<div class="detail-list">' +
            R.detailItem('Status', R.badge(schedule.enabled ? 'active' : 'off')) +
            R.detailItem('Frequency', R.esc(schedule.frequency || 'Off')) +
            '</div><p class="muted small" style="margin-top:10px">Set the frequency in Operating settings. A link is emailed to the owner when the export is ready.</p>') +
          R.card('Platform backups', '<div class="detail-list">' +
            R.detailItem('Recovery point objective', '24 hours') +
            R.detailItem('Recovery time objective', '4 hours') +
            R.detailItem('Nightly copy', 'Private backup bucket, retained 30 days') +
            R.detailItem('Restore drill', 'Quarterly, see backup runbook') +
            '</div><p class="muted small" style="margin-top:10px">Your own export is the fastest way to retrieve your information without waiting on support.</p>') +
        '</div>' +
        '<div class="section">' + R.card('Offline on this device',
          '<div class="row" style="gap:8px;justify-content:space-between;align-items:center">' +
            '<div><div class="strong">Data saver</div><p class="muted small" style="margin:2px 0 0">Use the cached app without background refresh. Nothing updates until you go online.</p></div>' +
            '<button class="btn btn-sm ' + (page.dataSaver ? 'btn-primary' : 'btn-secondary') + '" @click="toggleDataSaver()">' +
              (page.dataSaver ? 'On, tap to turn off' : 'Off, tap to turn on') + '</button>' +
          '</div><hr style="margin:14px 0;border:0;border-top:1px solid var(--border-subtle)">' +
          '<p class="muted small">Downloaded information is stored on this device only, tied to your account and centre. Changes made offline are kept in a queue on this device and sync automatically when you reconnect. Queued changes are never deleted by signing out or switching centre.</p>' +
          ((page.outbox || []).length
            ? '<div class="correction-row"><div><strong>' + R.number((page.outbox || []).length) + ' change(s) waiting to sync</strong>' +
              (page.outbox || []).map((row) => '<div class="muted small">' + R.esc(row.method || '') + ' ' + R.esc(row.path || '') + ' · ' + R.esc(row.status || 'pending') + ' · ' + R.esc(row.createdAt || '') + '</div>').join('') +
              '<div class="muted small">SafeGate collections, payments and sign-in changes are never queued. Conflicts stay here for review and are not deleted.</div></div>' +
              '<button class="btn btn-sm btn-secondary" @click="syncNow()">Sync now</button></div>'
            : '<p class="muted small">No changes are waiting to sync.</p>') +
          (page.offlinePacks || []).map((pack) =>
            '<div class="correction-row"><div><strong>' + R.esc(pack.label) + '</strong>' +
              (pack.savedAt ? '<div class="muted small">Saved ' + R.date(pack.savedAt) + ' · ' + R.number(Math.round((pack.bytes || 0) / 1024)) + ' KB</div>' : '<div class="muted small">Not downloaded</div>') +
            '</div>' + (pack.savedAt
              ? '<button class="btn btn-sm btn-ghost" @click="removeOfflinePack(\'' + R.attr(pack.id) + '\')">Remove</button>'
              : '<button class="btn btn-sm btn-secondary" @click="downloadOfflinePack(\'' + R.attr(pack.id) + '\')">' + R.icon('download') + ' Download</button>') + '</div>').join('')) +
        '</div>' +
        '<div class="section">' + R.card('Export history', list) + '</div>';
    },

    renderBilling(ctx, page, canManage) {
      const billing = page.billing || {};
      const workspaceSuspended = billing.workspaceSuspended === true;
      const setupFee = billing.setupFee || null;
      const suspendedBanner = workspaceSuspended
        ? '<div class="alert alert-danger" style="margin-bottom:14px"><i data-lucide="alert-triangle"></i><span><strong>Your workspace is currently suspended.</strong> Pay the outstanding subscription invoice below to restore access automatically, no need to contact support.</span></div>'
        : '';
      const subscription = billing.subscription || null;
      const invoices = billing.invoices || [];
      const openInvoice = billing.openInvoice || null;
      const account = billing.paymentAccount || {};
      const collections = billing.collections || {};
      const payouts = billing.payouts || [];
      const payfast = billing.payfast || {};
      const ownPayfast = account.mode === 'own_payfast';
      const platformPayfast = payfast.platformAvailable !== false;
      const statusBadge = {
        active: { label: 'Active', cls: 'badge-green' },
        trial: { label: 'Trial', cls: 'badge-sun' },
        past_due: { label: 'Payment overdue', cls: 'badge-danger' },
        cancelled: { label: 'Cancelled', cls: 'badge-muted' }
      };
      const invoiceBadge = {
        issued: { label: 'Awaiting payment', cls: 'badge-sun' },
        paid: { label: 'Paid', cls: 'badge-green' },
        void: { label: 'Void', cls: 'badge-muted' }
      };
      const backBanner = (ctx.query && ctx.query.payment === 'return')
        ? '<div class="alert alert-success" style="margin-bottom:14px"><i data-lucide="check-circle"></i><span>Payment received. It may take a moment to reflect, refresh this tab if the invoice is still shown as awaiting payment.</span></div>'
        : (ctx.query && ctx.query.payment === 'cancelled')
          ? '<div class="alert alert-warning" style="margin-bottom:14px"><i data-lucide="alert-triangle"></i><span>Checkout was cancelled. The invoice stays open and nothing was charged.</span></div>'
          : '';
      const setupPay = setupFee && setupFee.payfast ? setupFee.payfast : null;
      const setupStatusBadge = {
        issued: { label: 'Awaiting payment', cls: 'badge-sun' },
        paid: { label: 'Paid', cls: 'badge-green' },
        waived: { label: 'Waived', cls: 'badge-muted' },
        void: { label: 'Void', cls: 'badge-muted' }
      };
      const setupCard = R.card('Once-off setup & launch package',
        setupFee
          ? '<div class="detail-list">' +
              R.detailItem('Status', '<span class="badge ' + ((setupStatusBadge[setupFee.status] || setupStatusBadge.issued).cls) + '">' + R.esc((setupStatusBadge[setupFee.status] || setupStatusBadge.issued).label) + '</span>') +
              R.detailItem('Setup fee (base)', '<span class="cell-strong">' + R.money(setupFee.amount, setupFee.currency) + '</span> once-off') +
              (setupFee.status === 'issued' && setupPay
                ? R.detailItem('Pay online now', '<span class="cell-strong">' + R.money(setupPay.totalDue, setupFee.currency) + '</span>' +
                    (Number(setupPay.processingFee || 0) > 0
                      ? '<span class="cell-sub muted">Includes ' + R.money(setupPay.processingFee, setupFee.currency) + ' secure online processing so Re-EL receives the full setup amount</span>'
                      : '<span class="cell-sub muted">No processing fee added</span>'))
                : '') +
              (setupFee.status === 'paid' ? R.detailItem('Paid', R.date(setupFee.paidAt) + (setupFee.paymentReference ? '<span class="cell-sub mono">' + R.esc(setupFee.paymentReference) + '</span>' : '')) : '') +
              (setupFee.status === 'waived' ? R.detailItem('Waived', R.date(setupFee.waivedAt) + (setupFee.waivedReason ? '<span class="cell-sub">' + R.esc(setupFee.waivedReason) + '</span>' : '')) : '') +
            '</div>' +
            '<div class="alert alert-info" style="margin:10px 0">' + R.icon('badge-check') +
              '<span><strong>What’s included:</strong> 3 days staff training, platform setup, public website setup, curriculum template, module templates, activities templates, and launch marketing.</span></div>' +
            (setupFee.status === 'issued'
              ? (canManage
                  ? ('<div class="btn-group">' +
                      (platformPayfast
                        ? '<button class="btn btn-primary" @click="paySetupFee()">' + R.icon('credit-card') + ' Pay ' + R.money((setupPay && setupPay.totalDue) || setupFee.amount, setupFee.currency) + ' setup online</button>'
                        : '<button class="btn btn-secondary" disabled>Online payment not configured</button>') +
                    '</div>' +
                    (setupFee.visitDetails
                      ? '<div class="alert alert-success" style="margin-top:10px"><i data-lucide="check-circle"></i><span>Visit details on file for <strong>' + R.esc(setupFee.visitDetails.contactName || 'your centre') + '</strong>' + (setupFee.visitDetails.preferredVisitDate ? ' (preferred ' + R.esc(setupFee.visitDetails.preferredVisitDate) + ')' : '') + '. You can review/update them before paying.</span></div>'
                      : '<div class="alert alert-info" style="margin-top:10px"><i data-lucide="map-pin"></i><span>Before paying online, you’ll be asked for contact and visit details so Re-EL representatives can come to your centre.</span></div>') +
                    (!platformPayfast
                      ? '<div class="alert alert-warning" style="margin-top:12px"><i data-lucide="info"></i><span>Online setup payment isn’t available on this environment yet. Contact support to pay by EFT/bank transfer.</span></div>'
                      : '<div class="muted small" style="margin-top:8px">You’ll be redirected to PayFast’s secure checkout.' + (Number(setupPay && setupPay.processingFee || 0) > 0 ? ' The total includes online processing so your centre’s setup is fully covered.' : '') + '</div>'))
                  : '<div class="alert alert-info" style="margin-top:12px"><i data-lucide="lock"></i><span>Only an organisation owner or billing admin can pay the setup fee.</span></div>')
              : (setupFee.status === 'paid'
                  ? '<div class="alert alert-success" style="margin-top:12px"><i data-lucide="check-circle"></i><span>Your once-off setup package is paid. Thank you!</span></div>'
                  : (setupFee.status === 'waived'
                      ? '<div class="alert alert-success" style="margin-top:12px"><i data-lucide="check-circle"></i><span>Your once-off setup package has been waived.</span></div>'
                      : '<div class="alert alert-info" style="margin-top:12px"><i data-lucide="info"></i><span>This setup fee is ' + R.esc(setupFee.status) + '.</span></div>')))
          : '<div class="muted">No setup fee record found for this organisation.</div>');

      const subscriptionCard = R.card('Your plan',
        subscription
          ? '<div class="detail-list">' +
            R.detailItem('Plan', '<span class="cell-strong">' + R.esc(subscription.planName) + '</span>') +
            R.detailItem('Status', '<span class="badge ' + (statusBadge[subscription.status] || statusBadge.active).cls + '">' + R.esc((statusBadge[subscription.status] || statusBadge.active).label) + '</span>') +
            R.detailItem('Amount', '<span class="cell-strong">' + R.money(subscription.amount, subscription.currency) + '</span> / ' + R.esc(subscription.billingPeriod)) +
            R.detailItem('Current period', R.date(subscription.currentPeriodStart) + ' → ' + R.date(subscription.currentPeriodEnd)) +
            (subscription.status === 'trial' || subscription.status === 'active'
              ? R.detailItem('Days remaining', R.number(subscription.daysRemaining))
              : '') +
            '</div>' +
            (openInvoice
              ? '<div class="alert alert-warning" style="margin-top:12px"><i data-lucide="alert-circle"></i><span><strong>' + R.money(openInvoice.payfastTotalDue || openInvoice.amount, openInvoice.currency) + '</strong> due for the current period' + (Number(openInvoice.payfastProcessingFee || 0) > 0 ? ' <span class="muted small">(includes ' + R.money(openInvoice.payfastProcessingFee, openInvoice.currency) + ' secure online processing)</span>' : '') + '. Pay securely with PayFast.</span></div>' +
                (canManage && platformPayfast
                  ? '<button class="btn btn-primary" style="margin-top:12px" @click="paySubscription()">' + R.icon('credit-card') + ' Pay ' + R.money(openInvoice.payfastTotalDue || openInvoice.amount, openInvoice.currency) + '</button>'
                  : '<p class="muted small" style="margin-top:10px">' + (platformPayfast ? 'Ask an administrator with settings access to pay this invoice.' : 'Online payment is not configured. Ask support to record a bank transfer.') + '</p>')
              : '<div class="alert alert-success" style="margin-top:12px"><i data-lucide="check-circle"></i><span>' +
                (subscription.status === 'trial'
                  ? 'Your free trial runs until ' + R.date(subscription.currentPeriodEnd) + '. You will not be charged during the trial.'
                  : 'You are up to date. Your plan renews on ' + R.date(subscription.currentPeriodEnd) + '.') + '</span></div>')
          : '<div class="alert alert-warning"><i data-lucide="alert-circle"></i><span>This organisation has no plan yet. Contact support to set one up.</span></div>');

      const planUsage = billing.planUsage || {};
      const usageRows = ['learners', 'staff', 'storage'].map((kind) => {
        const row = planUsage[kind] || {};
        const state = row.state || 'ok';
        const tone = state === 'over' ? 'badge-danger' : (state === 'grace' || state === 'near') ? 'badge-sun' : 'badge-muted';
        const label = state === 'over' ? 'Over limit' : state === 'grace' ? 'Grace period (' + row.graceDaysLeft + ' days left)'
          : state === 'near' ? 'Near limit' : '';
        return '<div class="plan-usage-row"><span>' + R.esc(R.titleCase(kind)) + '</span>' +
          '<strong>' + R.esc(row.description || 'None') + '</strong>' +
          (label ? '<span class="badge ' + tone + '">' + label + '</span>' : '') + '</div>';
      }).join('');
      const overOrGrace = ['learners', 'staff', 'storage'].some((kind) => ['over', 'grace'].includes((planUsage[kind] || {}).state));
      const upgradePlans = (billing.upgradePlans || []).filter((p) => p.plan_key !== (subscription && subscription.planKey));
      const usageCard = R.card('Plan usage',
        '<div class="plan-usage">' + usageRows + '</div>' +
        (overOrGrace
          ? '<div class="alert alert-warning" style="margin-top:12px"><i data-lucide="alert-triangle"></i><span>You have reached a plan limit. New learners, staff or uploads may be blocked once the 7-day grace period ends. Upgrade to keep everything running.</span></div>'
          : '<p class="muted small" style="margin-top:10px">Limits apply to new learners, staff and uploads. Storage counts files uploaded by this centre, shared books and nursery-rhyme recordings don’t use your allowance. Existing records stay available.</p>') +
        (upgradePlans.length && canManage && platformPayfast
          ? '<div class="section"></div><div class="wb-field-label">Upgrade your plan</div><div class="plan-upgrade-list">' +
            upgradePlans.map((p) => '<button type="button" class="plan-upgrade-card" @click="upgradePlan(\'' + R.attr(p.plan_key) + '\',\'' + R.attr((subscription && subscription.billingPeriod) || 'monthly') + '\')">' +
              '<span class="cell-strong">' + R.esc(p.name) + '</span>' +
              '<span class="muted small">' + (Number(p.max_learners) ? R.number(p.max_learners) + ' learners' : 'Unlimited learners') + ' · ' +
                (Number(p.max_staff) ? R.number(p.max_staff) + ' staff' : 'Unlimited staff') + ' · ' +
                (Number(p.max_storage_bytes) ? R.number(Math.round(p.max_storage_bytes / (1024 * 1024 * 1024) * 10) / 10) + ' GB' : 'Unlimited storage') + '</span>' +
              '<strong>' + R.money(((p.checkout && p.checkout.monthly && p.checkout.monthly.total) || p.monthly_price), p.currency) + ' / mo ' + R.icon('arrow-right') + '</strong></button>').join('') +
            '<p class="muted small" style="margin-top:8px">Amounts include the PayFast processing fee, this is what you pay. Base plan price: ' +
              upgradePlans.map((p) => R.esc(p.name) + ' ' + R.money(p.monthly_price, p.currency)).join(', ') + '.</p></div>'
          : ''),
        canManage && upgradePlans.length ? '<button class="btn btn-sm btn-secondary" @click="openNamedModal(\'upgradePlan\')">' + R.icon('arrow-up-circle') + ' Upgrade</button>' : '');

      const invoicesCard = R.card('Subscription invoices',
        R.table({ rows: invoices, compact: true, columns: [
          { label: 'Invoice', render: (row) => '<span class="mono cell-strong">' + R.esc(row.invoice_number) + '</span>' },
          { label: 'Period', render: (row) => R.esc(R.date(row.period_start)) + ' → ' + R.esc(R.date(row.period_end)) },
          { label: 'Amount', align: 'right', render: (row) => R.money(row.amount, row.currency) },
          { label: 'Due', render: (row) => row.status === 'paid' ? ', ' : (row.due_at ? R.date(row.due_at) : ', ') },
          { label: 'Status', render: (row) => '<span class="badge ' + (invoiceBadge[row.status] || invoiceBadge.issued).cls + '">' + R.esc((invoiceBadge[row.status] || invoiceBadge.issued).label) + '</span>' },
          { label: 'Reference', render: (row) => row.payment_reference ? '<span class="mono small">' + R.esc(row.payment_reference) + '</span>' : ', ' }
        ], emptyTitle: 'No subscription invoices', emptyMessage: 'Invoices for your plan appear here automatically.' }), R.exportButtons('/exports/subscription-invoices'));

      const accountCard = R.card('How parent fees are collected',
        '<p class="muted small">Parents can pay invoices, application fees and form deposits online. Choose where that money lands.</p>' +
        '<div class="grid grid-2" style="margin-top:10px">' +
          '<div class="card flat" style="' + (ownPayfast ? '' : 'border:2px solid var(--primary)') + '">' +
            '<div class="row" style="justify-content:space-between;gap:8px"><div><div class="cell-strong">Platform collects for you</div>' +
              '<p class="muted small" style="margin-top:4px">PayFast charges parents into the Re-EL account. We pay you out by EFT, minus the collection fee.</p></div>' +
              (ownPayfast ? '' : '<span class="badge badge-green">Current mode</span>') +
            '</div>' +
            (ownPayfast
              ? '<button class="btn btn-secondary btn-sm" style="margin-top:10px" @click="disconnectOwnPayfast()">Switch to platform collection</button>'
              : '<p class="muted small" style="margin-top:10px">Fee: <strong>' + R.number(collections.feePercent || 0) + '%</strong> of collected fees</p>' +
                (canManage ? '<button class="btn btn-secondary btn-sm" style="margin-top:6px" @click="openNamedModal(\'payoutDetails\')">' + R.icon('building') + ' Payout bank details</button>' : '')) +
          '</div>' +
          '<div class="card flat" style="' + (ownPayfast ? 'border:2px solid var(--primary)' : '') + '">' +
            '<div class="row" style="justify-content:space-between;gap:8px"><div><div class="cell-strong">Your own PayFast account</div>' +
              '<p class="muted small" style="margin-top:4px">Parents pay straight into your PayFast account. PayFast settles to your bank account; we take no fee and move no money.</p></div>' +
              (ownPayfast ? '<span class="badge badge-green">Current mode</span>' : '') +
            '</div>' +
            (ownPayfast
              ? '<div class="detail-list" style="margin-top:10px">' +
                  R.detailItem('Merchant id', '<span class="mono">' + R.esc(account.merchantId || 'None') + '</span>') +
                  R.detailItem('Merchant key', account.merchantKeySet ? '<span class="badge badge-green">Saved</span>' : '<span class="badge badge-danger">Missing</span>') +
                  R.detailItem('Passphrase', account.passphraseSet ? '<span class="badge badge-green">Saved</span>' : '<span class="badge badge-muted">Not set</span>') +
                '</div>' +
                (canManage ? '<div class="row" style="margin-top:10px;gap:8px">' +
                  '<button class="btn btn-secondary btn-sm" @click="openNamedModal(\'ownPayfast\')">' + R.icon('pencil') + ' Update credentials</button>' +
                  '<button class="btn btn-sm btn-danger" @click="disconnectOwnPayfast()">Disconnect</button></div>' : '')
              : (canManage
                ? '<p class="muted small" style="margin-top:10px">You need a PayFast merchant account before money can flow to your own bank account.</p>' +
                  '<button class="btn btn-primary btn-sm" style="margin-top:6px" @click="openNamedModal(\'ownPayfast\')">' + R.icon('link') + ' Connect your PayFast</button>'
                : '<p class="muted small" style="margin-top:10px">An administrator with settings access can connect your PayFast account.</p>')) +
          '</div>' +
        '</div>' +
        (ownPayfast ? '' :
          '<div class="grid grid-3" style="margin-top:14px">' +
            R.statCard({ label: 'Collected (all time)', value: R.money(collections.collectedGross, billing.organisation ? billing.organisation.currency : 'ZAR'), icon: 'banknote', foot: 'Through the platform account' }) +
            R.statCard({ label: 'Fees charged', value: R.money(collections.feesPaid, billing.organisation ? billing.organisation.currency : 'ZAR'), icon: 'percent', tone: 'plum', foot: R.number(collections.feePercent || 0) + '% of collections' }) +
            R.statCard({ label: 'Outstanding to pay you', value: R.money(collections.outstanding, billing.organisation ? billing.organisation.currency : 'ZAR'), icon: 'hand-coins', tone: collections.outstanding > 0 ? 'sun' : 'green', foot: 'Paid out by EFT' }) +
          '</div>'));

      const payoutHistory = !ownPayfast ? R.card('Payout history',
        R.table({ rows: payouts, compact: true, columns: [
          { label: 'Paid', render: (row) => R.date(row.paid_at) },
          { label: 'Period', render: (row) => R.esc(R.date(row.period_start)) + ' → ' + R.esc(R.date(row.period_end)) },
          { label: 'Gross', align: 'right', render: (row) => R.money(row.gross_amount, row.currency) },
          { label: 'Fee', align: 'right', render: (row) => R.money(row.fee_amount, row.currency) },
          { label: 'Net', align: 'right', render: (row) => '<span class="cell-strong">' + R.money(row.net_amount, row.currency) + '</span>' },
          { label: 'Reference', render: (row) => row.reference ? '<span class="mono small">' + R.esc(row.reference) + '</span>' : ', ' }
        ], emptyTitle: 'No payouts yet', emptyMessage: 'Once fees are collected, the platform settles them to your bank account and each payout appears here.' })) : '';

      return suspendedBanner + backBanner + setupCard + '<div class="section">' + subscriptionCard + '</div><div class="section">' + usageCard + '</div><div class="section">' + invoicesCard + '</div><div class="section">' + accountCard + '</div>' + (payoutHistory ? '<div class="section">' + payoutHistory + '</div>' : '');
    },

    openModal(ctx, name, id) {
      if (name === 'upgradePlan') {
        const billing = (ctx.page || {}).billing || {};
        const current = (billing.subscription || {}).planKey;
        const options = (billing.upgradePlans || []).filter((p) => p.plan_key !== current).map((p) => ({
          value: p.plan_key, label: p.name + ' · ' + Reel.money(p.monthly_price, p.currency) + '/mo'
        }));
        if (!options.length) { ctx.toast('There are no larger plans available right now.', 'warn'); return; }
        ctx.openModal({
          title: 'Upgrade your plan',
          description: 'You will be taken to PayFast to pay for the new plan. The higher limits apply as soon as payment is confirmed.',
          submitLabel: 'Continue to payment', endpoint: '/billing/subscription/upgrade',
          fields: [
            { name: 'planKey', label: 'New plan', type: 'select', required: true, options },
            { name: 'billingPeriod', label: 'Billing period', type: 'select',
              options: [{ value: 'monthly', label: 'Monthly' }, { value: 'annual', label: 'Annual (12 months)' }],
              value: ((billing.subscription || {}).billingPeriod) || 'monthly' }
          ],
          async onSubmit(body) { await ctx.upgradePlan(body.planKey, body.billingPeriod); }
        });
        return;
      }
      const page = ctx.page || {};
      const org = page.organisation || {};
      const settings = page.settings || {};
      const hours = settings.operatingHours || {};
      const attendance = settings.attendancePolicy || {};
      const notifications = settings.notificationPreferences || {};
      const retention = settings.dataRetention || {};
      const billing = page.billing || {};
      const account = billing.paymentAccount || {};
      if (name === 'organisation') {
        ctx.openModal({
          title: 'Edit organisation', endpoint: '/organisations/current', method: 'PATCH', submitLabel: 'Save organisation', size: 'wide',
          fields: [
            { name: 'name', label: 'Trading name', required: true, value: org.name || '' },
            { name: 'legalName', label: 'Legal name', value: org.legal_name || '' },
            { name: 'registrationNumber', label: 'Registration number', value: org.registration_number || '' },
            { name: 'logoUrl', label: 'Logo', type: 'media', scope: 'branding', accept: 'image/jpeg,image/png,image/webp,image/gif,image/avif', value: org.logo_url || '', span: 2 },
            { name: 'primaryColour', label: 'Primary colour', type: 'colour', value: org.primary_colour || '#3A7D44' },
            { name: 'timezone', label: 'Timezone', value: org.timezone || 'Africa/Johannesburg' },
            { name: 'currency', label: 'Currency', value: org.currency || 'ZAR' },
            { name: 'locale', label: 'Locale', value: org.locale || 'en-ZA' }
          ]
        });
      } else if (name === 'changePassword') {
        ctx.openModal({
          title: 'Change password', endpoint: '/auth/change-password', submitLabel: 'Change password',
          description: 'Use 10+ characters with upper and lower case, a number and a symbol. Every other session will be signed out.',
          fields: [
            { name: 'currentPassword', label: 'Current password', type: 'password', required: true, span: 2 },
            { name: 'newPassword', label: 'New password', type: 'password', required: true, span: 2 }
          ],
          successMessage: 'Password changed. Other sessions were signed out.'
        });
      } else if (name === 'logo') {
        ctx.openModal({
          title: 'Upload logo', endpoint: '/organisations/current', method: 'PATCH', submitLabel: 'Save logo', size: 'wide',
          description: 'Use a square or wide logo with a transparent or solid background. It is stored in R2 and only its URL is saved.',
          fields: [
            { name: 'logoUrl', label: 'Logo', type: 'media', scope: 'branding', accept: 'image/jpeg,image/png,image/webp,image/gif,image/avif', value: org.logo_url || '', span: 2, help: 'PNG, JPG, WEBP, GIF or AVIF up to 15 MB.' }
          ],
          transform: (data) => ({ logoUrl: data.logoUrl })
        });
      } else if (name === 'branding') {
        const current = Object.assign({}, R.DEFAULT_THEME, (page.themes || {}).current || {});
        ctx.openModal({
          title: 'Edit brand colours', endpoint: '/organisations/current', method: 'PATCH', submitLabel: 'Save colours', size: 'wide',
          description: 'These colours drive buttons, navigation, badges and the public website. Text on primary is calculated for contrast.',
          fields: [
            { name: 'primaryColour', label: 'Primary', type: 'colour', value: current.primary, required: true },
            { name: 'secondaryColour', label: 'Secondary', type: 'colour', value: current.secondary, required: true },
            { name: 'accentColour', label: 'Accent', type: 'colour', value: current.accent, required: true },
            { name: 'background', label: 'Page background', type: 'colour', value: current.background },
            { name: 'surface', label: 'Card surface', type: 'colour', value: current.surface },
            { name: 'text', label: 'Text', type: 'colour', value: current.text }
          ],
          transform: (data) => ({
            primaryColour: data.primaryColour,
            secondaryColour: data.secondaryColour,
            accentColour: data.accentColour,
            themeTokens: {
              primary: data.primaryColour, secondary: data.secondaryColour, accent: data.accentColour,
              background: data.background, surface: data.surface, text: data.text
            }
          })
        });
      } else if (name === 'theme') {
        const current = Object.assign({}, R.DEFAULT_THEME, (page.themes || {}).current || {});
        ctx.openModal({
          title: 'New theme', endpoint: '/organisation/themes', submitLabel: 'Save theme', size: 'wide',
          description: 'Saved themes can be applied to the whole organisation at any time.',
          fields: [
            { name: 'name', label: 'Theme name', required: true, placeholder: 'Summer palette' },
            { name: 'isDefault', label: 'Make this the default theme', type: 'checkbox', value: false, help: 'Highlight this theme in the list' },
            { name: 'primary', label: 'Primary', type: 'colour', value: current.primary, required: true },
            { name: 'secondary', label: 'Secondary', type: 'colour', value: current.secondary, required: true },
            { name: 'accent', label: 'Accent', type: 'colour', value: current.accent, required: true },
            { name: 'background', label: 'Background', type: 'colour', value: current.background },
            { name: 'surface', label: 'Surface', type: 'colour', value: current.surface },
            { name: 'text', label: 'Text', type: 'colour', value: current.text }
          ],
          transform: (data) => ({
            name: data.name,
            isDefault: data.isDefault === true,
            tokens: {
              primary: data.primary, secondary: data.secondary, accent: data.accent,
              background: data.background, surface: data.surface, text: data.text
            }
          })
        });
      } else if (name === 'ownPayfast') {
        ctx.openModal({
          title: 'Connect your PayFast account',
          endpoint: '/billing/payment-account', method: 'PUT', submitLabel: 'Save and verify', size: 'wide',
          description: 'Find these on your PayFast merchant dashboard. Your merchant key and passphrase are encrypted at rest and only used to sign checkouts and verify webhooks. Parents will pay straight into your PayFast account.',
          fields: [
            { name: 'merchantId', label: 'Merchant id', required: true, value: account.merchantId || '', placeholder: '10000100' },
            { name: 'merchantKey', label: 'Merchant key', required: true, placeholder: 'Your 32-character key', help: 'Must match the account above.' },
            { name: 'passphrase', label: 'Passphrase', help: 'Only if set on your PayFast account. Leave blank to clear it.' }
          ],
          transform: (data) => ({ mode: 'own_payfast', merchantId: data.merchantId, merchantKey: data.merchantKey, passphrase: data.passphrase })
        });
      } else if (name === 'payoutDetails') {
        const payout = account.payout || {};
        ctx.openModal({
          title: 'Payout bank details',
          endpoint: '/billing/payment-account', method: 'PUT', submitLabel: 'Save details', size: 'wide',
          description: 'The account the platform pays your collected fees into. The account number is encrypted at rest.',
          fields: [
            { name: 'payoutAccountHolder', label: 'Account holder', required: true, value: payout.accountHolder || '' },
            { name: 'payoutBankName', label: 'Bank', required: true, value: payout.bankName || '', placeholder: 'Standard Bank' },
            { name: 'payoutBranchCode', label: 'Branch code', required: true, value: payout.branchCode || '', placeholder: '051001' },
            { name: 'payoutAccountNumber', label: 'Account number', required: true, placeholder: payout.accountNumberLast4 ? 'Currently •••• ' + payout.accountNumberLast4 + ', re-enter to change' : 'Your account number', help: 'Must be the actual number, not the last 4.' },
            { name: 'payoutAccountType', label: 'Account type', type: 'select', value: payout.accountType || 'cheque',
              options: [
                { value: 'cheque', label: 'Current / cheque' },
                { value: 'savings', label: 'Savings' },
                { value: 'transmission', label: 'Transmission' },
                { value: 'bond', label: 'Bond' }
              ] }
          ]
        });
      } else if (name === 'operations') {
        const reminders = settings.attendanceReminders || {};
        ctx.openModal({
          title: 'Operating settings', endpoint: '/organisations/current/settings', method: 'PATCH', submitLabel: 'Save settings', size: 'wide',
          fields: [
            { name: 'academicYear', label: 'Academic year', type: 'number', value: settings.academicYear || new Date().getFullYear() },
            { name: 'open', label: 'Opens', value: hours.open || '06:30' },
            { name: 'close', label: 'Closes', value: hours.close || '18:00' },
            { name: 'lateAfter', label: 'Late after', value: attendance.lateAfter || '08:30' },
            { name: 'autoAbsentAfter', label: 'Auto-absent after', value: attendance.autoAbsentAfter || '10:00' },
            { name: 'allowExcusedAbsence', label: 'Allow excused absence', type: 'checkbox', value: attendance.allowExcusedAbsence !== false },
            { name: 'emailAnnouncements', label: 'Email announcements', type: 'checkbox', value: notifications.emailAnnouncements !== false },
            { name: 'emailInvoices', label: 'Email invoices', type: 'checkbox', value: notifications.emailInvoices !== false },
            { name: 'smsIncidents', label: 'SMS, high/critical safety incidents', type: 'checkbox', value: notifications.smsIncidents === true, help: 'Texts centre leaders when a serious incident is reported.' },
            { name: 'smsPickupBrief', label: 'SMS, pickup brief', type: 'checkbox', value: notifications.smsPickupBrief === true, help: 'Texts guardians a short version of the 15:00 pickup note.' },
            { name: 'remindersEnabled', label: 'Staff attendance reminders', type: 'checkbox', value: reminders.enabled !== false, help: 'Nudges staff to clock in, take a break and clock out. In-app and push by default.' },
            { name: 'clockInTime', label: 'Clock-in reminder', value: reminders.clockInTime || '07:30', help: 'HH:MM. Also uses the roster start time when a shift is scheduled.' },
            { name: 'breakTime', label: 'Break reminder', value: reminders.breakTime || '10:30', help: 'HH:MM. Sent only to staff who are on site and have not recorded a break.' },
            { name: 'clockOutTime', label: 'Clock-out reminder', value: reminders.clockOutTime || '16:45', help: 'HH:MM. Also uses the roster end time when a shift is scheduled.' },
            { name: 'reminderEmail', label: 'Email attendance reminders', type: 'checkbox', value: reminders.channelEmail === true, help: 'Off by default, in-app and push are usually enough.' },
            { name: 'reminderSms', label: 'SMS attendance reminders', type: 'checkbox', value: reminders.channelSms === true, help: 'Requires an SMS provider and the "SMS, attendance reminders" opt-in below.' },
            { name: 'smsAttendanceReminders', label: 'SMS, attendance reminders', type: 'checkbox', value: notifications.smsAttendanceReminders === true, help: 'Allows text reminders to staff who have a phone number on their profile.' },
            { name: 'exportScheduleEnabled', label: 'Scheduled data exports', type: 'checkbox', value: ((settings.exportSchedule || {}).enabled) === true, help: 'Automatically prepares a full centre export for the owner.' },
            { name: 'exportFrequency', label: 'Export frequency', type: 'select', value: ((settings.exportSchedule || {}).frequency) || 'weekly', options: [{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }] },
            { name: 'showFees', label: 'Show fees publicly', type: 'checkbox', value: (settings.publicWebsite || {}).showFees === true },
            { name: 'learnerRecordsYears', label: 'Learner record retention (years)', type: 'number', value: retention.learnerRecordsYears || 7 },
            { name: 'financeYears', label: 'Financial record retention (years)', type: 'number', value: retention.financeYears || 7 },
            { name: 'weatherCity', label: 'Weather location (city, town or township)', value: ((settings.weather || {}).city) || '', placeholder: 'e.g. Soweto', span: 2, datalist: R.weather.townshipNames(), hint: 'Feeds the live Open-Meteo weather on the Today day scene. Pick a township from the list or type any city or town.' }
          ],
          transform: (data) => ({
            settings: {
              academicYear: Number(data.academicYear),
              operatingHours: { open: data.open, close: data.close },
              attendancePolicy: { lateAfter: data.lateAfter, autoAbsentAfter: data.autoAbsentAfter, allowExcusedAbsence: data.allowExcusedAbsence === true },
              notificationPreferences: { emailAnnouncements: data.emailAnnouncements === true, emailInvoices: data.emailInvoices === true, smsIncidents: data.smsIncidents === true, smsPickupBrief: data.smsPickupBrief === true, smsAttendanceReminders: data.smsAttendanceReminders === true },
              exportSchedule: {
                enabled: data.exportScheduleEnabled === true,
                frequency: data.exportFrequency === 'monthly' ? 'monthly' : 'weekly'
              },
              attendanceReminders: {
                enabled: data.remindersEnabled === true,
                clockInTime: data.clockInTime || '07:30',
                breakTime: data.breakTime || '10:30',
                clockOutTime: data.clockOutTime || '16:45',
                channelEmail: data.reminderEmail === true,
                channelSms: data.reminderSms === true
              },
              publicWebsite: { enabled: true, showFees: data.showFees === true },
              dataRetention: { learnerRecordsYears: Number(data.learnerRecordsYears), financeYears: Number(data.financeYears) },
              weather: { city: String(data.weatherCity || '').trim() }
            }
          })
        });
      } else if (name === 'branch') {
        ctx.openModal({
          title: 'Add branch', endpoint: '/branches', submitLabel: 'Create branch', size: 'wide',
          fields: [
            { name: 'name', label: 'Branch name', required: true },
            { name: 'slug', label: 'Slug', required: true, placeholder: 'rosebank' },
            { name: 'address', label: 'Address', span: 2 },
            { name: 'contactEmail', label: 'Contact email', type: 'email' },
            { name: 'contactPhone', label: 'Contact phone' },
            { name: 'imageUrl', label: 'Branch photo', type: 'media', scope: 'branch-image', accept: 'image/jpeg,image/png,image/webp,image/gif,image/avif', span: 2 },
            { name: 'openingTime', label: 'Opening time', value: '06:30' },
            { name: 'closingTime', label: 'Closing time', value: '18:00' }
          ]
        });
      } else if (name === 'editBranch' && id) {
        const branch = (page.branches || []).find((b) => b.id === id) || {};
        ctx.openModal({
          title: 'Edit branch', endpoint: '/branches/' + id, method: 'PATCH', submitLabel: 'Save branch', size: 'wide',
          fields: [
            { name: 'name', label: 'Branch name', required: true, value: branch.name || '' },
            { name: 'status', label: 'Status', type: 'select', value: branch.status || 'active', options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] },
            { name: 'address', label: 'Address', span: 2, value: branch.address || '' },
            { name: 'contactEmail', label: 'Contact email', type: 'email', value: branch.contact_email || '' },
            { name: 'contactPhone', label: 'Contact phone', value: branch.contact_phone || '' },
            { name: 'imageUrl', label: 'Branch photo', type: 'media', scope: 'branch-image', accept: 'image/jpeg,image/png,image/webp,image/gif,image/avif', value: branch.image_url || '', span: 2 },
            { name: 'openingTime', label: 'Opening time', value: branch.opening_time || '06:30' },
            { name: 'closingTime', label: 'Closing time', value: branch.closing_time || '18:00' }
          ]
        });
      }
    }
  };

  V.classrooms = {
    async load(ctx) {
      const query = new URLSearchParams();
      if (ctx.filters.branchId) query.set('branchId', ctx.filters.branchId);
      const [classrooms, branches, learners] = await Promise.all([
        R.api('GET', '/classrooms' + (query.toString() ? '?' + query : '')).then((p) => p.data).catch(() => []),
        ctx.has('organisation.read.daycare')
          ? R.api('GET', '/branches').then((p) => p.data).catch(() => [])
          : Promise.resolve((ctx.branches || []).map((b) => Object.assign({}, b, { name: b.name }))),
        ctx.has('learners.read.daycare')
          ? R.api('GET', '/learners?pageSize=200').then((p) => p.data || []).catch(() => [])
          : Promise.resolve([])
      ]);
      const childrenByClassroom = {};
      (learners || []).forEach((l) => {
        if (l.classroom_id) (childrenByClassroom[l.classroom_id] = childrenByClassroom[l.classroom_id] || []).push(l);
      });
      return { rows: classrooms || [], branches: branches || [], childrenByClassroom };
    },

    render(ctx, params, page) {
      const rows = page.rows || [];
      const canManage = ctx.has('classrooms.manage.daycare');
      const capacity = rows.reduce((sum, r) => sum + Number(r.configured_capacity || 0), 0);
      const enrolled = rows.reduce((sum, r) => sum + Number(r.enrolled || 0), 0);
      return R.pageHead('Classrooms', 'Rooms, age groups and how full each one is.',
        canManage ? '<button class="btn btn-primary btn-sm" @click="openNamedModal(\'classroom\')">' + R.icon('plus') + ' Add classroom</button>' : '') +
        '<div class="grid grid-4 section">' +
        R.statCard({ label: 'Classrooms', value: R.number(rows.length), icon: 'door-open', foot: 'Active rooms' }) +
        R.statCard({ label: 'Enrolled', value: R.number(enrolled), icon: 'users', tone: 'sky', foot: 'Across these rooms' }) +
        R.statCard({ label: 'Capacity', value: R.number(capacity), icon: 'maximize', tone: 'plum', foot: 'Configured places' }) +
        R.statCard({ label: 'Utilisation', value: R.percent(capacity ? Math.round((enrolled / capacity) * 100) : 0), icon: 'gauge', tone: capacity && enrolled > capacity ? 'danger' : 'green', foot: 'Enrolled ÷ capacity' }) +
        '</div>' +
        R.filterBar(R.selectFilter(ctx, 'branchId', R.branchOptions(ctx), 'All branches')) +
        '<div class="grid grid-3 section">' + rows.map((c) => {
          const children = (page.childrenByClassroom || {})[c.id] || [];
          const utilisation = Number(c.utilisation || 0);
          const capTone = utilisation >= 100 ? 'var(--reel-danger-500)' : utilisation >= 85 ? 'var(--reel-warn-500)' : 'var(--reel-green-600)';
          const staffLow = Number(c.staff_count || 0) < 2;
          const strip = children.slice(0, 6).map((l) => {
            const nm = (l.first_name || '') + ' ' + (l.last_name || '');
            return '<span title="' + R.attr(nm.trim()) + '">' + R.mediaThumb(l.profile_image_url, nm) + '</span>';
          }).join('') + (children.length > 6 ? '<span class="avatar avatar-more" title="' + R.attr((children.length - 6) + ' more in this room') + '">+' + R.number(children.length - 6) + '</span>' : '');
          return R.card(c.name,
          '<div class="row" style="margin-bottom:8px">' + R.badge(c.status || 'active') +
          '<span class="badge badge-muted">' + R.esc(c.branch_name || '') + '</span>' +
          '<span class="badge badge-sky">' + R.esc(c.age_group || '') + '</span>' +
          (utilisation >= 85 ? '<span class="badge ' + (utilisation >= 100 ? 'badge-danger' : 'badge-warn') + '">' + R.number(utilisation) + '% full</span>' : '') +
          (staffLow ? '<span class="badge badge-warn" title="Fewer than two staff assigned, check your ratio">' + R.icon('alert-triangle') + ' ' + R.number(Number(c.staff_count || 0)) + ' staff</span>' : '') + '</div>' +
          (children.length ? '<div class="avatar-strip" aria-label="Children in ' + R.attr(c.name) + '">' + strip + '</div>' : '') +
          '<div class="metric-bar"><span>Filled</span><div class="bar"><span style="width:' + Math.min(100, utilisation) + '%;background:' + capTone + '"></span></div><span class="val">' + R.number(c.enrolled) + '/' + R.number(c.configured_capacity) + '</span></div>' +
          '<div class="detail-list" style="margin-top:12px">' +
          R.detailItem('Age range', R.number(c.min_age_months) + '–' + R.number(c.max_age_months) + ' months') +
          R.detailItem('Staff assigned', R.number(c.staff_count)) +
          '</div>',
          '<div class="btn-group">' +
            '<a class="btn btn-sm btn-secondary" href="#/app/learner-attendance?classroomId=' + R.attr(c.id) + '" title="Open this room’s register">' + R.icon('calendar-check') + ' Register</a>' +
            (canManage ? '<button class="btn btn-sm btn-secondary" @click="openNamedModal(\'editClassroom\',\'' + R.attr(c.id) + '\')">Edit</button>' : '') +
          '</div>');
        }).join('') + '</div>' +
        (rows.length ? '' : R.emptyState('No classrooms', 'A classroom groups children, staff and observations.', canManage ? '<button class="btn btn-primary" @click="openNamedModal(\'classroom\')">Add classroom</button>' : '', 'door-open'));
    },

    openModal(ctx, name, id) {
      const page = ctx.page || {};
      if (name === 'classroom') {
        ctx.openModal({
          title: 'Add classroom', endpoint: '/classrooms', submitLabel: 'Create classroom', size: 'wide',
          fields: [
            { name: 'branchId', label: 'Branch', type: 'multiselect', oneOrMany: true, required: true, options: R.branchOptions(ctx) },
            { name: 'name', label: 'Classroom name', required: true },
            { name: 'ageGroup', label: 'Age group', required: true, placeholder: 'Toddlers' },
            { name: 'minAgeMonths', label: 'Minimum age (months)', type: 'number', value: 18 },
            { name: 'maxAgeMonths', label: 'Maximum age (months)', type: 'number', value: 36 },
            { name: 'configuredCapacity', label: 'Capacity', type: 'number', required: true, value: 20 }
          ]
        });
      } else if (name === 'editClassroom' && id) {
        const classroom = (page.rows || []).find((c) => c.id === id) || {};
        ctx.openModal({
          title: 'Edit classroom', endpoint: '/classrooms/' + id, method: 'PATCH', submitLabel: 'Save classroom',
          fields: [
            { name: 'name', label: 'Classroom name', required: true, value: classroom.name || '' },
            { name: 'ageGroup', label: 'Age group', value: classroom.age_group || '' },
            { name: 'configuredCapacity', label: 'Capacity', type: 'number', value: classroom.configured_capacity || 0 },
            { name: 'status', label: 'Status', type: 'select', value: classroom.status || 'active', options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] }
          ]
        });
      }
    }
  };

  V.access = {
    async load(ctx) {
      const query = new URLSearchParams();
      if (ctx.filters.q) query.set('q', ctx.filters.q);
      const settled = await Promise.allSettled([
        R.api('GET', '/access/memberships' + (query.toString() ? '?' + query : '')),
        R.api('GET', '/access/roles'),
        R.api('GET', '/access/delegations')
      ]);
      const [memberships, roles, delegations] = settled;
      return {
        rows: memberships.status === 'fulfilled' ? memberships.value.data : [],
        roles: roles.status === 'fulfilled' ? roles.value.data : [],
        delegations: delegations.status === 'fulfilled' ? delegations.value.data : []
      };
    },

    render(ctx, params, page) {
      const tab = ctx.tab || 'members';
      const rows = page.rows || [];
      const roles = (page.roles || []).filter((r) => r.scope_type !== 'platform');
      const delegations = page.delegations || [];
      const canManage = ctx.has('access.manage.daycare');
      return R.pageHead('Users and access', 'Who can see and do what, and the proof of how that changed.',
        canManage ? '<button class="btn btn-primary btn-sm" @click="openNamedModal(\'invite\')">' + R.icon('user-plus') + ' Invite someone</button>' : '') +
        '<div class="grid grid-4 section">' +
        R.statCard({ label: 'Members', value: R.number(rows.length), icon: 'users', foot: R.number(rows.filter((m) => m.status === 'active').length) + ' active' }) +
        R.statCard({ label: 'Roles', value: R.number(roles.length), icon: 'shield-check', tone: 'sky', foot: 'Assignable in this organisation' }) +
        R.statCard({ label: 'Delegations', value: R.number(delegations.filter((d) => !d.revoked_at).length), icon: 'handshake', tone: 'plum', foot: 'Time-limited grants' }) +
        R.statCard({ label: 'Suspended', value: R.number(rows.filter((m) => m.status !== 'active').length), icon: 'user-x', tone: rows.some((m) => m.status !== 'active') ? 'sun' : 'green', foot: 'Access withdrawn' }) +
        '</div>' +
        R.tabs([{ key: 'members', label: 'Members (' + rows.length + ')' }, { key: 'roles', label: 'Roles (' + roles.length + ')' }, { key: 'delegations', label: 'Delegations (' + delegations.length + ')' }], tab) +
        (tab === 'roles' ? this.renderRoles(roles) : tab === 'delegations' ? this.renderDelegations(ctx, delegations, rows, canManage) : this.renderMembers(ctx, rows, canManage));
    },

    renderMembers(ctx, rows, canManage) {
      return R.filterBar(R.searchFilter(ctx, 'q', 'Search by name or email…')) +
        (canManage ? R.bulkBar([
          { label: 'Activate access', icon: 'user-check', path: '/access/memberships/bulk', action: 'activate' },
          { label: 'Suspend access', icon: 'user-x', path: '/access/memberships/bulk', action: 'suspend', tone: 'danger' }
        ], { hint: 'Suspending signs the person out immediately.' }) : '') +
        R.table({ rows, selectable: canManage, columns: [
          { label: 'Person', render: (m) => '<div class="row" style="gap:10px"><div class="avatar">' + R.esc(R.initials(m.display_name)) + '</div><div><span class="cell-strong">' + R.esc(m.display_name) + '</span><span class="cell-sub">' + R.esc(m.email) + '</span></div></div>' },
          { label: 'Roles', render: (m) => {
            // The API now enforces one active grant per role and branch, but
            // keep the display honest for any data created before that fix.
            const seen = new Set();
            const roles = (m.roles || []).filter((r) => {
              const key = r.role + '|' + (r.branchId || '');
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            });
            return roles.length
              ? roles.map((r) => '<span class="badge badge-sky">' + R.esc(R.titleCase(r.role)) + '</span>' + (r.branchId ? '<span class="badge badge-muted">branch</span>' : '')).join(' ')
              : '<span class="muted">No role</span>';
          } },
          { label: 'Status', render: (m) => R.badge(m.status) },
          { label: 'Joined', render: (m) => R.date(m.joined_at) },
          { label: 'Last login', render: (m) => m.last_login_at ? R.relative(m.last_login_at) : 'Never' },
          { label: '', align: 'right', render: (m) => canManage ? '<div class="btn-group">' +
            '<button class="btn btn-sm btn-secondary" @click="openNamedModal(\'assignRole\',\'' + R.attr(m.id) + '\')">Add role</button>' +
            (m.status === 'active' ? '<button class="btn btn-sm btn-ghost" @click="confirmAction(\'Suspend access\',\'This person will be signed out and cannot sign in again until reactivated.\',\'/access/memberships/' + R.attr(m.id) + '\',{method:\'PATCH\',body:{status:\'suspended\'},submitLabel:\'Suspend\',successMessage:\'Access suspended\'})">Suspend</button>' :
              '<button class="btn btn-sm btn-ghost" @click="act(\'PATCH\',\'/access/memberships/' + R.attr(m.id) + '\',{status:\'active\'},{successMessage:\'Access restored\'})">Restore</button>') +
            '</div>' : '' }
        ], emptyTitle: 'No members found', emptyMessage: 'Invite a colleague to give them access.' });
    },

    renderRoles(roles) {
      return '<div class="grid grid-2">' + roles.map((r) => R.card(r.name,
        '<div class="row" style="margin-bottom:8px">' + R.badge(r.scope_type) +
        '<span class="badge badge-muted mono">' + R.esc(r.role_key) + '</span></div>' +
        '<p class="muted small">' + R.esc(r.description || 'No description recorded.') + '</p>' +
        '<div class="muted small">' + R.number(r.permission_count) + ' permissions</div>')).join('') + '</div>' +
        (roles.length ? '' : R.emptyState('No roles', 'Roles are seeded with the platform.', '', 'shield-check'));
    },

    renderDelegations(ctx, delegations, members, canManage) {
      return R.table({ rows: delegations, columns: [
        { label: 'Grantee', render: (d) => '<span class="cell-strong">' + R.esc(d.grantee_name || 'None') + '</span><span class="cell-sub">from ' + R.esc(d.grantor_name || 'None') + '</span>' },
        { label: 'Reason', render: (d) => R.esc(d.reason || 'None') },
        { label: 'Expires', render: (d) => R.dateTime(d.expires_at) },
        { label: 'Status', render: (d) => d.revoked_at ? R.badge('revoked') : (new Date(d.expires_at) < new Date() ? R.badge('expired') : R.badge('active')) },
        { label: '', align: 'right', render: (d) => canManage && !d.revoked_at && new Date(d.expires_at) > new Date() ? '<button class="btn btn-sm btn-ghost" @click="confirmAction(\'Revoke delegation\',\'The extra permissions stop immediately.\',\'/access/delegations/' + R.attr(d.id) + '/revoke\',{submitLabel:\'Revoke\',successMessage:\'Delegation revoked\'})">Revoke</button>' : '' }
      ], emptyTitle: 'No delegations', emptyMessage: 'Delegations grant specific permissions for a limited time, with a reason attached.' },
        canManage ? '<button class="btn btn-sm btn-primary" @click="openNamedModal(\'delegation\')">' + R.icon('plus') + ' Create delegation</button>' : '');
    },

    openModal(ctx, name, id) {
      const page = ctx.page || {};
      const roles = (page.roles || []).filter((r) => r.scope_type !== 'platform');
      const members = page.rows || [];
      if (name === 'invite') {
        ctx.openModal({
          title: 'Invite someone', endpoint: '/access/invitations', submitLabel: 'Send invitation', size: 'wide',
          description: 'They receive a single-use link valid for seven days. Nothing is granted until they accept.',
          fields: [
            { name: 'displayName', label: 'Full name', required: true },
            { name: 'email', label: 'Email address', type: 'email', required: true },
            { name: 'roleKey', label: 'Role', type: 'select', required: true, options: roles.map((r) => ({ value: r.role_key, label: r.name })) },
            { name: 'branchId', label: 'Branch (optional)', type: 'multiselect', oneOrMany: true, options: R.branchOptions(ctx) }
          ]
        });
      } else if (name === 'assignRole' && id) {
        ctx.openModal({
          title: 'Add roles', endpoint: '/access/memberships/' + id + '/roles', submitLabel: 'Assign roles', size: 'wide',
          description: 'Grant one or several roles, either across the whole organisation or for selected branches.',
          fields: [
            { name: 'roleKeys', label: 'Roles', type: 'multiselect', span: 2, required: true, options: roles.map((r) => ({ value: r.role_key, label: r.name, subtitle: r.description || '' })), placeholder: 'Search roles…' },
            { name: 'branchIds', label: 'Branches', type: 'multiselect', span: 2, options: R.branchOptions(ctx), placeholder: 'Leave blank for the whole organisation', help: 'Choose branches to limit the grant. Leave empty to grant organisation-wide.' },
            { name: 'expiresAt', label: 'Expires at', type: 'datetime-local' }
          ]
        });
      } else if (name === 'delegation') {
        ctx.openModal({
          title: 'Create delegation', endpoint: '/access/delegations', submitLabel: 'Create delegation', size: 'wide',
          description: 'You can only delegate permissions you already hold. Delegations expire automatically.',
          fields: [
            { name: 'granteeUserId', label: 'Grant to', type: 'select', required: true, options: members.filter((m) => m.user_id).map((m) => ({ value: m.user_id, label: m.display_name + ' · ' + m.email })) },
            { name: 'expiresAt', label: 'Expires at', type: 'datetime-local', required: true },
            { name: 'permissionKeys', label: 'Permissions', required: true, span: 2, placeholder: 'finance.read.daycare, finance.reports.daycare', help: 'Comma-separated permission keys you already hold.' },
            { name: 'reason', label: 'Reason', type: 'textarea', required: true, span: 2 },
            { name: 'branchId', label: 'Limit to branch', type: 'multiselect', oneOrMany: true, options: R.branchOptions(ctx) }
          ],
          transform: (data) => ({
            granteeUserId: data.granteeUserId,
            expiresAt: data.expiresAt,
            branchId: data.branchId || null,
            reason: data.reason,
            permissions: String(data.permissionKeys || '').split(',').map((p) => p.trim()).filter(Boolean)
          })
        });
      }
    }
  };

  V.audit = {
    async load(ctx) {
      const query = new URLSearchParams({ page: ctx.filters.page || '1', pageSize: '30' });
      if (ctx.filters.action) query.set('action', ctx.filters.action);
      const payload = await R.api('GET', '/audit?' + query).then((p) => p).catch(() => ({ data: [], meta: {} }));
      return { rows: payload.data || [], meta: payload.meta || {} };
    },

    render(ctx, params, page) {
      return R.pageHead('Audit log', 'An append-only record of who did what, when and from where.',
        R.exportButtons('/exports/audit')) +
        R.filterBar(R.searchFilter(ctx, 'action', 'Filter by action, e.g. invoice.')) +
        R.table({ rows: page.rows || [], columns: [
          { label: 'When', render: (a) => '<span class="cell-strong">' + R.dateTime(a.occurred_at) + '</span><span class="cell-sub">' + R.relative(a.occurred_at) + '</span>' },
          { label: 'Actor', render: (a) => R.esc(a.actor_name || 'System') },
          { label: 'Action', render: (a) => '<span class="mono small">' + R.esc(a.action) + '</span>' },
          { label: 'Resource', render: (a) => R.esc(R.titleCase(a.resource_type || 'None')) + (a.resource_id ? '<span class="cell-sub mono">' + R.esc(String(a.resource_id).slice(0, 8)) + '</span>' : '') },
          { label: 'Context', render: (a) => '<span class="muted small">' + R.esc(R.truncate(JSON.stringify(a.metadata || {}), 70)) + '</span>' },
          { label: '', align: 'right', render: (a) => '<button class="btn btn-sm btn-ghost" @click="openNamedModal(\'auditView\',\'' + R.attr(a.id) + '\')">Details</button>' }
        ], emptyTitle: 'No audit events', emptyMessage: 'Every change is recorded here as it happens.' }) +
        R.pager(page.meta, "setFilter('page', " + Math.max(1, (page.meta.page || 1) - 1) + ")", "setFilter('page', " + Math.min(page.meta.totalPages || 1, (page.meta.page || 1) + 1) + ")");
    },

    openModal(ctx, name, id) {
      if (name === 'auditView' && id) {
        const row = ((ctx.page || {}).rows || []).find((a) => a.id === id);
        if (!row) { ctx.toast('That audit event is no longer in view.', 'warn'); return; }
        const html = '<div class="detail-list">' +
          R.detailItem('When', R.dateTime(row.occurred_at)) +
          R.detailItem('Actor', R.esc(row.actor_name || 'System')) +
          R.detailItem('Action', '<span class="mono">' + R.esc(row.action) + '</span>') +
          R.detailItem('Resource type', R.esc(row.resource_type || 'None')) +
          R.detailItem('Resource id', '<span class="mono small">' + R.esc(row.resource_id || 'None') + '</span>') +
          R.detailItem('Branch id', '<span class="mono small">' + R.esc(row.branch_id || 'None') + '</span>') +
          '</div><div class="section"></div><h3>Metadata</h3><pre class="mono small" style="white-space:pre-wrap;background:var(--surface-2);padding:12px;border-radius:8px">' + R.esc(R.json(row.metadata || {})) + '</pre>';
        ctx.openDetail('Audit event', html);
      }
    }
  };

  /**
   * Media library: every picture, video, audio clip and document uploaded by
   * this organisation. Uploads go straight to R2; this page lists the assets
   * and supports bulk cleanup.
   */
  V.mediaLibrary = {
    async load(ctx) {
      const query = new URLSearchParams({ page: ctx.filters.page || '1', pageSize: '24' });
      if (ctx.filters.scope) query.set('scope', ctx.filters.scope);
      const [assets, config] = await Promise.all([
        R.api('GET', '/media/assets?' + query).catch(() => ({ data: [], meta: {} })),
        R.api('GET', '/media/config').catch(() => ({ data: {} }))
      ]);
      return { rows: assets.data || [], meta: assets.meta || {}, config: config.data || {} };
    },

    render(ctx, params, page) {
      const rows = page.rows || [];
      const config = page.config || {};
      const configured = config.configured === true;
      const canManage = ctx.has('media.manage.daycare');
      const canUpload = ctx.has('media.upload.daycare');
      const scopes = config.scopes || [];
      const scopeOptions = scopes.map((scope) => ({ value: scope, label: R.titleCase(scope) }));
      const bytes = (value) => {
        const size = Number(value || 0);
        if (!size) return ', ';
        if (size >= 1024 * 1024) return (size / (1024 * 1024)).toFixed(1) + ' MB';
        if (size >= 1024) return Math.round(size / 1024) + ' KB';
        return size + ' B';
      };
      const card = (asset) => '<div class="media-card">' +
        R.mediaHtml(asset.url, asset.kind, { alt: asset.original_filename }) +
        '<div class="media-card-body">' +
        '<div class="row" style="justify-content:space-between;align-items:flex-start;gap:8px">' +
        '<div style="min-width:0"><div class="cell-strong" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + R.esc(asset.original_filename) + '</div>' +
        '<div class="cell-sub">' + R.esc(R.titleCase(asset.scope)) + ' · ' + R.esc(R.titleCase(asset.kind)) + ' · ' + bytes(asset.size_bytes) + '</div></div>' +
        (canManage ? '<label class="check" style="gap:6px"><input type="checkbox" :checked="isSelected(' + R.attr(JSON.stringify(String(asset.id))) + ')" @change="toggleSelect(' + R.attr(JSON.stringify(String(asset.id))) + ', $event.target.checked)" aria-label="Select file"><span class="muted small">Select</span></label>' : '') +
        '</div>' +
        '<div class="cell-sub">' + R.date(asset.created_at) + '</div>' +
        '</div></div>';
      return R.pageHead('Media library', 'Every photo, video, audio clip and document stored for this organisation.',
        (canUpload && configured ? '<label class="btn btn-primary btn-sm" :class="{ disabled: libraryBusy }">' + R.icon('upload') + ' Upload files' +
          '<input type="file" multiple style="display:none" accept="image/*,video/*,audio/*,application/pdf" @change="uploadLibraryFiles($event)" :disabled="libraryBusy"></label>' : '') +
        (canUpload ? '<a class="btn btn-secondary btn-sm" href="#/app/website">' + R.icon('globe') + ' Website media</a>' : '')) +
        (configured ? '' : '<div class="alert alert-warn section">' + R.icon('alert-triangle') + '<span>File storage is not configured yet. Add the R2 environment variables, then upload media here. Existing links still work.</span></div>') +
        R.filterBar(R.selectFilter(ctx, 'scope', scopeOptions, 'All scopes')) +
        (canManage ? R.bulkBar([
          { label: 'Delete selected', icon: 'trash-2', path: '/media/assets/bulk', action: 'delete', tone: 'danger' }
        ], { hint: 'Deleting removes the file from storage and marks the record as deleted. Audit history is kept.' }) : '') +
        (rows.length
          ? '<div class="media-grid section">' + rows.map(card).join('') + '</div>'
          : R.emptyState('No media yet', configured ? 'Upload a file to see it here.' : 'Configure file storage to start uploading.', '', 'images')) +
        R.pager(page.meta, "setFilter('page', " + Math.max(1, ((page.meta || {}).page || 1) - 1) + ")", "setFilter('page', " + Math.min(((page.meta || {}).totalPages || 1), ((page.meta || {}).page || 1) + 1) + ")");
    }
  };
})();

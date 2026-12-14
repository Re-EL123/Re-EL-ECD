# Offline / "data-free" behaviour

## What it means
Re-EL ECD is an installable PWA. An accessible installation banner appears only after a user has signed up in that browser (or is signed in) and has not installed the app yet, when the browser offers native installation or after a short delay with manual steps on browsers and operating systems that do not. It never appears on signed-out pages, and never once the app is installed on that device. On supported browsers, choose **Install app**, **Install**, **Add to Home Screen**, **Add to Dock**, or the browser's equivalent. Dismissing it shows it again later; it is not shown after installation. Browser and OS restrictions can still prevent installation on older versions.

After the **first** online visit and sign-in, the app shell, saved packs and automatically cached reads work with **zero mobile data**. Changes made offline are stored in an outbox on the device and sync automatically when the connection returns. Nothing about this is magic: data that has never been fetched on this device cannot appear offline, and a small set of sensitive actions intentionally stays online-only (see below).

### Platform installation notes
- **Android / Chrome:** open the browser menu and choose **Install app** or **Add to Home screen**, or use the in-app native prompt when Chrome offers it.
- **iPhone / Safari:** tap **Share**, choose **Add to Home Screen**, then **Add**. Enable **Open as Web App** if your Safari version shows it. On iPad, use the Share button in Safari.
- **iPhone Chrome or Firefox:** open the page in Safari for iOS web-app installation. Browser-specific home-screen support varies by version.
- **Desktop Chrome:** use the address bar install icon or browser menu **Install Re-EL ECD** / **Install app**.
- **Desktop Edge:** use the address bar app icon or **Apps** → **Install this site as an app**.
- **Desktop Safari:** on versions that support it, use **File** → **Add to Dock**. Older macOS or Safari versions may only allow a regular bookmark.
- **Other browsers, devices and OS versions:** use the browser's **Install**, **Add to Home Screen**, **Add to Dock**, or **Add shortcut** option when offered. If it is absent, that version cannot install PWAs.

## App shell
- `sw.js` precaches the URLs in `apps/web/precache.json` at install. That file is generated from `index.html` by `npm run pwa:precache`; run it whenever asset versions change.
- Static assets are served cache-first. Navigations are network-first with a cached fallback.
- **Data saver** (Settings → Data & backups): when on, the service worker does not revalidate cached assets in the background. Weather and other nonessential live calls are skipped offline.
- API reads for pack-eligible screens are cached automatically in IndexedDB (never in Cache Storage) when they succeed online, in addition to the packs you can download manually in Settings.

## Offline packs and automatic caching (IndexedDB)
- Packs cover Today, learners, attendance, curriculum and lesson guides, assessments, parent messages and forms, finance reads, staff records, nursery rhyme recordings and the book library.
- Data is stored in IndexedDB (`reel-offline`), scoped to **user + organisation**, timestamped, and shown in Settings with size and save date.
- `Reel.api()` falls back to a saved GET response when the device is offline, returning `meta.offline: true` and `meta.savedAt`.
- Packs are wiped on sign-out and centre switch. The outbox is **not** wiped by either, because deleting queued changes would lose them.

## Offline writes and sync (outbox)
- When a mutating request cannot reach the server, it is stored in the IndexedDB outbox with a client-generated `Idempotency-Key` instead of being thrown away.
- On reconnect, on app start when online, and from **Settings → Data & backups → Sync now**, queued changes replay in the order they were made.
- The server stores the result of each idempotency key. If a response was lost after the server succeeded, replaying the same key returns the stored result instead of creating a duplicate.
- A queued change the server rejects (for example a permission that was revoked while offline, or a record that changed on the server) is kept as a **conflict** in Settings. It is never silently deleted or overwritten. Review it there.
- Sign-in, MFA, password changes, gate check-in/collection/release, payments and PayFast, subscriptions and upgrades, invitations, data exports, platform administration and impersonation are **never queued**. They require a live connection and the app tells you so instead of pretending they saved.
- File uploads are not queued as metadata-only requests, because a queued placeholder would create an orphan asset. Uploads need a connection.

## Cold offline start
- After an online sign-in, a session snapshot (user, memberships, permissions, centre, CSRF token) is kept on the device for up to **72 hours**.
- If the app is opened offline within that window, it restores that snapshot, shows an **Offline mode** banner with the number of pending changes, and serves saved data.
- After 72 hours offline, or after sign-out, the snapshot is gone and the app asks you to sign in online again. Impersonated sessions are never restored offline.

## Privacy and safety
- Offline copies contain children's personal information. Do not download them on shared or unprotected devices.
- Cached records have a `savedAt` timestamp, treat them as a saved copy, not the live record.
- The outbox survives sign-out and centre switches by design, scoped to the same user and centre, so queued work is not lost. Sign in as the same user to sync it.
- If a device is lost, remove offline data through Settings, or ask an administrator to suspend the account (sessions are revoked on suspension). Queued changes on a lost device cannot sync until that device reconnects as that user.

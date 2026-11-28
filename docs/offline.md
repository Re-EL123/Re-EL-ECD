# Offline / "data-free" behaviour

## What it means
Re-EL ECD is an installable PWA. After the **first** online visit, the app shell and any explicitly downloaded information work with **zero mobile data**. Live records still need a connection — there is no magic offline copy of everything, by design.

## App shell
- `sw.js` precaches the URLs in `apps/web/precache.json` at install. That file is generated from `index.html` by `npm run pwa:precache`; run it whenever asset versions change.
- Static assets are served cache-first. Navigations are network-first with a cached fallback.
- **Data saver** (Settings → Data & backups): when on, the service worker does not revalidate cached assets in the background and the app skips nonessential live calls. This is what makes repeat use genuinely data-free.
- API reads are normally network-only, so children's data is never written to Cache Storage.

## Offline packs (IndexedDB)
- Teachers explicitly download packs for Today, learner records, rhyme recordings and the book library.
- Data is stored in IndexedDB (`reel-offline`), scoped to **user + organisation**, timestamped, and shown in Settings with size and save date.
- `Reel.api()` falls back to a downloaded GET response when the device is offline, returning `meta.offline: true` so views can show a "saved copy" state.
- Packs are **wiped on sign-out, centre switch and offline removal**. Never queue payments, upgrades, invitations or billing actions.
- No Background Sync yet — offline writes are not queued in this version. Attendance and other edits require a connection.

## Privacy and safety
- Offline copies contain children's personal information. Do not download them on shared or unprotected devices.
- Cached records have a `savedAt` timestamp — treat them as a saved copy, not the live record.
- If a device is lost, remove offline data through Settings, or ask an administrator to suspend the account (sessions are revoked on suspension).

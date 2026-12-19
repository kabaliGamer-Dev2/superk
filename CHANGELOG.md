# Changelog

All notable changes to **SuperK** are documented in this file.
Format inspired by [Keep a Changelog](https://keepachangelog.com/), versioning follows [Semantic Versioning](https://semver.org/).

## [1.0.5] — 19 December 2026

Bug-fix release for the v1.0.0 extension and companion site. See also
[UPDATE_LOG.md](UPDATE_LOG.md) for the version-by-version summary.

### Fixed
- **Offscreen ZIP pipeline** — the manifest was missing the `offscreen` permission, so Chrome never created the hidden ZIP worker and every ZIP used the legacy in-worker route. The permission is now declared, and the offscreen document passes its finished Blob URL to the service worker, which performs `chrome.downloads.download` (offscreen documents cannot call `chrome.downloads` directly).
- **Wrong classroom after switching tabs** — the popup no longer accepts a cached list whose `pu_classroomId` does not match the active tab. A fresh scan for the current classroom now replaces the list.
- **150 MB ZIP ceiling** — actual fetched bytes are counted, not only `HEAD` sizes, so unknown `content-length` values can no longer bypass the limit.
- **Feedback validation** — Firestore rules now accept Unicode names and the formatted phone numbers the form accepts, and require `createdAt` to equal `request.time`.
- **Ctrl+K / ⌘K** — the advertised shortcut now focuses the quick filter; Windows shows "Ctrl K".
- **SuperK Desk refresh race** — a stale response can no longer merge into a freshly cleared report list or overwrite page-view totals.
- **Website and docs** — public permissions copy includes `offscreen`; cache tokens bumped for the changed site assets; README install path and page count corrected.

### Changed
- Extension version is now **1.0.5**; release ZIP is `superk-1.0.5.zip` and the site checksum was updated.
- The NUL delimiter in `injected.js` is written as the escape `\u0000`.

### Verification
- 10 offline Node test suites pass (including new `zip-cap-test.js` and `extension-regression-test.js`).
- Firestore emulator checks pass for the fixed rules and the owner/allowlist flow.
- Headless Chromium: `PU_DOWNLOAD_ZIP` through a real offscreen document returns `{ "ok": true, "zipped": 1, "failed": 0 }`.
- `official/releases/superk-1.0.5.zip` has 36 entries and matches `extension/` byte-for-byte.

## [1.0.0] — October 2026

First public release.

### Added
- **One-click subject ZIP packaging** — every topic (PPTs, assignments, lecture notes, question banks, previous papers, lab manuals) sorted into folders (`8. PPTs/`, `6. Assignments/`, …) and packaged into a single `.zip`.
- **Automatic subject detection** from the open classroom breadcrumb — no subject picking, no configuration.
- **Smart filename resolution** — storage slugs and generic titles ("PPT", "Assignment") are resolved into real unit names, with numbered duplicates.
- **Paced download queue** — 350ms throttle between files, with a ~150 MB memory ceiling for single ZIPs; larger subjects fall back to individual downloads.
- **Instant quick filter** (`Ctrl+K` / `⌘K`) across hundreds of classroom documents.
- In-popup **topic counters**, per-file download, **Select all**, **Clear**, and **Rescan**.
- 100% client-side processing — no telemetry, no analytics, no accounts, no servers of our own.

### Notes
- Desktop Chromium browsers only: Chrome, Brave, Edge, Opera, Arc (Manifest V3).
- Works only with the Parul University elearning portal.
- Side-loadable from the website: <https://superk-official.web.app>

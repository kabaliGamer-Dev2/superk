# SuperK Update Log

A plain-language history of SuperK releases: what each version brings and what it fixes.
For the file-level record, see [CHANGELOG.md](CHANGELOG.md).

**Web version:** [superk-official.web.app/updates.html](https://superk-official.web.app/updates.html)

| Version | Released | Type | Highlights |
|---|---|---|---|
| [1.0.5](#v105--bug-fix-release) | 19 December 2026 | Bug-fix release | Reliable one-click ZIPs, correct classroom lists, a real 150 MB ceiling, feedback form and database agreement |
| [1.0.0](#v100--first-public-release) | October 2026 | First public release | One-click subject ZIPs, automatic subject detection, smart filenames, instant quick filter |

---

## v1.0.5 — Bug-fix release

**Released:** 19 December 2026

**Download:** [superk-1.0.5.zip](official/releases/superk-1.0.5.zip)
**GitHub release:** [SuperK v1.0.5](https://github.com/kabaliGamer-Dev2/superk/releases/tag/v1.0.5)

This release fixes the bugs found in the v1.0.0 build. All of the v1.0.0 features remain.

### Fixed

- **One-click ZIP downloads now use the intended ZIP worker.** The extension manifest was missing the `offscreen` permission, so Chrome never started the hidden document meant to build the archive. The ZIP then silently fell back to a slower, memory-heavy route. The permission is now declared, and the hidden document hands its finished archive to the service worker to save. This was verified in Chromium with a real offscreen document.
- **The popup no longer shows the previous classroom's files.** Chrome's local storage is shared by every tab, and the popup used to accept its cached list without checking which classroom it belonged to. It now accepts only the active tab's classroom and replaces the list when the new scan arrives.
- **The 150 MB ZIP limit is now a real ceiling.** It used to rely only on each server's `HEAD` size reply; if that reply was missing, the limit was skipped. The extension now counts the bytes it actually downloads and switches to individual downloads when the total passes 150 MB.
- **The feedback form and its database rules now agree.** The rules used to reject valid names written in non-Latin scripts and accepted phone formats such as `(987) 654-3210`, even though the form allowed them. Both now use the same validation. Reports must also carry the server's own creation time, so the inbox order cannot be forged.
- **Ctrl+K / ⌘K now works.** The popup advertised the shortcut but had no handler. It now focuses the quick filter, and Windows users see the correct "Ctrl K" hint.
- **The private SuperK Desk console no longer corrupts a list during Refresh.** Clicking Refresh while "Load more" was still running could mix the old page of reports into the new list. Refreshes now ignore responses from an earlier request.
- **Website and documentation corrections.** The public permissions section now lists `offscreen` for the ZIP worker. The shared site files received fresh cache tokens so returning visitors pick up the new behaviour. The README's install path now matches the flat release ZIP, and its page count is correct.

### Upgrading from 1.0.0

1. Download [superk-1.0.5.zip](official/releases/superk-1.0.5.zip) and extract it over your existing SuperK folder.
2. Open `chrome://extensions` and press **Reload** on SuperK.
3. Check the version shown on the extension card says **1.0.5**.

### Verification for this release

- 10 offline Node test suites pass, including the new `zip-cap-test.js` and `extension-regression-test.js`.
- A live headless Chromium run of the extension's ZIP message returns `{ ok: true, zipped: 1, failed: 0 }` with the offscreen document created.
- Firestore emulator tests pass for Unicode names, formatted phone numbers, server-time creation checks, and the admin/allowlist rules.
- The release ZIP has 36 entries and matches the `extension/` source byte-for-byte.

---

## v1.0.0 — First public release

**Released:** October 2026

The first public build of SuperK: a Manifest V3 extension and companion website that give Parul University students their bulk PDF downloads back.

### Features

- **One-click subject ZIPs.** Every topic (PPTs, assignments, lecture notes, question banks, previous papers, lab manuals) is sorted into folders and packaged into a single `.zip`.
- **Automatic subject detection** from the open classroom breadcrumb — no subject picking, no configuration.
- **Smart filename resolution.** Storage slugs and generic titles ("PPT", "Assignment") become real unit names, with numbered duplicates.
- **Paced download queue.** A 350 ms throttle between files, a ~150 MB memory ceiling for single ZIPs, and automatic individual downloads for larger subjects.
- **Instant quick filter** (`Ctrl+K` / `⌘K`) across hundreds of classroom documents.
- In-popup **topic counters**, per-file download, **Select all**, **Clear**, and **Rescan**.
- **100% client-side processing** — no telemetry, no analytics, no accounts, no servers of our own.

### Notes

- Desktop Chromium browsers only: Chrome, Brave, Edge, Opera, Vivaldi, Arc (Manifest V3).
- Works only with the Parul University elearning portal.
- Side-loadable from the website: <https://superk-official.web.app>.

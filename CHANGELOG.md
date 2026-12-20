# Changelog

All notable changes to **SuperK** are documented in this file.
Format inspired by [Keep a Changelog](https://keepachangelog.com/), versioning follows [Semantic Versioning](https://semver.org/).

## [2.0.6] — 20 December 2026

Subject-heading, exact-count and download-recovery repair after v2.0.5. File
detection, ZIP contents, naming and limits are unchanged.

### Fixed
- **No default first-subject count on the classroom list.** `dock.js` `currentSubject()` returned `subjects[0]` (Linear Algebra, 27 files on the live classroom) whenever the breadcrumb had no subject, so the collapsed badge and expanded panel showed 27 files before a subject was chosen. The dock now recognises the live subject-list breadcrumb (`pageSubjectState`), shows no count badge and a "Choose a subject · N subjects" heading with no file rows or Download all. Choosing a subject shows its exact file count; returning to the list clears the selection. The selection key includes whether files have arrived, fixing a first-load race where checkboxes opened unchecked.
- **Subject heading kept beside job status.** `addHead()` replaced the subject name and count with job text whenever `pu_job` was active, done or in error. Job progress, Cancel, Show folder, Retry failed, Dismiss and error text now live in a separate `.job-status` banner below the heading. Finished/failed banners are scoped to their subject: switching subjects hides the previous subject's failure instead of showing "Failed: The download failed" in its place. Topic-ZIP job names (`<subject>_<topic>`) are matched back to their owning subject.
- **No false "download failed" after a worker or browser restart.** Many-file jobs persist `pu_job_downloads` (job id, kind, subject, per-file item, Chrome download id, status, error) while running; ZIP jobs persist their items. `reconcileStoredState()` no longer marks jobs interrupted from `updatedAt` age or waits 30 s: it asks `chrome.downloads.search` for every tracked download and finalises/re-attaches from real Chrome state. Completed files count as done, in-progress files are re-attached, only interrupted or never-started files are listed as failed. Startup messages wait on `startupReady`. Legacy active jobs without tracking are ended with a clear message instead of blocking forever.
- **Popup default count and stale failure.** With no open subject, the popup leaves `ACTIVE` empty: count shows `—` and the list prompts "Pick a subject below"; picking a subject chip shows its exact count/files. `jobSubjectMatches()` scopes the progress label, actions and failure card to the job's subject (and clears them when that subject is not the current one).
- **Tracking robustness.** `waitForDownloadCompletion()` polls `chrome.downloads.search` every 2 s in addition to `onChanged`; many-file dispatch no longer awaits each previous download request; cancelling a many job also requests Chrome cancellation of in-flight downloads; offscreen.js answers `PU_ZIP_STATUS` so an interrupted ZIP job still building can be re-attached; ZIP save reconciliation handles stored `pu_zip_result` and `pu_job.downloadId`.
- **Scanner queue.** `injected.js` remembers a breadcrumb/route change that arrives while a scan is in flight and runs one follow-up scan instead of dropping it.

### Tests
- Added `tests/unit/job-recovery.test.js` (7 tests) and `tests/e2e/subject-job-ui.spec.js` (3 Chromium tests); updated `tests/helpers/background-harness.js` for pre-existing download states and `tests/e2e/buttons.spec.js` for the separate job banner.
- Verified against the live portal DOM and a real live 3-file individual-download job in an isolated copy of the user's Brave profile.

## [2.0.5] — 20 December 2026

Failure-reason and subject-naming repair after v2.0.4. File detection, ZIP
contents, downloads, naming and limits are unchanged.

### Fixed
- **Failed files now show their name and the actual reason.** Failed-item records already carried `display`/`name`, `httpStatus` and `error`, but the dock only displayed “1 failed” and the popup only a Retry count. Both now render a failure card with each of up to 25 failed filenames beside its reason: `HTTP 403 — access denied`, `HTTP 404 — file not found`, `HTTP 401 — sign-in required`, `HTTP 5xx — server error`, or `File was not fetched properly` for network, timeout, empty-body and wrong-file failures. Chrome download enum codes such as `SERVER_FORBIDDEN` map to the same `HTTP 403 — access denied` wording; disk-space, filename-length, blocked-file and unknown specific errors get their own readable line. Retry failed remains available; a new job does not inherit the previous job's failure card.
- **Subject name now follows SPA navigation.** The dock reads `nav[aria-label="Breadcrumb"]` directly and prefers the matching subject over stale cached `pu_current`/`activeSubject`, so switching subjects updates the heading without waiting for a rescan. The injected bridge also listens to the Navigation API for same-document URL changes (in addition to its MutationObserver, popstate/hashchange hooks and safety interval).
- **Viewer-cache fallback uses the real subject name instead of “Current view”.** Fallback files are relabelled from the breadcrumb, so titles, subject-scoped lists and individual download filenames remain meaningful after navigating; successful scans also assign extra viewer-cache entries to the breadcrumb's subject. When fallback has zero files the header still names the subject and shows a `0 files` count instead of dropping the name.
- **Portal scan failures are visible.** A subjects API scan error such as `subjects HTTP 403` now appears as `Could not load the full subject list: HTTP 403 — access denied. Showing files already seen on this page.` The popup status names the subject and portal error too. The dock stays expanded for an empty-error fallback instead of collapsing and hiding the notice.
- **Popup fallback with zero items is no longer treated as “still scanning”.** Cache-guard checks honor `pu_scannedAt`; the status line includes the subject plus the API error, and the class line shows the actual active/current subject alongside the classroom ID.
- **Keyboard focus survives delayed dock refreshes.** A pending scan render after Escape no longer replaces the focused FAB with an unfocused copy; `render()` remembers when the previous active element was the FAB and restores focus on the replacement.
- **Hard-refresh guidance is explicit.** Popup, dock stale-bridge messages, options troubleshooting, README and installation FAQ now say **Ctrl+Shift+R (hard refresh)** instead of plain F5/Refresh. Automatic stale-tab recovery from v2.0.4 stays the primary path.

### Added
- `failureReasonText(entry)` in the shared download core, exported for tests, plus four unit tests in `tests/unit/failure-reason.test.js`.
- `tests/e2e/failure-subject.spec.js`: API 403 fallback still names the subject and shows HTTP 403; an SPA switch between two mock subjects updates the dock heading to “Operating Systems” and the 2-file list.
- Failure-card assertions for the dock's partial-failure path and a new popup failure-card test (two files: HTTP 403 and generic fetch error), including Retry count and clearing on a new job.
- A second mock subject (“Operating Systems”, 2 files) in the fixture payload for the SPA switch test.

### Build
- Fixed nondeterministic ZIP hashes caused by JSZip creating implicit `lib/` and `fonts/` directory entries with the current clock. `scripts/build-release.js` now applies the fixed entry timestamp to every archive entry; verified byte-identical before and after a clock-minute boundary.

### Verification
- `npm test`: lint, 46 unit tests, two simulations and 25 Chromium E2E tests pass.
- `npm run test:legacy`: all pass.
- Preview → production hosting verified after publishing; earlier ZIPs remain available.

## [2.0.4] — 20 December 2026

Missing-dock recovery and SPA activation fix discovered right after v2.0.3
shipped. File detection, download behavior, ZIP contents, naming and limits are
unchanged.

### Fixed
- **No floating layout after updating with the classroom tab already open.** Chrome/Brave inject declared content scripts only on a fresh page load. Reloading the extension left an existing classroom tab with no `superk-dock` host at all (the freshly installed extension's local storage stayed empty; a tab refresh restored it). The background worker now pings open classroom tabs after `onInstalled` and service-worker startup; a tab that cannot answer as the current dock version is reloaded once with a per-tab 30 s throttle. Healthy tabs reply and are left untouched.
- **SPA login/classroom-list → classroom navigation never injected the dock.** `content_scripts.matches` was restricted to `/classrooms/*`, so a portal tab that started on the home/list route and navigated into a subject with the History API had no bridge. It now loads across `https://elearning.paruluniversity.ac.in/*`; the dock still hides outside `/classrooms/<id>`, and the injected scanner returns immediately when no classroom id is in the URL — no subjects request and no fallback cache write on other portal routes.
- **Recovery is quiet for active tabs and skips unready ones.** The ping checks both `dock` presence and manifest version, ignores discarded/frozen/loading tabs, uses existing host permissions (no new permission), and never reloads a tab whose current dock answers. Stale manual reloads or earlier-version tabs are covered by the versioned pong.
- **No new storage.** Recovery adds no cookies, telemetry or remote calls; it only queries matching classroom tabs locally and sends the fixed `PU_DOCK_PING` message.

### Added
- **`tests/e2e/recovery.spec.js`** with three Chromium tests: portal shell shows no dock and writes no scan data until SPA navigation (then shows the 8-file dock without a page reload); a current dock answers the recovery ping and its page state stays untouched; a forced stale-tab recovery reloads that same tab once and restores the dock.
- **Mock SPA shell** at `/classrooms` in `tests/mock-portal/server.js` for the same-document navigation test.
- **Dock recovery documentation** in `document/update/SUPERK_v2.0.4_DOCK_RECOVERY.md`.

### Verification
- `npm test`: lint, 42 unit tests, two simulations and 22 Chromium E2E tests pass.
- `npm run test:legacy`: all pass.
- Installed 2.0.3 state on the user's Brave profile was inspected: extension enabled, path/version 2.0.3, files identical to release, and its local storage database empty — confirming no content script had run in the already-open classroom tab. v2.0.4's background recovery removes the need for a manual refresh.
- Site preview → production verified after publishing the new ZIP (earlier ZIPs kept).

## [2.0.3] — 20 December 2026

Button-behavior and dock-positioning repair for the issues reported after
v2.0.2. File detection, ZIP contents, naming and download limits are unchanged.

### Fixed
- **Close button hid the classroom dock for the entire browser session.** Clicking X stored `pu_dock_dismissed` in `chrome.storage.session`, so even a page reload could not bring the dock back. Close now returns the panel to the floating button, focuses it, and the obsolete flag is ignored and cleared on load. Escape uses the same close path; there is no permanent per-session hide state.
- **Expanded panel extended above the top of the viewport.** `bottom` included `--sk-lift` (up to 220 px above a bottom-docked page bar) while `max-height` did not subtract it. The panel now uses `min(600px, 72dvh, 100dvh − bottom offset − lift − 16px top gap)`, with `vh` fallback, so it remains bottom-anchored and on-screen. A measured 742 × 618 viewport with an 88 px fixed footer previously produced `top = -24 px`; the repaired panel stays at `top >= 8 px`, clears the footer and keeps its Download selected footer visible even at 500 px height.
- **Popup checkbox click failed to change selection.** The row click handler manually flipped the checkbox after its native activation, cancelling the user's click; row clicks still work. Direct checkbox clicks now update selection once and the footer state immediately.
- **Select all ignored the current search.** It now adds only files matching the active filter; with "Assignments" showing two files, Clear → Select all gives 2 selected (not 8).
- **Action buttons did not reflect a busy job.** Dock per-file and Topic ZIP buttons and the Download selected button now disable while a job is active (selection/search remain usable); popup per-file Download and Download all states disable consistently and re-enable when the job ends.
- **Partial failures lost Retry failed in the dock.** A finished job with failed items now exposes Retry failed alongside Show folder and is not auto-hidden by the 8-second success timer. `pu_job_items.jobId` must match the visible job before offering retry.
- **Dock notices were set but never rendered.** `state.notice` is now initialized and shown as a warm notice card (for example when every file is already marked downloaded), and start actions clear stale notices.
- **Dock group toggles no longer lose keyboard focus on every click.** They update `aria-expanded` and `.rows.hidden` in place instead of rerendering the panel. Select all/Clear rerenders restore focus through `data-focus-id`.
- **Inactive controls were semantically misleading.** Topic ZIP labels include the topic and drawn icons remain accessible; options cache clearing no longer mentions a removed dismissal key.

### Changed
- **Dock visual polish:** warm paper gradient, layered shadows (30/16/4 px layers plus inner highlight), rounded 24 px panel, pill-shaped file count, stronger primary button with tactile offset, dimensional ink FAB with hover lift, and subtle group shadows.
- **Toolbar/footer hierarchy:** 72dvh ceiling keeps the floating panel close to the bottom; list gets the remaining height; Download selected and privacy note remain pinned in view. Empty/skip notices use readable contrast.
- **Tests:** added `tests/e2e/buttons.spec.js` with seven browser tests covering Close/ reload recovery, bottom anchoring with and without a fixed page bar, short viewport, tick selection, filtered Select all, actual two-file Download selected job, active-job disables, partial-failure Retry after 8.3 s and rendered skipped-file notice.

### Verification
- `npm test`: lint, 42 unit tests, two simulations and 19 Chromium E2E tests pass.
- `npm run test:legacy`: all pass.
- Live site preview → production checks repeated after building the new v2.0.3 ZIP.

## [2.0.2] — 19 December 2026

Layout bug-fix release for the classroom dock and popup subject list. Detection
and download behavior from v2.0.1 are unchanged.

### Fixed
- **Expanded dock list compressed and clipped.** The scrollable `.list` flex column had a max-height, but its `.group` children kept the default `flex-shrink: 1`, so they collapsed below their header + rows height and `overflow:hidden` hid file names and controls; no scroll remained. Groups are now `flex: none`, keeping their full height while the list scrolls.
- **Collapsed dock was a long bottom bar.** Replaced the 710 × 56 px bar with a 48 × 48 px round bottom-right floating button (K mark, file-count badge, safe-area/lift aware). The expanded panel is now max 600 px wide, anchored right and opens above the button.
- **Popup group headers lost their topic name and count.** The heading node was built but never appended in `render()`; restored `topic` + `N files` and added a regression assertion for it.
- **Text chevrons replaced with inline SVG arrow icons.** Popup group headers now use a button with `aria-expanded`; dock groups collapse/reopen too. Popup hidden rows now actually hide (`[hidden]{display:none!important}`), with arrow rotation.
- **Normal list typography.** Group titles use the body font rather than the display face; the 10 px uppercase popup micro-labels became 11–11.5 px sentence-case text. Dock toolbar actions now read Select all / Clear with proper icons; the download/close/collapse glyphs are inline SVGs.
- **Dock list polish.** Sticky group headers, visible thin scrollbar, focus styles and row buttons with accessible names.

### Added
- `tests/e2e/layout.spec.js` (4 Chromium layout checks): compact FAB geometry; each group equals header + rows height; scrollable list reaches the last item; disclosure toggles expose `aria-expanded`; popup topic/count/SVG presence; 390 px no-overflow fit.
- `document/update/SUPERK_v2.0.2_UI_FIX.md` with root-cause measurements from the reported 742 × 618 screenshot viewport.

### Verification
- `npm test`: lint + 42 unit tests + offscreen/router simulations + 12 Chromium E2E tests pass.
- At 742 × 618: collapsed FAB 48 × 48 px at right 16 px; expanded dock 600 px wide; list clientHeight 321 / scrollHeight 617; groups 88/135/135/135/88 px with matching content heights.
- No change to the 2.0.1 live audit results: 475/475 downloadable files, 0 missed URLs.

## [2.0.1] — 19 December 2026

Feature release. See [UPDATE_LOG.md](UPDATE_LOG.md) for the plain-language notes
and [the live audit](document/update/SUPERK_v2.0.1_LIVE_LMS_AUDIT.md) for the
root causes found against the real portal.

### Fixed
- **Missing PPTX/DOCX/XLSX/MP4 files.** The scanner accepted only `kind === "pdf"` or `.pdf` URLs. Live files also come as `document`, `downloadable`, `presentation` and `video`, and a `.pptx` can be labelled `kind: "pdf"`. Files are now classified by URL extension; all five observed types are included and keep their real extension in ZIP and single-download names.
- **Encrypted subjects API.** The live API returns `{ response: "<iv>.<ciphertext>", z: 1 }` (AES-GCM + gzip), not plain JSON. Added the same public client decoder the portal uses (`aes-gcm-v2+gzip`) in `injected.js`; malformed/tampered envelopes reject rather than yielding a silent empty success.
- **Changed live breadcrumb.** The selected subject is now a `span[aria-current="page"]`, not a button. `crumbCandidate()` reads both; the Subjects root still returns the empty state.
- **Missing live CDN host.** Added the exact `edorer-elearning-parul-c5bfac.sgp1.cdn.digitaloceanspaces.com` host alongside the older DigitalOcean bucket (381 files were on the old host, 94 on the new one).
- **No PDF assumptions left in the pipeline.** ZIP and single-download names preserve the real extension, an existing extension is not doubled, and validation is per type (PDF header, OOXML ZIP signature, MP4 `ftyp`, WebM magic; HTML/login pages rejected). Viewer-cache fallback is restricted to document/media extensions so page images never become files.
- **Validated HEAD pre-flight.** All 471 unique live file URLs returned HTTP 200 + Content-Length, so the previously gated size probe is enabled. Over-cap subjects fall through to the individual Chrome download queue; the 150 MB actual-byte cap remains the final guard.
- **Updated accessibility contrast** for disabled buttons and the search shortcut hint after axe checks.

### Added
- **Classroom dock** (Shadow DOM, warm paper): collapsed pill, click to expand, Escape/keyboard focus handling, dismiss for the session, search, selection, per-topic ZIP, Download all, progress, cancel and retry.
- **Faster shared ZIP pipeline** (`extension/lib/zip-build.js`, `download-core.js`): 6-worker fetch pool, bounded size pre-flight, 429/503 retry, actual-byte 150 MB ceiling, deterministic entry plan and ZIP validation.
- **One persisted job controller** with `pu_job` progress, real Chrome download completion tracking (`downloads.onChanged`), cancel, retry-failed items, and the many-download fallback queue.
- **Local download history** (`origin+pathname` key, eviction, 5,000 cap), ✓ markers, optional skip-downloaded, per-classroom cache keys (`pu_items_<cid>`, `pu_meta_<cid>`) with legacy fallback.
- **Options page** — dock switch, concurrency, dispatch gap, skip-downloaded, clear history/cache, reset and copy diagnostics. Self-hosted Poppins + JetBrains Mono; no Google Fonts request from extension pages.
- **v2.0.1 test stack** — Node unit tests, offscreen/router simulations, Playwright Chromium E2E (encrypted mock API, mixed file types, real ZIP download, a11y, release ZIP load), benchmark simulator and CI workflow.

### Security
- Removed the unused `scripting` permission; manifest description no longer says PDFs; runtime-only 30-file release ZIP (manifest at root).
- Safe DOM construction only (no dynamic `innerHTML`), per-classroom cache isolation, safe Map/Set keys for untrusted names, protocol bump to 3.
- Manifest host access is four exact hosts: the LMS page, its API, and both university DigitalOcean buckets.

### Verification
- `npm test`: lint + 42 unit tests + offscreen/router sims + 8 Chromium E2E tests pass.
- Live portal: 4 classrooms, 23 subjects, 484 entries; **475 downloadable entries, 0 missing URLs** (PDF 417, PPTX 32, DOCX 17, XLSX 6, MP4 3). Details: [live audit](document/update/SUPERK_v2.0.1_LIVE_LMS_AUDIT.md).
- Live 4A20_AI download: 27 source files, Chrome state `complete`, 27 matching ZIP entries (80,529,407 bytes); no console errors.
- Synthetic benchmark: 25 × 2 MB fetch wall-time **86.8% lower** than serial v1.0.5 model; ZIP phase 1.9% (below Phase B gate). Details: [benchmark note](document/update/SUPERK_v2.0.1_BENCHMARK.md).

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

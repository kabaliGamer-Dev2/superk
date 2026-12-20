# SuperK Update Log

A plain-language history of SuperK releases: what each version brings and what it fixes.
For the file-level record, see [CHANGELOG.md](CHANGELOG.md).

**Web version:** [superk-official.web.app/updates.html](https://superk-official.web.app/updates.html)

| Version | Released | Type | Highlights |
|---|---|---|---|
| [2.0.6](#v206--subject-heading--download-truth) | 20 December 2026 | State + recovery fix | Dock shows a neutral "Choose a subject" on the classroom list instead of the first subject's 27 files; the selected subject's name and exact count stay visible beside job status/banners in dock and popup; restarted workers reconcile real Chrome download states from a persisted per-file map instead of reporting completed downloads as failed |
| [2.0.5](#v205--failure-reasons--subject-naming) | 20 December 2026 | Feedback + naming fix | Each failed filename shows HTTP 403 — access denied or File was not fetched properly (plus other status/network reasons); dock subject name follows SPA breadcrumb navigation; viewer-cache fallback uses the real subject; scan 403 errors visible; hard-refresh guidance says Ctrl+Shift+R |
| [2.0.4](#v204--dock-recovery-after-update) | 20 December 2026 | Dock recovery fix | Background ping finds already-open classroom tabs without the new dock and reloads a stale tab once; LMS-host bridge makes SPA login/list → classroom navigation show the dock; scanner stays inert outside classroom routes |
| [2.0.3](#v203--dock-buttons--bottom-anchoring) | 20 December 2026 | Button + layout bug-fix | Close returns to the floating button; bottom-anchored, height-capped dock clears bottom page bars; popup checkbox and filtered Select all fixed; busy/Retry rules and deeper paper shadow |
| [2.0.2](#v202--dock--list-layout-fix) | 19 December 2026 | Layout bug-fix | Small bottom-right dock button; scrollable full-height file groups; restored popup topic headers and proper chevron icons |
| [2.0.1](#v201--all-file-detection--faster-zips) | 19 December 2026 | Feature release | PDF, PPTX, DOCX, XLSX and MP4 detection; encrypted API decoding; classroom dock; faster ZIP pipeline; history, options and cancel/retry |
| [1.0.5](#v105--bug-fix-release) | 19 December 2026 | Bug-fix release | Reliable one-click ZIPs, correct classroom lists, a real 150 MB ceiling, feedback form and database agreement |
| [1.0.0](#v100--first-public-release) | October 2026 | First public release | One-click subject ZIPs, automatic subject detection, smart filenames, instant quick filter |

---

## v2.0.6 — Subject heading + truthful download status

**Released:** 20 December 2026

**Download:** [superk-2.0.6.zip](official/releases/superk-2.0.6.zip)
**GitHub release:** [SuperK v2.0.6](https://github.com/kabaliGamer-Dev2/superk/releases/tag/v2.0.6)

A state and recovery repair after v2.0.5. File detection, ZIP contents, naming and limits are unchanged.

### Fixed

- **No borrowed 27 on the classroom list.** The live classroom opens on its subject list. The dock now shows **Choose a subject · 7 subjects** (no file-count badge, no `Download all`) instead of guessing the first subject (Linear Algebra, 27 files). After choosing Linear Algebra it shows **Linear Algebra-03019102BS01-AIML20 · 27 files**; other subjects show their own exact downloadable-file counts (for example PSOSM 18, ICT Workshop 19, 2ACIS 31). Returning to the list clears the selection again.
- **The subject heading never turns into a job error.** Job progress, completion, failure and retry controls now sit in a separate download-status banner below the heading instead of replacing the subject name and count. Active jobs can still be cancelled, completed ZIPs still offer Show folder, successful banners auto-hide after 8 s, and partial failures keep Retry failed and Dismiss. A finished or failed job from another subject no longer follows the student when they switch subjects.
- **Completed downloads are no longer reported as failed after a restart.** Many-file jobs persist a per-file tracking map (`pu_job_downloads`: item, Chrome download id, status, error). If the service worker or browser restarts, startup reconciliation asks Chrome for each download's real state: completed files count as done, still-downloading files are re-attached and finalised when Chrome finishes, and only genuinely interrupted or never-started files appear under Retry failed. The old behaviour marked every active job `error/interrupted` from its timestamp alone, which produced "Failed: The download failed" in the dock and popup even though the files had downloaded. Legacy jobs without a tracking map are ended once with a clear "check your Downloads folder" message instead of staying stuck.
- **Popup follows the same rules.** With no subject open, the popup shows `—` and "Pick a subject below" rather than defaulting to the first subject's 27 files; choosing a chip shows that subject's exact count and files. Progress, failure text and failure cards are scoped to the job's own subject (topic-ZIP names like `Subject_Topic` are matched back to their subject).
- **Robustness.** Chrome download tracking also polls `chrome.downloads.search` every 2 s as a backup to `onChanged`; many-file jobs dispatch without waiting for the previous download request to resolve; cancelling a many job also asks Chrome to cancel in-flight downloads; ZIP jobs still building in the offscreen document are re-attached across a worker restart; the page scanner queues breadcrumb changes that arrive mid-scan instead of dropping them.

### Verification

- `npm test`: lint + **53 unit tests** + offscreen/router simulations + **28 Chromium E2E tests** pass.
- `npm run test:legacy`: all pass.
- Live check in an isolated copy of the student's Brave profile: the subject list shows no 27 badge and "Choose a subject · 7 subjects"; Linear Algebra shows its 27 files; a real three-file `PU_DOWNLOAD_MANY` job completed with Chrome state `complete`, tracking removed and all three history entries recorded.
- Release ZIP: 30 entries, deterministic; SHA-256 in the site checksum and `temp/release-notes-v206.md`.

See [document/update/SUPERK_v2.0.6_SUBJECT_AND_JOB_STATE.md](document/update/SUPERK_v2.0.6_SUBJECT_AND_JOB_STATE.md) for the full investigation and evidence.

---

## v2.0.5 — Failure reasons + subject naming

**Released:** 20 December 2026

**Download:** [superk-2.0.5.zip](official/releases/superk-2.0.5.zip)
**GitHub release:** [SuperK v2.0.5](https://github.com/kabaliGamer-Dev2/superk/releases/tag/v2.0.5)

A feedback and labeling repair after v2.0.4. File detection, downloads, ZIP contents, naming and limits are unchanged.

### Fixed

- **Failed downloads now explain themselves.** The dock previously said only “1 failed” and the popup only showed a Retry count. Both now render a failure card listing each failed filename beside its reason. A 403 from the ZIP fetch shows **HTTP 403 — access denied**; 401/404, 5xx and other HTTP statuses have clear lines. Network failures, timeouts, empty/wrong-file responses and malformed downloads show **File was not fetched properly**. Chrome download codes such as `SERVER_FORBIDDEN` map to the same 403 wording; disk-space, filename-length and blocked-file errors get specific lines. Retry failed stays available and a new job clears the previous card.
- **Subject name follows subject navigation.** The dock reads the LMS breadcrumb directly and prefers its matching subject over stale cached state, so switching subjects updates the heading immediately. The injected bridge now also listens for Navigation API same-document changes, on top of its breadcrumb observer and URL hooks. Viewer-cache fallback files are relabelled with the real subject instead of “Current view”, and download filenames no longer get that generic token after a failed scan.
- **Empty fallback keeps the subject name.** When the subjects API fails with zero viewer-cache files, the dock header now shows the subject name, “0 files” and Rescan rather than dropping the name. It also remains expanded to show the notice.
- **Portal scan failures are shown.** For example: “Could not load the full subject list: HTTP 403 — access denied. Showing files already seen on this page.” The popup status names the subject and portal error; cache guards honor `pu_scannedAt` so an empty fallback is not mistaken for a pending scan.
- **Hard-refresh wording:** fallback guidance across popup/dock messages, options troubleshooting, README and installation FAQ now explicitly says **Ctrl+Shift+R (hard refresh)**. Automatic recovery from v2.0.4 remains first.

### Added

- Shared `failureReasonText(entry)` helper plus four unit tests covering HTTP statuses, Chrome download codes, generic fetch failures and unknown errors.
- New `tests/e2e/failure-subject.spec.js` (API 403 fallback still shows subject + HTTP 403, and a two-subject SPA switch updates the heading/list); failure-card assertions for the dock partial-failure path and a new popup failure test with HTTP 403 + generic error, Retry count, and old-card clearing.
- Second mock subject (“Operating Systems”, 2 files) used by the subject-switch test.

### Verification

- `npm test`: lint, 46 unit tests, both simulations and 25 Chromium E2E tests pass.
- `npm run test:legacy` passes.
- New ZIP built deterministically; preview and production verified with the new hash and preserved earlier releases.

---

## v2.0.4 — Dock recovery after update

**Released:** 20 December 2026

**Download:** [superk-2.0.4.zip](official/releases/superk-2.0.4.zip)
**GitHub release:** [SuperK v2.0.4](https://github.com/kabaliGamer-Dev2/superk/releases/tag/v2.0.4)

A missing-dock repair discovered immediately after v2.0.3 shipped. File detection, downloads, ZIP contents, naming and limits are unchanged.

### Fixed

- **Updating with a classroom tab already open could leave no floating dock at all.** Browsers inject declared content scripts only on fresh page loads. After the extension was reloaded, an existing classroom tab had no `superk-dock` host and the new extension's local storage stayed empty. SuperK now pings open classroom tabs after install/update and worker startup; a tab that cannot answer with the current dock version is reloaded once (30-second per-tab throttle). A healthy current tab answers and is left alone.
- **SPA navigation from login or the classroom list into a subject never got the dock.** The bridge was restricted to `/classrooms/*`, so a tab that started on `/` or `/classrooms` and navigated with `history.pushState` never received the content script. It now loads across the LMS host; the dock stays hidden outside a real classroom route, and the injected scanner returns before any API request or fallback cache write when no classroom id is present.
- **Recovery is permission-light and does not touch unrelated tabs.** It uses the existing LMS host permission and existing content scripts; no new Chrome permission, cookie, telemetry or storage key. It ignores loading, discarded or frozen tabs and never reloads a tab whose current dock replies.
- **The dock answers its own readiness check** with `{ok, dock, version}` through the existing extension message channel, so a stale or orphaned tab from an older version cannot masquerade as healthy.

### Verification

- New `tests/e2e/recovery.spec.js`: (1) portal shell shows no dock and writes no scan data, then SPA navigation to the classroom shows the 8-file dock with page state preserved; (2) ping to a current classroom tab reports ready without reloading it; (3) forced recovery reloads a stale tab once and the dock returns.
- `npm test`: lint, 42 unit tests, both simulations and 22 Chromium E2E tests pass. `npm run test:legacy` passes.
- Diagnosed on the user's installed 2.0.3 Brave extension: version/path/permissions matched the release and code files were identical, but its local storage was empty because no content script had run in the already-open classroom tab. v2.0.4 repairs this automatically.
- New release ZIP built deterministically; preview and production sites verified with the new checksum.

---

## v2.0.3 — Dock buttons + bottom anchoring

**Released:** 20 December 2026

**Download:** [superk-2.0.3.zip](official/releases/superk-2.0.3.zip)
**GitHub release:** [SuperK v2.0.3](https://github.com/kabaliGamer-Dev2/superk/releases/tag/v2.0.3)

A targeted repair for the dock Close/position behavior and controls that did not follow their labels in v2.0.2. File detection, ZIP contents, naming and download limits are unchanged.

### Fixed

- **Close no longer hides the dock for the whole session.** v2.0.2 saved `pu_dock_dismissed` in session storage when X was pressed, so even reloading did not bring it back. Close now collapses the panel to the floating button and returns keyboard focus; Escape takes the same path. The legacy session flag is ignored and cleared when the update loads. To keep the dock off permanently, use Options → Dock.
- **The expanded panel no longer goes off the top of the screen.** Its bottom was lifted above bottom-docked page elements, but its max-height still used the full viewport. The panel is now bottom-anchored and capped by the smaller of 600 px, 72% of viewport height, and the space left above the bottom offset/lift (with 16 px top gap). A 742 × 618 viewport with an 88 px fixed page bar previously gave `top = −24 px`; it now stays fully visible, keeps the footer buttons reachable at 500 px height, and maintains the 72% ceiling.
- **Popup checkboxes now toggle when clicked directly.** The row click handler was flipping the checkbox a second time after the browser's native toggle. It now ignores checkbox clicks and only toggles when the rest of the row is clicked.
- **Popup Select all respects the active search.** It adds only matching files instead of selecting the entire subject while filtered.
- **Action states follow the selected action.** Dock per-file downloads, Topic ZIP and Download selected disable during an active job; popup per-file Download buttons do too, and Download all reflects the busy state. Selection and search stay usable.
- **Partial failures keep Retry failed in the dock.** A done-with-failures ZIP shows both Show folder and Retry failed, and is not auto-hidden after the 8-second success delay. Retry data is matched to the current job id.
- **Dock notices actually appear.** The previously assigned-but-never-rendered `state.notice` is now part of the panel, so an all-files-skipped result (or a start error) gives immediate feedback instead of silence.
- **Dock group toggles keep focus.** They toggle in place instead of rerendering the whole panel, and Select all/Clear restore keyboard focus after their rerender.
- **A deeper paper shadow and clearer surface.** The panel uses a warm gradient with a layered elevation shadow, stronger primary button, pill file-count and subtle group shadows; the floating button uses a dimensional ink fill with hover lift. No contrast or forced-colors regressions.

### Verification

- New `tests/e2e/buttons.spec.js`: 7 tests covering Close → floating button → reload recovery; geometry at 742 × 618, 742 × 500 and above an 88 px fixed bar; dock checkbox, Select all/Clear; an actual two-file Download selected job; busy states; partial-failure Retry after 8.3 s; and the skipped-files notice.
- `npm test`: lint + 42 unit tests + simulations + 19 Chromium E2E tests pass.
- `npm run test:legacy` passes.
- Release ZIP is rebuilt as `superk-2.0.3.zip`; preview and production deployments verified before completion.

---

## v2.0.2 — Dock + list layout fix

**Released:** 19 December 2026

**Download:** [superk-2.0.2.zip](official/releases/superk-2.0.2.zip)
**GitHub release:** [SuperK v2.0.2](https://github.com/kabaliGamer-Dev2/superk/releases/tag/v2.0.2)

A layout-only repair for the classroom dock and popup subject list. File detection, the ZIP pipeline and download behavior from v2.0.1 are unchanged.

### Fixed

- **The expanded classroom list was crushing its topic groups.** `.list` was a flex column with a fixed max-height, but `.group` children still had the default `flex-shrink: 1`. With many topics the browser shrank each group below its content, `overflow:hidden` clipped the rows, and the list had no extra height to scroll. Groups are now `flex: none`; the list keeps its own height and scrolls. At the reported 742 × 618 viewport, five groups measured 45/66/66/66/44 px before (content 88/135/135/135/88 px) and 88/135/135/135/88 px after; the list now reports 617 px of scrollable content in a 321 px area.
- **The collapsed dock was a 710 px wide bar at the bottom of every classroom.** It is now a 48 × 48 px round SuperK button anchored bottom-right (16 px margin, plus the existing safe-area lift) with the file count on a small badge. Its accessible name and described-by text include the count. The expanded panel is capped at 600 px wide and opens above the button.
- **Popup topic headers were missing their title and count.** The code created the heading node but never appended it to the group header. `1. Lesson Plan / 1 file` (and every other topic) now appears again. Dock topic headers still show `topic · N files`.
- **Text arrows were replaced with proper inline SVG chevrons.** The popup group heading is now a real button with `aria-expanded`; both popup and dock groups can be collapsed and re-expanded by mouse or keyboard. The underlying hidden-attribute style is restored for popup rows (`[hidden]{display:none!important}`).
- **List typography is normal again.** Group titles use the body font instead of the display face; tiny 10 px uppercase micro-labels in the popup (eyebrow, author, count caption) are now 11–11.5 px sentence-case text. Dock search/toolbar labels say Select all and Clear, and download/close icons are drawn rather than font glyphs.
- **Dock polish.** Sticky topic headers, a visible thin scrollbar, real focus styles, full-height row controls, and unchanged download, history, search and per-topic ZIP actions.

### Verification

- New `tests/e2e/layout.spec.js` checks: 48 × 48 px bottom-right FAB geometry; every topic group equal to its header + rows; a scrollable list that reaches the final item; disclosure toggles with `aria-expanded`; popup topic/count/chevron presence; and no horizontal overflow at 390 px.
- `npm test` passes lint, 42 unit tests, both simulations and all 12 Chromium E2E tests (including the four new layout tests).
- The v2.0.1 live detection evidence is unchanged: 475/475 downloadable files across 23 subjects, 0 missed URLs.

---

## v2.0.1 — All-file detection + faster ZIPs

**Released:** 19 December 2026

**Download:** [superk-2.0.1.zip](official/releases/superk-2.0.1.zip)
**GitHub release:** [SuperK v2.0.1](https://github.com/kabaliGamer-Dev2/superk/releases/tag/v2.0.1)

This release fixes the live detection gaps found in v1.0.5 and adds the approved v2.0.1 download workflow. It was tested against the real Parul elearning portal: **4 classrooms, 23 subjects, 484 content entries, 475 downloadable files and zero missing file URLs**.

### Detected and fixed from the live portal

- **PPTX, DOCX, XLSX and MP4 were being missed.** The v1.0.5 scanner only accepted `kind === "pdf"` or a `.pdf` URL. The portal marks most files as `document`, uses `downloadable` and `presentation` too, and sometimes labels a `.pptx` as `kind: "pdf"`. SuperK now classifies files from their real URL extension and supports **PDF, PPTX, DOCX, XLSX and MP4**.
- **The subjects API is encrypted.** The live response is `{response:"<iv>.<ciphertext>", z:1}` — AES-GCM over gzipped JSON. v1.0.5 read `j.items` directly, saw no API items, and fell back to PDFs already seen in the performance cache. SuperK now decodes the envelope with the portal's public client cipher (`aes-gcm-v2+gzip`) in the page, with no extra server.
- **The breadcrumb changed to a span.** The selected subject is now `span[aria-current="page"]`, not a button. The scanner now reads both and correctly detects the current subject, including the `Subjects` root state.
- **A missing live CDN host would have blocked 94 files.** Both exact DigitalOcean hosts — the older `edorer-parul-elearning.sgp1…` bucket and the current `edorer-elearning-parul-c5bfac.sgp1.cdn…` host — are now in `host_permissions`.
- **Every extension and download path now preserves the real file type.** ZIP entries, per-file names and signature checks no longer force `.pdf`; OOXML ZIP signatures, MP4 `ftyp`, PDF headers and HTML/login rejection are validated per type.
- **The size pre-flight is live-validated.** 471/471 unique file URLs returned HTTP 200 + Content-Length to HEAD. Three subjects over 150 MB automatically switch from one ZIP to the all-file individual-download fallback; no files are dropped.

### New in v2.0.1

- **Classroom dock** — collapsed bottom pill on classroom pages; expand for search, grouped file list, selection, per-topic ZIP and Download all. Dismiss for the session; keyboard Escape returns to the pill.
- **Faster shared ZIP pipeline** — six-way fetch pool, size pre-flight, a hard 150 MB real-byte ceiling, one retry on 429/503, cancel, and retry of failed files.
- **Real save completion** — Chrome `downloads.onChanged` tracking plus one persisted job state; no more success before Chrome confirms the file or ZIP.
- **Local download history** — ✓ downloaded markers and optional “Skip already downloaded”; stored only in `chrome.storage.local`, keyed by origin+pathname.
- **Options page** — dock switch, concurrency, per-file gap, skip-downloaded, clear history, clear cache, reset and copy diagnostics.
- **Security/maintenance** — removed unused `scripting` permission, exact CDN hosts only, safe pattern-escaped titles/quotes, self-hosted Poppins and JetBrains Mono (no Google Fonts request from extension pages), and per-classroom caches.

### Verification for this release

- `npm test` passes: lint, 42 unit tests, offscreen + router simulations, and 8 real Chromium E2E tests (including encrypted-envelope API, mixed file types, full ZIP download, accessibility and the official release ZIP load check).
- Live audit validated all **475** downloadable entries across 4 classrooms, 0 missing / 0 extra. A live 27-file (80.5 MB) **4A20_AI** ZIP contained all 27 entries (PDF 11, PPTX 7, DOCX 6, XLSX 2, MP4 1), Chrome reported complete, and the entries matched the stored scan plan exactly.
- Synthetic benchmark (150 ms latency, 2 MB/s per-stream cap): 25 × 2 MB fetch wall-time was **86.8% lower** than the serial v1.0.5 model; ZIP phase 1.9% (below the 15% Phase B gate). Details: `document/update/SUPERK_v2.0.1_LIVE_LMS_AUDIT.md` and `SUPERK_v2.0.1_BENCHMARK.md`.
- The official `superk-2.0.1.zip` loads from a clean extraction in a clean Chromium profile.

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

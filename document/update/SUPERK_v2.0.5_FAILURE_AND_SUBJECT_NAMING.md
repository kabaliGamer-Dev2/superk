# SuperK v2.0.5 — Failure reasons, subject names and hard-refresh guidance

**Date:** 20 December 2026

**Build:** 2.0.5 (feedback/labeling patch on top of 2.0.4)

**Scope:** show why a file failed (HTTP 403 or `File was not fetched properly`), keep the subject name visible while navigating between subjects, and use Ctrl+Shift+R (hard refresh) as the documented fallback. Detection, downloads, ZIP contents, naming and limits are unchanged.

## User report

> “Yeah, it was mentioning the file name properly, but if it's failed We have to show the error 403 or Files was not fetched properly. Do the control press shift plus R For the hard refresh And Whenever I just navigate for the Subject, the subject name have to be mentioned .”

Three linked issues:

1. Failed downloads only showed a count (“1 failed”); the file name and actual reason were in stored failure records but not rendered.
2. Portal-scan failures (for example subjects HTTP 403) were silent, and the viewer-cache fallback used the generic subject “Current view”, losing the subject name from lists, titles and individual download filenames.
3. The subject heading could lag behind breadcrumb/SPA navigation; `currentSubject()` preferred stale cached `pu_current`/`activeSubject` over the current page breadcrumb.

## 1. Failure details in the dock and popup

Background `finalizeJob` already stores failed entries in `pu_job_items.items` with filename/display fields and `httpStatus`/`error`; ZIP failures carry `status` from `fetchToBuffer` (`HTTP 403`), while individual Chrome downloads carry enum codes such as `SERVER_FORBIDDEN`.

### Shared formatter

`extension/lib/download-core.js` now exports `failureReasonText(entry)`:

| Record | Displayed text |
|---|---|
| `httpStatus: 403`, `error: "HTTP 403"` | `HTTP 403 — access denied` |
| error includes `HTTP 403` without a numeric field | same |
| `SERVER_FORBIDDEN` (Chrome native download) | `HTTP 403 — access denied` |
| 404 / 401 / 429 / 5xx / other 4xx | `HTTP 404 — file not found` / `HTTP 401 — sign-in required` / `HTTP 429 — server busy, try again` / `HTTP 5xx — server error` / `HTTP 418 — request failed` |
| network failure, timeout, `SERVER_BAD_CONTENT`, content-length mismatch, empty/wrong file body | `File was not fetched properly` |
| `FILE_NO_SPACE`, `FILE_NAME_TOO_LONG`, `FILE_BLOCKED`, `USER_CANCELED` | clear specific messages |
| unknown specific error string | preserved rather than hidden |

### Dock

- `failureBox(job)` creates an accessible failure card from the matching `pu_job_items.jobId`; only appears when `failedCount > 0` and the job is no longer active.
- It is placed at the top of the scrollable `.list` (or above the empty message if no files exist) so footer buttons stay in place and the panel height stays capped.
- For up to 25 entries it shows the filename (`display` → `name` → `title`) and `failureReasonText`; the rest are summarized as “and N more”.
- `Retry failed` remains in the header. The existing auto-hide for successful jobs is skipped when failures exist.
- A new job does not inherit the old card because `jobId` must match.

### Popup

- `jobFailureData()` and `renderFailureDetails()` mirror the dock behavior at the top of `#list`.
- A new job invalidates the previous failure card through the job id match; `Retry failed (N)` uses the same count.
- `renderJobUI()` refreshes the card when storage changes; `render()` re-attaches it after every search/subject/chip render.

### Tests

- `tests/unit/failure-reason.test.js` — four tests for statuses, enum codes, generic failures and unknown text.
- `tests/e2e/buttons.spec.js` — dock partial-failure test now asserts filename `Assignment 1.docx` + `HTTP 403 — access denied` plus retry visibility; new popup failure-card test asserts two failed filenames with `HTTP 403 — access denied` / `File was not fetched properly`, retry label and clearing on the next job.

## 2. Subject name during navigation

### Dock reads breadcrumb directly

`pageSubjectName()` in `dock.js` reads the same `nav[aria-label="Breadcrumb"]` buttons/`[aria-current="page"]` logic used by the injected scanner. `matchingSubject()` resolves an exact/contained name case-insensitively against the loaded subject list. `currentSubject()` now prefers that page value, then cached `state.current`, then `activeSubject`, then the first subject.

Consequences:

- Switching subjects updates the heading at the next dock refresh, even before the scan completes.
- The route timer now notices breadcrumb changes as well as route changes (and detects returning to an earlier subject), so the heading is refreshed even if no storage write occurs.
- The dock's empty-list branch no longer drops the subject name: it shows the breadcrumb subject, `0 files` and Rescan. While still scanning it shows `<subject> — scanning classroom…`.
- `injected.js` adds a Navigation API `navigate` listener for same-document URL changes alongside its existing MutationObserver, popstate/hashchange and 5 s safety observer.

### Fallback uses the real subject

`fallbackFiles()` maps viewer-cache `perfFiles()` entries to `crumbCandidate() || "Current view"`. Therefore an API 403/no-auth fallback keeps `subject = <breadcrumb subject>` instead of `"Current view"`; lists and individual download filenames use the actual subject. Successful scans also assign extra viewer-cache files not already in the API to the breadcrumb subject.

### API errors are shown

- `state.error` is loaded from the per-classroom cache.
- With `state.fallback && state.error` the dock shows a notice, e.g.:
  `Could not load the full subject list: HTTP 403 — access denied. Showing files already seen on this page.`
- If fallback has zero files, the dock stays expanded for the error and shows subject name + `0 files` + Rescan.
- Popup `applyState()` uses `CURRENT || ACTIVE` in the class line, includes the subject in the fallback status (`Subject: ...`), and shows `Portal scan failed: HTTP 403 — access denied.` when `pu_error` is present.
- Cache guards now honor `pu_scannedAt`, so an empty 403 fallback is no longer mistaken for an in-progress scan and overwritten by “Scanning subject…”.
- Popup `classLine` now begins with the subject name followed by classroom id and bridge.

### Tests

- `tests/e2e/failure-subject.spec.js`:
  1. API forced to 403: dock shows HTTP 403 notice, subject `Discrete Mathematics`, 0 files, and after a same-document breadcrumb/navigation change to `Operating Systems` the heading switches while the error remains.
  2. Two-subject fixture: start on Discrete Mathematics (8 files), change breadcrumb + `history.pushState` + `popstate`: heading becomes `Operating Systems`, count `2 files`, one topic group and rows `Unit 1.pdf`, `Unit 2.pdf`.
- Mock fixture now includes a second subject (“Operating Systems”, 2 PDFs). Existing tests remain scoped to Discrete Mathematics; one skipped-files test was updated to expect both subjects in the total history fixture (10) while current subject still has 8.
- The heavier two-subject fixture exposed a delayed-refresh focus race: Escape focused the FAB, then a pending `scheduleRender` replaced it and dropped focus because the old active element was the search input while the new one was the FAB. `render()` now records whether the previous active element was the FAB and restores focus to the replacement; Close/reload/legacy-flag/Escape passes 3/3 repeated runs.

## 3. Hard refresh wording

- Popup stale-bridge/empty-bridge messages: `Ctrl+Shift+R (hard refresh)`.
- Dock stale-protocol messages: `Press Ctrl+Shift+R to reconnect SuperK`.
- Options troubleshooting, README install fallback and `official/installation.html` FAQ: Ctrl+Shift+R (hard refresh) instead of F5.
- Automatic stale-tab recovery from v2.0.4 remains first-line; no manual refresh is required after a normal update.

## 4. Release build determinism repaired

While validating the checksum, repeated v2.0.5 builds produced different archive hashes even though every file hash was identical. Cause: JSZip creates implicit `lib/` and `fonts/` directory entries with **the current clock**; only file entries had the fixed `ZIP_ENTRY_DATE`. `scripts/build-release.js` now stamps every `zip.files[name].date = ZIP_ENTRY_DATE` before generating. Verified by building before/after a clock-minute boundary: identical hash.

## Verification

- `npm test`: lint + **46 unit tests** + offscreen/router simulations + **25 Chromium E2E tests** pass.
  - A11y 3, button/layout/audit 8, extension 4, failure/subject 2, layout 4, recovery 3, release ZIP 1.
- `npm run test:legacy`: all pass.
- Release: `official/releases/superk-2.0.5.zip` — 30 entries, **194,656 bytes**.
  SHA-256: `041b84e8b00f94b49902470595bd2cb52549d44fc2ceb41a0cf64705ce3bd66b`
  Stable across a clock-minute boundary after the directory-timestamp fix.
- Public site: preview channel then production verified (pages/version/hash/cache tokens/preserved older ZIPs).
- GitHub Actions CI: same `npm test` pipeline on main and v2.0.5 tag.

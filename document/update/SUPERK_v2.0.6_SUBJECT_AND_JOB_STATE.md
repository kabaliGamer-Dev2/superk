# SuperK v2.0.6 — Subject heading, exact counts and truthful job recovery

**Date:** 20 December 2026

**Build:** 2.0.6 (state/recovery repair on top of 2.0.5)

**Scope:** keep the selected subject's name and exact file count visible in the dock and popup, stop the dock defaulting to the first subject (Linear Algebra, 27 files) on the classroom's subject list, and stop completed downloads from being reported as failed after a service-worker restart.

## User report

> "Not showing the name whenever I just navigate for the subject in the floating layout … in the default it was showing the number of 27 … when I was fetching it, it have to show the exactly number of resources inside in that particular subject … it was showing the download failed, but actually it was downloading successfully … Inside the Extension layout … I am getting this same problem in the extension too."

## Reproduction against the live portal

The live classroom page and the user's installed Brave extension (unpacked copy, version 2.0.5) were inspected read-only in an isolated copy of the browser profile (no changes to the real profile, session or LMS account).

1. **Default count 27 on the classroom list.** The live classroom opens on its subject list (`nav[aria-label="Breadcrumb"]` contains only "Subjects"). `pu_current` is `null` in storage. The dock's `currentSubject()` treated "no breadcrumb subject" as "pick the first subject from the API" (Linear Algebra, **27** downloadable files) so the collapsed FAB showed **27** and the expanded panel listed Linear Algebra's files before any subject was chosen. The live page shows the classroom has 7 subjects; the first has 27 files, the second 18, the next 17/16/28/19/31.
2. **Subject name replaced by job status.** `addHead()` in `dock.js` returned the job text instead of the subject whenever `pu_job` was active, finished (`done`) or in `error`. After the real download job recorded at 02:26 IST, `pu_job` ended in `phase: "error", reason: "interrupted", error: "SuperK was restarted while this job was running. Please try again."`. Opening or navigating subjects then showed **"Failed: The download failed"** (with Retry/Download all) in place of the subject heading, for as long as that job record stayed in storage. The popup's `#progressLabel` showed the same old failure for every subject, and the subject count in the header was that of the old/default subject.
3. **Completed downloads reported as failed after a worker restart.** `runManyJob()` kept per-file download IDs and outcomes only in service-worker memory. The 40-file job (`many-1797713772957-1`, Discrete Mathematics) was persisted at 25 % (`done 22 / accepted 40`) and then the worker/browser restarted. `reconcileStoredState()` marked every active job as `error / interrupted` solely because its `updatedAt` was older than 30 s; it never asked Chrome for the real state of the documents it had already started. Because Chrome can finish (or already finished) those downloads, the dock and popup showed a failure even though the files were in the Downloads folder. If the restart happened within 30 s of the last write, the job was not reconciled at all and stayed "active" forever with controls disabled.
4. **Additional state issues found while reproducing:** a topic ZIP job's `job.subject` is `<subject>_<topic>`, so a strict subject comparison would hide that job's status for its own subject; the popup auto-selected `subjects[0]` when no subject was open, showing 27 files by default; the background worker had no recovery path for a ZIP job interrupted between `PU_ZIP_START` and `PU_ZIP_SAVE`.

## 1. Dock: selected subject only, neutral default

- `pageSubjectState()` now distinguishes three live-breadcrumb states: **on the subject list** (`Subjects` only), **inside a subject** (returns the subject crumb, even when a topic crumb is also present), and **unknown** (no breadcrumb, legacy pages keep the stored fallback).
- `currentSubject()` returns `null` on the subject list instead of falling back to the first or previously active subject. Inside a subject it matches the breadcrumb against the loaded subject names (case-insensitive, exact or contained) and never keeps the previous subject when the student moves.
- Collapsed FAB on the subject list: no file-count badge; title `SuperK — open to choose a subject`; screen-reader text `No subject selected. Expand SuperK download dock.`
- Expanded dock on the subject list: heading **Choose a subject**, count **N subjects** (7 on the live classroom), no `Download all`, no rows, and a prompt to choose a subject. Rescan remains available.
- When a subject is chosen (via the live SPA card/back navigation, topic view, or the subject list), the heading and count show that subject's exact downloadable files: e.g. PSOSM → 18, ICT Workshop → 19, 2ACIS_A20 → 31, Operating Systems (mock fixture) → 2. Counts are the files SuperK can download; external web links, empty topics and non-file resources shown as "resources" on the LMS card are not downloadable files and remain excluded (Linear Algebra: 31 LMS resources = 27 downloadable files + 4 YouTube links).
- Subjects are re-evaluated whenever the breadcrumb text changes (1.5 s route watcher + popstate + storage updates). Returning to the list clears the selection again instead of keeping the previous subject's 27.

## 2. Dock: job status lives beside the subject, never instead of it

- `addHead()` always renders the subject context (name + exact count + Download all; or neutral scanning/list states). Job information moved to a separate `section.job-status` banner in the panel body.
- The banner shows active progress with **Cancel**, completed ZIP with **Show folder**, retryable failures with **Retry failed**, and a **Dismiss** button for finished jobs. The success banner auto-hides after 8 s as before; a partial-failure banner stays until dismissed or until the student navigates away.
- Banner relevance: an active job is shown on any subject (so it can be cancelled); a finished/failed job is shown only when its subject matches the currently selected subject. A job's `<subject>_<topic>` ZIP name is matched back to its owning subject without confusing longer subject names.
- Failure details (`section.failures`) follow the same relevance and hide/clear on navigation or Dismiss. Error text now explains the cause: e.g. `Failed: All files failed — Download cancelled`, or `Failed: Download was interrupted: …` (previously the generic "Failed: The download failed").
- Fixes a fresh-load race: the selection key now includes whether files have arrived yet, so opening the dock before the first scan finishes still selects the subject's files once they load.

## 3. Popup: no default subject count and no cross-subject failure

- When the page has no open subject, the popup starts with **no ACTIVE subject**: header count shows `—`, the list shows "Pick a subject below to see its exact files and download them.", Download all / Selected are disabled, and subject chips show each subject's true file count. Clicking a chip shows that subject's exact count and files; the status line names the subject and count.
- When the page is inside a subject the popup stays locked to it as before (chips hidden).
- `jobSubjectMatches()` scopes the progress label, progress bar, action buttons and failure card to the job's own subject. Moving to another subject or opening the popup on the subject list hides a previous subject's `Failed: …` label/card instead of presenting it as current. Topic ZIP `<subject>_<topic>` names are matched to their owning subject.
- Job error text uses the same plain wording as the dock (`Failed: Download was interrupted — …`, `Failed: All files failed — Download cancelled`, etc.).

## 4. Background: truthful restart recovery

### New persisted tracking map (`pu_job_downloads`)

- While a many-file job runs, `runManyJob()` persists `{jobId, kind:"many", subject, total, records:[{index,url,item,downloadId,status,error}]}` after Chrome accepts each download and after each outcome (throttled to 200 ms, flushed on start and finalised cleanup). It is removed when the job finishes.
- ZIP jobs persist `{jobId, kind:"zip", subject, total, items}` at start. `offscreen.js` answers `PU_ZIP_STATUS` with the job id it is currently processing.
- `waitForDownloadCompletion()` now also polls `chrome.downloads.search` every 2 s as a safety net beside `downloads.onChanged`, so a missed event cannot leave a finished file counted as "downloading" forever. It returns the real Chrome state and error code (e.g. `USER_CANCELED`, `SERVER_FORBIDDEN`).

### Startup reconciliation (`reconcileStoredState`)

- Runs at worker start; messages that touch jobs (`PU_DOWNLOAD_ZIP`, `PU_DOWNLOAD_MANY`, `PU_CANCEL_JOB`, `PU_ZIP_PROGRESS`, `PU_ZIP_DONE`) wait for it via `startupReady` so a new click cannot race recovery.
- **Many job + tracking map:** every accepted record is checked against Chrome's real download item. `complete` → success; `interrupted` → failure with Chrome's error code; still `in_progress` → the job is re-attached and tracking resumes, finalising when Chrome completes it; records never started before the restart are marked failed (`Download was not started`). The job is then finalised through the normal path: `done` (with per-file failures if any), history updated for succeeded files, `pu_job_items` written only for genuinely failed files, tracking removed.
- **Legacy active job without a tracking map** (for example the user's pre-2.0.6 40-file job): cannot be verified file-by-file, so it is ended as `error / interrupted` once with the message "SuperK was restarted before this download could be finished. Check your Downloads folder, then retry any missing files." — no longer left active or silently blocking new downloads.
- **ZIP jobs:** a stored result or `downloadId` is verified against Chrome (`complete` → done; `interrupted` → save error). A ZIP still building in an offscreen document is re-attached via `PU_ZIP_STATUS` and finalised on `PU_ZIP_DONE`. If the offscreen worker is gone, the job is marked interrupted with a clear message. Saved ZIPs recovered this way also record their items in history.
- `finalizeJob()` closes the tracking writer and removes `pu_job_downloads` / `pu_zip_result`.

### Other background fixes

- Many-file jobs dispatch their downloads without awaiting each previous Chrome download request; a slow or queued first download can no longer stall dispatch of the rest.
- Cancelling a many-file job also asks Chrome to cancel its in-flight downloads (best effort) alongside the existing cancellation result.
- `injected.js` queues a rescan when a breadcrumb/route change arrives during an in-flight scan instead of dropping it.

## Tests and verification

- `tests/unit/job-recovery.test.js` (7 new tests): tracking map persisted during a job and removed after finalize; restart with all downloads complete → `done` not failed; restart with one still in progress → re-attaches, holds the job lock, finishes on Chrome completion; genuinely interrupted file recorded with its name and error code; never-dispatched file marked not started; legacy active job without tracking → interrupted with useful message; ZIP job in save phase recovered as done.
- `tests/helpers/background-harness.js`: supports pre-existing Chrome download states/errors for restart tests.
- `tests/e2e/subject-job-ui.spec.js` (3 new Chromium tests): neutral subject-list dock state and exact count after choosing/switching subjects; subject heading retained beside done/error/legacy-interrupted/partial-failure job banners while jobs stay scoped to their subject; popup no-default count with exact per-chip counts and scoped failure label.
- `tests/e2e/buttons.spec.js` updated to assert the subject heading/count and the separate job banner after a completed download.
- `npm test`: lint + **53 unit tests** + offscreen/router simulations + **28 Chromium E2E tests** pass.
- `npm run test:legacy`: all pass.
- Live verification in an isolated copy of the user's Brave profile: classroom list shows no 27 badge and "Choose a subject · 7 subjects"; choosing Linear Algebra shows "Linear Algebra-03019102BS01-AIML20 · 27 files"; a 3-file live `PU_DOWNLOAD_MANY` job completed (`ok: 3`, Chrome states `complete`), tracking removed and history recorded for all three files.
- Release ZIP `superk-2.0.6.zip`: 30 entries, deterministic, SHA-256 recorded in `temp/release-notes-v206.md` and the website.

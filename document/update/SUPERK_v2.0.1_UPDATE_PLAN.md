> **Implementation status (19 Dec 2026):** implemented as SuperK v2.0.1. A live LMS audit added scope beyond this original plan: the API response is AES-GCM+gzip, the selected subject uses a `span[aria-current="page"]`, and classroom materials include PPTX/DOCX/XLSX/MP4. See `SUPERK_v2.0.1_LIVE_LMS_AUDIT.md`, `SUPERK_v2.0.1_PROGRESS.md`, and `UPDATE_LOG.md`.

# SuperK v2.0.1 — Update Plan & Feature Spec

| Field | Value |
|---|---|
| Document title | SuperK v2.0.1 Update Plan |
| Target product version | **SuperK 2.0.1** (manifest `"version": "2.0.1"`) |
| Baseline version | SuperK 1.0.0 |
| Baseline artefact | `official/releases/superk-1.0.0.zip` (commit `a3b89f8`, 76,297 bytes, SHA-256 `b0c759d6580b651f69835647cd445a445efe0a11ed4b5d79f55906272debc0c3`) |
| Prepared | 19 December 2026 |
| Author | Kabali Gamer |
| Status | **Planned** — nothing in this document is implemented yet unless marked *Current (v1.0.0)* |
| Repository | <https://github.com/kabaliGamer-Dev2/superk> |
| Live site | <https://superk-official.web.app> |

## 0. Non-negotiable safety rules and release principles

These rules apply to every v2.0.1 change and override any feature idea that conflicts with them.

### 0.1 Safety rules

1. SuperK must not modify the LMS backend, database or server-side data.
2. SuperK must not submit forms or trigger actions on behalf of students.
3. SuperK must not interfere with existing LMS functionality.
4. SuperK must not modify original LMS content.
5. SuperK must not inject scripts into the LMS application.
6. SuperK must keep its UI isolated from the LMS using Shadow DOM.
7. SuperK must not collect or transmit student credentials, tokens or private LMS information.
8. SuperK must not introduce unnecessary network requests.
9. All changes must remain limited to SuperK's own extension files.
10. If a feature creates an LMS compatibility or security risk, disable that feature rather than compromising the website.

**Global constraint (G-03…G-06):** all implementations remain inside SuperK's extension architecture. No modification of the Parul LMS backend, database, authentication, application source code, user settings or server-side files. SuperK remains an independent student utility.

> **Interpretation note (needs owner confirmation).** v1.0.0 already runs `injected.js` in the classroom page's MAIN world to read the portal's own session object and call the platform's subjects API, and reuses the existing session header in memory for that call only. v2.0.1 adds no new page-world injection, no edits to LMS DOM/buttons/forms/navigation, and no new network calls to the LMS; the dock lives in its own Shadow DOM host. If rules 5 and 7 are intended to forbid the existing v1.0.0 bridge/token-header flow itself, that is a separate architecture change outside this plan's scope and requires an explicit decision before Phase 1.

### 0.2 Final release principles (v2.0.1 gate)

1. No changes to the LMS backend.
2. No modifications to LMS source code.
3. No unnecessary changes to LMS DOM elements.
4. No credential or token collection.
5. No automatic telemetry.
6. No unnecessary requests to LMS servers.
7. No unsafe HTML injection.
8. No misleading download-success messages.
9. No release without ZIP validation.
10. No public claims without test evidence.

**Primary objective:** SuperK should remain an independent, isolated student utility that works alongside the Parul eLearning website without disrupting its normal functionality.

---

### Status labels used in this document

| Label | Meaning |
|---|---|
| **Current (v1.0.0)** | Exists in the codebase today; code references are given. |
| **Planned (2.0.1)** | Committed scope for the v2.0.1 update. Not built yet. |
| **Proposed** | Candidate feature; included only if scope allows. |
| **Later** | Out of scope for v2.0.1; roadmap only. |
| **Decision** | Needs owner confirmation before implementation. |

### Working assumptions

1. The phrase *“download the whole PDF”* is treated as **“Download all” — collecting every PDF in the open subject**, i.e. the whole-subject ZIP pipeline in `extension/offscreen.js`. Making that path fast is **Feature 1**.
2. *“Floating layout on the bottom of the screen whenever I visit the page”* is treated as a **floating download dock injected into the Parul elearning classroom page** (`https://elearning.paruluniversity.ac.in/classrooms/*`) that appears automatically when the student visits a classroom and offers **Download all**. This is **Feature 2**.
3. Distribution is **manual unpacked ZIP install** only: students download the release ZIP (`superk-1.0.0.zip` today, `superk-2.0.1.zip` next), unzip it, enable Developer mode in `chrome://extensions`, and use **Load unpacked**. There is no store listing and no auto-update; see §2.1 and Appendix D.
4. No behaviour in this document is claimed as measured or verified. All performance figures are *targets to be measured* during implementation.

---

## 1. Executive summary

SuperK v2.0.1 has four workstreams:

| # | Workstream | Type | Outcome |
|---|---|---|---|
| 1 | **Fast bulk PDF download** | Planned (2.0.1) | Parallel, bounded fetching + instant popup + persistent job state + optional streaming ZIP assembly, replacing the strictly sequential HEAD → fetch → zip loop. |
| 2 | **Floating download dock** | Planned (2.0.1) | A Warm Paper bottom dock injected on classroom pages that shows the detected subject, PDF count, and a one-click **Download all** without opening the popup. |
| 3 | **Patches & hardening** | Planned (2.0.1) | Manifest/permission clean-up, HTML-escaping of dynamic status text, job locking, version de-hardcoding, protocol bump, tests and docs/site synchronisation. |
| 4 | **Extra new features** | Planned / Proposed | History with “skip already downloaded”, per-topic download, retry failed only, split ZIPs, study-pack index, badge count, keyboard shortcut, settings page, self-hosted fonts. |

The single biggest speed problem is structural: **every step of the whole-subject download is serial**. With *N* files, v1.0.0 pays *N* sequential `HEAD` round-trips, then *N* sequential `GET` round-trips, then one monolithic `generateAsync` pass. Parallelising the network work behind a small bounded worker pool, and rendering the popup instantly from cache, delivers most of the gain with changes limited to three files.

---

## 2. Scope and non-goals

### In scope for v2.0.1

- `extension/` — popup, background service worker, offscreen document, content script, injected scanner, manifest, options page.
- A new floating dock in the classroom page (content-script UI, Shadow DOM).
- Companion site (`official/`) updates for version 2.0.1 (release ZIP, version badges, installation guide).
- Documentation (`CHANGELOG.md`, `README.md`, `extension/README.md`, release notes, this plan).
- Development/testing tooling files (G-16): `package.json`, `package-lock.json`, `eslint.config.js`, `playwright.config.js`, `tests/unit/`, `tests/e2e/`, `tests/mock-portal/`, `.github/workflows/test.yml`, and `.gitignore` entries for `node_modules/`, `test-results/`, `playwright-report/`, `tests/mock-portal/downloads/`. These stay out of the student release ZIP (Appendix D.1).

### Explicit non-goals for v2.0.1

- No server of our own, no analytics/telemetry, no cloud storage of student files.
- No bypassing authentication, paywalls, or university access control. The extension keeps reusing the student’s existing session only.
- No native `.pptx` / `.docx` / video handling; PDF resources only.
- No Firefox/Safari/mobile port.
- No new Chrome permissions unless unavoidable (keep the existing minimal set; aim for **fewer** permissions than v1.0.0, not more).
- No extension-store submission or publishing plan.

### 2.1 Distribution and update model (manual unpacked ZIP)

- **Install:** the student downloads the release ZIP from the website (or the GitHub repo), unzips it to a permanent folder such as `Documents/SuperK`, opens `chrome://extensions`, enables **Developer mode**, chooses **Load unpacked**, selects the folder that contains `manifest.json`, and pins SuperK.
- **Update (no auto-update):** because distribution is manual, v2.0.1 does not replace itself. Existing 1.0.0 users download `superk-2.0.1.zip`, replace the files in the **same folder** (keeping the folder path keeps the unpacked extension ID and local storage stable), click **Reload (↻)** on `chrome://extensions`, and refresh any open classroom tab (the protocol bump to `pu_v = 3` makes old tabs show the stale-bridge message).
- **Rollback:** re-extract the archived `superk-1.0.0.zip` into the same folder and click Reload.
- **Release artefact:** runtime-only ZIP with `manifest.json` at the archive root, published as `official/releases/superk-2.0.1.zip`; size and SHA-256 recorded on the site and in docs.
- Full packaging file list, existing-user update steps and website/GitHub release steps: **Appendix D**.

---

## 3. Baseline: how v1.0.0 works today and why bulk download is slow

### 3.1 Current whole-subject ZIP path (Current v1.0.0)

```text
popup.js  Download all
  └─ runtime.sendMessage {type:"PU_DOWNLOAD_ZIP"}
       └─ background.js  PU_DOWNLOAD_ZIP (background.js:258-286)
            └─ ensureOffscreen()  →  offscreen.html + offscreen.js
                 ├─ Step 1  HEAD every URL, one by one      (offscreen.js:58-67)
                 ├─ Step 2  GET every URL, one by one       (offscreen.js:72-88)
                 ├─ Step 3  JSZip generateAsync(STORE)      (offscreen.js:113-121)
                 └─ Step 4  chrome.downloads.download blob  (offscreen.js:123-145)
```

The same sequential logic is duplicated in the legacy fallback `legacyZipInSW()` (`background.js:115-214`).

### 3.2 Bottleneck analysis

| ID | Bottleneck | Where | Cost today | Planned fix |
|---|---|---|---|---|
| B-01 | **Sequential size pre-flight** | `offscreen.js:58-67` | *N* sequential `HEAD` requests before any file is fetched. 100 files × 200 ms RTT ≈ **20 s spent before the first byte downloads**. | Parallel HEAD pool (concurrency 8, 5 s timeout each) + cache sizes by URL; optional skip of HEAD when `Content-Length` arrives with the GET. (§4.3 S3) |
| B-02 | **Sequential file fetch** | `offscreen.js:72-88` (and `background.js:138-153`) | One `fetch` at a time. Each file pays its own RTT before transfer starts. | Bounded parallel fetch pool, default **6 workers**. (§4.3 S4) |
| B-03 | **Monolithic ZIP tail** | `offscreen.js:113-121` | Nothing is assembled until every file is fetched; then `generateAsync` re-walks all bytes and CRC32s them on the main thread while holding source buffers **and** the final blob (≈ 2× peak memory). | Phase A: keep JSZip `STORE` behind the pool. Phase B (decision gate): incremental `STORE`-only ZIP assembly with CRC computed as bytes arrive in a Web Worker, releasing buffers early. (§4.3 S5) |
| B-04 | **Popup waits for a fresh rescan every open** | `popup.js:190-230` | `load()` always sends `PU_RESCAN`, shows a skeleton, and polls storage up to **8 × 600 ms = 4.8 s** before rendering, even when cached `pu_items` already exist (`content.js:34-44`). | Stale-while-revalidate: render cached list immediately, refresh silently in the background. (§4.3 S1) |
| B-05 | **Blind 350 ms pacing per individual file** | `background.js:252` | ~2.9 files/sec dispatch ceiling, plus a useless 350 ms sleep **after the last file**. 50 files ≈ 17.5 s of pure waiting before `ok/fail` resolves. | Remove trailing sleep; default inter-dispatch gap 0–150 ms; exponential backoff only when a download call fails. (§4.3 S7) |
| B-06 | **No job lock, no persistence, no cancel** | `background.js:237-286`, `popup.js:239-259` | Buttons stay enabled during a job (double-click starts a second job); closing the popup loses progress UI; no cancel; switching to the dock cannot show an in-flight job. | Single active job controller + `pu_job` state in `chrome.storage.local` + Cancel button. (§4.3 S2, §5) |
| B-07 | **1.5 s polling loop on every classroom page** | `injected.js:205-220` | `setInterval(…, 1500)` runs forever scanning breadcrumb text. Minor CPU/battery cost; part of perceived sluggishness on slow school laptops. | Keep a low-frequency safety interval (5 s) and drive rescans from a `MutationObserver` on the breadcrumb + `popstate`/history hooks. (§7 P-11) |

### 3.3 Current individual download path

`chrome.downloads.download()` resolves as soon as Chrome accepts the file — the browser downloads it asynchronously. The `await` in `background.js:245` therefore measures dispatch, not transfer, which is why the 350 ms `setTimeout` at line 252 mostly adds artificial latency. The original intent (“avoid rate-limit / disk burst”) should be kept as a **configurable, error-triggered backoff**, not a fixed tax on every file.

### 3.4 Version / protocol strings currently in the code

| Item | Current value | Location |
|---|---|---|
| Manifest version | `1.0.0` | `extension/manifest.json:4` |
| Bridge id | `"2.1.0"` | `extension/content.js:35` |
| Payload protocol | `pu_v = 2` | `extension/injected.js:46` |
| Popup About sheet | hardcoded `v1.0.0` | `extension/popup.html:74` |
| Options page heading | hardcoded `v1.0.0` | `extension/options.html:43` |
| Website ZIP link | `releases/superk-1.0.0.zip` | `official/site.js:37-38` and all `official/*.html` |
| Extension README badge | `v1.0.0` | `extension/README.md:1-3` |

All of these must move together in v2.0.1 (see §7.2). When the messaging/job model changes, bump the protocol (`pu_v`) so stale tabs are still detected correctly instead of silently misbehaving.

---

## 4. Feature 1 — Fast bulk PDF download (Planned 2.0.1)

### 4.1 Goals and measurable targets

| Goal | Target (to be measured in §4.7) |
|---|---|
| Popup shows the cached list almost immediately | First meaningful render < 300 ms after popup open when cache exists |
| Pre-flight no longer scales linearly with file count | Parallel HEAD pool; ≤ 8 concurrent; 5 s per-request timeout; results cached per URL |
| File fetch overlaps network latency | Up to 6 concurrent GETs; total fetch wall time approaches `ceil(N/6) × per-file time` and the bandwidth floor |
| ZIP build does not dominate | ZIP phase < 15 % of total job time on a 25-file / 50 MB test subject (decision gate for Phase B writer) |
| Individual downloads dispatch promptly | No 350 ms sleep after last item; default gap ≤ 150 ms |
| No regression in correctness | ZIP magic, folder layout, duplicate numbering, `too-big`, `expired`, `all-failed`, `lib`, `generate`, `save` states all still behave as documented |
| Cancellable and observable | Cancel stops fetches via `AbortController` within 250 ms; progress visible in popup **and** dock, even after closing the popup |

> **Honest limit:** total transfer time can never beat `total bytes ÷ available bandwidth`. The strategy removes *serial latency* overhead and duplicate processing; it cannot make the university’s CDN faster. Public claims will say “faster by removing serial waiting”, with measured numbers from §4.7, not unverified multipliers.

### 4.2 Strategy options considered

| Option | Description | Verdict |
|---|---|---|
| A. Keep sequential | Current behaviour | Rejected — leaves 20 s+ of avoidable network wait on medium subjects |
| B. Parallel fetch + JSZip `STORE` | Pool GETs, keep JSZip | **Ship in v2.0.1 (Phase A)** — small, low-risk change, captures most of the gain |
| C. B + incremental streaming ZIP | Pool GETs; assemble `STORE` ZIP parts as files arrive, CRC off main thread | **Adopt as Phase B behind a measurement gate** — replaces `generateAsync` tail and halves peak memory |
| D. Native messaging / local helper to merge on disk | Desktop companion | Rejected — heavy install, publishing complexity, unnecessary |
| E. Per-file `chrome.downloads` only (no ZIP) | Skip ZIP entirely | Rejected — breaks the core product promise (topic-foldered ZIP) |

### 4.3 Selected pipeline (Planned 2.0.1)

#### S1 — Stale-while-revalidate popup

1. On open, read storage once. If `pu_items` exists and `pu_v` matches the current protocol, call `applyState()` immediately (no skeleton) and mark the list as “refreshing…”.
2. In parallel, send `PU_RESCAN` to the active tab. Replace the fixed 8 × 600 ms polling loop with `chrome.storage.onChanged` plus a short interval fallback; stop as soon as a new scan for the same classroom arrives.
3. On refresh, update items but **preserve the user’s current selection** by matching URLs, so ticks don’t vanish under the student.
4. Show a skeleton only when no valid cache exists.

Files: `extension/popup.js` (`load`, `refreshFromStorage`), optional small helper `extension/lib/state.js`.

#### S2 — Single job controller + persisted job state

Move job orchestration into one code path in `background.js` and publish a shared state record so the popup and the floating dock can both render it:

```js
// chrome.storage.local key: "pu_job"  (written throttled to ~4 updates/sec)
{
  id: "zip-1766123456789-1",
  kind: "zip" | "many",
  source: "popup" | "dock",
  subject: "Discrete Mathematics …",
  phase: "preflight" | "fetch" | "zip" | "save" | "done" | "cancelled" | "error",
  done: 12, total: 40, ok: 12, fail: 0,
  bytesDone: 14800000, bytesTotal: 64000000,   // when sizes are known
  startedAt: 1766123456789, updatedAt: 1766123458120,
  reason: null, error: null, zipName: "Parul/Subject.zip", downloadId: null
}
```

Rules:

- Only one job runs at a time. While `pu_job` is active, Download buttons show a spinner/disabled state; a second request returns `{ ok: false, reason: "busy" }`.
- **Persisted job state (G-05):** essential job metadata (job id, kind, source, subject, phase, counts, timestamps, reason, error, zip name, download IDs) is saved in `chrome.storage.local`. The job controller must **not rely exclusively on in-memory Promises**. The offscreen document writes its final result to a dedicated handshake key (`pu_zip_result`, keyed by `jobId`) as well as messaging the background; the background consumes it, writes `pu_job`, and deletes the handshake key.
- **Wake & reconciliation (G-05):** when the service worker starts (including after termination mid-job), it reads `pu_job` and `pu_zip_result` and reconciles. If the job already has a completed result, finish it and record `done` (never lose a completed ZIP silently). If the job is unfinished and no active operation owns it (stale > 30 s since `updatedAt`, or offscreen gone), mark it `error: "interrupted"` so the UI never hangs in “downloading”. Recovery must **not** create duplicate downloads: check `chrome.downloads.search({ id: downloadId })` / recorded download IDs before starting a new save for an existing result.
- **Offscreen lifecycle (G-05):** reuse one offscreen document while a job is active. Call `chrome.offscreen.closeDocument()` only when the job is finished/cancelled **and** no active fetch, ZIP build or save depends on it; clear the active-job flag before closing so a new job cleanly recreates it.
- **Storage ownership & quota (G-06):** the background service worker is the **sole writer of `pu_job`** (and `pu_job_items`). Other keys have single named owners (table in Appendix B). Writes are wrapped for `chrome.storage.local` quota errors: on quota failure trim oldest `pu_history` entries (and job-item details of superseded jobs) and retry once; never clear an active job or user settings as part of routine cleanup. Use a `pu_schema` key with stepwise migration helpers; missing/corrupt data falls back to defaults without deleting unrelated keys. Throttle writes (≤ 4/s) to avoid unnecessary storage churn.
- Existing `PU_ZIP_PROGRESS` / `PU_PROGRESS` messages may remain for one release for backward compatibility, but the storage record is the single source of truth for UI.
- On completion, keep the record for 60 s (so a closed popup reopened shows “Saved”), then clear or leave last result with `phase: "done"`.

#### S3 — Parallel size pre-flight with cache

```js
const HEAD_CONCURRENCY = 8;
const HEAD_TIMEOUT_MS = 5000;

async function probeSizes(items) {
  const cached = await chrome.storage.session.get("pu_sizes").then(v => v.pu_sizes || {});
  const known = new Map();          // url -> bytes (0 = unknown)
  const toProbe = [];
  for (const it of items) {
    if (cached[it.url] > 0) known.set(it.url, cached[it.url]);
    else toProbe.push(it);
  }
  await runPool(toProbe, HEAD_CONCURRENCY, async (it) => {
    const n = await headSizeWithTimeout(it.url, HEAD_TIMEOUT_MS); // 0 on failure
    known.set(it.url, n);
    if (n > 0) cached[it.url] = n;
  });
  await chrome.storage.session.set({ pu_sizes: cached });
  return { known, knownTotal: sumKnown(known), unknownCount: [...] };
}
```

- Known total > `ZIP_CAP` → finish immediately with `reason: "too-big"` (existing fallback behaviour preserved).
- Unknowns are allowed to proceed; during the fetch pool, keep a running `bytesReceived` counter. If known + received exceeds the cap, abort remaining fetches and return `too-big`.
- `chrome.storage.session` keeps the cache in memory only (cleared on browser restart) — no new persistent data on disk. If `chrome.storage.session` is unavailable, fall back to an in-memory `Map` in the offscreen document.
- The size cache must use `Map` / `Object.create(null)` rather than a plain `{}` so untrusted URLs (e.g. keys containing `__proto__` or `constructor`) cannot collide with object internals (G-07).

**HEAD validation gate (G-04 — required before keeping pre-flight):**

- Test `HEAD` against **one real Parul CDN PDF URL** and check status, response headers (`Content-Length`, accepted method) and whether the signed-URL restriction blocks `HEAD`.
- Retain the HEAD pre-flight only if that test demonstrates reliability.
- If HEAD is unreliable, **remove/disable the pre-flight**; do not block valid downloads because of the pre-flight check.
- Enforce the 150 MB limit during `GET` using `Content-Length` when available **plus an actual byte counter** (abort remaining fetches when the cap is exceeded).
- Do not repeatedly probe LMS/CDN URLs and do not generate unnecessary network traffic (safety rule 8). Never let an unreliable HEAD request prevent a student from downloading an otherwise accessible PDF.

#### S4 — Bounded parallel fetch pool

```js
const FETCH_CONCURRENCY = 6;        // matches Chromium's HTTP/1.1 per-host socket cap; fine for HTTP/2 too
const FILE_TIMEOUT = 90000;         // unchanged per-file cap

async function runPool(items, limit, worker) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      await worker(items[i], i);
    }
  });
  await Promise.all(runners);
}
```

Correctness requirements for the parallel implementation:

- **Deterministic layout & safe naming (G-07, P-19):** reserve final names up front in item order (`zipEntryName(it, i)`) before fetching, so parallel completion order cannot change file names. Use `Map` or `Object.create(null)` — never plain `{}` — for `seen`, caches and history keyed by untrusted titles or URLs (safe against `__proto__` and `constructor` keys). Sanitise every generated filename: strip illegal characters and path separators, reject or rename Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`, with or without extension), and remove trailing dots and spaces. Never use untrusted LMS titles or URLs directly as object keys or filesystem paths without validation. Test duplicate and post-sanitisation colliding names.
- **Per-file isolation**: one failure increments `fail` (and `denied` for 403/404) and never rejects the pool; each fetch gets its own `AbortController` for both the 90 s timeout and job cancellation.
- **Progress**: update `done/ok/fail/bytesDone` under a single throttle (≤ 4 storage/message writes per second) to avoid flooding `chrome.storage` and the SW.
- **Cancellation**: job controller stores an `AbortController`; Cancel aborts all in-flight fetches, stops scheduling new ones, and finishes with `phase: "cancelled"` (no ZIP saved, partial bytes discarded).
- **Ordering of ZIP entries**: add to the builder by index/name, not by arrival order, so topics/files inside the ZIP stay in syllabus order.

#### S5 — ZIP assembly (two phases behind one interface)

Define `buildZip(entries, prog, signal)` in a shared module (`extension/lib/zip-build.js`, loaded via `importScripts` in the SW and `<script>` in `offscreen.html`) so the SW fallback and offscreen path stop duplicating logic.

- **Phase A (ships first, low risk):** keep JSZip `generateAsync({ type: "blob", compression: "STORE" })`; feed it buffers collected by the pool.
- **Phase B (decision gate from §4.7):** if the ZIP phase is > 15 % of job wall time or peak memory approaches 2× payload, replace the builder with an incremental `STORE`-only writer:
  - Recommended library: **`fflate`** (`Zip` + `ZipPassThrough`, MIT, bundled locally — no remote code) or an in-house `lib/zip-stream.js` unit-tested against `zip-test.js`.
  - Each completed file is appended as `[local header + bytes]` parts to a `Blob` parts array; CRC32 runs in a Worker inside the offscreen document; central directory + EOCD are appended at the end; final `new Blob(parts, { type: "application/zip" })`.
  - Memory goal: release each source `ArrayBuffer` as soon as its part is consumed; peak memory ≈ 1× payload + blob overhead.
  - ZIP flags: UTF-8 filename flag (bit 11), method 0 (`STORE`), unchanged topic folder layout.
  - Keep JSZip as an automatic fallback if the streaming writer throws `generate`/`lib`, or keep it only for the legacy path — decide after Phase A benchmarks.
- Keep the existing `< 10 MB` base64 data-URL save fallback untouched.

#### S6 — Save

- Reuse blob URL → `chrome.downloads.download`, revoke URL after 60 s, store `downloadId` in `pu_job`.
- Track the ZIP save download ID with `chrome.downloads.onChanged`; mark the job `done` only after Chrome reports `complete` for that download (G-03). If it turns `interrupted`, record the failure reason and show the error state instead of success.
- Completion state offers **Show in folder** (`chrome.downloads.show(downloadId)`) in popup and dock (no new permission).

#### S7 — Fast individual-file queue (`PU_DOWNLOAD_MANY`)

- Remove the unconditional 350 ms sleep after every item.
- Default inter-dispatch spacing: **0 ms**, or 150 ms configurable in options; the queue is still strictly ordered because `chrome.downloads.download` is awaited for acceptance.
- On a rejected download call, apply exponential backoff (250 → 500 → 1000 ms, capped) for the next dispatch instead of sleeping on every success.
- Publish `pu_job` with `kind: "many"` so popup/dock show progress and allow cancel (cancel stops dispatching new files; already-started Chrome downloads are left to the browser, and the UI explains that).

**Download completion tracking (G-03):**

- `chrome.downloads.download()` only initiates a download — it returns a download ID. Store every returned ID.
- Listen to `chrome.downloads.onChanged` for each ID and recognise states `in_progress`, `complete` and `interrupted` (and `queued` → accepted).
- Report **success only after Chrome confirms `complete`**. Record the failure reason (`error` from the interrupted delta / download item) where available.
- **User-facing states:** `Accepted` (Chrome accepted the request) → `Downloading` (in progress) → `Completed` (finished successfully) or `Interrupted` (failed or interrupted).
- **Never report a queued/accepted download as successfully downloaded.** Popup, dock and `pu_job` counts must distinguish accepted, downloading, completed and interrupted.

#### S8 — Retry failed only (ties into §6)

- The job record stores per-item status `{ url, name, ok, status?, error? }` (truncated error strings, max 160 chars) while the job is recent.
- “Retry failed (N)” re-runs only failed entries with the same pipeline.

### 4.4 Message / state flow (Planned 2.0.1)

```mermaid
sequenceDiagram
  participant P as Popup / Dock
  participant S as chrome.storage
  participant B as background.js (job controller)
  participant O as offscreen.js
  participant C as CDN (Spaces)

  P->>S: read pu_items + pu_job
  S-->>P: cached list renders instantly
  P->>B: PU_DOWNLOAD_ZIP {items, subject, source}
  B->>S: pu_job = running (preflight)
  B->>O: PU_ZIP_START {jobId, items, subject}
  par bounded pool (6)
    O->>C: GET file A
    O->>C: GET file B
    O->>C: GET file C …
  end
  O-->>S: throttled progress writes (phase, done, ok, fail, bytes)
  P-->>S: storage.onChanged updates bar in popup/dock
  O->>O: assemble ZIP (Phase A JSZip / Phase B streaming)
  O->>B: PU_ZIP_DONE {ok, zipped, failed, downloadId}
  B->>S: pu_job = done / error / cancelled
  P-->>S: completion state (Show in folder)
end
```

### 4.5 Proposed constants

| Constant | Value | Notes |
|---|---|---|
| `ZIP_CAP` | 150 MB (keep) | Revisit with split ZIP feature (§6) |
| `HEAD_CONCURRENCY` | 8 | Used only if the G-04 HEAD validation passes; otherwise pre-flight is disabled |
| `HEAD_TIMEOUT_MS` | 5000 | Separate from the 90 s file fetch timeout; used only with validated HEAD (G-04) |
| `FETCH_CONCURRENCY` | 6 | Configurable 2–8; default 6 |
| `FILE_TIMEOUT` | 90000 ms (keep) | Per-file; pool isolates stalls |
| `PROGRESS_WRITE_INTERVAL_MS` | 250 | Throttle for `pu_job` writes |
| `MANY_DISPATCH_GAP_MS` | 0 (or 150) | Decision D-06 |
| `PU_PROTOCOL_VERSION` | 3 | Replaces literal `pu_v = 2` |

### 4.6 Compatibility & failure-state preservation

Every existing reason code must still reach the caller with the same shape: `too-big`, `expired`, `all-failed`, `lib`, `generate`, `save`, plus new `cancelled`, `busy`, `interrupted`. `offscreen-sim-test.js` and `router-sim-test.js` must be extended (not replaced) to assert these on the new pipeline.

### 4.7 Benchmark & measurement plan

**Frozen baseline (verified via GitHub CLI on 19 December 2026).** The v1.0.0 baseline already exists in the public repo `kabaliGamer-Dev2/superk`: `official/releases/superk-1.0.0.zip` was committed in `a3b89f8` (76,297 bytes, SHA-256 `b0c759d6580b651f69835647cd445a445efe0a11ed4b5d79f55906272debc0c3`) and is on `main` at `0e937ff` (17 October 2026). The repo currently has **no git tag and no GitHub Release**; the release artefact is the committed ZIP file. **Warning:** the local working copy is dirty — six extension files are modified vs `HEAD` and the local `official/releases/superk-1.0.0.zip` has been rebuilt from those working files (77,467 bytes, SHA-256 `8916216b…`, uncommitted). Benchmark against a checkout of commit `a3b89f8` / the remote committed ZIP, never the dirty local ZIP, and restore/commit the local state before starting v2.0.1 edits. Recommended: create annotated tag `v1.0.0` at `a3b89f8` now, and `v2.0.1` at release time.

Add `tests/bench-sim.js` (Node, stub fetch with a simulated 150 ms latency per file and 2 MB/s per-stream bandwidth cap) and record real-browser timings with `performance.now()` marks:

| Subject profile | Baseline v1.0.0 | v2.0.1 target |
|---|---|---|
| 5 files, 2 MB each | measure | record |
| 25 files, 2 MB each | measure | record |
| 100 files, 1 MB each | measure | record |
| 40 files, 4 MB each (≈160 MB → `too-big`) | measure time-to-too-big | record |
| 1 file only (edge: pool size 1) | measure | no regression |

Capture: time-to-first-render (popup), time-to-first-byte, preflight time, fetch time, zip time, save time, peak `performance.memory.usedJSHeapSize` (where available), and ZIP validity (`PK` magic + entry list). Store results in `document/update/` as a benchmark note before making any public speed claim.

**Owner-approved targets (G-18; internal acceptance targets only, not public claims):**

- Capture the full v1.0.0 baseline **before** making any performance change.
- At **25 files** (2 MB each): target **at least 50 % lower fetch wall-time** versus the frozen baseline.
- At **1 file**: **no performance regression**.
- Preserve download correctness (ZIP entries, names, ordering, error states).
- Do not sacrifice reliability for speed.
- Performance improvements must not increase LMS requests unnecessarily or overload the LMS server (safety rule 8).
- Only publish measured, reproducible performance results; no public claims without test evidence.

### 4.8 Risks and mitigations

| Risk | Mitigation |
|---|---|
| CDN/S3 rate-limits a burst of 6 requests | Concurrency configurable (default 6, options 2–8); on HTTP 429/503 back off and retry that file once |
| Parallelism changes ZIP file order/names | Names reserved in item order before fetching; test asserts entry list identical to v1.0.0 |
| `chrome.storage.local` write churn | Throttle to 4/s; only write on change of counters/phase |
| Offscreen document killed mid-job | Job timeout still enforced; stale-job reconciliation on SW start marks `interrupted`; user can retry |
| Service worker sleeps during long job | Existing keep-alive storage tick retained plus progress writes every ≤ 250 ms from offscreen |
| Phase B streaming writer bug produces corrupt ZIP | Gate behind validation tests + keep JSZip fallback path selectable |
| Memory pressure on low-end laptops | Phase B releases buffers early; cap remains 150 MB; `too-big` fallback to individual still works |

---

## 5. Feature 2 — Floating Download Dock (Planned 2.0.1)

### 5.1 Concept

When a student visits any Parul elearning classroom page (`https://elearning.paruluniversity.ac.in/classrooms/*`), SuperK shows a compact **Warm Paper** dock fixed to the bottom of the viewport. It surfaces the already-detected subject and its PDF count, and gives a one-click **Download all** without opening the extension popup. Expanding it reveals the grouped file list with search, selection, per-topic download, and live progress.

The dock is built from the same cached scan the popup uses; it performs no independent network scanning of its own (the existing page-world scanner remains the single data source).

### 5.2 Visibility rules (Proposed defaults — Decision D-01)

| Condition | Dock behaviour |
|---|---|
| URL is not `https://elearning.paruluniversity.ac.in/classrooms/*` | Not injected at all (content script match unchanged) |
| Classroom page loads, scan in progress | Collapsed pill: “SuperK · Scanning classroom…” with subtle shimmer |
| Scan done, PDFs found for the open subject | Collapsed pill: “SuperK · 42 PDFs · [Download all] · ⌃” — **appears automatically** |
| Scan done, fallback/viewer-cache only | Pill with amber note dot: “Viewer cache · 6 PDFs”; expanded panel shows the fallback explanation |
| No auth (`pu_noAuth`) | Small pill “SuperK · Sign in to the portal, then Rescan” with Rescan action |
| No PDFs found | Small pill “SuperK · No PDFs yet · Rescan” (auto-hides after 8 s, reappears on rescan/manual trigger) — or stays minimized; Decision D-01 |
| Student dismisses with × | Hides for the rest of the browser session on this site (`chrome.storage.session` key `pu_dock_dismissed`). Option “Don’t show this dock” in options disables permanently |
| `dockEnabled === false` in settings | Never rendered |
| Extension context invalidated (reloaded extension) | Dock removes itself silently and stops listeners |

### 5.3 Anatomy

**Collapsed (default, ~56 px tall, centred, max-width 720 px):**

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ ◈ SuperK   Discrete Mathematics (03019103BS01) · 42 PDFs   [Download all]  ⌃ │
└────────────────────────────────────────────────────────────────────────────┘
```

**Expanded (up to 60 vh, scrollable list, shadow-isolated):**

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ ◈ SuperK   Discrete Mathematics · 42 PDFs             [Download all]  ⌄ ×  │
│ [ Search subject · topic · title…                     ]  [Rescan] [✓ All] [✕]│
│ ── 8. PPTs · 12 files ───────────────────────────────────────  [↓ Topic ZIP] │
│   ☑ Unit 1       8. PPTs                                           [↓]      │
│   ☑ Unit 2       8. PPTs                                           [↓]      │
│ ── 6. Assignments · 8 files ───────────────────────────────── [↓ Topic ZIP] │
│   ☐ Assignment1  6. Assignments                                    [↓]      │
│ ─────────────────────────────────────────────────────────────────────────── │
│  12 selected                                  [Download selected]           │
│  Independent student tool · Personal study use                               │
└────────────────────────────────────────────────────────────────────────────┘
```

The expanded panel ends with the subtle footer line **“Independent student tool · Personal study use”** (G-13). It must not claim affiliation with or endorsement by Parul University.

**Downloading (collapsed or expanded header transforms):**

```text
│ ◈ SuperK  Fetching 12/42 — 9.4 / 38 MB  ▓▓▓▓▓▓░░░░░░░░░░  [Cancel]          │
│ ◈ SuperK  Zipping 60% …                                                      │
│ ◈ SuperK  ✓ Saved Parul/Discrete Mathematics.zip — 42 files   [Show folder] │
```

### 5.4 State machine

| State | Entered when | Primary action | Exit |
|---|---|---|---|
| `scanning` | Dock mounts, no/stale `pu_items` | none | scan result in storage |
| `ready` | `pu_items.length > 0` | Download all (ZIP) | click → `downloading` |
| `downloading` | `pu_job.phase` in `preflight/fetch/zip/save` | Cancel | job ends → `done` / `error` / `cancelled` |
| `done` | `pu_job.phase === "done"` | Show in folder | auto-fade to `ready` after 8 s |
| `error` | `phase === "error"` or reason in `expired/all-failed/too-big/save/generate/lib` | Rescan / Retry failed / Download individually | user action |
| `cancelled` | Cancel pressed | Download all | retry |
| `no-auth` / `fallback` | `pu_noAuth` / `pu_fallback` | Rescan | new scan |
| `dismissed` | × clicked (session) | — | next browser session or settings toggle |

Messages mirror the popup’s existing copy so vocabulary stays consistent (e.g. “File links expired (403/404). **Rescan** for fresh links, then retry.”).

### 5.5 Interaction rules

- **Primary button** in `ready` starts `PU_DOWNLOAD_ZIP` for the active subject exactly like the popup. During `downloading` it becomes **Cancel** (`PU_CANCEL_JOB`).
- **Per-topic “Topic ZIP”** in expanded view sends `PU_DOWNLOAD_ZIP` with that topic’s items only; filename `Parul/<Subject>_<Topic>.zip`; internal folders remain the topic folder.
- **Row download icon** downloads one file via `PU_DOWNLOAD_MANY` with one item.
- **Checkbox selection** is dock-local (independent from popup selection). “All” selects visible (post-search) rows; “✕” clears.
- **Rescan** triggers the existing scanner via `window.postMessage({ type: "PU_SCAN" }, "*")` (same path `content.js` uses for `PU_RESCAN`), then renders when storage updates.
- **Keyboard**: `Enter`/`Space` on toggle expands; `Escape` collapses (does not trap focus, since the dock is non-modal); all controls reachable by Tab in DOM order; focus ring uses Warm Paper ink outline.
- **Trusted input only (G-08):** every download or action handler checks `event.isTrusted === true` and that the event originates from the dock's own Shadow DOM controls before calling the background; synthetic events dispatched by page scripts are ignored.
- **No LMS modification (G-08, safety rules 2–4):** the dock never modifies, hides, re-parents or intercepts events on LMS buttons, forms, navigation or content. It renders only inside its own host element.
- **Route leave (G-08):** when the SPA navigates away from a classroom route, or the breadcrumb no longer identifies a classroom, the dock hides itself and re-shows only when a supported classroom route returns.
- **Fail closed (G-08, safety rule 10):** if the dock cannot mount or render safely (no Shadow DOM/`adoptedStyleSheets`, storage or runtime unavailable, style blocked), it removes itself cleanly and leaves the LMS page fully usable with no page errors.
- **SPA navigation**: existing breadcrumb watcher triggers a scan; dock keeps its expanded state and replaces the list content when the subject changes.
- **Multiple classroom tabs**: each tab hosts its own dock; `pu_items` is shared in `chrome.storage.local`, so the background writes should include the classroom id (`pu_classroomId`). Popup/background already scope by classroom where relevant; dock filters `pu_items` for `pu_current` matching its own breadcrumb-derived subject where possible. If two tabs are on different classrooms, the last scan wins in storage — **Decision**: acceptable for v2.0.1 or move scan cache to per-classroom key `pu_items_<classroomId>` (recommended, low effort, avoids cross-tab clobbering).

### 5.6 Technical architecture

```text
content.js  (existing bridge)
   │ writes pu_items, pu_current, pu_classroomId, pu_v, pu_scannedAt → chrome.storage.local
   ▼
dock.js     (new content script, isolated world, runs after content.js)
   ├─ mounts <superk-dock> host element on document.documentElement
   ├─ attachShadow({ mode: "open" }) + adoptedStyleSheets (fallback <style>)  ← full CSS isolation; no external CSS/fonts
   ├─ reads chrome.storage.local on start + subscribes chrome.storage.onChanged
   ├─ ignores synthetic events (event.isTrusted check) on all actions
   ├─ sends PU_DOWNLOAD_ZIP / PU_DOWNLOAD_MANY / PU_CANCEL_JOB to background
   └─ renders pu_job progress & completion; uses inline SVG icons (no images)
```

**Manifest change (no new permissions):**

```json
"content_scripts": [
  {
    "matches": ["https://elearning.paruluniversity.ac.in/classrooms/*"],
    "js": ["content.js", "dock.js"],
    "run_at": "document_idle"
  }
]
```

`dock.css` is **not** a separate web-accessible file. Per G-08, all dock styles are bundled locally inside `dock.js` as a CSS string and applied with a constructable stylesheet (`new CSSStyleSheet()` + `shadowRoot.adoptedStyleSheets = [sheet]`) where supported; the fallback is a `<style>` element inside the shadow root. The dock makes no external font or stylesheet requests: typography uses a local system font stack (no `@font-face`/WAR dependency) and icons are inline SVG.

```json
"web_accessible_resources": [
  { "resources": ["injected.js"], "matches": ["https://elearning.paruluniversity.ac.in/*"] }
]
```

Benefits: no page-CSP blocking of `<link>`, no extra web-accessible-resource surface, no third-party requests, and no styles leaking into the portal.

**Why this design:**

- **Shadow DOM** guarantees portal CSS cannot break the dock and dock CSS cannot disturb the portal layout.
- **Storage-driven UI** means a download started from the popup shows progress in the dock (and vice versa) without extra messaging plumbing.
- **No `chrome.tabs`/`tabs` permission needed**: the content script already has the page context; the background can record `sender.tab.id` internally if targeted notifications are ever needed.
- **Message scope**: content scripts can send `chrome.runtime.sendMessage` and receive the sendResponse callback; progress is read from storage rather than `chrome.runtime.sendMessage` broadcasts (which do not reliably reach content scripts — `chrome.tabs.sendMessage` would be required).

### 5.7 Visual specification (Warm Paper)

| Token | Value |
|---|---|
| Dock surface | `#FBF9F3` with 1.5 px `#2A2529` border and `0 12px 32px rgba(42,37,41,.18)` shadow |
| Page dim (behind expanded panel) | none — non-modal; dock only |
| Primary button | ink `#2A2529` fill, paper `#F3F0E7` text, 99 px radius |
| Secondary button | paper fill, ink border, 99 px radius |
| Status / progress | `#544D52` text, ink progress bar on `#E9E3D1` track |
| Radius | Dock 24 px; buttons/chips 99 px |
| Typography | Bundled Montserrat/Poppins (self-hosted, see §7 P-08) or system UI stack if font files are too large for the dock; monospace counts optional |
| Motion | 180 ms ease-out slide-up on mount; instant collapse under `prefers-reduced-motion: reduce` |
| Z-index | High fixed layer (e.g. `2147483000`) on host; isolated stacking context |
| Position | `position: fixed; bottom: max(16px, env(safe-area-inset-bottom)); left/right: 16px; margin-inline: auto; max-width: 720px` |

### 5.8 Accessibility, layout and performance requirements

- Host reset with `all: initial` on the shadow host; no global page selectors.
- `role="region"` + `aria-label="SuperK download dock"`; progress uses `role="progressbar"` with `aria-valuenow/min/max`; live status region `aria-live="polite"` announces phase changes only (not every counter tick).
- No focus trapping (non-modal); focus moves to the panel when expanded via toggle and returns to the toggle on Escape/collapse.
- Hidden under `@media print` and when `document.fullscreenElement` is active (optional).
- Must not shift page layout (fixed overlay only; never add body padding/margin).
- Rendering: build DOM with `textContent` (never inject subject/topic/title through `innerHTML` — see §7 P-04); update only on actual state change; throttle progress renders to animation frames.
- Reduced motion respected; no autoplay/animated sparkle.
- `@media (forced-colors: active)` / high-contrast support: system colors (`Canvas`, `CanvasText`, `ButtonFace`, `ButtonText`, `Highlight`) so borders and buttons stay visible.
- Keyboard navigation and Shadow DOM focus order verified in automated (axe + Playwright) and manual tests (G-09).

### 5.9 Edge cases

| Case | Expected |
|---|---|
| Breadcrumb changes inside SPA | Scan fires (MutationObserver), dock updates subject and count |
| User opens two classroom tabs | Per-classroom cache key recommended to avoid clobbering (§5.5 Decision) |
| `pu_v` missing (stale tab after extension update/reload) | Dock shows “Refresh this tab to reconnect SuperK” with Rescan disabled until reload; never sends jobs with undefined items |
| `chrome.runtime.id` undefined (extension context dead) | Dock removes itself; no uncaught errors |
| 403/404 on all files | Error state with Rescan; never shows success |
| Over 150 MB | `too-big` → dock displays progress switch to individual queue automatically (same as popup), with a short note |
| User clicks Download all twice quickly | Second click ignored via job lock / button disabled |
| Popup download in progress while dock visible | Dock mirrors progress from `pu_job` and allows Cancel |
| Page enters fullscreen video/presentation | Dock stays but does not overlap critical controls; can be dismissed |
| Portal has a fixed bottom nav bar, cookie banner or floating assistant widget | Dock measures overlapping fixed elements at the bottom and lifts itself above them (or stays collapsed/dismissible); it never hides or edits the LMS element (G-08) |
| SPA navigates out of a classroom route | Dock hides itself until a supported classroom route returns (G-08) |
| Page script dispatches a synthetic click on a dock control | Ignored (`event.isTrusted === false`) (G-08) |
| Dock cannot render safely (no shadow DOM, style blocked, context dead) | Fail closed: remove the dock host, keep the LMS usable, no remote logging (G-08) |
| Forced-colors / high-contrast mode | System-color styling keeps the dock and controls visible (G-09) |

### 5.10 Tests for the dock

- Pure state-reducer unit test (`tests/dock-state-test.js`): inputs (scan snapshot, job record) → expected visible/state/label.
- Manual test matrix: cold visit, returning visit, subject switch, two tabs, reload extension with tab open, no-auth, expired links, >150 MB subject, cancellation, keyboard-only pass, 200 % zoom, `prefers-reduced-motion`.
- Portal CSS collision sanity: inject alongside long classroom lists and confirm no visual bleed.

---

## 6. Additional new features (unique ideas)

Priorities: **Must** ships in v2.0.1, **Should** ships only if the Must set is stable (recommended include if time), **Later** = roadmap.

| ID | Feature | Why it is valuable / unique angle | Effort | Priority |
|---|---|---|---|---|
| F-01 | **Per-topic download** (“Topic ZIP” on each group header, popup + dock) | Many students only need PPTs or only previous-year papers. Tiny backend change — filter items by topic and reuse the same pipeline. | S | **Must** |
| F-02 | **Local download history + “Skip already downloaded”** | Marks files already saved (keyed by URL origin+pathname, because signed query strings change) with a ✓; optional toggle skips them in bulk jobs. Prevents duplicate downloads and wasted bandwidth. Stored only in `chrome.storage.local`; clear button; never synced. | M | **Must** |
| F-03 | **Retry failed only + per-file outcome list** | With many files, one transient failure shouldn’t force re-downloading the whole subject. Requires per-item status in `pu_job` (already planned in §4.3 S8). | S | **Must** |
| F-04 | **Pause / resume / cancel job** | Cancel is mandatory for long jobs; pause (stop scheduling new files, keep completed buffers) is a natural extension. Cancel in v2.0.1; pause if cheap. | S/M | Must (cancel) / Should (pause) |
| F-05 | **Split ZIP for large subjects** | Instead of falling back to dozens of loose files when >150 MB, produce `Subject_part1.zip`, `part2.zip` each under the memory cap (e.g. 90–100 MB per part). Solves the main limitation noted in the docs. | M | **Should** |
| F-06 | **Study Pack index inside the ZIP** (`000_START_HERE.html` or `README.txt`) | Auto-generated cover sheet inside every ZIP: subject name, generated date, topic → file list, a short fair-use/non-affiliation notice. Works offline; no personal data. Unique “study pack” feel. | S | **Should** |
| F-07 | **Extension icon badge = PDF count** | `chrome.action.setBadgeText({ tabId, text: "42" })` from content-script scan message; turns grey/“…” while downloading. Instant awareness that SuperK sees files on this page. No new permission. | S | **Should** |
| F-08 | **Keyboard shortcut** | `commands`: `_execute_action` (open popup) + optional `download-all-subject` (e.g. `Alt+Shift+S`) that starts ZIP for the last scanned classroom in the active tab. | S | **Should** |
| F-09 | **Settings / Options upgrade** | Add toggles: dock on/off, concurrency (2–8), spacing for individual downloads, default action, history management, clear cached scan data, dark mode placeholder. Store under versioned `pu_settings` key. | M | **Must** (dock toggle + clear data) / Should (rest) |
| F-10 | **Self-hosted fonts in the extension** | Removes Google Fonts third-party requests from popup/options/dock, works offline, aligns with the “zero telemetry” promise and avoids third-party resource requests. WOFF2 files already exist in the repo under `document/submission-demo/fonts/` (OFL). | S | **Must** (privacy patch) |
| F-11 | **Demo preview mode for new users** | On non-classroom pages, popup offers “Preview with sample data” rendering a clearly labelled sample subject. Lets curious visitors preview the UI without a Parul login. Never mixes with real data or triggers network downloads (download buttons disabled in demo). | S | **Should** (onboarding aid) |
| F-12 | **Show in folder / open downloaded ZIP** | Using `chrome.downloads.show(downloadId)` from completion state. | S | **Should** |
| F-13 | **Search & filter improvements** | Token matching (each word must match topic/title), “already downloaded” chip filter, topic filter chips. | S/M | Should |
| F-14 | **Filename template setting** | Options allow `{subject}_{topic}_{title}.pdf` vs `{topic}/{title}.pdf` inside ZIP, with sanitisation preview. Default unchanged. | M | Later |
| F-15 | **Dark mode (“Ink Paper”)** | Popup and dock tokens for `prefers-color-scheme: dark`. | M | Later |
| F-16 | **Localisation (English + Hindi + Gujarati)** | `_locales` + `chrome.i18n`; Parul’s student base is largely Gujarat-based. | L | Later |
| F-17 | **Completion notification** | `chrome.notifications` when a long job finishes with popup closed. Adds a new permission → only if truly needed; dock/job state may suffice. | S | Later |
| F-18 | **Native `.pptx`/docx support, Firefox port** | Larger product expansions; out of scope for 2.0.1. | L | Later |
| F-19 | **Copy diagnostics button** | One button copies a sanitised plain-text report for pasting into the feedback form: SuperK version, protocol version, current phase, error reason codes, job counts and non-sensitive status flags. Excludes LMS URLs, tokens, student names, PDF titles, classroom info and personal data. Copied locally only — no auto-upload, no telemetry, no network request. | S | **Must** |

### 6.1 Short specs for selected v2.0.1 features

- **Per-topic download (F-01):** in the popup group header and dock topic header, a small icon button “Download this topic”. It calls `PU_DOWNLOAD_ZIP` with `items = activeItems().filter(i => i.topic === topic)` and `subject = "<Subject> — <Topic>"`; filename `Parul/<Subject>_<Topic>.zip`; internal folder stays `<Topic>/`.
- **History (F-02):** storage key `pu_history` = `{ "<origin+pathname>": { name, subject, topic, at, size? } }`, cap 5,000 entries (oldest evicted). UI: ✓ badge on rows, checkbox “Skip already downloaded” in options (default on for bulk, never for explicit single-file download). Clear history in options. History is local metadata only, same class as existing `pu_items` cache; privacy/cookies pages updated to disclose it.
- **Split ZIP (F-05):** during fetch, accumulate entries into the current part until adding the next file would exceed `SPLIT_PART_BYTES` (default 90 MB, hard cap remains 150 MB working memory); close the part (save via `chrome.downloads`), start the next; total bandwidth/time equals one pass, disk output is multiple ZIPs. Progress phases count parts.
- **Study Pack index (F-06):** generated from item metadata before `generateAsync`/streaming assembly; pure HTML with inline CSS (no scripts), clearly marked generated by SuperK, includes non-affiliation line. If included, **all untrusted text — subject, topic and title — must be HTML-escaped** before insertion (no executable HTML, no inline event handlers, no `javascript:` URLs), and the generator must pass ESLint (`no-unsanitized`) and axe checks. If it cannot pass these checks, do not ship the feature (G-14).
- **Badge (F-07):** content bridge already sends `PU_DONE` to background (`content.js:47`); background calls `chrome.action.setBadgeText` using `sender.tab.id`, `setBadgeBackgroundColor` Warm Paper ink; clears on tab update to non-classroom URL (`tabs.onUpdated` requires no extra permission for own content script tabs? verify; otherwise clear on next scan/removal).
- **Copy diagnostics (F-19, G-12):** one button in popup/options copies a plain-text report to the clipboard; the user decides whether to paste it into the feedback form. **Include:** SuperK version, protocol/bridge version, current processing phase, error reason code(s), job counts (done/total/ok/fail), generic non-sensitive flags (e.g. offscreen supported). **Exclude:** LMS URLs, authentication tokens, student names, PDF/topic titles, classroom IDs and all personal data. No automatic upload, no background telemetry, no additional network requests.

### 6.2 Options page specification (G-15)

Keep the options page minimal and predictable. Settings affect SuperK's own processing only and never change LMS settings or user account preferences.

| Setting | Key in `pu_settings` | Type | Default | Range / values | Effect |
|---|---|---|---|---|---|
| Show floating dock on classroom pages | `dockEnabled` | boolean | `true` | `true` / `false` | Hides or shows the dock; never touches LMS UI |
| Parallel fetch workers (ZIP jobs) | `concurrency` | integer | `6` | `2`–`8` (clamped; invalid → default) | Concurrent GETs during ZIP jobs (§4.5) |
| Gap between individual downloads | `dispatchGapMs` | integer | `0` | `0`–`300` (clamped) | Delay between per-file `chrome.downloads.download` calls |
| Skip files already marked downloaded | `skipDownloaded` | boolean | `false` | `true` / `false` | Bulk jobs skip entries present in `pu_history`; an explicit single-file download is never skipped |

**Actions (not settings):** Clear download history (`pu_history`), Clear cached scan data (scan cache, `pu_job`, `pu_sizes`), Reset settings to defaults.

**`pu_settings` schema and migration:**

```json
{ "schema": 1, "dockEnabled": true, "concurrency": 6, "dispatchGapMs": 0, "skipDownloaded": false }
```

- On read: missing keys are filled with defaults; out-of-range values are clamped (concurrency 2–8, gap 0–300); unknown keys are ignored.
- Migration: compare `schema`; future versions migrate step-by-step and write back once. Missing or corrupt JSON falls back to defaults.
- Reset writes the default object. No additional settings are added without a clear need; advanced constants (`ZIP_CAP`, `FILE_TIMEOUT`, `HEAD_TIMEOUT_MS`) stay in code, not in the UI.

---

## 7. Patches and hardening backlog (Planned 2.0.1)

### 7.1 Patch list

| ID | Issue found in v1.0.0 | Location | Planned fix | Priority |
|---|---|---|---|---|
| P-01 | Unused `scripting` permission declared; no `chrome.scripting` call exists anywhere in `extension/` | `manifest.json:23` | Remove from `permissions`; keep `storage`, `downloads`, `activeTab` | **High** (least privilege) |
| P-02 | Broad host permission `https://*.digitaloceanspaces.com/*` covers every DigitalOcean customer bucket | `manifest.json:27` | Capture real bucket host(s) from live API URLs and replace with exact host(s) (e.g. `https://<bucket>.<region>.digitaloceanspaces.com/*`); if multiple buckets observed, list them. If impossible, document why the broader scope is required in the manifest/host-permission notes | **High** (least privilege) |
| P-03 | No job lock: repeated clicks on Download all / Selected start concurrent jobs | `popup.js:239-266`, `background.js:237-286` | Single active job controller + `busy` rejection + disable buttons | High |
| P-04 | Dynamic values injected via `innerHTML`: subject name (`ACTIVE`), and raw error text `r.error` from fetch/server errors | `popup.js:141`, `40`, `247`, `254`, `256` | Escape all dynamic text (build DOM nodes / `textContent`), keep only static markup as HTML; same rule for dock | **High** |
| P-05 | Trailing 350 ms sleep after the last individual download | `background.js:252` | Remove trailing sleep; configurable gap default 0–150 ms; backoff on failure | High (perf) |
| P-06 | Protocol versions are magic numbers (`pu_v = 2`, `pu_bridge = "2.1.0"`) and the popup only checks `pu_v` truthiness | `injected.js:46`, `content.js:35`, `popup.js:210` | Introduce `PU_PROTOCOL_VERSION = 3`; popup/dock require exact match and show the refresh-tab message on mismatch | High |
| P-07 | Hardcoded version strings `v1.0.0` in popup About sheet, options heading, README | `popup.html:74`, `options.html:43`, `extension/README.md` | Read from `chrome.runtime.getManifest().version` at runtime for popup/options; update README badge | Medium |
| P-08 | Popup/options load Google Fonts remotely | `popup.html:7-9`, `options.html` | Bundle Poppins / Montserrat / JetBrains Mono WOFF2 locally (files exist under `document/submission-demo/fonts/`, OFL licence) and add to `THIRD-PARTY-NOTICES.md`; eliminates third-party request and matches privacy copy | Medium |
| P-09 | Duplicated helpers (`sanitize`, `headSize`, `fetchBuf`, ZIP loops) across `background.js` and `offscreen.js` drift risk | both files | Extract shared `lib/download-core.js` + `lib/zip-build.js`, loaded in both contexts | Medium |
| P-10 | Unused variable `unknown` in offscreen pre-flight | `offscreen.js:59` | Clean up with the new probe function | Low |
| P-11 | Permanent 1.5 s `setInterval` in every classroom page | `injected.js:205-220` | `MutationObserver` on breadcrumb nav + history change hooks; keep 5 s safety interval | Low |
| P-12 | Cache clobbering risk across two open classroom tabs (single global `pu_items`) | `content.js:34-44`, `popup.js` | Per-classroom keys (`pu_items_<cid>`) or include `classroomId` in record and filter by active/current classroom | Medium |
| P-13 | Options page lacks docs for dock/settings/job state/history; privacy & cookies pages must disclose new local keys | `options.html`, `official/privacy.html`, `official/cookies.html` | Update text; implement §6.2 options spec; publish the privacy disclosure table in Appendix F (keys, purpose, on-device only, retention, clearing) | Medium |
| P-14 | Manifest `author` key may trigger “Unrecognized manifest key” warning; description length must be ≤ 132 chars | `manifest.json:3-6` | Validate in `chrome://extensions`; remove `author` if warned; rewrite description ≤ 132 chars (draft in Appendix A) | Medium |
| P-15 | No `minimum_chrome_version`; offscreen API needs Chrome 109+ | `manifest.json` | Add `"minimum_chrome_version": "109"` (keep legacy fallback code) | Low |
| P-16 | Website and docs still advertise v1.0.0 ZIP everywhere | `official/*.html`, `official/site.js:37-38` | Update release asset name, hashes, badges, announcement banner, install page (ZIP/unpacked instructions + existing-user update steps), changelog; deploy via Firebase preview channel and keep the v1.0.0 download working until production verification passes (Appendix D.4, G-10) | High (release) |
| P-17 | Test evidence in docs is stale once code changes (docs state 17 PASS etc.) | `document/*`, `tests/` | Run full `tests/` suite + new tests; update evidence sections and version register after 2.0.1 is built | Medium |
| P-18 | Popup progress bar auto-hides after 1.2 s even if the terminal state is an error shown only in status text | `popup.js:158-164` | Drive progress UI from `pu_job`; keep completion/error bar and “Show in folder” visible until dismissed/next action | Low |
| P-19 | Unsafe plain-object lookups (`seen = {}`, cache/history objects) and missing filename edge handling | `offscreen.js:72`, `background.js:137`, `injected.js`, new `lib/*` | Use `Map` / `Object.create(null)`; sanitise Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`), trailing dots/spaces, illegal chars; tests for `__proto__`, `constructor` and colliding names (G-07) | **High** |
| P-20 | Dock integration hardening: styles/fonts, overlapping portal UI, SPA route leave, synthetic events, fail-closed | new `dock.js` | CSS bundled in `dock.js` + `adoptedStyleSheets` (fallback `<style>`), no external fonts/CSS; lift above fixed portal bars/banners; hide on route leave; require `event.isTrusted`; fail closed and leave LMS usable (G-08) | **High** |
| P-21 | Individual-download count reports dispatch as success; real HTTP/interrupted failures are not tracked | `background.js:243-255` | Track download IDs via `chrome.downloads.onChanged`; states Accepted / Downloading / Completed / Interrupted; success only after `complete`; record interrupted reason; never report queued as downloaded (G-03, §4.3 S7) | **High** |

### 7.2 Version/string update inventory for v2.0.1

| File | What to change |
|---|---|
| `extension/manifest.json` | `version: "2.0.1"`, description ≤ 132 chars, permissions cleanup, optional `minimum_chrome_version`, content script `dock.js`; `web_accessible_resources` stays `injected.js` only (dock styles bundled in `dock.js`) |
| `extension/popup.html`, `options.html` | Remove hardcoded `v1.0.0`; runtime manifest version; self-hosted fonts; doc sections for dock/settings |
| `extension/content.js`, `injected.js` | Protocol version constant; per-classroom cache keying if adopted |
| `extension/background.js`, `offscreen.js` | New pipeline, job controller, cancel, `pu_job` |
| `extension/dock.js`, `lib/*` | New files (`lib/download-core.js`, `lib/zip-build.js`, `lib/storage-schema.js` for ownership/schema/migration helpers; dock CSS bundled inside `dock.js`, no `dock.css`; G-06, G-08) |
| `official/site.js`, every `official/*.html` | Release name `superk-2.0.1.zip`, version badges, announcement banner, SHA-256 note, installation page copy + download gate copy, changelog list |
| `official/releases/superk-2.0.1.zip` | New release artifact (and keep/remove 1.0.0 archive — Decision) |
| `CHANGELOG.md`, `README.md`, `extension/README.md` | Add `[2.0.1]` section, install via release ZIP |
| `document/` reports & specification | Version references, permission table (`scripting` removed, host scope), new components (dock, job state), test evidence refresh |
| `THIRD-PARTY-NOTICES.md` | Fonts licence (OFL), `fflate` if adopted, JSZip retained |
| `package.json`, `package-lock.json`, `eslint.config.js`, `playwright.config.js` | New dev-tooling files (`"private": true`, version `2.0.1`, devDependencies only); never shipped in the release ZIP (G-16) |
| `tests/unit/`, `tests/e2e/`, `tests/mock-portal/`, `.github/workflows/test.yml` | New test, fixture and CI files; excluded from the release ZIP (G-16) |
| `.gitignore` | Add `node_modules/`, `test-results/`, `playwright-report/`, `tests/mock-portal/downloads/` |

---

## 8. Implementation plan & milestones

| Phase | Work | Effort estimate | Responsible | Blocking decisions / dependencies | Deliverables | Exit criteria |
|---|---|---|---|---|---|---|
| **Phase 1 — Foundations, patches & test tooling** | P-01…P-15, P-19 code work that does not depend on the new pipeline: manifest cleanup/host narrowing (needs live URL capture), protocol constant, escaping fix, version de-hardcoding, self-hosted fonts, safe maps/filenames, shared lib extraction, job controller skeleton. Bootstrap the test toolchain (§9.2.4–9.2.5): `npm init`, `@playwright/test` + bundled Chromium, `eslint` + `eslint-plugin-no-unsanitized`, `c8`, `@axe-core/playwright`, mock portal fixtures, `package.json` scripts, CI workflow | **3–4 dev-days** | Developer (Kabali Gamer); AI assistant for tooling/tests | **D-02 required before host-permission narrowing** (blocks P-02). No other blocking decision. | Updated `manifest.json`, `lib/download-core.js`, `package.json`, `eslint.config.js`, `playwright.config.js`, `tests/mock-portal/`, `.github/workflows/test.yml`, lint-clean code | Loads in `chrome://extensions` with zero warnings; `npm run lint` + `npm run test:unit` pass; existing tests pass |
| **Phase 2 — Fast download pipeline** | S1–S8 Phase A (stale-while-revalidate popup, validated HEAD pool + cache or disabled pre-flight per G-04, 6-worker fetch pool, JSZip path behind pool, fast per-file queue, cancel, `pu_job`); G-03 download completion tracking (`chrome.downloads.onChanged`), G-05 persisted job handoff/reconciliation + offscreen lifecycle, G-06 storage ownership/quota/`pu_schema` migration; add `tests/unit/zip-pool-test.js`, `zip-cap-test.js`, `job-state-test.js`, `download-state-test.js`, `storage-schema-test.js`, `zip-resilience-test.js`; update `offscreen-sim-test.js` / `router-sim-test.js`; add Playwright E2E for ZIP download from the mock portal (AI-run via CDP); capture baseline first (§4.7) | **4–6 dev-days** | Developer + AI assistant | **D-06 and D-07 must be resolved before Phase 2/4** (per-file gap, split ZIP scope). Depends on Phase 1 shared libs/escaping. | Working v2.0.1 fast path | `npm test` passes; baseline + benchmark table recorded; ZIP entries identical to v1.0.0 test fixtures; 25-file fetch wall-time target met (§4.7) |
| **Phase 3 — Floating dock** | `dock.js` (styles bundled in `dock.js` + `adoptedStyleSheets`), manifest content script entry, states, per-topic download, cancel/progress, accessibility, trusted-event checks, overlay handling, fail-closed, fair-use footer; add `dock-state-test.js`, `tests/e2e/dock.spec.js`, `tests/e2e/a11y.spec.js` (mock portal + CDP screenshots) | **3–4 dev-days** | Developer + AI assistant | **D-01 must be resolved before Phase 3 UI** (dock default presentation). May start once Phase 1 is complete and the `pu_job` schema is frozen. | Dock visible on classroom visit with Download all | Dock state tests and Playwright dock/a11y specs pass; manual matrix on live classroom passes; LMS remains unaffected |
| **Phase 4 — Selected extra features** | F-01, F-02, F-03, F-07, F-09 (§6.2 options), F-10, F-11, F-12, F-19 diagnostics; decide F-05/F-06; Phase B ZIP writer only if benchmark gate triggered | **3–5 dev-days** | Developer + AI assistant | **D-03** (feature scope), **D-04** (F-11), **D-05** (history), **D-08** (Phase B writer), **D-09** (per-classroom cache); depends on Phases 2–3 green | Feature-complete v2.0.1 candidate | Must-list complete; §6.2 options spec and F-19 implemented; scope freeze |
| **Phase 5 — QA, package & docs** | Full `npm test` (lint, unit, sim, Playwright E2E, axe); AI-driven CDP checks (console errors, network hosts, throttled performance benchmarks per §4.7); live LMS manual checklist T-01…T-18 in a clean profile with recorded evidence (§9.3); release ZIP build + Release-ZIP load test and manual distribution checklist (Appendix D); site updates via Firebase preview; CHANGELOG/README/docs; screenshots with redacted data; benchmark note | **3–5 dev-days** | Developer (live LMS sign-in, evidence approval); AI assistant (automated QA, build, docs) | No blocking decision. Depends on Phases 1–4 complete and baselines captured. | `official/releases/superk-2.0.1.zip`, updated site (deployed), QA evidence | QA evidence complete; package load-tested from clean extraction; site verified then promoted |

**Total estimate: ~16–24 developer-days** (with AI assistance; ranges are planning estimates, not commitments).

**Decision gate rule (G-17):** do not start a dependent phase until its blocking decision is resolved. Phase 1 patches P-02/P-04/P-19 and the shared-lib extraction land **before** Phase 2 so the new pipeline is built once on the cleaned base. Dock work (Phase 3) can start in parallel with Phase 2 UI once the `pu_job` schema is frozen. Keep scope limited to the existing SuperK plan; no unrelated development work.

---

## 9. Test plan & acceptance criteria

### 9.1 Automated tests (Node scripts in `tests/`)

Existing: `detect-test.js`, `names-test.js`, `sanitize-test.js`, `zip-test.js`, `offscreen-sim-test.js`, `router-sim-test.js`, `b64-test.js`, `zip-replay-test.js` — run all and record fresh output.

New unit tests live in `tests/unit/*.test.js` and use Node's built-in runner (`npm run test:unit`, i.e. `node --test tests/unit/*.test.js`); legacy simulation scripts stay directly runnable with `node tests/<name>.js` (`npm run test:sim`). Browser-level tests live in `tests/e2e/*.spec.js` and run with Playwright Test (`npm run test:e2e`). Tool names, install commands, CDP automation, mock-portal design and speed practices are in §9.2.

New/extended:

| Test | Asserts |
|---|---|
| `zip-pool-test.js` | Pool never exceeds concurrency; all items processed exactly once; failure isolation; entry names/order identical to sequential reference |
| `zip-cap-test.js` | Known-size over cap → immediate `too-big`; unknown sizes exceeding cap mid-fetch → abort + `too-big` |
| `job-state-test.js` | Transitions preflight→fetch→zip→save→done; `busy` second job rejection; stale job reconciliation → `interrupted`; cancel → `cancelled` |
| `dock-state-test.js` | Pure reducer: snapshot + job → expected dock state/label/actions for all states in §5.4 |
| `options-test.js` / escaping check | Dynamic strings rendered as text (no HTML injection through subject/title/error strings) |
| Updated `offscreen-sim-test.js` / `router-sim-test.js` | Same 17+ assertions still pass under the new pipeline; new reasons covered |
| `bench-sim.js` | Synthetic latency/bandwidth benchmark producing the §4.7 table |
| `filenames-edge-test.js` (G-07) | Windows reserved names, trailing dots/spaces, illegal chars, `__proto__`/`constructor` keys, duplicate and post-sanitisation colliding names → unique safe output names |
| `zip-resilience-test.js` (G-09) | Zero-byte PDF, corrupt/HTML-as-PDF body, HTTP 429 backoff, oversized and unknown-size fallback, missing `tOrder`/`cOrder` ordering |
| `job-state-test.js` additions (G-05, G-09) | Service-worker termination mid-job → restore persisted metadata, reconcile `pu_zip_result`, mark `interrupted` without false success, no duplicate downloads on recovery; offscreen closed only when no active operation depends on it |
| `download-state-test.js` (G-03) | Download ID tracking through `onChanged`: accepted/`in_progress`/`complete`/`interrupted`; success only on `complete`; interrupted reason recorded; queued never reported as downloaded |
| `storage-schema-test.js` (G-06) | Sole-writer ownership, `pu_schema` stepwise migration, quota error → trim oldest history/superseded job items and retry once, active jobs and settings never cleared |
| `tests/e2e/resilience.spec.js` (G-09) | Actual Chrome download failure (blocked/interrupted URL → real failed download detected), two tabs with different classrooms, storage quota exceeded, upgrade from v1.0.0 with an already-open LMS tab (stale-protocol message), oversized-file fallback, service-worker stop mid-job |
| `tests/e2e/a11y.spec.js` additions (G-09) | Forced-colors/high-contrast emulation, keyboard navigation and Shadow DOM focus order |
| `tests/e2e/perf.spec.js` (G-09) | CPU throttling (`Emulation.setCPUThrottlingRate`) timing capture |

**Test safety rules (G-09):** automated tests run only against the mock portal (`tests/mock-portal/`). Never run destructive or automated write operations against the production LMS. Authenticated LMS checks are manual, using an authorised test account and normal student workflows only.

### 9.2 Testing toolchain — exact tool names, where used, who controls them

**Correction to earlier assumptions:** Chrome DevTools is **not** human-only. The DevTools UI is just a front-end for the **Chrome DevTools Protocol (CDP)**. AI agents can drive the same engine through CDP/Playwright — console evaluation, `fetch`, reading console logs and network requests, blocking/throttling requests, reading storage, attaching to the service worker and offscreen document, collecting performance metrics, and capturing screenshots (saved PNGs that the AI can inspect). Only the physical Parul sign-in and final human judgement stay manual.

#### 9.2.1 Tool inventory (exact names)

| Tool name (exact) | How it is obtained | Where it is used in SuperK testing | Controlled by |
|---|---|---|---|
| `node --test` (Node.js built-in test runner) + `node:assert` / `node:test` mocks | Built into Node.js v26 (already installed — **no download**) | Unit/simulation tests under `tests/`: naming, sanitising, ZIP layout, fetch-pool concurrency/order, cap abort, job-state machine, dock state reducer; stubbing `chrome.*`, `fetch`, timers | **AI** via terminal |
| Chrome DevTools | Built into Chrome (**no download**) | Interactive debugging of popup, service worker, offscreen document, dock, storage, network, memory. Same engine is automated by AI via CDP (see §9.2.3) | **AI via CDP**; human for visual spot checks |
| Chrome DevTools Protocol (CDP) via Playwright `context.newCDPSession()` / browser `CDPSession` | Built into Playwright (no separate install) | Console evaluation (`Runtime.evaluate`), in-page `fetch`, console/exception capture, request logging, request blocking/fake responses, network throttling (`Network.emulateNetworkConditions`), CPU throttling (`Emulation.setCPUThrottlingRate`), performance/heap metrics (`Performance.getMetrics`), attaching to service-worker and offscreen targets, screenshots (`Page.captureScreenshot`) | **AI** via terminal test scripts |
| Playwright MCP | Already configured in this workspace (**no download**) | Exploratory drive-and-inspect: open classroom fixture/popup/dock, click, run JS/console, intercept fetch, take screenshots. For unpacked-extension runs, attach to a persistent profile where SuperK is loaded, or use Playwright Test specs | **AI automatically** through MCP tool calls |
| `@playwright/test` | `npm install -D @playwright/test`; browser via `npx playwright install chromium` | Repeatable E2E tests: launch persistent Chromium context with the unpacked extension loaded, drive popup and dock, read `chrome.storage`, inspect service worker, verify downloads, visual snapshots | **AI** via terminal (`npx playwright test`) and CI |
| Mock portal fixture server (custom Node `http` script, `tests/mock-portal/server.js`) | Node built-in — **no package download** | Serves fixture classroom page (`/classrooms/<id>/student`), mock `/subjects` JSON, and sample PDFs (ok, 403, 404, slow, oversized header, special filenames) so automated tests never need the real LMS login | **AI** via terminal (auto-started by Playwright `webServer`/global setup) |
| `eslint` + `eslint-plugin-no-unsanitized` | `npm install -D` | Static analysis and XSS guard around `innerHTML` / DOM sinks (patch P-04) | **AI** via terminal (`npx eslint .`) |
| `@axe-core/playwright` (axe-core) | `npm install -D` | Automated accessibility audits for popup, options page, and dock (including Shadow DOM) | **AI** via terminal |
| `c8` | `npm install -D` | Code coverage for shared modules (`lib/download-core.js`, `lib/zip-build.js`, reducers) | **AI** via terminal |
| Python 3 `zipfile` (`zipfile.testzip()`) | Already installed — **no download** | Independent verification of real output ZIPs (magic bytes, entries, CRC integrity) | **AI** via terminal |
| `lighthouse` (Chrome DevTools panel; optional CLI via `npx lighthouse`) | Built into Chrome; CLI optional via npx | Official website pages audit (performance, accessibility, SEO) — not the extension itself | **AI** via CLI; human via panel |
| `linkinator` or `lychee` (optional) | Run via `npx`, no permanent install | Broken-link check on `official/` after v2.0.1 version/release updates | **AI** via terminal |
| Node `perf_hooks` (built-in) / `tinybench` (optional) | Built in / `npm install -D` (optional) | Micro-benchmarks for ZIP assembly/CRC and `tests/bench-sim.js` | **AI** via terminal |
| Playwright visual snapshots (`expect(locator).toHaveScreenshot()`) | Part of `@playwright/test` | Visual regression for Warm Paper popup/dock/options states | **AI** via terminal |
| GitHub Actions | Workflow file `.github/workflows/test.yml` in the repo — **no local install** | CI on every push: lint, unit/sim tests, Playwright E2E; uploads report on failure | Automatic on push (AI writes the workflow) |
| Windows Snipping Tool / OBS Studio | Built into Windows / free download | Demo video and human-captured evidence screenshots | **Human** |

#### 9.2.2 Who runs what

**AI runs automatically (terminal, MCP, CDP):**

- `node --test` unit/simulation suites, `npx eslint .`, `npx playwright test`, axe checks, `c8` coverage, `python -c "import zipfile; ..."`, `npx lighthouse`, `npx linkinator`, benchmark scripts.
- Playwright MCP: drive pages, click, evaluate JavaScript, inspect DOM/Shadow DOM, take screenshots.
- CDP: console evaluation and in-page `fetch`, read console logs/exceptions and network requests, fake 403/404/500/slow responses, block URLs, throttle network and CPU, read performance/heap metrics, read `chrome.storage`, attach to the service worker and offscreen document, capture screenshots.
- Writes and maintains the mock portal, PDF fixtures, Playwright specs, ESLint config, `package.json` scripts, CI workflow, and benchmark reports.

**Human (you) only:**

- Sign in to the real Parul elearning portal with your own account (credentials are never stored in the repo or shared).
- Final live smoke pass against real classroom files in Chrome/Edge (the parts that genuinely need the real LMS and your session).
- Optional physical cross-browser spot checks (Edge, Brave, Opera, Vivaldi).
- Approve/redact screenshots and record the demo video.

#### 9.2.3 CDP automation — how the AI uses Chrome DevTools without seeing the screen

The AI does not need the visible DevTools window; it reads the same protocol data and captured artifacts:

| Capability | CDP / Playwright method | SuperK use |
|---|---|---|
| Console & JS execution | `Runtime.evaluate` / `page.evaluate()` / `worker.evaluate()` | Run `fetch(...)`, read `localStorage`, call `chrome.storage.local.get(["pu_job","pu_items"])`, click buttons, read Shadow DOM and computed styles |
| Console logs & exceptions | `Runtime.consoleAPICalled`, `Runtime.exceptionThrown` / `page.on("console")`, `page.on("pageerror")` | Fail a test if any unexpected error or warning appears |
| Network observation | `Network.requestWillBeSent`, `Network.responseReceived` / `page.on("request")`, `page.on("response")` | Verify only allowed hosts are contacted; confirm no Google Fonts requests after self-hosting |
| Fetch control & fault injection | `Fetch.enable`, `Network.setBlockedURLs` / Playwright `context.route()` | Return fake 403/404/500, delayed responses, or truncated bodies; simulate expired links and timeouts without touching the CDN |
| Throttling | `Network.emulateNetworkConditions`, `Emulation.setCPUThrottlingRate` | Simulate classroom Wi-Fi and low-end laptops during performance runs |
| Extension contexts | `Target.getTargets` + `Target.attachToTarget`; Playwright `context.serviceWorkers()` + `worker.evaluate()` | Inspect/evaluate inside the service worker, offscreen document, popup, and options page |
| Storage | Evaluate in extension context | Read/verify `pu_items`, `pu_job`, `pu_settings`, `pu_history`, session caches |
| Downloads | Playwright `acceptDownloads` / temp download dir; `chrome.downloads.search` | Verify `Downloads/Parul/...` file names and ZIP output |
| Performance & memory | `Performance.getMetrics` (`JSHeapUsedSize`, `TaskDuration`), `performance.now()` marks in `pu_job` | Capture preflight/fetch/zip/save timings and heap usage for §4.7 benchmarks |
| Screenshots | `Page.captureScreenshot` / `page.screenshot()` | Save PNG; the AI opens and inspects it to verify dock position, overlap, overflow, Warm Paper styling |
| Worker lifecycle | `ServiceWorker.stopWorker` / DevTools stop | Restart the service worker mid-job to verify stale-job reconciliation (`interrupted`) and stale-bridge handling |

**MCP vs Playwright Test:** Playwright MCP is for fast exploratory sessions (try a click pattern, inspect a state, take a screenshot). Playwright Test specs (`npx playwright test`) are for repeatable regression and CI. Both are AI-driven; both can use CDP.

#### 9.2.4 One-time setup (terminal, project root)

Only this is needed to install new tools (3 required packages + 2 optional packages in one command):

```powershell
cd "C:\Users\KABALI GAMER\Documents\Project\S-Extension-829"
npm init -y
npm install -D @playwright/test eslint eslint-plugin-no-unsanitized @axe-core/playwright c8
npx playwright install chromium
```

- Everything comes from the npm registry; no manual downloads from third-party sites.
- Add to `.gitignore`: `node_modules/`, `test-results/`, `playwright-report/`, `tests/mock-portal/downloads/`.
- Optional tools run on demand without installing globally: `npx lighthouse <url>`, `npx linkinator ./official --recurse`.

Proposed `package.json` scripts (AI creates these):

```json
"scripts": {
  "test:unit": "node --test tests/unit/*.test.js",
  "test:sim": "node tests/offscreen-sim-test.js && node tests/router-sim-test.js",
  "test:e2e": "playwright test",
  "test:a11y": "playwright test tests/e2e/a11y.spec.js",
  "lint": "eslint extension tests",
  "bench": "node tests/bench-sim.js",
  "test": "npm run lint && npm run test:unit && npm run test:sim && npm run test:e2e"
}
```

The AI runs `npm test` (or an individual script) on request; CI runs the same commands on push.

#### 9.2.5 Mock portal test harness

Purpose: make automated E2E independent of the real Parul login and network, while still loading the **real unpacked extension** in a **real Chromium** browser.

```text
tests/mock-portal/
  server.js              Node http server (started once; tiny valid PDFs generated on the fly)
  classroom.html         fixture page: breadcrumb nav[aria-label="Breadcrumb"] + localStorage edorer.auth.session
  subjects.json          fixture metadata: subjects → topics → content (PDFs, generic "PPT" titles, duplicates, special chars, a non-PDF)
  manifest.test.json     copy of shipping manifest + http://127.0.0.1/* host permission + fixture match (TEST ONLY — never shipped)
tests/e2e/
  extension.spec.js      popup scan, subject lock, select, single download, ZIP download, storage checks
  dock.spec.js           dock appears, expands, Download all, cancel, error states, screenshots
  perf.spec.js           CDP throttled timing capture for §4.7
  a11y.spec.js           axe-core audit on popup, options, dock
```

Fixture capabilities (driven by query params or routes): `?status=403`, `?status=404`, `?delay=3000`, oversized `Content-Length` for `too-big`, unknown size (`HEAD` without length), malformed filename characters, duplicate titles. Playwright launches the extension with `chromium.launchPersistentContext(userDataDir, { args: ["--disable-extensions-except=<ext>", "--load-extension=<ext>"] })` using Playwright's bundled Chromium (branded Chrome 137+ ignores `--load-extension`), then opens `chrome-extension://<id>/popup.html` and the fixture classroom URL. Downloads are verified with `chrome.downloads.search` and Python `zipfile.testzip()`.

#### 9.2.6 Fast-testing practices (keep the loop fast)

| Practice | Why it is fast |
|---|---|
| **Test pyramid:** many Node `node --test` checks (milliseconds) → few Playwright E2E specs (seconds) → tiny human live-LMS checklist (minutes) | Most bugs caught in the fastest layer; no login wait in the inner loop |
| **Local mock portal with tiny valid PDFs (a few KB)** | No real LMS dependency and no large transfers during development |
| **Simulate size and latency, don’t move 150 MB** — stub `HEAD`/`Content-Length` in Node tests; use CDP throttling only in `perf.spec.js` | Tests the cap and fallback logic quickly and deterministically |
| **Parallel execution** — Node test runner runs files concurrently; Playwright `fullyParallel: true` with workers; CI caches npm and Chromium | Cuts wall-clock time on every run |
| **Event-driven waits, no fixed sleeps** — `expect.poll`, storage-change waits, locator assertions | Faster and less flaky than `waitForTimeout` |
| **One-command scripts** — `npm run test:unit`, `npm run lint`, `npm run test:e2e` | AI can run targeted quick loops or the full suite on request |
| **Fail fast order** — lint → unit → sim → E2E; upload Playwright report only on failure | Cheap checks fail in seconds |
| **Stable visual snapshots** — fixed fonts, `reducedMotion: "reduce"`, animations disabled in test mode | No flaky pixel diffs |
| **Benchmarks in Node first (`tests/bench-sim.js`), then confirm in browser with CDP metrics and record in `document/update/` per §4.7** | Data-driven decisions for ZIP Phase B / concurrency tuning |
| **Persistent Playwright profile for live-LMS runs** — sign in once by hand, reuse the profile for scripted CDP checks | Avoids repeated manual login during the live smoke pass |

#### 9.2.7 CI workflow (GitHub Actions)

`.github/workflows/test.yml` outline (AI-authored, no secrets required):

```yaml
name: test
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 26, cache: npm }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npm run lint
      - run: npm run test:unit
      - run: npm run test:sim
      - run: npm run test:e2e
      - if: failure()
        uses: actions/upload-artifact@v4
        with: { name: playwright-report, path: playwright-report/ }
```

### 9.3 Manual test matrix (must be executed, not marked “Not executed”)

**Responsibility (G-20):** **Kabali Gamer (Developer)** is responsible for live LMS validation (T-01…T-18) before release. For every executed case record: **date, actual result, Pass/Fail status, and preserved evidence** (redacted screenshot or log). Record failures and unresolved issues in the same table.

**Release-day fallback:** if an authenticated LMS session is unavailable, mark the affected tests **“Not executed”** — never claim they passed. Release claims must reflect the actual evidence only.

**Safety:** use an authorised account and normal student workflows. Do not perform destructive operations or unauthorised security testing against the production LMS.

- Existing T-01…T-18 from the project report, run against a real authenticated LMS session in a clean profile. Use CDP/Playwright (AI-driven) for everything except the actual sign-in; you sign in once in the dedicated profile.
- Automated-by-CDP checks during the live pass: console-error/watch log capture, network host audit, `chrome.storage` readout, screenshots for evidence.
- Dock: cold load, returning load, SPA subject switch, two tabs, dismiss persistence (session), settings toggle, keyboard-only, 200 % zoom, reduced motion, stale tab after extension reload, context death.
- Performance: record browser timings for the §4.7 profiles using the same subject before/after.
- Downloads: single file; selection; whole-subject ZIP; topic ZIP; cancel mid-fetch; retry failed (simulate by temporarily blocking one URL via devtools request blocking); >150 MB fallback (or simulated); expired session/links; Show in folder.
- Privacy: verify no requests go to Google Fonts from popup/options/dock after self-hosting (DevTools Network); verify only allowed hosts receive traffic.
- Package readiness: clean runtime-only ZIP loads with no manifest warnings in a fresh Chrome profile (Developer mode → Load unpacked).

### 9.4 Definition of done for v2.0.1

- [ ] `npm test` (lint + unit + sim + Playwright E2E) green; live LMS manual checklist completed; benchmark evidence attached.
- [ ] All Must items (Feature 1, Feature 2, patches P-01…P-06 + P-16, Must features F-01/F-02/F-03/F-09-min/F-10) implemented and tested.
- [ ] No regression in existing error states, filename rules, ZIP layout.
- [ ] Benchmark results recorded in `document/update/` (new file) — no speed claims beyond measured data.
- [ ] Version `2.0.1` consistent across manifest, UI, website, release ZIP, README, CHANGELOG, docs.
- [ ] Privacy/legal pages disclose dock + new local storage keys; site deployed.
- [ ] No unredacted student data in screenshots, docs, or public release assets.
- [ ] Manual distribution pack ready: `superk-2.0.1.zip` built and load-tested from a clean extraction (Appendix D.2, G-19), existing-user update notes and rollback archive (`superk-1.0.0.zip`) published, site release links and SHA-256 updated.
- [ ] All 10 non-negotiable safety rules and all 10 release principles (§0) upheld: no LMS backend/DOM changes, no credential/token collection beyond the existing in-memory API header (see §0 note), no telemetry, no unsafe HTML injection.
- [ ] Options page implements §6.2 (every setting, default, range, reset-to-defaults, schema/migration); Copy diagnostics (F-19) excludes URLs/tokens/titles/personal data.
- [ ] Live LMS results recorded with date/result/evidence; unavailable tests marked “Not executed” and not claimed as passed.
- [ ] G-03…G-06 implemented: real download completion tracking (no queued-as-success), HEAD validation gate result recorded, persisted job reconciliation across service-worker restart with offscreen lifecycle, single-writer storage ownership + quota handling + `pu_schema` migration.

---

## 10. Open decisions for the owner

| ID | Decision | Recommended default | Blocks |
|---|---|---|---|
| D-01 | Dock default presentation on visit | Collapsed pill at bottom, auto-expanded only when user clicks chevron; dismiss hides for session | **Phase 3 UI** |
| D-02 | Real CDN host(s) for narrowing `host_permissions` | Capture 3–5 real PDF URLs from a logged-in subject and replace wildcard with exact bucket host(s) | **Phase 1 (P-02 host narrowing)** |
| D-03 | Scope of “extra features” in 2.0.1 | Ship Must set (F-01, F-02, F-03, F-09 per §6.2, F-10, F-19); add Should items only after Phase 2+3 are green | Phase 4 scope |
| D-04 | Demo preview mode (F-11) | Yes — recommended so new users can preview the UI without a Parul login | Phase 4 |
| D-05 | History storage (F-02) | Local-only `chrome.storage.local`, URL origin+pathname key, clear button in options, disclosed in Appendix F privacy table | Phase 4 |
| D-06 | Default per-file dispatch gap | 0 ms with failure backoff; option 0–300 ms (§6.2) | **Phase 2 / Phase 4** |
| D-07 | Split ZIP (F-05) in 2.0.1? | If Phase 2/3 finish smoothly: yes (90 MB part size); otherwise roadmap v2.1 | **Phase 2 / Phase 4** |
| D-08 | ZIP Phase B streaming writer | Only if benchmark gate (>15 % ZIP time or memory concern) is hit; bundle `fflate` locally with notice | Phase 4 / ZIP Phase B |
| D-09 | Per-classroom cache keys (`pu_items_<cid>`) | Yes — avoids cross-tab clobbering (P-12) | Phase 2 / Phase 3 multi-tab handling |
| D-10 | Interpretation of safety rules 5 & 7 vs existing MAIN-world bridge/session header | Keep existing v1.0.0 bridge behaviour unchanged; v2.0.1 adds no new page-world injection or token transmission (see §0 note) | Phase 1 (confirm before changes) |

---

## 11. Appendices

### Appendix A — Proposed `manifest.json` for v2.0.1 (sketch)

```json
{
  "manifest_version": 3,
  "name": "SuperK",
  "version": "2.0.1",
  "description": "Bulk-download authorized Parul elearning classroom PDFs as one ZIP. Independent student tool; not affiliated with the university.",
  "homepage_url": "https://superk-official.web.app",
  "minimum_chrome_version": "109",
  "options_ui": { "page": "options.html", "open_in_tab": true },
  "icons": {
    "16": "icons/superk-16.png",
    "48": "icons/superk-48.png",
    "128": "icons/superk-128.png"
  },
  "action": {
    "default_popup": "popup.html",
    "default_title": "SuperK",
    "default_icon": {
      "16": "icons/superk-16.png",
      "48": "icons/superk-48.png",
      "128": "icons/superk-128.png"
    }
  },
  "permissions": ["storage", "downloads", "activeTab"],
  "host_permissions": [
    "https://elearning.paruluniversity.ac.in/*",
    "https://platform-api.edorer.com/*",
    "https://<REAL-BUCKET-HOST>/*"
  ],
  "background": { "service_worker": "background.js" },
  "content_scripts": [
    {
      "matches": ["https://elearning.paruluniversity.ac.in/classrooms/*"],
      "js": ["content.js", "dock.js"],
      "run_at": "document_idle"
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["injected.js"],
      "matches": ["https://elearning.paruluniversity.ac.in/*"]
    }
  ]
}
```

> Icon filenames switch to the `superk-*.png` assets already present; verify all referenced files exist before packaging. The `<REAL-BUCKET-HOST>` must be confirmed from live API URLs (D-02). Description must be length-checked ≤ 132 characters before committing.

### Appendix B — Proposed storage keys and message types

| Key / type | Area | Sole writer (owner) | Readers | Purpose / retention |
|---|---|---|---|---|
| `pu_schema` | local | `background.js` (schema migration helper) | All extension contexts | Storage schema version; stepwise migration on startup/write; missing/corrupt → defaults |
| `pu_v`, `pu_bridge` | local | `content.js` | Popup, dock | Payload protocol version (planned `3`) and bridge identifier |
| `pu_classroomId`, `pu_current`, `pu_items`, `pu_fallback`, `pu_noAuth`, `pu_error`, `pu_scannedAt` | local | `content.js` (existing scan cache; optionally per-classroom keys) | Popup, dock, background | Classroom scan cache; overwritten on each scan |
| `pu_job` | local | **`background.js` only** | Popup, dock | Active/last download job state; throttled ≤ 4 writes/s; kept 60 s after completion |
| `pu_job_items` | local/session | **`background.js` only** | Popup, dock | Per-item outcome for “Retry failed”; trimmed/cleared when job superseded or scan cache cleared |
| `pu_zip_result` | local | `offscreen.js` (final result handshake) | `background.js` | Final ZIP job result keyed by `jobId`; background consumes, reconciles and deletes it (G-05) |
| `pu_sizes` | session | `offscreen.js` | Offscreen only | URL → bytes cache for validated pre-flight (§4.3 S3, G-04); memory only, cleared on browser restart |
| `pu_settings` | local | `options.html` script (through shared schema helper) | Popup, dock, background | `{ schema: 1, dockEnabled, concurrency, dispatchGapMs, skipDownloaded }` — defaults/ranges/migration in §6.2; never cleared by cleanup |
| `pu_history` | local | `background.js` only | Popup, dock, options | Downloaded-file map keyed by origin+pathname; oldest entries trimmed on quota/limit; user/options can request clear |
| `pu_dock_dismissed` | session | `dock.js` | Dock | Session dismissal of the dock; memory only |
| Messages | — | — | — | `PU_SCAN`, `PU_RESCAN`, `PU_GET`, `PU_DONE`, `PU_PDFS` (window) · `PU_DOWNLOAD_ZIP`, `PU_DOWNLOAD_MANY`, `PU_CANCEL_JOB`, `PU_ZIP_START`, `PU_ZIP_DONE`, `PU_ZIP_PROGRESS`, `PU_PROGRESS` (runtime) |

**Storage safety rules (G-06):** wrap writes for quota errors (`QUOTA_BYTES` / `storage.local` failure): trim oldest `pu_history` entries and `pu_job_items` of superseded jobs, then retry once. Never clear an active job or user settings during routine cleanup. Do not assume unlimited storage (no `unlimitedStorage` permission). Do not touch LMS website storage or application data.

### Appendix C — References

- Chrome Extensions Manifest V3: <https://developer.chrome.com/docs/extensions/develop/concepts/manifest>
- `chrome.offscreen`: <https://developer.chrome.com/docs/extensions/reference/api/offscreen>
- `chrome.downloads`: <https://developer.chrome.com/docs/extensions/reference/api/downloads>
- JSZip 3.10.1: <https://stuk.github.io/jszip/>
- fflate (only if Phase B adopted): <https://github.com/101arrowz/fflate>
- Existing project documents: `document/SUPERK_OFFICIAL_SPECIFICATION.md`, `document/SUPERK_PROJECT_DOCUMENTATION.md`, `document/SUPERK_PROJECT_REPORT.md`, `CHANGELOG.md`
- Repository: <https://github.com/kabaliGamer-Dev2/superk>

### Appendix D — Manual release & distribution checklist (v2.0.1)

#### D.1 Package contents (runtime only; `manifest.json` at archive root)

```text
manifest.json
background.js
content.js
injected.js
dock.js                              (dock CSS is bundled inside dock.js — no separate dock.css)
popup.html  popup.css  popup.js
offscreen.html  offscreen.js
options.html                         (+ options.css / options.js if split out)
lib/jszip.min.js
lib/download-core.js  lib/zip-build.js  lib/storage-schema.js   (new shared modules)
lib/fflate.min.js                     (only if ZIP Phase B is adopted)
fonts/*.woff2  fonts.css              (self-hosted fonts)
icons/superk-16.png  icons/superk-48.png  icons/superk-128.png
(plus any other icon files referenced by manifest.json)
```

Exclude: `README.md`, `icons/usage.md`, `icons/*.svg` sources, `icons/preview.html`, `icons/favicon.ico` (unless referenced), `tests/`, `node_modules/`, `document/`, `official/`, `package*.json`, Playwright/ESLint configs, `.github/`.

#### D.2 Build and verify

1. Confirm `"version": "2.0.1"` in `manifest.json` and all UI/site version strings.
2. Copy runtime files into a clean staging folder; verify every path referenced by the manifest exists (icons, content scripts, web-accessible resources, options page, offscreen page).
3. Zip the **contents** of the staging folder so `manifest.json` sits at the archive root (not inside a nested folder). Save as `official/releases/superk-2.0.1.zip`.
4. Record size and SHA-256 (`Get-FileHash official/releases/superk-2.0.1.zip -Algorithm SHA256` on Windows). Put the SHA-256 in the `official/index.html` hash note, `CHANGELOG.md`, and docs version register.
5. **Release-ZIP load test (G-19)** — the exact ZIP intended for students must pass this in a clean environment; never rely on the developer's working installation as the only release validation:
   1. Generate `superk-2.0.1.zip`.
   2. Extract it into a clean folder.
   3. Open a clean Chrome profile.
   4. Enable Developer mode.
   5. Select **Load unpacked** and choose the extracted folder.
   6. Verify the extension loads successfully with no errors or warnings.
   7. Check icons, permissions and extension functionality (popup, dock, one full ZIP download).
   8. Verify the classroom page remains usable (LMS buttons, forms and navigation are unaffected).
6. Keep `official/releases/superk-1.0.0.zip` archived for rollback; never overwrite it.

#### D.3 Existing 1.0.0 user update steps (publish on installation page, README, changelog)

1. Download `superk-2.0.1.zip` and extract it over the existing SuperK folder (replace the old files, keep the same folder path).
2. Open `chrome://extensions` → find SuperK → click **Reload (↻)**.
3. Refresh any open classroom tab once (protocol bump invalidates the old bridge).
4. Open a classroom: the floating dock should appear and the popup About sheet should show v2.0.1.
5. Note: extracting to a different path changes the unpacked extension ID and may reset local settings/history (clearing cached data is safe; nothing personal is stored).

#### D.4 Website and GitHub release steps

- Update `official/site.js` `ZIP_HREF` / `ZIP_NAME`; all `official/*.html` version badges, announcement banner, download links, download-gate text and SHA-256 note; `installation.html` steps + update notes; `privacy.html` / `cookies.html` / `terms.html`; `feedback.html` version.
- **Website deployment safety (G-10):**
  1. Deploy the updated site to a Firebase preview channel (`firebase hosting:channel:deploy preview-2-0-1`).
  2. On the preview URL verify: download links, feedback form, the new `superk-2.0.1.zip` download, version strings and download-gate text.
  3. Apply cache-busting to `site.css` and `site.js` when required (or confirm `firebase.json` headers prevent stale caching).
  4. **Preserve the existing v1.0.0 download on Firebase** — do not remove the working download before the new release is verified.
  5. Update `feedback.html` with the correct version (`2.0.1`).
  6. Promote to production (`firebase deploy --only hosting`) only after preview verification passes.
- Commit the release; create git tag `v2.0.1`; optionally publish a GitHub Release with `superk-2.0.1.zip` attached for a stable download URL. Retro-tag `v1.0.0` at `a3b89f8`.
- Update `CHANGELOG.md`, `README.md`, `extension/README.md`, and the `document/` report/spec versions and test evidence.

#### D.5 Verified baseline facts (GitHub CLI check, 19 December 2026)

- Repository `kabaliGamer-Dev2/superk` is public; default branch `main` at `0e937ff` (17 October 2026).
- **No git tags and no GitHub Releases exist.**
- The v1.0.0 release is the committed file `official/releases/superk-1.0.0.zip` from commit `a3b89f8`: 76,297 bytes, SHA-256 `b0c759d6580b651f69835647cd445a445efe0a11ed4b5d79f55906272debc0c3` (matches the project documentation).
- The local working copy is dirty: `background.js`, `injected.js`, `manifest.json`, `offscreen.js`, `popup.html`, `popup.js` are modified vs `HEAD`, and local `official/releases/superk-1.0.0.zip` has been rebuilt from those working files (77,467 bytes, SHA-256 `8916216b…`, uncommitted). Treat the committed remote ZIP / `a3b89f8` as the frozen baseline; commit, stash or restore the local edits before beginning v2.0.1 work.

### Appendix E — Gap register (status after owner decisions)

| ID | Gap | Folded into | Status |
|---|---|---|---|
| G-01 | Manual distribution & existing-user update path (no store, no auto-update) | §2.1, Appendix D | **Resolved** (owner clarification) |
| G-02 | Frozen baseline before edits | §4.7, Appendix D.5 | **Resolved** (v1.0.0 committed release verified; add tag `v1.0.0`; local ZIP is dirty) |
| G-03 | `chrome.downloads` completion tracking: download IDs + `onChanged`; Accepted / Downloading / Completed / Interrupted; success only after `complete`; record interrupted reason; never report queued as downloaded | §4.3 S6/S7, P-21, §9.1 `download-state-test.js` | **Resolved — owner decision folded in** |
| G-04 | HEAD pre-flight validation: test one real Parul CDN URL; keep HEAD only if reliable; otherwise disable pre-flight and enforce 150 MB during GET via `Content-Length` + byte counter; no repeated probes / no blocked valid downloads | §4.3 S3, §4.5 | **Resolved — owner decision folded in (validation required before Phase 2)** |
| G-05 | Service-worker termination & ZIP handoff: persist essential job metadata in `storage.local`, `pu_zip_result` handshake, restore/reconcile on wake, no duplicate downloads, close offscreen only when no active operation depends on it | §4.3 S2/S6, Appendix B | **Resolved — owner decision folded in** |
| G-06 | Storage ownership & quota: background sole writer of `pu_job`/`pu_job_items`, named owners for other keys, `pu_schema` migration, quota-error trimming of history/superseded job items with retry, never clear active jobs/settings, never touch LMS storage | §4.3 S2, Appendix B, §9.1 `storage-schema-test.js` | **Resolved — owner decision folded in** |
| G-07 | Safe maps (`Map` / `Object.create(null)`) and filename edge cases: `__proto__`, `constructor`, Windows reserved names, trailing dots/spaces, colliding names | §4.3 S3/S4, P-19, §9.1 `filenames-edge-test.js` | **Resolved — owner decision folded in** |
| G-08 | Dock real-page integration: styles bundled in `dock.js` + Shadow DOM + `adoptedStyleSheets`, no external fonts/CSS, overlay collision handling, hide on route leave, `event.isTrusted` validation, no LMS DOM changes, fail closed | §5.3, §5.5, §5.6, §5.8, §5.9, P-20, Appendix A | **Resolved — owner decision folded in** |
| G-09 | Missing test coverage (SW termination, real download failure, two tabs, quota, 0-byte/corrupt PDFs, colliding names, missing orders, HTTP 429, oversized fallback, v1.0.0-tab upgrade, forced-colors, keyboard/Shadow DOM focus, CPU throttling) + mock-only test safety | §9.1, §9.3 | **Resolved — owner decision folded in** |
| G-10 | Website deployment safety: Firebase preview channel, verify links/feedback/ZIP, cache-busting, preserve v1.0.0 download, update feedback version and gate text, promote only after verification | Appendix D.4, P-16 | **Resolved — owner decision folded in** |
| G-11 | Privacy disclosure details for `pu_job`, `pu_job_items`, `pu_settings`, `pu_history`, `pu_sizes`, `pu_dock_dismissed` (purpose, on-device, retention, clearing, no tokens/telemetry) | Appendix F, P-13 | **Resolved — owner decision folded in** |
| G-12 | “Copy diagnostics” support feature (F-19): sanitised report copied locally, excluded sensitive fields, no auto-upload/telemetry/network | §6 F-19, §6.1 | **Resolved — owner decision folded in** |
| G-13 | Fair-use / non-affiliation footer in expanded dock: “Independent student tool · Personal study use” | §5.3 | **Resolved — owner decision folded in** |
| G-14 | F-06 Study Pack HTML escaping for subject/topic/title, ESLint + axe checks, do not ship if checks fail | §6.1 F-06 | **Resolved — owner decision folded in** |
| G-15 | Options page spec: settings, defaults, ranges (concurrency 2–8), reset-to-defaults, `pu_settings` schema and migration | §6.2, Appendix B | **Resolved — owner decision folded in** |
| G-16 | Development tooling files in scope/inventory; dev dependencies kept out of release ZIP | §2, §7.2, Appendix D.1 | **Resolved — owner decision folded in** |
| G-17 | Phase effort estimates, responsibility, blocking decisions and decision deadlines | §8, §10 | **Resolved — owner decision folded in** |
| G-18 | Baseline capture first + internal targets (25 files ≥ 50 % lower fetch wall-time; no regression at 1 file; never sacrifice reliability; no public claims beyond measured results) | §4.7 | **Resolved — owner decision folded in** |
| G-19 | Release-ZIP clean-profile load test (8-step procedure on the exact student ZIP) | Appendix D.2 step 5 | **Resolved — owner decision folded in** |
| G-20 | Live LMS test responsibility, date/result/evidence recording, failure log, “Not executed” fallback, authorised account only | §9.3 | **Resolved — owner decision folded in** |

### Appendix F — Local storage & privacy disclosure table (G-11)

Public disclosure (to be reflected in `official/privacy.html`, `official/cookies.html`, `options.html` and docs):

| Key | Stores | Why SuperK needs it | Stays on device? | Retention | How to clear |
|---|---|---|---|---|---|
| `pu_job` | Active/last download job progress: phase, counts, sizes, subject name, timestamp, result reason | Lets popup and dock show live progress and completion/error state | Yes — `chrome.storage.local` | Cleared on completion after UI dismissal; stale jobs reconciled on start | Clear cached scan data (options) or remove extension |
| `pu_job_items` | Per-file outcome (URL, file name, ok/fail, short error) for “Retry failed” | Retry only failed files after a partial failure | Yes — memory/session storage | Removed when job is superseded or scan cache cleared | Clear cached scan data or remove extension |
| `pu_settings` | `dockEnabled`, `concurrency`, `dispatchGapMs`, `skipDownloaded`, `schema` | Remembers user preferences for SuperK's own behaviour | Yes — `chrome.storage.local` | Until reset/changed/extension removed | Reset settings to defaults or remove extension |
| `pu_history` | Previously downloaded file metadata: resource URL path, display name, subject, topic, time, optional size | “Skip already downloaded” and ✓ markers | Yes — `chrome.storage.local` | Until user clears history or removes extension (capped, oldest evicted) | Clear download history (options) |
| `pu_sizes` | URL → file size cache for download pre-flight | Avoids repeated size probes | Yes — `chrome.storage.session` (memory only) | Cleared automatically on browser restart | Close browser / remove extension |
| `pu_dock_dismissed` | Whether the dock was dismissed for this browser session | Respects the student's dismiss choice | Yes — `chrome.storage.session` (memory only) | Cleared automatically on browser restart | Close browser / remove extension |

**Never stored or collected:** passwords, authentication tokens (the portal session is read in memory and used only for the platform API request — see §0 note), student names, enrolment numbers, analytics/telemetry, or any data sent to the developer. Clearing steps are available in the options page and by removing the extension.


---

*End of v2.0.1 update plan. Implementation status: not started. Update this document as phases complete and attach benchmark evidence per §4.7.*

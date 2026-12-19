> **Implementation status (19 Dec 2026):** Phases 1–3 and the selected Phase 4 Must/should work are implemented and tested; live portal audit extended task/type coverage. See `SUPERK_v2.0.1_PROGRESS.md` and `SUPERK_v2.0.1_LIVE_LMS_AUDIT.md`. This checklist is the working plan, not a claim that every optional Should item shipped.

# SuperK v2.0.1 — Execution Checklist (persistent working plan)

**Source of truth:** `document/update/SUPERK_v2.0.1_UPDATE_PLAN.md` — read completely on 19 December 2026 (1,153 lines, 112,104 bytes).
**Status:** implementation starting (19 Dec 2026) — owner approved **all recommended defaults D-01…D-10**.
**Target:** SuperK **2.0.1** (`extension/manifest.json` → `2.0.1`).
**Current code baseline (verified 19 December 2026):** v1.0.5, commit `e5cdf36`, tag `v1.0.5`, manifest `1.0.5`, live site v1.0.5.

> The source plan was written against v1.0.0 / `a3b89f8` and some of its baseline facts are now stale.
> See **Baseline reconciliation** before applying anything from its appendices.

## 0. Non-negotiables — never override

### Safety rules
1. Never modify the LMS backend, database or server-side data.
2. Never submit forms or trigger actions on behalf of students.
3. Never interfere with existing LMS functionality.
4. Never modify original LMS content.
5. Never inject scripts into the LMS application (v2.0.1 adds no new page-world injection; the existing v1.0.0 bridge stays — D-10).
6. Keep SuperK UI isolated with Shadow DOM.
7. Never collect or transmit student credentials, tokens or private LMS information.
8. Make no unnecessary network requests.
9. Keep all changes to SuperK's own extension files.
10. If a feature creates an LMS compatibility/security risk, disable it rather than compromise the site.

### Release gate (all must stay true)
- No LMS backend/source/DOM modifications; no credential or token collection; no automatic telemetry.
- No unsafe HTML injection; no misleading download-success messages; no release without ZIP validation.
- No public claims without measured, reproducible test evidence.

## 1. Lock the baseline and the decisions

### 1.1 Baseline reconciliation — do first
- [ ] Use **v1.0.5 (current main)** as the code baseline for v2.0.1; use v1.0.0 only as the historical reference named by the spec.
- [ ] Preserve the v1.0.5 bug fixes. **Current manifest has `"offscreen"` and needs it** for the ZIP worker; the plan's Appendix A sketch omits it — do not copy the sketch as-is. Current permissions: `storage`, `downloads`, `offscreen`, `scripting`, `activeTab`; only `scripting` is unused and should go (P-01).
- [ ] Current manifest still uses `gemini-*.png` icons; `superk-*.png` files exist and are the v2.0.1 targets.
- [ ] `official/releases/` currently holds only `superk-1.0.5.zip`; the old 1.0.0 ZIP can be recovered from commit `a3b89f8` if a rollback archive is required. Keep v1.0.5 as the rollback release (the plan's “keep 1.0.0” step must be read in this updated context).
- [ ] `official/updates.html`, site-wide Updates links, sitemap entry, `site.css?v=16` and `site.js?v=6` now exist (commit `e5cdf36`). v2.0.1 website work must include the Updates page too.
- [ ] Tracked working tree is clean at `e5cdf36`; untracked documents exist — never stage unrelated files.
- [ ] Current extension tests are top-level `tests/*.js` only; there is no `package.json`, `tests/unit/` or configs yet.
- [ ] Capture the **pre-change v1.0.5 baseline** before any performance edit (see Phase 2). Keep the spec's frozen v1.0.0 reference figures only as historical context.

### 1.2 Owner decisions — do not start a blocked phase until answered
| ID | Decision | Recommended default | Blocks | Status |
|---|---|---|---|---|
| D-01 | Dock default presentation | Collapsed pill at the bottom; auto-expand only on click; dismiss for session | Phase 3 UI | **Approved — recommended default** |
| D-02 | Real CDN host(s) for host-permission narrowing | Capture 3–5 real PDF URLs from a logged-in subject; use exact bucket host(s) | Phase 1, P-02 | **Approved — needs live URL capture before P-02** |
| D-03 | Scope of extra features | Ship Must set; add Should only after Phases 2–3 are green | Phase 4 | **Approved — recommended default** |
| D-04 | Demo preview mode (F-11) | Yes — sample UI, never mixed with real data or downloads | Phase 4 | **Approved — yes** |
| D-05 | History storage (F-02) | Local-only `chrome.storage.local`, origin+pathname key, clear button, publish in privacy table | Phase 4 | **Approved — recommended default** |
| D-06 | Default per-file dispatch gap | 0 ms on success; failure backoff; option 0–300 ms | Phase 2 / 4 | **Approved — 0 ms default** |
| D-07 | Split ZIP (F-05) in 2.0.1? | Only if Phases 2–3 finish smoothly; 90 MB part size; otherwise v2.1 | Phase 2 / 4 | **Approved — decide after Phases 2–3** |
| D-08 | Streaming ZIP Phase B writer | Only if the benchmark gate is hit (>15 % ZIP time or memory concern); bundle `fflate` locally with notice | Phase 4 | **Approved — only on benchmark gate** |
| D-09 | Per-classroom cache keys (`pu_items_<cid>`) | Yes — stops two tabs clobbering each other | Phase 2 / 3 | **Approved — yes** |
| D-10 | Safety rules 5/7 vs existing MAIN-world bridge | Keep the v1.0.0 bridge/session-header flow unchanged; add no new page-world injection or token transmission | Phase 1 | **Approved — keep existing bridge unchanged** |

**Gate rule (G-17):** a dependent phase does not start until its blocking decision is resolved. Phase 1 patches P-02/P-04/P-19 and shared-lib extraction land before Phase 2. Dock work may overlap Phase 2 only after `pu_job` schema is frozen.

## 2. Phase-by-phase plan

### Phase 1 — Foundations, patches and test tooling
*Exit: extension loads in `chrome://extensions` with zero warnings; `npm run lint` and `npm run test:unit` pass; existing simulation tests still pass.*

- [ ] Resolve D-02 and D-10; capture the real bucket host(s) from an authorised live classroom.
- [ ] Bootstrap the test toolchain: `package.json` (`private`, version `2.0.1`), `@playwright/test`, `eslint`, `eslint-plugin-no-unsanitized`, `@axe-core/playwright`, `c8`; install bundled Chromium; `eslint.config.js`, `playwright.config.js`; add the `scripts` and CI workflow from §9.2.
- [ ] `.gitignore`: `node_modules/`, `test-results/`, `playwright-report/`, `tests/mock-portal/downloads/`.
- [ ] **P-01:** remove unused `scripting`; keep `storage`, `downloads`, **`offscreen`**, `activeTab`.
- [ ] **P-02:** replace the wildcard `https://*.digitaloceanspaces.com/*` with the exact host(s) captured from the live API; keep the existing elearning and platform-api hosts.
- [ ] **P-06:** introduce `PU_PROTOCOL_VERSION = 3`; replace magic `pu_v = 2`; require an exact match in popup/dock and show the refresh-tab message on mismatch. Centralise the bridge identifier.
- [ ] **P-04:** remove unsafe `innerHTML` use for subject names and raw error text; build DOM nodes / `textContent`; apply the same rule to dock and dynamic lists.
- [ ] **P-07:** remove hardcoded `v1.0.0`; read the version from `chrome.runtime.getManifest()` in popup/options.
- [ ] **P-08:** bundle the local WOFF2 fonts (Poppins/Montserrat/JetBrains Mono; files in `document/submission-demo/fonts/`), remove Google Fonts requests, add licence notes to `THIRD-PARTY-NOTICES.md`.
- [ ] **P-09:** extract shared `lib/download-core.js` and `lib/zip-build.js` (loaded in both worker and offscreen contexts).
- [ ] **P-19:** use `Map` / `Object.create(null)` for `seen`, caches and history; harden and test filenames: illegal chars/path separators, Windows reserved device names, trailing dots/spaces, `__proto__`, `constructor`, duplicate/post-sanitise collisions.
- [ ] **P-10–P-12, P-14, P-15:** remove unused `unknown`; replace the 1.5 s scan interval with a breadcrumb `MutationObserver` + history hooks + 5 s safety interval; per-classroom cache per D-09; validate manifest description ≤132 chars / `author` warning; add `minimum_chrome_version: 109`; consider `superk-*.png` icons.
- [ ] **P-05:** remove the unconditional 350 ms sleep and its trailing sleep; configurable gap (D-06) with failure backoff. (Wire fully in Phase 2.)
- [ ] Start shared storage schema/migration helpers (`lib/storage-schema.js`) and the job-controller skeleton.
- [ ] Add the mock portal (`tests/mock-portal/`) and fixture capabilities: 403/404/500, delay, oversized, unknown size, malformed/duplicate names, non-PDF.
- [ ] Add/port tests: `filenames-edge-test.js`, escaping/client tests, plus the new test-names convention; keep legacy simulation tests runnable.
- [ ] Do not yet ship website v2.0.1 claims; that is Phase 5.

### Phase 2 — Fast bulk PDF download
*Dependencies: Phases 1 done; D-06 and D-07 resolved. Exit: `npm test` passes; baseline + benchmark table recorded; ZIP entries identical to fixtures; 25-file fetch wall time target met.*

- [ ] **Baseline first:** measure v1.0.5 pre-change (5×2 MB, 25×2 MB, 100×1 MB, 40×4 MB ≈160 MB too-big, 1-file). Record time-to-first-render, first-byte, preflight, fetch, zip, save, peak heap, ZIP validity. Use the Node `bench-sim` and real Chromium/CDP; write the evidence into a new file under `document/update/`.
- [ ] **S1:** stale-while-revalidate popup — render valid cached `pu_items` immediately (<300 ms target), refresh silently via `chrome.storage.onChanged` + short fallback; preserve selection by URL; skeleton only with no valid cache.
- [ ] **S2:** single job controller + persisted `pu_job`: phases `preflight → fetch → zip → save → done/cancelled/error`; `busy` rejection; one active job; persist essential metadata; `pu_zip_result` handshake; wake/reconciliation; mark stale job `interrupted` (never hang); no duplicate downloads; close offscreen only when no active operation needs it; writes throttled ≤4/s; retain completed record 60 s; quota handling and `pu_schema` migration; background is sole writer of `pu_job`/`pu_job_items`.
- [ ] **S3:** parallel size pre-flight (HEAD concurrency 8, 5 s timeout, session cache in a safe Map). **G-04 gate:** test one real Parul CDN PDF URL; keep HEAD only if reliable, otherwise disable it. Enforce 150 MB via `Content-Length` + actual byte counter; abort remaining fetches when exceeded; no repeated probes; back off on 429/503 once.
- [ ] **S4:** bounded GET pool (default 6, setting 2–8), per-file 90 s timeout with individual `AbortController`; reserve deterministic names up front; failure isolation; progress throttled ≤4/s; cancel aborts all in-flight fetches and stops scheduling; entry ordering identical to v1.0.0 fixtures.
- [ ] **S5:** shared `buildZip(entries, prog, signal)`. Phase A: JSZip `STORE` behind the pool. Phase B only if D-08 benchmark gate triggers: streaming `STORE` writer (`fflate` or in-house, locally bundled), CRC in worker, release buffers; fallback to JSZip on writer failure. Keep <10 MB base64 save fallback.
- [ ] **S6:** blob URL → `chrome.downloads.download`; revoke URL after 60 s; store `downloadId`; wait for `chrome.downloads.onChanged` **`complete`** before `done`; interrupted → error reason; “Show in folder” via `chrome.downloads.show`.
- [ ] **S7:** fast individual-file queue: remove 350 ms unconditional sleep; configurable gap; backoff on rejected dispatch; publish `pu_job` kind `many`; cancel stops dispatching; track real states **Accepted → Downloading → Completed → Interrupted**; never report queued/accepted as downloaded (P-21).
- [ ] **S8:** per-item outcomes (`{url, name, ok, status?, error?}`, error ≤160 chars); “Retry failed (N)” retries only failures.
- [ ] Preserve every existing failure-reason shape: `too-big`, `expired`, `all-failed`, `lib`, `generate`, `save`, plus new `cancelled`, `busy`, `interrupted`; extend (do not replace) `offscreen-sim-test.js` and `router-sim-test.js`.
- [ ] **P-03 job lock; P-18** progress bar driven by `pu_job` and stays visible after completion/error with “Show in folder”.
- [ ] Tests: `zip-pool-test.js`, `zip-cap-test.js`, `job-state-test.js`, `download-state-test.js`, `storage-schema-test.js`, `zip-resilience-test.js` (zero-byte/corrupt/HTML-as-PDF, 429, unknown size, missing orders), plus Playwright ZIP E2E and resilience specs (real failed Chrome download, two tabs, quota, v1.0.0-tab upgrade, oversized fallback, SW stop mid-job).
- [ ] **Performance gates:** 25×2 MB fetch wall time ≥50 % lower than baseline; 1-file no regression; reliability and correctness preserved. Only measured numbers may become public claims.

### Phase 3 — Floating Download Dock
*Dependencies: Phase 1 done; D-01 and `pu_job` schema frozen. Exit: dock state tests + Playwright dock/a11y pass; manual matrix passes; LMS unaffected.*

- [ ] Add `dock.js` to `content_scripts` after `content.js` for `https://elearning.paruluniversity.ac.in/classrooms/*`; **no new permissions**; `web_accessible_resources` stays `injected.js` only (no `dock.css` file).
- [ ] Mount a `<superk-dock>` host on `document.documentElement`; Shadow DOM + adoptedStyleSheets with `<style>` fallback; all CSS bundled inside `dock.js`; no external fonts/CSS; inline SVG; host reset; high fixed z-index.
- [ ] Collapsed Warm Paper pill at bottom (max 720 px; safe-area aware) and expanded scrollable panel (≤60 vh); states: `scanning`, `ready`, `downloading`, `done` (8 s auto-fade), `error`, `cancelled`, `no-auth`, `fallback`, `dismissed`.
- [ ] Visibility rules: auto-show on supported classroom; `dockEnabled` toggle; session dismiss; no-auth / no PDFs / fallback / stale `pu_v` messages; hide on route leave and return; remove itself on dead extension context.
- [ ] Actions: Download all (ZIP), Cancel (`PU_CANCEL_JOB`), per-topic ZIP (F-01; `Parul/<Subject>_<Topic>.zip`), row download, Rescan, checkbox selection (dock-local, post-search “All”, clear), search. Popup and dock share progress through `pu_job`.
- [ ] Harden: `event.isTrusted === true` on all actions + origin inside the dock shadow root; never modify/hide/reparent LMS DOM or intercept portal events; lift above overlapping fixed portal bars (measure, don't edit them); hide in print/fullscreen where specified; fail closed with no page errors.
- [ ] Accessibility: role region + label; `aria-live` phase announcements (not every tick); progressbar values; keyboard Enter/Space/Escape, Tab order, visible focus, non-modal focus return; reduced motion; forced-colors; 200 % zoom; no layout shift.
- [ ] Per-classroom data lookup (D-09) and multi-tab behaviour; expanded state survives SPA subject changes.
- [ ] Fair-use footer: “Independent student tool · Personal study use”.
- [ ] Tests: pure `dock-state-test.js`; `tests/e2e/dock.spec.js` and `a11y.spec.js`; manual matrix (cold/returning, subject switch, two tabs, extension reload, no-auth, expired, >150 MB, cancel, keyboard, 200 % zoom, reduced motion, portal CSS collision).

### Phase 4 — Selected extra features
*Dependencies: Phases 2–3 green; D-03/D-04/D-05/D-08/D-09. Exit: all Must items done; scope frozen.*

- [ ] **Must — F-01:** per-topic download in popup + dock; filtered items; filename and internal folder per spec.
- [ ] **Must — F-02:** local `pu_history` (origin+pathname key, 5,000 cap, oldest evicted) with ✓ markers and options “Skip already downloaded” (default on for bulk, never for explicit single file); clear action; privacy disclosure.
- [ ] **Must — F-03:** retry failed only + per-file outcome list.
- [ ] **Must — F-04:** cancel (pause only if cheap / after Must set stable).
- [ ] **Must — F-09:** options per §6.2: `dockEnabled` (true), `concurrency` (6; 2–8), `dispatchGapMs` (0; 0–300), `skipDownloaded` (false); defaults/clamping; `pu_settings` schema + migration; actions clear history, clear cached scan data, reset defaults.
- [ ] **Must — F-10:** self-hosted fonts in extension UI.
- [ ] **Must — F-19:** copy diagnostics — include version/protocol/phase/reason codes/job counts/generic flags; exclude URLs, tokens, names, titles, classroom IDs, all personal data; local clipboard only, no network.
- [ ] **P-13:** update options docs and `official/privacy.html`, `official/cookies.html` with Appendix F local-storage disclosure table.
- [ ] After Phases 2–3 are green, confirm D-03 and implement approved Should items: F-05 split ZIP (D-07), F-06 Study Pack index (only if HTML-escaping passes ESLint `no-unsanitized` + axe, otherwise do not ship), F-07 badge, F-11 demo preview (D-04), F-12 show in folder, F-13 search/filter improvements, optional keyboard shortcut F-08. Do not pull Later items (F-14–F-18) into 2.0.1.
- [ ] Phase B ZIP writer only if D-08 benchmark gate triggered.
- [ ] Tests: `options-test.js`, escaping/XSS checks, badge/settings/diagnostics tests as applicable, axe for popup/options/dock.

### Phase 5 — QA, package, docs, website and release
*Exit: full QA evidence, release ZIP verified, site live after preview gate, docs/version consistent.*

- [ ] Run full `npm test` (lint → unit → sim → Playwright E2E) plus axe and benchmark specs.
- [ ] Live LMS manual checklist **T-01…T-18** in a clean authorised profile: record date, actual result, Pass/Fail, evidence (redacted screenshot/log); record failures too. If an authenticated session is unavailable, mark “Not executed” — never claim pass. Only the owner signs in; AI may drive CDP.
- [ ] Perform the §4.7 benchmark profiles in-browser (CPU/network throttling) and write the final measured note under `document/update/`; no unmeasured speed claims.
- [ ] Version/string sweep: `extension/manifest.json` = 2.0.1; popup/options runtime version; `README.md`, `extension/README.md`, `CHANGELOG.md`; `official/site.js` `ZIP_HREF`/`ZIP_NAME`; **every** `official/*.html` (index, installation, feedback, privacy, cookies, terms, story, coffee, **updates**), announcement bar, download gate, SHA-256 note, version badges; sitemap; `document/` reports and test evidence; `THIRD-PARTY-NOTICES.md`.
- [ ] Build `official/releases/superk-2.0.1.zip`: runtime files only, `manifest.json` at archive root; verify every manifest path exists; exclude tests/node_modules/document/official/package files/configs; compute size + SHA-256 and record.
- [ ] **Release-ZIP load test (G-19):** exact student ZIP → clean folder → clean Chrome profile → Developer mode → Load unpacked → zero errors/warnings → icons/permissions/popup/dock/full ZIP → LMS page remains usable.
- [ ] Keep `superk-1.0.5.zip` as rollback (and restore `superk-1.0.0.zip` from `a3b89f8` only if the owner wants the original rollback archive). Never overwrite an existing release ZIP.
- [ ] Website: deploy preview with `firebase hosting:channel:deploy preview-2-0-1`; verify download links, SHA, gate, feedback form, version strings, installation + existing-user update steps (same folder → Reload → refresh tab), privacy/cookies/terms, Updates page; preserve working v1.0.5 download; bump `site.css`/`site.js` cache tokens if content changed; **only then** promote `firebase deploy --only hosting`. Update `firebase.json`/rules only if actually needed.
- [ ] Add `[2.0.1]` to `CHANGELOG.md`; update readme/install docs; refresh version register/test evidence; add benchmark note.
- [ ] Commit release, tag `v2.0.1`, create GitHub Release with asset. (Optionally retro-tag v1.0.0 at `a3b89f8`; do not move existing `v1.0.5`.)
- [ ] Confirm final Definition of Done (§9.4): all Must items; no error-state/filename/ZIP-layout regression; measured benchmarks; version consistency; privacy disclosure + site deployed; no unredacted student data; distribution pack ready; safety rules intact; real download completion tracking, HEAD gate recorded, persistent job reconciliation, storage schema; options page + diagnostics complete; live evidence recorded.

## 3. Remember-these-details

- Current base v1.0.5 includes **`offscreen` permission** and other fixes; never revert them while cleaning the manifest.
- Current site has an **Updates page** (`official/updates.html`), shared nav/footer links and sitemap entry added after the spec — update them for v2.0.1 too.
- `ZIP_CAP` stays 150 MB. `HEAD_CONCURRENCY` 8, `HEAD_TIMEOUT_MS` 5000, `FETCH_CONCURRENCY` 6 (2–8), `FILE_TIMEOUT` 90000 ms, `PROGRESS_WRITE_INTERVAL_MS` 250, `PU_PROTOCOL_VERSION` 3.
- New storage keys: `pu_schema`, `pu_job`, `pu_job_items`, `pu_zip_result`, `pu_sizes`, `pu_settings`, `pu_history`, `pu_dock_dismissed` — each has a single owner (background is sole writer of `pu_job`/`pu_job_items`).
- New files: `extension/dock.js`, `lib/download-core.js`, `lib/zip-build.js`, `lib/storage-schema.js`; `lib/fflate.min.js` only if Phase B adopted. Dock CSS lives inside `dock.js`.
- Dev/test files never ship in the release ZIP.
- Must features: F-01, F-02, F-03, F-09-min, F-10, F-19; F-04 cancel mandatory. Should after green: F-05/F-06/F-07/F-08/F-11/F-12/F-13; Later: F-14–F-18; F-04 pause is Should.
- Benchmark gate for streaming writer: ZIP phase >15 % of job wall time on 25 files/50 MB, or memory approaching 2× payload.
- HEAD validation gate requires a real Parul CDN PDF URL; if unreliable, remove pre-flight and rely on GET byte counting.
- Do not begin Phase 2 performance work before capturing the pre-change baseline.

## 4. Source references

- Full spec: `document/update/SUPERK_v2.0.1_UPDATE_PLAN.md`
- Sections: §0 rules; §4 pipeline; §5 dock; §6 features/options; §7 patches + version inventory; §8 phases; §9 tests/DoD; §10 decisions; Appendices A–F.
- If anything in this checklist conflicts with the spec, the spec wins; record any conflict and ask before changing scope.

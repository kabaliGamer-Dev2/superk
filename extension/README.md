# SuperK Official v2.0.5 — Created by Kabali Gamer

![v2.0.5](https://img.shields.io/badge/v2.0.5-official) ![Manifest V3](https://img.shields.io/badge/Manifest-V3) ![Parul Elearning](https://img.shields.io/badge/Parul-Elearning) ![Created by Kabali Gamer](https://img.shields.io/badge/Created%20by-Kabali%20Gamer)

List and bulk-download study files from any Parul University elearning classroom / subject page — PDF, PPTX, DOCX, XLSX and MP4 — grouped by topic and packed into one ZIP.

> *"A few days ago, our college website was updated, and we lost the option to download our lecture notes and PPTs completely. Whenever exams came around, we couldn't save our study materials offline. I couldn't let students struggle through that. So, I built SuperK. Now, every student can install SuperK and download all their course files with a single click."*
>
> — **Kabali Gamer**, Creator & Lead Developer of SuperK

## Install (30 seconds, no tech skills needed)

1. `chrome://extensions` → turn **Developer mode** ON → **Load unpacked** → select the extracted folder containing `manifest.json`.
2. Pin SuperK in your browser toolbar.
3. Open `https://elearning.paruluniversity.ac.in/classrooms/<your-id>/student`, log in if needed.
4. Open a subject → use the classroom dock or click the SuperK icon → **Download all** (one ZIP) or tick files → **Selected**.

Full walkthrough with screenshots: `official/installation.html`. Origin story: `official/story.html`.

## What it does

- **Every study file type** — the live subjects API's PDF, PPTX, DOCX, XLSX and MP4 entries, grouped in syllabus order (`8. PPTs/`, `6. Assignments/`, …). File classification uses URL type, not the portal's inconsistent `kind` label.
- **Live encrypted API decoding** — decodes the portal's `{response, z:1}` AES-GCM + gzip payload in the page with the same public client cipher; no extra server.
- **One-click subject ZIPs** — deterministic topic folders, extension-preserving names, no doubled `.pdf`, no `PDF` assumptions.
- **Classroom dock** — compact 48 px button at the bottom-right; expand for search, selection, per-topic ZIP, Download all, progress, cancel and retry. The panel is bottom-anchored, stays on-screen, and **Close / Escape** return it to the floating button. Hide it permanently from Options if preferred.
- **No missing dock after an update** — the bridge loads across the LMS host so SPA login/list → classroom navigation shows the dock, and the background worker pings already-open classroom tabs after install/startup. A stale tab that does not answer with the current dock version is reloaded once automatically.
- **Failures say why** — failed files stay listed by name with `HTTP 403 — access denied`, `File was not fetched properly`, timeout or disk-space reasons in both dock and popup; Retry failed remains available. Fallback viewer-cache files use the subject name from the breadcrumb, and a portal scan failure is shown (for example HTTP 403) instead of silently showing a generic list.
- **Subject name follows navigation** — the dock reads the LMS breadcrumb directly, so switching subjects in the SPA updates the heading; SPA navigation is also picked up by the Navigation API when available.
- **Smart filenames** — `Subject_Topic_Title.ext`; generic "PPT"/"Assignment" titles resolved from cloud slugs, duplicates numbered.
- **Safe by design** — validated HEAD size pre-flight, 6-way fetch, real-byte 150 MB ZIP cap, automatic individual-download fallback, local-only ✓ history / skip option, read-only page session use.
- **100% private** — zero telemetry, zero servers; session tokens never leave your browser. Popup/options fonts are bundled locally.
- **Options** — dock switch, concurrency, dispatch gap, skip-downloaded, clear history/cache, reset, copy diagnostics.

## Files

- `manifest.json` — MV3 v2.0.5, Chrome 109+, four exact host permissions, LMS-host content script gated to classroom routes, options UI.
- `injected.js` (existing MAIN-world bridge) — classroomId + session read, encrypted subjects fetch/decode, current-breadcrumb detection, viewer-cache fallback.
- `content.js` — isolated-world bridge → per-classroom `chrome.storage.local` keys (`pu_items_<cid>`, `pu_meta_<cid>`) plus legacy fields.
- `popup.html/css/js` — stale-while-revalidate list, search, selection, per-topic ZIP, progress, history markers, cancel/retry.
- `dock.js` — Shadow DOM classroom dock (uses shared bundled warm-paper CSS).
- `options.html/js` — settings and local clear/diagnostic controls.
- `background.js` — single persisted job controller, offscreen dispatch, Chrome download-completion tracking, many-file fallback, history/diagnostics, and the throttled ping → reload recovery for already-open classroom tabs after extension install/startup.
- `offscreen.html/js` — shared ZIP pipeline in a hidden document; calls the service worker to save through Chrome.
- `lib/download-core.js` + `lib/zip-build.js` — shared filename/bytes/cap/pool/ZIP logic.
- `lib/storage-schema.js` — settings/history/job state helpers.
- `fonts.css` + `fonts/*.woff2` — self-hosted Poppins and JetBrains Mono (OFL).
- `lib/jszip.min.js` — JSZip 3.10.1 (see repository `THIRD-PARTY-NOTICES.md`).

## Legal

- Terms: `official/terms.html` · Privacy: `official/privacy.html` · Cookies: `official/cookies.html`
- Independent student utility. Not affiliated with Parul University or Edorer. Downloads are for personal, non-commercial study only.

# SuperK — Created by Kabali Gamer

One-click study-file and ZIP downloads for Parul University elearning classrooms, plus its official website.

**Live site:** https://superk-official.web.app · **Feedback:** https://superk-official.web.app/feedback.html
**Current release:** v2.0.6 — see the [Update Log](UPDATE_LOG.md), the [web update log](https://superk-official.web.app/updates.html) or [GitHub releases](https://github.com/kabaliGamer-Dev2/superk/releases).

## What it does

After the LMS update removed direct download links, SuperK gives them back:

- Detects every downloadable file type the portal returns — PDF, PPTX, DOCX, XLSX and MP4 — grouped by topic, in syllabus order
- Resolves generic faculty titles ("PPT", "Assignment") into real unit names with duplicate numbering
- Packs whole subjects into one ZIP with topic folders (150 MB cap with automatic individual-download fallback)
- Classroom dock: compact bottom-right button, bottom-anchored on-screen panel, Close returns to the button; per-topic ZIPs, local ✓ history, cancel/retry and an options page
- Dock recovery: portal-host bridge supports login/list → classroom SPA navigation; after install/update the background worker pings open classroom tabs and reloads a stale tab once so the floating dock never silently disappears
- Clear failures: the dock and popup list each failed filename with `HTTP 403 — access denied`, `File was not fetched properly`, timeout or disk-space reasons; the subject heading follows SPA navigation and fallback files use the real subject name
- Truthful subject and job state: on the classroom subject list the dock shows "Choose a subject" instead of the first subject's file count; the selected subject's name and exact downloadable-file count stay visible beside a separate job banner; restarted workers reconcile Chrome's real download states from a persisted per-file map so finished downloads are not reported as failed
- 100% client-side — zero telemetry, session tokens never leave the browser

## Install (30 seconds)

1. Download [`official/releases/superk-2.0.6.zip`](official/releases/superk-2.0.6.zip) and extract it
2. `chrome://extensions` → Developer mode ON → **Load unpacked** → pick the extracted folder that contains `manifest.json`
3. Open any `elearning.paruluniversity.ac.in/classrooms/…/student` page → click the SuperK icon → **Download all**
4. Already-open classroom tabs from an earlier update repair automatically; use **Ctrl+Shift+R** (hard refresh) on the tab as the fallback if one was missed.

Full guide with troubleshooting: [`official/installation.html`](https://superk-official.web.app/installation.html)

## Repo map

| Path | Purpose |
|---|---|
| `extension/` | MV3 extension (popup, bridge, ZIP pipeline, options page) |
| `official/` | Public static site (deployed to Firebase Hosting) |
| `brand/` | Final logo kit (SVG masters + transparent PNGs) |
| `document/` | Spec + full project report |
| `UPDATE_LOG.md` | Version-by-version features and fixes |
| `firebase.json` / `firestore.rules` | Hosting + database rules for `superk-official` |

## Test locally

```powershell
npm ci
npx playwright install chromium
npm test          # lint + unit + simulations + real-Chromium E2E
npm run test:legacy
npm run bench     # synthetic fetch-pool benchmark
node scripts/build-release.js
```

The live LMS audit that drove the v2.0.1 all-file fixes is in
[`document/update/SUPERK_v2.0.1_LIVE_LMS_AUDIT.md`](document/update/SUPERK_v2.0.1_LIVE_LMS_AUDIT.md).
The v2.0.2 dock/list layout repair is documented in
[`document/update/SUPERK_v2.0.2_UI_FIX.md`](document/update/SUPERK_v2.0.2_UI_FIX.md).
The v2.0.3 button/close/overflow repair is documented in
[`document/update/SUPERK_v2.0.3_BUTTON_AUDIT.md`](document/update/SUPERK_v2.0.3_BUTTON_AUDIT.md).
The v2.0.4 missing-dock recovery and SPA activation fix is documented in
[`document/update/SUPERK_v2.0.4_DOCK_RECOVERY.md`](document/update/SUPERK_v2.0.4_DOCK_RECOVERY.md).
The v2.0.5 failure-reason display and subject-name fix is documented in
[`document/update/SUPERK_v2.0.5_FAILURE_AND_SUBJECT_NAMING.md`](document/update/SUPERK_v2.0.5_FAILURE_AND_SUBJECT_NAMING.md).

## Deploy the site

```powershell
firebase deploy --only hosting            # site
firebase deploy --only hosting,firestore:rules   # site + rules
```

## Legal

Independent student utility by **Kabali Gamer**. Not affiliated with Parul University or Edorer. Downloads are for personal, non-commercial study only — course materials remain their authors' property. Full text: [Terms](https://superk-official.web.app/terms.html) · [Privacy](https://superk-official.web.app/privacy.html) · [Cookies](https://superk-official.web.app/cookies.html).

## License

MIT — see [`LICENSE`](LICENSE). The license covers the source code only.

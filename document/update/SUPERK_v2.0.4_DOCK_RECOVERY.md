# SuperK v2.0.4 — Missing dock recovery after update + SPA activation

**Date:** 20 December 2026

**Build:** 2.0.4 (recovery/activation patch on top of 2.0.3)

**Scope:** the floating dock not appearing at all after updating while a classroom tab was already open, and portal SPA navigation that could never inject the dock. Detection, downloads, ZIP contents, naming and limits are unchanged.

## Reported symptom

> “Buddy, I am not getting any floating layout at all.”

v2.0.3 passed its mock-browser suite, so I inspected the actual installed extension state in the user's Brave profile before writing more layout CSS.

### Evidence from the installed Brave state

| Check | Result |
|---|---|
| Loaded extension | Path `C:\Users\KABALI GAMER\Downloads\Compressed\superk-2.0.3`, enabled, no disable reasons |
| Manifest version | `2.0.3` |
| Installed code vs repo | `dock.js`, `manifest.json`, `content.js`, `popup.js`, `background.js`, `options.js`, `popup.html` all SHA-256 identical |
| Permissions | `storage`, `downloads`, `offscreen`, `activeTab` plus the four expected host patterns |
| Registration | `first_install_time == last_update_time` — a freshly loaded unpacked extension |
| Active browser session | A classroom tab URL had been open; portal root/list/classroom URLs are present |
| `Default\Local Extension Settings\<id>` | LevelDB created with `000003.log` at **0 bytes**; no `pu_settings`, `pu_items`, `pu_bridge`, history or job records |

A loaded v2.0.3 classroom page always executes `content.js` → `injected.js`, which writes scan data, so an empty storage database means the already-open tab had **no content script from v2.0.3 at all**. The extension was healthy; the tab had simply not been injected after the update.

### Root cause 1 — content scripts are injected only on a page load

Chromium injects the manifest's `content_scripts` during page loading. Reloading/installing the unpacked extension does not inject them into an already-open classroom tab. In the local reproduction, reloading the extension changed the same tab's `superk-dock` host count from `1` to `0`; without refreshing the page there was no host element, no floating button and no panel.

This also explained why 2.0.3's tests were green: Playwright always opened a fresh classroom page after launching the extension.

### Root cause 2 — an SPA route into a classroom never matched

`manifest.json` injected the bridge only on `/classrooms/*`. The portal also has `/` and `/classrooms` list routes and uses History API transitions. A tab opened on the portal home/list and navigated into `/classrooms/<id>/student` without a document reload never received the content script, even though its URL looked correct.

## Fix

### A. Background ping/reload recovery for open classroom tabs (`extension/background.js`)

- After `runtime.onInstalled` (install/update) and on service-worker startup, a delayed recovery check runs (60 ms after the install/update event, 1.2 s after ordinary worker startup).
- It uses `chrome.tabs.query({url: "https://elearning.paruluniversity.ac.in/classrooms/*"})` with the existing host permission. **No new permission** is requested.
- For each complete, non-discarded, non-frozen classroom tab it sends `{type: "PU_DOCK_PING"}` (`chrome.tabs.sendMessage`).
- `dock.js` answers with:
  ```js
  { ok: true, dock: !cleanup && !!host, version: chrome.runtime.getManifest().version }
  ```
- A tab is considered healthy only when all three match: `ok === true`, `dock === true`, and `version === expectedVersion`.
- A tab with no receiver, no reply within 1.2 s, no ready dock, or an old-version reply gets **one reload** so the browser injects the new content scripts. A per-tab 30 s quarantine prevents duplicate reloads. Loading, discarded and frozen tabs are skipped because their next page load already injects the current scripts.
- A current tab that answers is not reloaded and its JS page state stays intact.
- The function is exposed only on the service-worker global as `SuperKRecoverOpenDocks(pattern, {force?})` for E2E verification. `force: true` exercises the reload branch without waiting for an old-version tab.
- Guards make the startup timer a no-op in the Node unit-test browser stubs (no `chrome.tabs` / `getManifest`), so stats tests never see post-test timers or errors.

### B. Bridge loads across the LMS host (`extension/manifest.json`, `extension/injected.js`, `dock.js`)

- `content_scripts.matches` is now `https://elearning.paruluniversity.ac.in/*` (the site was already in `host_permissions`).
- `dock.js` still computes `routeOk` only for `/^\/classrooms\/[a-f0-9]{16,}/i` and hides the host elsewhere. Its existing 1.5 s route check and `popstate` listener handle same-document navigation.
- `injected.js`'s `scan()` returns immediately before any scanning when `classroomId()` is null. Non-classroom portal pages make **no subjects API request**, post no viewer-cache fallback and write no storage. On a same-document URL change into a classroom, its existing `checkNow()` / observer scans and the dock's storage listener refreshes the 8-file list.
- The bridge remains idle on `/exam/*` and other non-classroom portal routes; the recovery query targets only `/classrooms/*`.

### C. No new data collection or permissions

No new Chrome permission, storage key, cookie, telemetry, remote endpoint or background fetch was added. Recovery is local extension messaging/reload only. The UI remains the v2.0.3 bottom-right 48 px dock with the bottom-anchored panel and layered paper shadow.

## Verification

### New automated coverage — `tests/e2e/recovery.spec.js` (3 tests)

The mock server gained a `/classrooms` SPA shell with a button that calls `history.pushState` into `/classrooms/<id>/student` and dispatches `popstate`.

1. **Portal home → SPA classroom with no refresh**
   - Opens `/classrooms`; `superk-dock` host exists (content script is loaded) but the FAB count is 0 (hidden outside classroom).
   - Local storage has no `pu_bridge` / `pu_items*` keys and no scan was requested while outside a classroom.
   - Sets `window.__skSpaMarker`; clicks “Open classroom without reloading”.
   - URL becomes `/classrooms/<fixture>/student`; FAB badge shows **8 files**; the marker is still present (same document); expanding shows 5 topic groups.
2. **Healthy current tab**
   - Opens the classroom; waits for FAB count 8; sets `window.__skRecoveryMarker`.
   - Calls `SuperKRecoverOpenDocks("http://127.0.0.1:8765/classrooms/*")`; result has `checked >= 1`, `ready >= 1`, `reloaded: []`.
   - Marker remains present and FAB remains visible.
3. **Stale tab reload**
   - Opens the classroom, sets a marker, then calls recovery with `{force: true}` on the test pattern.
   - Result reports at least one reloaded tab; waits for the same tab's navigation; old marker is gone; same URL; FAB count returns to 8 and the button is visible.

### Full suite

- `npm test`: lint + **42 unit tests** + offscreen/router simulations + **22 Chromium E2E tests** (3 a11y, 7 buttons/layout, 4 extension, 4 layout, **3 recovery**, 1 release ZIP) — all pass.
- `npm run test:legacy`: passes.
- Regression counts from v2.0.3 retained: release ZIP parity test verifies every extension source file matches `official/releases/superk-2.0.4.zip` byte-for-byte.

### Artifact

- `official/releases/superk-2.0.4.zip` — 30 entries, **191,747 bytes**, deterministic build.
- SHA-256: `86b6d7ae16bd9b6268a7c0fe9a80536ad26c78a795c49a2c8e42e7a42cc1675f`
- Earlier v2.0.3, v2.0.2, v2.0.1 and v1.0.5 ZIPs remain published.

### Deployment

- Preview channel `v204-preview` verified all nine public pages at v2.0.4, the announcement, checksum `86b6…675f`, cache tokens `site.css?v=20` / `site.js?v=10`, the new update sections and old release links. The same checks passed on production after promotion; v2.0.3/v2.0.2/v2.0.1/v1.0.5 ZIPs all return HTTP 200.
- The existing GitHub Actions `test` workflow runs on the `main` push and `v2.0.4` tag; the delivery reply records its result.

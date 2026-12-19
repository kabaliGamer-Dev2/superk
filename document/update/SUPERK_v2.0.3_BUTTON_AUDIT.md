# SuperK v2.0.3 — Dock close/position + button audit

**Date:** 20 December 2026

**Build:** 2.0.3 (patch on top of 2.0.2)

**Scope:** classroom-dock close/position behavior, button rules in the dock and popup, and the dock's visual elevation. File detection, ZIP contents, naming and limits are unchanged.

## Reported problems

1. The close button in the dock did not follow its expected rule: closing removed
   the dock for the whole browser session.
2. Opening the dock on some windows pushed the panel above the top of the screen.
   The requested layout is a bottom-anchored floating panel with a clear, useful
   shadow.
3. Other buttons did not follow their labels. A full interaction audit was
   requested, not only the reported close issue.

## 1. Close button — root cause and fix

v2.0.2's `dismiss()` set `state.dismissed = true`, wrote
`chrome.storage.session.set({ pu_dock_dismissed: true })`, and `refreshAll()`
read that flag back on every reload. Reproduced in Chromium:

- after clicking X: host `display: none`;
- `chrome.storage.session.get("pu_dock_dismissed")` returned `true`;
- after `page.reload()`: host still `display: none`; the floating button was gone.

**Fix (`extension/dock.js`):**
- `dismiss()` was replaced by `closePanel()`. It sets `state.expanded = false`,
  rerenders the 48 × 48 px floating button, and focuses it.
- The panel now has one close control: X → `aria-label="Close SuperK download panel"`.
  The redundant header chevron was removed.
- `state.dismissed`, the `chrome.storage.session.get("pu_dock_dismissed")` read
  and the write were removed. The obsolete flag from 2.0.2 is removed on load.
- Escape calls the same `closePanel()` path.
- To disable the dock permanently, Options → “Floating classroom dock” remains
  the documented control.

**Regression test:** `tests/e2e/buttons.spec.js` → “dock Close returns to the
floating button, never hides it for the session, and Escape does the same”.
It clicks X, checks the FAB is visible/focused, checks no session flag was
written, reloads the classroom and expects the dock to return, then checks
Escape returns focus to the FAB.

## 2. Panel off-screen — root cause and fix

`:host` was anchored with `bottom: calc(16px + var(--sk-lift))`, where
`--sk-lift` moves the dock above page elements fixed/stuck at the bottom.
The panel's `max-height` was still `calc(100vh - 32px)` and ignored the lift.
Reproduction at 742 × 618 CSS px with a 72 px fixed bottom page bar:

| Measurement | v2.0.2 | v2.0.3 formula / result |
|---|---:|---|
| `--sk-lift` | 80 px (64 px bar + 8 + 16) | 98 px for an 88 px test bar (bar + 10) |
| panel top | **−24.16 px** | ≥ 8 px (742 × 618 with 88 px bar) |
| panel bottom | 522 px | stays 26 px above the 88 px bar |
| panel max height | 586 px (not lift-aware) | `min(600px, 72dvh, 100dvh − bottom − lift − 16px)` |
| no-bar 742 × 618 | 546 px tall system default | 600 × 445 px; top 157 px; bottom 602 px (16 px edge) |
| short 742 × 500 | — | 72dvh cap (360 px); footer buttons still inside the panel |

**Fix (`extension/dock.js` styles):**
- Added host custom properties `--sk-edge`, `--sk-top-gap`, `--sk-bottom`.
- `.dock` uses `width: min(600px, calc(100vw - 2×edge))` and:
  ```css
  max-height: min(600px, 72vh, calc(100vh - var(--sk-bottom) - var(--sk-lift, 0px) - var(--sk-top-gap)));
  max-height: min(600px, 72dvh, calc(100dvh - var(--sk-bottom) - var(--sk-lift, 0px) - var(--sk-top-gap)));
  ```
- The `dvh` line is the dynamic-viewport value; the `vh` line is the fallback.
- The panel remains bottom-anchored (`bottom = edge + lift`), does not exceed 72%
  of the viewport, and reserves a 16 px top gap.
- `computeLift()` no longer adds an unconditional 8 px when nothing is in the
  way; it only lifts for an actual fixed/sticky bottom obstruction. It samples
  four points including the bottom-right corner, and caps lift at
  `min(160px, 25vh)`.
- The list already had `flex: none` on groups; the tighter panel height is
  absorbed by the flex list, keeping the Download selected footer visible.

**Regression tests:** button suite checks:
- geometry without obstruction: top ≥ 12, bottom within the last 24 px of the
  viewport, height ≤ ceil(72dvh);
- an 88 px fixed footer is added and `resize` fired: lift > 60, top ≥ 8, panel
  bottom above the footer, footer action row inside the panel;
- at 742 × 500: top ≥ 8, bottom inside viewport, footer button inside the panel.

## 3. Button audit — other defects fixed

| Control / behavior | Found | Fix |
|---|---|---|
| Popup row checkbox click | Clicking the checkbox itself toggled twice: browser native flip then row handler flipped it back. Checkbox stayed checked, selected count stayed 8. | `row.onclick` returns for `e.target === cb`; native toggle + `change` handler owns the state. Row-text click still toggles via the row handler manually. Verified 8→7→8 by checkbox and by row click. |
| Popup **Select all** | Selected every subject file even while search filtered to 2 assignments. | `itemMatches()` shared with `render()`; handler adds only matching items. Clear → Select all with filter gives 2; clearing filter keeps those 2; unfiltered Select all reaches 8. |
| Popup per-file Download, Download all | Per-file `.dl` stayed enabled while a job was active; controls did not all mirror busy state. | `updateFoot()` disables `.item .dl` and `.topic-zip` while busy; CSS disabled state added; existing checks still prevent races. |
| Dock per-file, Topic ZIP, Download selected | Remained enabled while a job was active even though handlers returned early (silent no-op). | Added `busy = isJobActive(visibleJob())` in render; per-file/topic disabled; Download selected disabled in `updateSelectionText()`; Select all/Clear/search remain usable. |
| Dock **Retry failed** after partial failure | Only rendered for `error`/`cancelled`. A successful ZIP with 1 failed item is `phase: "done"` and the button disappeared. The 8 s success timer also hid the done job and any retry path. | `hasRetryableFailure(job)` requires matching `pu_job_items.jobId` and `failedCount > 0`; done branch appends Retry failed and skips the auto-hide timer. Tested with a 7/8 done job after 8.3 s. |
| Dock action notices | `state.notice` was assigned on all-skipped/start failures but never declared or rendered; clicking Download all looked dead when skip-downloaded skipped everything. | Initialized `notice: ""`, rendered a `role=status` warm `.notice` card, clear on new start/expand, handled allSkipped and `ok:false` for both ZIP and many downloads. Verified with all 8 URLs in history and skipDownloaded=true. |
| Dock group disclosure | Clicking a dock group re-rendered the whole panel, dropping keyboard focus from the toggle. | Toggle now updates `aria-expanded` and `.rows.hidden` in place; selection rerenders restore focus via `data-focus-id` on Select all/Clear. |
| Dock Topic ZIP accessible name | Initial `aria-label` omitted visible text “Topic ZIP” and failed axe `label-content-name-mismatch`. | Accessible name is now `Topic ZIP: download <topic>` and includes the topic; axe passes. |
| Options clear cache | Still referenced removed `pu_dock_dismissed`. | Removed stale session key from options cache cleanup; dock clears the legacy flag on load. |
| Site cookie statement | Claimed `chrome.storage.session` stored `pu_dock_dismissed`. | Updated `official/cookies.html` to state that no dismissal flag is stored and the legacy flag is cleared. |

## 4. Visual pass — layered paper shadow

- `.dock`: warm paper gradient (`#FFFDF8 → #FBF9F3 → #F7F2E7`), 24 px radius,
  border, and layered shadow:
  `0 30px 64px -24px rgba(42,37,41,.58)`,
  `0 16px 32px -18px rgba(42,37,41,.36)`,
  `0 4px 10px rgba(42,37,41,.10)`,
  `inset 0 1px 0 rgba(255,255,255,.92)`.
- `.fab`: radial ink fill, border, inner top highlight, three-layer shadow,
  `translateY(-2px) scale(1.03)` hover lift and pressed state; crisp count badge.
- Header: tinted gradient band, bottom hairline, `8 files` now a soft pill;
  Download all has a tactile 3 px offset shadow.
- Groups: subtle warm gradient and low soft shadow; topic headers sticky; row
  download buttons tactile shadows.
- Motion: panel `sk-rise` from bottom-right scale/translate; reduced-motion rule
  disables panel animation and FAB/row button transitions.
- Contrast/forced-colors rules retained; axe serious/critical checks pass.

## 5. Verification

- **`npm test`:** lint + **42 unit tests** + offscreen/router simulations + **19
  Chromium E2E tests** pass (3 a11y, 7 button/layout audit, 4 extension, 4 layout,
  1 release ZIP).
- **`npm run test:legacy`:** all pass.
- **Dock preview evidence:** 742 × 618 screenshot shows the 600 × 445 px panel
  at bottom-right with 16 px edge, layered shadow, 8 files pill and reachable
  Download selected footer. At 1280 × 900 the same component stays bottom-right
  with 600 px width and 600 px max height.
- **Release artifact:** `official/releases/superk-2.0.3.zip` — 30 entries,
  190,082 bytes, deterministic build.
  SHA-256: `1fd0c685b1ef3d8ca4d1d84709848f3e2df656f537cb2ea52d40a762c4f37531`.
- **Site:** preview channel `v203-preview` verified every public page, the
  v2.0.3 announcement, checksum and cache tokens, then was promoted to
  production and re-verified. Earlier v2.0.2/v2.0.1/v1.0.5 ZIPs remain served.
- **GitHub CI:** the repository workflow runs `npm test` for pushed commits and
  tags; the commands above are the same pipeline verified locally here.

_Temporary scripts/screenshots remain under ignored `temp/` and are not part of
the release._

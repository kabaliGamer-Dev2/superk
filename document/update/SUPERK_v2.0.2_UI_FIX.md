# SuperK v2.0.2 — Classroom dock + list layout repair

**Date:** 19 December 2026
**Build:** 2.0.2 (patch on top of 2.0.1)
**Scope:** layout and accessibility of the classroom dock and popup list only.
File detection, the ZIP pipeline and download behavior are unchanged.

## Reported symptoms

1. The collapsed classroom dock was a long bar across the bottom of the page
   instead of a small corner button.
2. After opening the dock, the file list looked compressed and mispositioned.
   Topic headers appeared in a 742 × 618 CSS viewport, but the file rows were
   clipped or invisible; Download all still worked.
3. Popup topic headings were missing their title and count, and the disclosure
   arrow was a text glyph.

## Root cause — expanded dock

`extension/dock.js` styled the file list as a scroll container:

```css
.list{display:flex;flex-direction:column;max-height:52vh;overflow:auto}
.group{border:1.5px solid #2A2529;border-radius:14px;overflow:hidden}
```

A flex item defaults to `flex-shrink: 1`. With more groups than fit in 52vh the
browser **shrank every `.group` below its content** instead of letting `.list`
scroll. `overflow:hidden` then clipped the file rows. Measured in Chromium at a
742 × 618 viewport with the mock subject:

| Group | Header + rows (content) | Before (rendered) | After |
|---|---:|---:|---:|
| 1. Lesson Plan | 88 px | **45 px** | 88 px |
| 5. Lecture Notes | 135 px | **66 px** | 135 px |
| 6. Assignments | 135 px | **66 px** | 135 px |
| 8. PPTs | 135 px | **66 px** | 135 px |
| 9. Videos | 88 px | **44 px** | 88 px |

Before: `list.clientHeight = 321`, `list.scrollHeight = 321` (nothing to scroll).
After: `list.clientHeight = 321`, `list.scrollHeight = 617`.

**Fix:** `.list > .group{flex:none}`. Added `min-height:120px` and sticky group
headers, a visible thin scrollbar, and kept `.ghead` fixed-height not shrinking.
The panel is a flex column with the body and list allowed to shrink/scroll
correctly (`min-height:0` on `.pad`).

## Root cause — collapsed dock

`:host` used `left:16px; right:16px; margin-inline:auto; max-width:720px`, and
`.bar` included logo + subject + count + Download all + collapse. At 742 px it
was a 710 × 56 px strip.

**Fix:** `:host` anchors only to the bottom-right corner. Collapsed state is now
a 48 × 48 px round `button.fab` (K mark, file-count badge, title/tooltip,
`aria-describedby` count) at right 16 px + existing lift. Expanded panel is
`min(600px, calc(100vw - 24px))` wide, max `min(640px, calc(100vh - 32px))`,
opens above the button. At 390 px it is `calc(100vw - 20px)` and cannot
overflow horizontally. Desktop 742 px: right edge 726, left 126.

## Root cause — popup headings and arrows

`extension/popup.js` created `tt` (the `.t` span containing topic name + file
count) but only appended the chevron and Topic ZIP button to `.ghead`. The
heading text was never in the DOM.

**Fix:** `.ghead` now holds `[dot][gtoggle: chevron + .t][Topic ZIP]`.
- Topic + `N file(s)` is visible again.
- `.gtoggle` is a real `<button aria-expanded="true">`; the text `▾` is replaced
  by an inline SVG `<path d="M4 6l4 4 4-4">`.
- The chevron rotates at `aria-expanded="false"`.
- `.items[hidden]` is now enforced with `[hidden]{display:none!important}`; the
  old code set `box.hidden` but `.items{display:flex}` overrode the UA rule.
- Dock groups use the same SVG chevron and a `<button class="gtoggle">` with
  `aria-expanded`; `state.collapsed` is reset when the subject changes.
- Dock toolbar verbs are clearer: `Select all` and an icon-only `Clear` with
  `aria-label`; download / collapse / close use inline SVG icons.

## Typography

- Popup group titles use the body stack, not the Poppins display face.
- The popup's 10–9.5 px uppercase micro-labels (`SuperK · Study desk`,
  `files`, `Created by …`) are now 11–11.5 px sentence-case text with no
  letter-spacing/transform. This matches the saved UI preference against tiny
  uppercase micro-labels.
- Dock already used the system UI stack; its list uses normal-weight text and
  consistent 13.5 px group titles.

## Verification added

`tests/e2e/layout.spec.js` (runs real unpacked extension + real mock classroom):

1. **Compact corner button:** 44 ≤ width/height ≤ 52, right gap 8–40 px,
   bottom gap 8–50 px; old `.dock` bar absent.
2. **No crushed groups:** for every group, `rendered height ≈ ghead + rows`;
   `rows.scrollHeight ≤ rows.clientHeight`; list `scrollHeight > clientHeight`;
   scrolling reaches `Intro.mp4`; group toggle sets `aria-expanded=false`,
   hides `.rows`, and reduces height (then reopens).
3. **Popup header:** five SVG chevrons, first heading contains `1. Lesson Plan`
   and `1 file`, click toggles `aria-expanded` and hides/shows `.items`.
4. **Narrow 390 px:** dock stays inside viewport, `scrollWidth ≤ clientWidth + 1`.

Screenshots for before/after visual review were captured at 742 × 618 (dock)
and 392 × 600 (popup) from the real unpacked extension. Temporary reproduction
scripts and screenshots stay in ignored `temp/` and are not part of the release.

## Release result

- `npm test`: lint, 42 unit tests, 2 simulations and 12 E2E tests pass.
- Manifest/package/build release target bumped to **2.0.2**.
- New artifact: `official/releases/superk-2.0.2.zip` — 30 entries, 188,835 bytes.
- SHA-256: `01d5ac20fcbfddb413436e6a33c3e3a22a0cd3cef8848459a3c6c9bffc8beb69`
- Firebase preview channel `v202-preview` was checked for every public page,
  the new ZIP checksum and preserved v2.0.1 ZIP, then promoted to production.
- v2.0.1 live audit results remain valid: 475/475 downloadable files, 0 missing.

_This note describes the defect and the repair; it is not a performance claim._

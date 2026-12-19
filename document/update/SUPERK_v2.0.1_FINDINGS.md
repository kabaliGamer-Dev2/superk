# SuperK v2.0.1 — baseline findings to re-check before implementation

Read on 19 December 2026 after the v1.0.5 + public update-log deploy.

## Current repo facts (verified)
- `main` is at commit `e5cdf36` (pushed); tag `v1.0.5` points at `ee3028c`.
- `extension/manifest.json` version is `1.0.5`; live site v1.0.5.
- Tracked working tree is clean; untracked docs remain (do not stage them for the release).
- Current permissions: `storage`, `downloads`, `offscreen`, `scripting`, `activeTab`.
  - `scripting` is unused (P-01).
  - **`offscreen` is required by the v1.0.5 ZIP worker and must NOT be removed.** The spec's Appendix A sketch is older and omits it.
- Current host permissions still include the broad `https://*.digitaloceanspaces.com/*` (P-02, needs D-02 live capture).
- Current manifest uses `gemini-*.png` icons; `superk-*.png` files exist in `extension/icons/`.
- Current `official/releases/` contains only `superk-1.0.5.zip`. `official/releases/superk-1.0.0.zip` exists in old history (`a3b89f8`) and is no longer live (404 after v1.0.5 deploy).
- `document/update/` contains the update plan file only (now also this findings file, the checklist and progress log).
- No `package.json`, `tests/unit/`, `playwright.config.js`, `eslint.config.js` yet; legacy tests are top-level `tests/*.js`.

## Plan-vs-reality mismatches to resolve in the plan
1. The spec names v1.0.0 / `a3b89f8` as baseline and says there are no tags/releases. Now v1.0.5 is tagged/released and is the actual code baseline; v1.0.0 only survives in git history.
2. The spec's website inventory predates `official/updates.html`, its nav/footer links, sitemap entry, and the `site.css?v=16` / `site.js?v=6` tokens. The v2.0.1 site pass must update all of them.
3. Appendix A manifest sketch lacks `offscreen` (needed in current code), and its `superk-*.png` icons are not yet used by the manifest. Treat the sketch as illustrative, validate against live code.
4. The spec says keep `superk-1.0.0.zip` for rollback. Current live rollback is v1.0.5; if the original 1.0.0 archive is wanted, restore from commit `a3b89f8` rather than assuming it is present.
5. The v1.0.5 bug fixes must remain intact (offscreen ZIP worker, stale classroom cache, 150 MB byte cap, feedback validation, Ctrl+K/⌘K, Desk refresh race).

## Owner decisions (approved 19 Dec 2026)
All D-01…D-10 were approved at the recommended defaults. **D-02** still needs the factual live capture of the exact CDN bucket host from a logged-in classroom before P-02 can be completed; **D-10** is approved: keep the existing MAIN-world bridge unchanged and add no new page-world bridge.

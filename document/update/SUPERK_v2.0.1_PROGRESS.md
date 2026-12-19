# SuperK v2.0.1 — progress log

## 2026-12-19 — planning session
- Read `document/update/SUPERK_v2.0.1_UPDATE_PLAN.md` completely (1,153 lines, 112,104 bytes; headings mapped and all sections read).
- Reconciled baseline against current `main`: v1.0.5 at `e5cdf36`; v1.0.5 tag and release live.
- Wrote `document/update/SUPERK_v2.0.1_EXECUTION_CHECKLIST.md` (ordered 5-phase plan, decisions/gates, all Must items, acceptance rules).
- Wrote `document/update/SUPERK_v2.0.1_FINDINGS.md` (stale plan facts and conflicts to remember).
- Saved the full plan in managed project memory (Document `4400346a-4725-4932-be59-3e3aa3ffcb89`, committed) and added one compact critical rule to runtime memory.
- **Implementation has not started.** No extension/site code was changed in this session.
- Next gate: owner confirmation of D-01…D-10 recommended defaults; capture real CDN bucket host(s) with an authorised live session; then Phase 1.

## 2026-12-19 — implementation begins
- Owner approved **all recommended defaults D-01…D-10** and emphasised that testing is the top priority.
- Implementation starting; D-02 live host capture remains the one factual blocker for P-02.

## 2026-12-19 — release candidate — implemented, live-audited
- Implemented full v2.0.1: shared ZIP pipeline, offscreen job controller, persisted job/resume semantics, per-classroom cache, popup/dock/options/history, cancel/retry, download completion tracking.
- Built test stack: Node unit tests, offscreen/router sims, Playwright real-extension E2E, a11y (axe), release ZIP load test, deterministic release build, CI workflow.
- Live audit exposed + fixed: encrypted AES-GCM+gzip subjects API, span breadcrumb, URL-based mixed-type detection (PDF/PPTX/DOCX/XLSX/MP4), missing new CDN host, extension-preserving ZIP/single names + per-type signatures, viewer-cache image leak.
- Live validation: 4 classrooms / 23 subjects / 484 entries / 475 downloadable entries (471 unique URLs) with 0 missing URLs. A live 27-file 4A20_AI ZIP (80.5 MB) had 27 matching entries; Chrome state complete.
- Validated HEAD on all 471 unique live URLs; enabled HEAD preflight. Synthetic benchmark met 25-file fetch target (86.8% lower; ZIP 1.9% <15% gate → no Phase B).
- Deferred optional Should items: demo preview, split ZIP, study pack index, badge/global shortcut, tokenized search. No claim they shipped.
- Release version: manifest 2.0.1; deterministic ZIP SHA-256 f013f62d854709269c47a9a5bc8f1dcfa98f1db09d6cf6aaf5d873b3572baeeb. Final site checksum sync and deployment verification follow.

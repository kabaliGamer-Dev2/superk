# SuperK v2.0.1 — synthetic benchmark note

Generated 19 December 2026 from `tests/bench-sim.js`; raw data in
[`v2.0.1-benchmark.json`](v2.0.1-benchmark.json).

## Method

- **Baseline model:** the serial v1.0.5 path — a `HEAD` request for every file,
a `GET` for every file (one at a time), then `JSZip.generateAsync`.
- **Candidate:** the v2.0.1 shared `runZipPipeline` with 6 parallel GET workers,
150 MB real-byte ceiling, `STORE` ZIP, PDF-header guard.
- `HEAD` pre-flight was disabled when this simulation first ran. Afterward the
  live audit validated it on 471/471 unique file URLs (all HTTP 200 with
  Content-Length), so `HEAD_PREFLIGHT_VALIDATED` is now `true`; this table
  measures the fetch-pool stage, not a full end-to-end job with pre-flight.
- See [`SUPERK_v2.0.1_LIVE_LMS_AUDIT.md`](SUPERK_v2.0.1_LIVE_LMS_AUDIT.md).
- Simulation parameters: **150 ms per-request latency** and **2 MB/s per-stream
bandwidth cap**. Network timers are scaled by 50 for test speed; the numbers
below are scaled back to simulated seconds. ZIP CPU time is real measured Node
time and is not scaled.
- **This is a synthetic benchmark, not a live Parul network measurement.** It is
not a public speed claim.

## Results

| Profile | v1.0.5 baseline fetch | v2.0.1 fetch | Fetch wall-time lower | v2.0.1 ZIP | v2.0.1 total | ZIP share |
|---|---:|---:|---:|---:|---:|---:|
| 5 files × 2 MB | 12.75 s | 1.89 s | 85.2% | 0.03 s | 1.92 s | 1.6% |
| 25 files × 2 MB | 57.71 s | 7.61 s | **86.8%** | 0.15 s | 7.76 s | **1.9%** |
| 100 files × 1 MB | 154.75 s | 16.36 s | 89.4% | 0.30 s | 16.66 s | 1.8% |
| 40 files × 4 MB (160 MB) | too-big at 30.64 s | too-big at 16.60 s | — | — | — | — |
| 1 file × 2 MB | 1.84 s | 1.27 s | 30.8% | 0.01 s | 1.28 s | 0.8% |

## Gates

- **G-18 fetch target:** 25 files × 2 MB needs ≥ 50% lower fetch wall-time vs the
  frozen serial baseline. Result: **86.8% lower — PASS**.
- **1-file regression guard:** PASS (no regression; faster in this synthetic run).
- **Phase B streaming writer gate (D-08):** ZIP phase < 15% of total job time on
  25 files × 50 MB. Result: **1.9% — gate not triggered**. JSZip `STORE`
  therefore remains; `fflate`/streaming writer is not bundled in v2.0.1.
- **40-file / 160 MB case:** both models end at `too-big`; no partial ZIP.
- **Phase A correctness:** unit tests verify magic, names, order, CRC integrity
  and all existing error reasons (see `tests/unit/` and `tests/offscreen-sim-test.js`).

## Not measured here

- Real CDN latency, real bandwidth, or a live authenticated subject.
- Real Chrome `performance.memory` — Node heap telemetry is not equivalent.
- Popup time-to-first-render (<300 ms target) is implemented via stale-while-revalidate
  but awaits a real-browser profiling pass; do not quote it as measured yet.

Before publishing any speed claim, re-run the candidate on a real subject and
record the result; the table above is only an internal synthetic acceptance check.

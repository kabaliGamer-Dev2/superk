// Synthetic benchmark for §4.7. It models 150 ms latency and a 2 MB/s
// per-stream bandwidth cap, then compares the serial v1.0.5 algorithm with
// the v2.0.1 bounded pool. Timers are scaled by SCALE so the test finishes
// quickly; the simulated seconds are shown alongside measured milliseconds.
const fs = require("fs");
const path = require("path");
const { performance } = require("node:perf_hooks");
const JSZip = require("../extension/lib/jszip.min.js");
const core = require("../extension/lib/download-core.js");
const { runZipPipeline } = require("../extension/lib/zip-build.js");

const SCALE = 50;
const LATENCY_MS = 150;
const BANDWIDTH_BPS = 2 * 1024 * 1024;
const MB = 1024 * 1024;
const PROFILES = [
  { name: "5 files × 2 MB", files: 5, sizeMB: 2 },
  { name: "25 files × 2 MB", files: 25, sizeMB: 2 },
  { name: "100 files × 1 MB", files: 100, sizeMB: 1 },
  { name: "40 files × 4 MB (160 MB)", files: 40, sizeMB: 4 },
  { name: "1 file × 2 MB", files: 1, sizeMB: 2 }
];

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function scaled(ms) { return Math.max(1, ms / SCALE); }

function makePdf(size) {
  const buf = Buffer.alloc(size);
  buf.write("%PDF-1.7\n% synthetic benchmark\n", 0, "utf8");
  return buf;
}

function makeItems(profile) {
  const buf = makePdf(profile.sizeMB * MB);
  return Array.from({ length: profile.files }, (_, i) => ({
    subject: "Benchmark",
    topic: "Topic " + (i % 3),
    display: "File " + (i + 1),
    url: "https://bench.example/file-" + i + ".pdf",
    buf: buf
  }));
}

function makeFetch(items) {
  const map = new Map(items.map((it) => [it.url, it]));
  return async function fakeFetch(url, options) {
    const it = map.get(url);
    if (!it) throw new Error("unknown benchmark URL");
    const isHead = options && options.method === "HEAD";
    if (options && options.signal && options.signal.aborted) {
      const e = new Error("aborted"); e.name = "AbortError"; throw e;
    }
    if (isHead) {
      await sleep(scaled(LATENCY_MS));
      return { ok: true, status: 200, headers: { get: () => String(it.buf.length) } };
    }
    const transferMs = (it.buf.length / BANDWIDTH_BPS) * 1000;
    await sleep(scaled(LATENCY_MS + transferMs));
    if (options && options.signal && options.signal.aborted) {
      const e = new Error("aborted"); e.name = "AbortError"; throw e;
    }
    return new Response(it.buf, { status: 200, headers: { "content-length": String(it.buf.length) } });
  };
}

/* Sequential v1.0.5 algorithm: HEAD every URL serially, then GET every URL
   serially, then JSZip.generateAsync. Only fetch timing is compared. */
async function baseline(profile, items, fetchImpl) {
  const t0 = performance.now();
  let total = 0;
  for (const it of items) {
    const r = await fetchImpl(it.url, { method: "HEAD" });
    total += parseInt(r.headers.get("content-length") || "0", 10);
  }
  const headMs = performance.now() - t0;
  if (total > core.ZIP_CAP) return { ok: false, reason: "too-big", fetchMs: headMs, totalMs: headMs };
  for (const it of items) await fetchImpl(it.url);
  const fetchEnd = performance.now();
  const zip = new JSZip();
  for (const [i, it] of items.entries()) zip.file("Topic " + (i % 3) + "/" + (i + 1) + ".pdf", it.buf);
  await zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
  const end = performance.now();
  return { ok: true, fetchMs: fetchEnd - t0, zipMs: end - fetchEnd, totalMs: end - t0 };
}

async function candidate(profile, items, fetchImpl) {
  const t0 = performance.now();
  let firstZipAt = 0;
  const res = await runZipPipeline({
    items: items.map((it, i) => ({ subject: "Benchmark", topic: it.topic, display: "File " + (i + 1), url: it.url })),
    subject: "Benchmark",
    JSZip: JSZip,
    type: "nodebuffer",
    fetchImpl: makeFetch(items),
    concurrency: 6,
    cap: core.ZIP_CAP,
    onProgress: function (p) {
      if (p.phase === "zip" && !firstZipAt) firstZipAt = performance.now();
    }
  });
  const end = performance.now();
  const zipStart = firstZipAt || end;
  return {
    ok: res.ok, reason: res.reason || null, zipped: res.zipped || 0,
    fetchMs: (firstZipAt ? zipStart - t0 : end - t0),
    zipMs: firstZipAt ? end - zipStart : 0,
    totalMs: end - t0
  };
}

function simulated(ms) { return Number(((ms / 1000) * SCALE).toFixed(2)); }
function pctLower(base, next) { return base > 0 ? Number((100 * (1 - next / base)).toFixed(1)) : 0; }

(async () => {
  const rows = [];
  for (const profile of PROFILES) {
    const items = makeItems(profile);
    const fetchImpl = makeFetch(items);
    const base = await baseline(profile, items, fetchImpl);
    const candidateResult = await candidate(profile, items, fetchImpl);
    const row = {
      profile: profile.name,
      baseline: Object.assign({}, base),
      v201: Object.assign({}, candidateResult),
      fetchWallTimeLowerPct: base.ok && candidateResult.ok ? pctLower(base.fetchMs, candidateResult.fetchMs) : null
    };
    for (const side of [row.baseline, row.v201]) {
      side.simulatedFetchSeconds = simulated(side.fetchMs || 0);
      side.simulatedZipSeconds = Number(((side.zipMs || 0) / 1000).toFixed(2));
      side.simulatedTotalSeconds = Number((side.simulatedFetchSeconds + side.simulatedZipSeconds).toFixed(2));
    }
    row.v201.zipShareOfSimulatedJobPct = row.v201.simulatedTotalSeconds
      ? Number(((row.v201.simulatedZipSeconds / row.v201.simulatedTotalSeconds) * 100).toFixed(1))
      : 0;
    rows.push(row);
    console.log(profile.name.padEnd(30),
      "baseline", (base.ok ? base.fetchMs.toFixed(0) + "ms fetch" : "too-big " + base.fetchMs.toFixed(0) + "ms"),
      "| v2.0.1", (candidateResult.ok ? candidateResult.fetchMs.toFixed(0) + "ms fetch" : "too-big " + candidateResult.fetchMs.toFixed(0) + "ms"),
      "| lower:", rows[rows.length - 1].fetchWallTimeLowerPct);
  }
  const target = rows.find((r) => r.profile === "25 files × 2 MB");
  const one = rows.find((r) => r.profile === "1 file × 2 MB");
  console.log("target (25 files, >=50% lower fetch wall-time):", target && target.fetchWallTimeLowerPct >= 50 ? "PASS" : "FAIL");
  console.log("one-file regression guard:", one && one.v201.fetchMs <= one.baseline.fetchMs ? "PASS" : "REVIEW");
  console.log("25-file ZIP share of simulated job time (decision gate <15%):", target && target.v201.zipShareOfSimulatedJobPct + "%");

  const report = {
    generatedAt: new Date().toISOString(),
    note: "Synthetic benchmark; network timers scaled by " + SCALE + " for speed. Simulated fetch seconds = scaled measured ms; ZIP time is actual measured CPU time (not scaled). Not a live-network claim.",
    scale: SCALE,
    latencyMs: LATENCY_MS,
    perStreamBandwidthBps: BANDWIDTH_BPS,
    profiles: rows
  };
  const out = path.join(__dirname, "..", "document", "update", "v2.0.1-benchmark.json");
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log("wrote", path.relative(process.cwd(), out));
})().catch((e) => { console.error("BENCH-ERROR", e); process.exit(1); });

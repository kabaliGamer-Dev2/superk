/* background.js — MV3 service worker: one job controller for ZIP and
   individual downloads, persisted state, completion tracking and cancellation.
   ZIP fetching/building happens in the offscreen document (or a legacy
   in-worker fallback using the same shared pipeline). */
importScripts("lib/jszip.min.js", "lib/download-core.js", "lib/zip-build.js", "lib/storage-schema.js");

const core = globalThis.SuperKCore;
const zipLib = globalThis.SuperKZip;
const schema = globalThis.SuperKSchema;

const OFFSCREEN_TIMEOUT = 10 * 60 * 1000;
const OFFSCREEN_DELIVERY_RETRIES = 8;
const OFFSCREEN_DELIVERY_DELAY = 500;
const DOWNLOAD_TIMEOUT = 10 * 60 * 1000;
const MANY_MAX_ITEMS = 500;

let activeJob = null;
let jobSeq = 0;

/* A browser update/reload leaves already-open classroom tabs without the
   newly injected content scripts (Chrome only injects on a page load).
   Ping open classroom tabs after install/startup; a tab that does not answer
   as the current dock gets one throttled reload so the floating button comes
   back without asking the student to refresh the LMS manually. */
const DOCK_PING_TYPE = "PU_DOCK_PING";
const CLASSROOM_TAB_PATTERN = "https://elearning.paruluniversity.ac.in/classrooms/*";
const DOCK_RELOAD_QUARANTINE_MS = 30000;
const dockReloadAttempts = new Map();
let dockRecoveryTimer = 0;

function pingOpenDock(tabId, expectedVersion) {
  return new Promise(function (resolve) {
    let settled = false;
    let timer = 0;
    function done(ok, reason) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({ ok: !!ok, reason: reason || "" });
    }
    timer = setTimeout(function () { done(false, "timeout"); }, 1200);
    try {
      chrome.tabs.sendMessage(tabId, { type: DOCK_PING_TYPE }, function (response) {
        if (chrome.runtime.lastError) { done(false, "no-receiver"); return; }
        if (!response || response.ok !== true || response.dock !== true) { done(false, "not-ready"); return; }
        if (response.version !== expectedVersion) { done(false, "old-version"); return; }
        done(true, "ready");
      });
    } catch (e) { done(false, "send-failed"); }
  });
}

function reloadOpenClassroomTab(tabId) {
  return new Promise(function (resolve) {
    let settled = false;
    const timer = setTimeout(function () { if (!settled) { settled = true; resolve(false); } }, 3000);
    try {
      chrome.tabs.reload(tabId, {}, function () {
        const err = chrome.runtime.lastError;
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(!err);
      });
    } catch (e) {
      if (!settled) { settled = true; clearTimeout(timer); resolve(false); }
    }
  });
}

async function recoverOpenClassroomDocks(pattern, options) {
  const opts = options || {};
  const force = !!opts.force;
  const summary = { checked: 0, ready: 0, reloaded: [], skipped: [] };
  if (!chrome.tabs || typeof chrome.tabs.query !== "function" ||
      !chrome.runtime || typeof chrome.runtime.getManifest !== "function") return summary;
  const expectedVersion = chrome.runtime.getManifest().version;
  let tabs = [];
  try {
    tabs = await new Promise(function (resolve) {
      chrome.tabs.query({ url: pattern }, function (list) {
        void chrome.runtime.lastError;
        resolve(Array.isArray(list) ? list : []);
      });
    });
  } catch (e) { return summary; }
  for (const tab of tabs) {
    if (!tab || typeof tab.id !== "number" || tab.id < 0) continue;
    summary.checked++;
    if (tab.discarded || tab.frozen || tab.status !== "complete") { summary.skipped.push(tab.id); continue; }
    if (!force) {
      const ping = await pingOpenDock(tab.id, expectedVersion);
      if (ping.ok) { summary.ready++; continue; }
    }
    const now = Date.now();
    const last = dockReloadAttempts.get(tab.id) || 0;
    if (!force && now - last < DOCK_RELOAD_QUARANTINE_MS) { summary.skipped.push(tab.id); continue; }
    dockReloadAttempts.set(tab.id, now);
    const reloaded = await reloadOpenClassroomTab(tab.id);
    if (reloaded) summary.reloaded.push(tab.id); else summary.skipped.push(tab.id);
  }
  return summary;
}

function scheduleDockRecovery(delayMs) {
  try {
    if (!chrome.tabs || typeof chrome.tabs.query !== "function" ||
        !chrome.runtime || typeof chrome.runtime.getManifest !== "function") return;
    if (dockRecoveryTimer) clearTimeout(dockRecoveryTimer);
    dockRecoveryTimer = setTimeout(function () {
      dockRecoveryTimer = 0;
      void recoverOpenClassroomDocks(CLASSROOM_TAB_PATTERN, {});
    }, Math.max(0, delayMs == null ? 1200 : delayMs));
  } catch (e) { /* optional */ }
}

if (chrome.runtime && chrome.runtime.onInstalled && typeof chrome.runtime.onInstalled.addListener === "function") {
  chrome.runtime.onInstalled.addListener(function (details) {
    if (details && (details.reason === "install" || details.reason === "update")) {
      scheduleDockRecovery(60);
    }
  });
}
globalThis.SuperKRecoverOpenDocks = recoverOpenClassroomDocks;

/* Uninstall feedback: if a student removes SuperK, ask why on the site form. */
try {
  if (chrome.runtime && chrome.runtime.setUninstallURL) {
    chrome.runtime.setUninstallURL("https://superk-official.web.app/feedback.html?from=uninstall");
  }
} catch (e) { /* older Chromium — non-fatal */ }

/* Let the dock content script remove v2.0.2's legacy session dismissal flag. */
try {
  if (chrome.storage && chrome.storage.session && typeof chrome.storage.session.setAccessLevel === "function") {
    Promise.resolve(chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" })).catch(function () {});
  }
} catch (e) { /* optional */ }

/* ---------- storage helpers ---------- */

function isQuotaError(e) {
  return /quota/i.test(String((e && e.message) || e || ""));
}

/* Retry a quota failure once after trimming oldest history and superseded job
   items. Never clear an active job or user settings. */
async function storeLocal(payload) {
  try {
    await chrome.storage.local.set(payload);
    return true;
  } catch (e) {
    if (!isQuotaError(e)) return false;
    try {
      const old = await chrome.storage.local.get(["pu_history", "pu_job_items"]);
      const history = old && old.pu_history;
      if (history && typeof history === "object") {
        const keys = Object.keys(history);
        if (keys.length) {
          const kept = core.pruneHistory(history, Math.max(1, Math.floor(keys.length / 2)));
          await chrome.storage.local.set({ pu_history: kept });
        }
      }
      const oldItems = old && old.pu_job_items;
      const oldJobId = oldItems && oldItems.jobId;
      if (oldItems && (!activeJob || oldJobId !== activeJob.job.id) && !Object.prototype.hasOwnProperty.call(payload, "pu_job_items")) {
        await chrome.storage.local.remove("pu_job_items");
      }
      await chrome.storage.local.set(payload);
      return true;
    } catch (e2) {
      return false;
    }
  }
}

async function appendHistory(items) {
  if (!items || !items.length) return;
  try {
    const got = await chrome.storage.local.get("pu_history");
    let history = (got && got.pu_history && typeof got.pu_history === "object") ? got.pu_history : Object.create(null);
    for (const it of items) history = schema.addHistoryEntry(history, it, Date.now());
    await storeLocal({ pu_history: history });
  } catch (e) { /* never fail a download because history could not be updated */ }
}

/* ---------- job records and throttled writes ---------- */

function makeJob(kind, source, subject, total) {
  const now = Date.now();
  return {
    id: (kind === "zip" ? "zip-" : "many-") + now + "-" + (++jobSeq),
    kind: kind,
    source: source || "popup",
    subject: subject || "",
    phase: kind === "many" ? "save" : "preflight",
    done: 0,
    total: total,
    ok: 0,
    fail: 0,
    accepted: 0,
    downloading: 0,
    completed: 0,
    interrupted: 0,
    rejected: 0,
    bytesDone: 0,
    bytesTotal: 0,
    zipPercent: 0,
    startedAt: now,
    updatedAt: now,
    reason: null,
    error: null,
    zipName: null,
    downloadId: null,
    skipped: 0
  };
}

function writeJobNow(state) {
  if (!state) return Promise.resolve(false);
  state.job.updatedAt = Date.now();
  const snapshot = JSON.parse(JSON.stringify(state.job));
  return storeLocal({ pu_job: snapshot }).then(function (ok) {
    state.lastWriteAt = Date.now();
    return ok;
  }).catch(function () { return false; });
}

function queueJobWrite(state, force) {
  if (!state || activeJob !== state) return;
  const now = Date.now();
  function flush() {
    if (activeJob !== state) return;
    state.writeTimer = null;
    const snapshot = JSON.parse(JSON.stringify(Object.assign({}, state.job, { updatedAt: Date.now() })));
    storeLocal({ pu_job: snapshot }).then(function () { state.lastWriteAt = Date.now(); }).catch(function () {});
  }
  if (force) {
    if (state.writeTimer) clearTimeout(state.writeTimer);
    state.writeTimer = null;
    flush();
    return;
  }
  if (now - state.lastWriteAt >= core.PROGRESS_WRITE_INTERVAL_MS) {
    if (state.writeTimer) clearTimeout(state.writeTimer);
    state.writeTimer = null;
    flush();
    return;
  }
  if (!state.writeTimer) {
    state.writeTimer = setTimeout(function () { state.writeTimer = null; flush(); }, core.PROGRESS_WRITE_INTERVAL_MS - (now - state.lastWriteAt));
  }
}

function makeJobState(job) {
  const state = {
    job: job,
    kind: job.kind,
    lastWriteAt: 0,
    writeTimer: null,
    controller: new AbortController(),
    resolveZip: null,
    cancelRequested: false,
    cancelResolve: null,
    cancelPromise: null
  };
  state.cancelPromise = new Promise(function (resolve) { state.cancelResolve = resolve; });
  return state;
}

function broadcast(message) {
  try {
    Promise.resolve(chrome.runtime.sendMessage(message)).catch(function () {});
  } catch (e) { /* no listener (popup closed) */ }
}

function broadcastZipProgress(state) {
  const j = state.job;
  broadcast({
    type: "PU_ZIP_PROGRESS", jobId: j.id, phase: j.phase,
    done: j.done, total: j.total, ok: j.ok, fail: j.fail,
    bytesDone: j.bytesDone, bytesTotal: j.bytesTotal, zipPercent: j.zipPercent
  });
}

function broadcastManyProgress(state) {
  const j = state.job;
  broadcast({
    type: "PU_PROGRESS", jobId: j.id, phase: j.phase,
    done: j.done, total: j.total, ok: j.ok, fail: j.fail,
    accepted: j.accepted, downloading: j.downloading, completed: j.completed, interrupted: j.interrupted
  });
}

function applyZipProgress(state, p) {
  const j = state.job;
  if (!p || typeof p !== "object") return;
  if (p.phase) j.phase = p.phase;
  if (typeof p.done === "number") j.done = p.done;
  if (typeof p.total === "number") j.total = p.total;
  if (typeof p.ok === "number") j.ok = p.ok;
  if (typeof p.fail === "number") j.fail = p.fail;
  if (typeof p.bytesDone === "number") j.bytesDone = p.bytesDone;
  if (typeof p.bytesTotal === "number") j.bytesTotal = p.bytesTotal;
  if (typeof p.zipPercent === "number") j.zipPercent = p.zipPercent;
  if (p.zipName) j.zipName = p.zipName;
  j.updatedAt = Date.now();
  queueJobWrite(state, false);
  broadcastZipProgress(state);
}

/* ---------- download completion tracking (G-03) ---------- */

function waitForDownloadCompletion(downloadId, timeoutMs) {
  return new Promise(function (resolve) {
    let settled = false;
    let timer = null;
    function finish(result) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        if (chrome.downloads.onChanged && typeof chrome.downloads.onChanged.removeListener === "function") {
          chrome.downloads.onChanged.removeListener(onChanged);
        }
      } catch (e) { /* ignore */ }
      resolve(result);
    }
    function check(item) {
      if (!item) return;
      if (item.state === "complete") finish({ state: "complete" });
      else if (item.state === "interrupted") finish({ state: "interrupted", error: item.error || "interrupted" });
    }
    function onChanged(delta) {
      if (!delta || delta.id !== downloadId) return;
      if (delta.state && delta.state.current === "complete") finish({ state: "complete" });
      else if (delta.state && delta.state.current === "interrupted") finish({ state: "interrupted", error: (delta.error && delta.error.current) || "interrupted" });
    }
    try {
      if (chrome.downloads.onChanged) chrome.downloads.onChanged.addListener(onChanged);
    } catch (e) { /* ignored */ }
    timer = setTimeout(function () { finish({ state: "timeout" }); }, timeoutMs || DOWNLOAD_TIMEOUT);
    if (timer && typeof timer.unref === "function") timer.unref();
    try {
      const maybe = chrome.downloads.search({ id: downloadId }, function (items) {
        check(items && items[0]);
      });
      if (maybe && typeof maybe.then === "function") {
        maybe.then(function (items) { check(items && items[0]); }).catch(function () {});
      }
    } catch (e) {
      /* onChanged may still deliver completion in real Chrome */
    }
  });
}

async function handleZipSave(msg) {
  const state = activeJob;
  if (!state || state.kind !== "zip" || !state.job || (msg.jobId && msg.jobId !== state.job.id)) {
    return { ok: false, error: "no matching active ZIP job" };
  }
  try {
    const id = await chrome.downloads.download({
      url: msg.url,
      filename: msg.filename || "Parul/SuperK.zip",
      saveAs: false,
      conflictAction: "uniquify"
    });
    state.job.downloadId = id;
    state.job.zipName = msg.filename || state.job.zipName;
    state.job.phase = "save";
    queueJobWrite(state, true);
    return { ok: true, id: id };
  } catch (e) {
    return { ok: false, error: core.cleanError(e) };
  }
}

/* ---------- offscreen plumbing ---------- */

async function ensureOffscreen() {
  if (!chrome.offscreen || typeof chrome.offscreen.createDocument !== "function") {
    throw new Error("offscreen API unavailable in this browser");
  }
  try {
    if (typeof chrome.offscreen.hasDocument === "function" && await chrome.offscreen.hasDocument()) return;
  } catch (e) { /* hasDocument missing/broken — fall through */ }
  try {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["BLOBS"],
      justification: "Generate subject ZIP archives in memory"
    });
  } catch (e) {
    const m = String((e && e.message) || e);
    if (!/already|exists|only one|single/i.test(m)) throw e;
  }
}

async function deliverZipStart(payload) {
  let lastErr = null;
  for (let i = 0; i < OFFSCREEN_DELIVERY_RETRIES; i++) {
    try {
      await chrome.runtime.sendMessage(payload);
      return;
    } catch (e) {
      lastErr = e;
      await new Promise(function (r) { setTimeout(r, OFFSCREEN_DELIVERY_DELAY); });
    }
  }
  throw lastErr || new Error("offscreen unreachable");
}

function onZipProgressFromOffscreen(msg) {
  if (!activeJob || activeJob.kind !== "zip" || activeJob.job.id !== msg.jobId) return;
  applyZipProgress(activeJob, msg);
}

async function onZipDoneFromOffscreen(msg) {
  const state = activeJob;
  if (!state || state.kind !== "zip" || state.job.id !== msg.jobId) return;
  let result;
  try {
    /* G-05 handshake: stage the result in persisted storage before consuming it. */
    await storeLocal({ pu_zip_result: Object.assign({ jobId: state.job.id }, msg) });
    const got = await chrome.storage.local.get("pu_zip_result");
    const stored = (got && got.pu_zip_result) || msg;
    if (!stored.ok) {
      result = {
        ok: false,
        reason: stored.reason || "error",
        error: stored.error || "",
        fail: (stored.failed == null ? stored.fail : stored.failed) || 0,
        zipped: stored.zipped,
        total: stored.total,
        zipName: stored.zipName || state.job.zipName,
        failedItems: stored.failedItems || []
      };
    } else if (!stored.downloadId) {
      result = { ok: false, reason: "save", error: "download id missing", zipped: stored.zipped, failed: stored.failed || 0 };
    } else {
      state.job.downloadId = stored.downloadId;
      if (stored.zipName) state.job.zipName = stored.zipName;
      state.job.phase = "save";
      state.job.updatedAt = Date.now();
      queueJobWrite(state, true);
      const completion = await waitForDownloadCompletion(stored.downloadId, DOWNLOAD_TIMEOUT);
      if (completion.state === "complete") {
        result = {
          ok: true, zipped: stored.zipped || 0, failed: stored.failed || 0,
          downloadId: stored.downloadId, zipName: stored.zipName || state.job.zipName,
          bytes: stored.bytes || 0, total: stored.total, failedItems: stored.failedItems || []
        };
      } else {
        const message = completion.state === "interrupted"
          ? (completion.error || "download interrupted")
          : (completion.state === "timeout" ? "download timed out" : "download did not complete");
        result = {
          ok: false, reason: "save", error: message,
          zipped: stored.zipped || 0, failed: stored.failed || 0,
          downloadId: stored.downloadId, zipName: stored.zipName || state.job.zipName,
          failedItems: stored.failedItems || []
        };
      }
    }
  } catch (e) {
    result = { ok: false, reason: "error", error: core.cleanError(e) };
  }
  if (state.resolveZip) {
    const resolve = state.resolveZip;
    state.resolveZip = null;
    resolve(result);
  }
}

/* ---------- legacy in-service-worker fallback (same pipeline) ---------- */

async function runLegacyZipJob(state, items, settings) {
  const canBlob = (typeof URL !== "undefined" && typeof URL.createObjectURL === "function");
  let out;
  try {
    out = await zipLib.runZipPipeline({
      items: items,
      subject: state.job.subject,
      JSZip: globalThis.JSZip,
      type: canBlob ? "blob" : "uint8array",
      fetchImpl: globalThis.fetch,
      concurrency: settings.concurrency,
      signal: state.controller.signal,
      onProgress: function (p) { applyZipProgress(state, p); }
    });
  } catch (e) {
    return { ok: false, reason: "error", error: core.cleanError(e) };
  }
  if (!out.ok) {
    return {
      ok: false, reason: out.reason || "error", error: out.error || "",
      fail: out.fail || 0, total: out.total, failedItems: out.failedItems || []
    };
  }
  let url = "";
  let revocable = false;
  let size = 0;
  try {
    if (canBlob) {
      url = URL.createObjectURL(out.blob);
      revocable = true;
      size = out.blob.size;
    } else {
      const bytes = out.blob instanceof Uint8Array ? out.blob : new Uint8Array(out.blob);
      size = bytes.byteLength;
      if (size > 10 * 1024 * 1024) {
        return { ok: false, reason: "save", error: "ZIP is too large to save without Blob URLs", zipped: out.zipped, failed: out.failed, failedItems: out.failedItems || [] };
      }
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      url = "data:application/zip;base64," + btoa(bin);
    }
    state.job.phase = "save";
    state.job.zipName = out.filename;
    queueJobWrite(state, true);
    const id = await chrome.downloads.download({ url: url, filename: out.filename, saveAs: false, conflictAction: "uniquify" });
    state.job.downloadId = id;
    queueJobWrite(state, true);
    const completion = await waitForDownloadCompletion(id, DOWNLOAD_TIMEOUT);
    if (completion.state === "complete") {
      return {
        ok: true, zipped: out.zipped, failed: out.failed, downloadId: id,
        zipName: out.filename, bytes: out.bytes, total: out.total,
        failedItems: out.failedItems || [], zippedItems: out.zippedItems || []
      };
    }
    return {
      ok: false, reason: "save",
      error: completion.state === "interrupted" ? (completion.error || "download interrupted") : "download did not complete",
      zipped: out.zipped, failed: out.failed, downloadId: id, zipName: out.filename,
      failedItems: out.failedItems || [], zippedItems: out.zippedItems || []
    };
  } catch (e) {
    return { ok: false, reason: "save", error: core.cleanError(e), zipped: out.zipped, failed: out.failed, failedItems: out.failedItems || [] };
  } finally {
    if (revocable) {
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* already gone */ } }, 60000);
      void size;
    }
  }
}

async function runZipJob(state, items, settings) {
  let canUseOffscreen = true;
  try { await ensureOffscreen(); } catch (e) { canUseOffscreen = false; }
  if (!canUseOffscreen) return runLegacyZipJob(state, items, settings);

  const donePromise = new Promise(function (resolve) { state.resolveZip = resolve; });
  try {
    await deliverZipStart({
      type: "PU_ZIP_START", jobId: state.job.id, items: items,
      subject: state.job.subject, concurrency: settings.concurrency
    });
  } catch (e) {
    state.resolveZip = null;
    return runLegacyZipJob(state, items, settings);
  }
  let timeoutId = null;
  const timeoutPromise = new Promise(function (resolve) {
    timeoutId = setTimeout(function () { resolve({ ok: false, reason: "error", error: "ZIP job timed out" }); }, OFFSCREEN_TIMEOUT);
  });
  try {
    return await Promise.race([donePromise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    state.resolveZip = null;
  }
}

/* ---------- finalize a two-kind job ---------- */

async function finalizeJob(state, result, items) {
  const job = state.job;
  if (state.writeTimer) { clearTimeout(state.writeTimer); state.writeTimer = null; }

  if (job.kind === "zip") {
    if (result.ok) {
      job.phase = "done";
      job.ok = result.zipped || 0;
      job.fail = result.failed || 0;
      job.zipName = result.zipName || job.zipName;
      job.downloadId = result.downloadId || job.downloadId;
      job.bytesDone = result.bytes || job.bytesDone;
    } else {
      job.phase = result.reason === "cancelled" ? "cancelled" : "error";
      job.reason = result.reason || "error";
      job.error = result.error || null;
      job.fail = result.fail == null ? (result.failed || 0) : result.fail;
      if (result.zipName) job.zipName = result.zipName;
      if (result.downloadId) job.downloadId = result.downloadId;
    }
    const failedMap = new Map(items.map(function (it) { return [it.url, it]; }));
    const failed = (result.failedItems || []).map(function (f) {
      const orig = failedMap.get(f.url) || {};
      return Object.assign({}, orig, { url: f.url, status: "failed", error: f.error || "", httpStatus: f.status || null });
    });
    const failedUrls = new Set(failed.map(function (f) { return f.url; }));
    const successItems = result.zippedItems || (result.ok ? items.filter(function (it) { return !failedUrls.has(it.url); }) : []);
    await storeLocal({ pu_job_items: { jobId: job.id, kind: "zip", subject: job.subject, total: job.total, failedCount: failed.length, items: failed.slice(0, MANY_MAX_ITEMS) } });
    if (result.ok && successItems.length) await appendHistory(successItems);
  } else {
    if (result.ok) {
      job.phase = "done";
      job.ok = result.completed || 0;
      job.fail = result.failed || 0;
    } else if (result.reason === "cancelled") {
      job.phase = "cancelled";
      job.reason = "cancelled";
      job.ok = result.completed || 0;
      job.fail = result.failed || 0;
    } else {
      job.phase = "error";
      job.reason = result.reason || "error";
      job.error = result.error || null;
      job.ok = result.completed || 0;
      job.fail = result.failed || 0;
    }
  }
  job.updatedAt = Date.now();
  await writeJobNow(state);
  try { await chrome.storage.local.remove("pu_zip_result"); } catch (e) { /* ignore */ }
  if (activeJob === state) activeJob = null;
  if (job.kind === "zip") {
    try {
      if (chrome.offscreen && typeof chrome.offscreen.hasDocument === "function" && await chrome.offscreen.hasDocument()) {
        if (typeof chrome.offscreen.closeDocument === "function") await chrome.offscreen.closeDocument();
      }
    } catch (e) { /* ignore */ }
  }
  broadcast({ type: "PU_PROGRESS", jobId: job.id, done: job.done, total: job.total, ok: job.ok, fail: job.fail, phase: job.phase, reason: job.reason });
  return result;
}

async function filterSkipped(items, settings) {
  if (!settings.skipDownloaded) return { items: items, skipped: 0 };
  const history = await schema.readHistory(chrome.storage.local);
  const kept = [];
  let skipped = 0;
  for (const it of items) {
    if (schema.hasHistory(history, it.url)) skipped++;
    else kept.push(it);
  }
  return { items: kept, skipped: skipped };
}

async function handleDownloadZip(message) {
  if (activeJob) return { ok: false, reason: "busy" };
  const settings = await schema.readSettings(chrome.storage.local);
  let items = Array.isArray(message.items) ? message.items.slice() : [];
  const filtered = await filterSkipped(items, settings);
  const skipped = filtered.skipped;
  items = filtered.items;
  const subject = String(message.subject || (items[0] && items[0].subject) || "Subject");
  if (!items.length) return { ok: true, zipped: 0, failed: 0, skipped: skipped, allSkipped: skipped > 0, jobId: null };

  const job = makeJob("zip", message.source || "popup", subject, items.length);
  job.skipped = skipped;
  job.zipName = "Parul/" + (core.sanitize(subject).slice(0, 60) || "Subject") + ".zip";
  const state = makeJobState(job);
  activeJob = state;
  await writeJobNow(state);

  let result;
  try {
    result = await runZipJob(state, items, settings);
  } catch (e) {
    result = { ok: false, reason: "error", error: core.cleanError(e) };
  }
  if (result.total == null) result.total = items.length;
  await finalizeJob(state, result, items);
  return Object.assign({ jobId: job.id, skipped: skipped }, result);
}

async function appendManyHistory(records) {
  const okItems = records.filter(function (r) { return r.status === "complete" && r.item; }).map(function (r) { return r.item; });
  if (okItems.length) await appendHistory(okItems);
}

async function runManyJob(state, items, settings) {
  const job = state.job;
  let accepted = 0, completed = 0, interrupted = 0, rejected = 0;
  const records = items.map(function (it, index) {
    return { index: index, url: it.url, name: it.display || it.title || "Document", status: "pending", downloadId: null, error: "", item: it };
  });
  function sync() {
    job.accepted = accepted;
    job.completed = completed;
    job.interrupted = interrupted;
    job.rejected = rejected;
    job.downloading = Math.max(0, accepted - completed - interrupted);
    job.ok = completed;
    job.fail = interrupted + rejected;
    job.done = completed + interrupted + rejected;
    job.updatedAt = Date.now();
  }
  const inFlight = [];
  let backoff = 0;
  for (let i = 0; i < items.length; i++) {
    if (state.cancelRequested) break;
    if (i > 0 && (settings.dispatchGapMs > 0 || backoff > 0)) {
      await new Promise(function (r) { setTimeout(r, settings.dispatchGapMs + backoff); });
      if (state.cancelRequested) break;
    }
    const it = items[i];
    const leaf = core.planZipEntries([it])[0].zipFileName;
    let filename = "Parul/" + core.sanitize(it.subject) + "_" + core.sanitize(it.topic) + "_" + leaf;
    if (filename.length > 200) {
      const dot = filename.lastIndexOf(".");
      const ext = dot >= 0 ? filename.slice(dot) : "";
      filename = filename.slice(0, 200 - ext.length) + ext;
    }
    try {
      const id = await chrome.downloads.download({ url: it.url, filename: filename.slice(0, 200), saveAs: false, conflictAction: "uniquify" });
      accepted++;
      records[i].status = "accepted";
      records[i].downloadId = id;
      sync();
      queueJobWrite(state, false);
      broadcastManyProgress(state);
      backoff = 0;
      const record = records[i];
      const tracked = waitForDownloadCompletion(id, DOWNLOAD_TIMEOUT).then(function (completion) {
        if (completion.state === "complete") {
          completed++;
          record.status = "complete";
          record.error = "";
        } else {
          interrupted++;
          record.status = "failed";
          record.error = completion.state === "timeout" ? "download timed out" : (completion.error || "interrupted");
        }
        sync();
        queueJobWrite(state, false);
        broadcastManyProgress(state);
      });
      inFlight.push(tracked);
    } catch (e) {
      rejected++;
      records[i].status = "failed";
      records[i].error = core.cleanError(e);
      sync();
      backoff = Math.min(1000, backoff ? backoff * 2 : 250);
      queueJobWrite(state, false);
      broadcastManyProgress(state);
    }
  }

  if (state.cancelRequested) {
    sync();
  } else if (inFlight.length) {
    const all = Promise.allSettled(inFlight);
    await Promise.race([all, state.cancelPromise]);
  }
  sync();
  const failedRecords = records.filter(function (r) { return r.status === "failed"; });
  await storeLocal({
    pu_job_items: {
      jobId: job.id, kind: "many", subject: job.subject, total: items.length,
      failedCount: failedRecords.length,
      items: failedRecords.slice(0, MANY_MAX_ITEMS).map(function (r) {
        return Object.assign({}, r, { url: r.url, status: "failed", error: r.error || "" });
      })
    }
  });
  await appendManyHistory(records);
  if (state.cancelRequested) {
    return {
      ok: false, reason: "cancelled", completed: completed, interrupted: interrupted,
      rejected: rejected, failed: interrupted + rejected, accepted: accepted,
      total: items.length, cancelled: true
    };
  }
  if (completed === 0 && items.length > 0) {
    return {
      ok: false, reason: "all-failed", completed: 0, interrupted: interrupted,
      rejected: rejected, failed: interrupted + rejected, accepted: accepted,
      total: items.length, error: failedRecords[0] ? failedRecords[0].error : "all downloads failed"
    };
  }
  return {
    ok: true, completed: completed, interrupted: interrupted, rejected: rejected,
    failed: interrupted + rejected, accepted: accepted, total: items.length
  };
}

async function handleDownloadMany(message) {
  if (activeJob) return { ok: false, reason: "busy" };
  const settings = await schema.readSettings(chrome.storage.local);
  let items = Array.isArray(message.items) ? message.items.slice() : [];
  const explicitSingle = items.length === 1;
  let skipped = 0;
  if (!explicitSingle) {
    const filtered = await filterSkipped(items, settings);
    items = filtered.items;
    skipped = filtered.skipped;
  }
  if (!items.length) return { ok: true, completed: 0, failed: 0, skipped: skipped, allSkipped: skipped > 0, jobId: null };
  const job = makeJob("many", message.source || "popup", message.subject || (message.items && message.items[0] && message.items[0].subject) || "", items.length);
  job.skipped = skipped;
  const state = makeJobState(job);
  activeJob = state;
  await writeJobNow(state);

  let result;
  try { result = await runManyJob(state, items, settings); }
  catch (e) { result = { ok: false, reason: "error", error: core.cleanError(e) }; }
  await finalizeJob(state, result, items);
  return Object.assign({ jobId: job.id, skipped: skipped }, result);
}

function handleCancelJob() {
  const state = activeJob;
  if (!state) return { ok: false, reason: "idle" };
  state.cancelRequested = true;
  try { if (state.controller) state.controller.abort(); } catch (e) { /* ignore */ }
  if (state.kind === "zip") {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: "PU_ZIP_CANCEL", jobId: state.job.id })).catch(function () {}); } catch (e) { /* ignore */ }
  }
  if (state.cancelResolve) state.cancelResolve();
  return { ok: true, jobId: state.job.id };
}

/* ---------- startup reconciliation (G-05) ---------- */

async function reconcileStoredState() {
  try {
    const got = await chrome.storage.local.get(["pu_job", "pu_zip_result"]);
    if (!got) return;
    let job = got.pu_job;
    const result = got.pu_zip_result;
    if (job && result && result.jobId === job.id) {
      if (result.ok && result.downloadId) {
        const found = await new Promise(function (resolve) {
          try {
            const maybe = chrome.downloads.search({ id: result.downloadId }, function (items) { resolve(items && items[0]); });
            if (maybe && typeof maybe.then === "function") maybe.then(function (items) { resolve(items && items[0]); }).catch(function () {});
          } catch (e) { resolve(null); }
        });
        if (found && found.state === "complete") {
          job.phase = "done";
          job.ok = result.zipped || 0;
          job.fail = result.failed || 0;
          job.downloadId = result.downloadId;
          job.zipName = result.zipName || job.zipName;
          job.updatedAt = Date.now();
          await storeLocal({ pu_job: job });
          try { await chrome.storage.local.remove("pu_zip_result"); } catch (e) { /* ignore */ }
          return;
        }
      }
    }
    if (job && schema.isActiveJob(job) && schema.isStaleJob(job, Date.now(), 30000)) {
      job.phase = "error";
      job.reason = "interrupted";
      job.error = "SuperK was restarted while this job was running. Please try again.";
      job.updatedAt = Date.now();
      await storeLocal({ pu_job: job });
      try { await chrome.storage.local.remove("pu_zip_result"); } catch (e) { /* ignore */ }
    }
  } catch (e) { /* startup reconciliation must never block the worker */ }
}

/* ---------- chrome message router ---------- */

chrome.runtime.onMessage.addListener(function (msg, _sender, send) {
  if (!msg || typeof msg !== "object") return false;

  if (msg.type === "PU_ZIP_PROGRESS") {
    onZipProgressFromOffscreen(msg);
    return false;
  }
  if (msg.type === "PU_ZIP_DONE") {
    void onZipDoneFromOffscreen(msg);
    return false;
  }
  if (msg.type === "PU_ZIP_SAVE") {
    handleZipSave(msg).then(function (r) { try { send(r); } catch (e) { /* channel closed */ } });
    return true;
  }
  if (msg.type === "PU_DOWNLOAD_ZIP") {
    handleDownloadZip(msg).then(function (r) { try { send(r); } catch (e) { /* channel closed */ } })
      .catch(function (e) { try { send({ ok: false, reason: "error", error: core.cleanError(e) }); } catch (e2) { /* channel closed */ } });
    return true;
  }
  if (msg.type === "PU_DOWNLOAD_MANY") {
    handleDownloadMany(msg).then(function (r) { try { send(r); } catch (e) { /* channel closed */ } })
      .catch(function (e) { try { send({ ok: false, reason: "error", error: core.cleanError(e) }); } catch (e2) { /* channel closed */ } });
    return true;
  }
  if (msg.type === "PU_CANCEL_JOB") {
    send(handleCancelJob());
    return false;
  }
  if (msg.type === "PU_SHOW_DOWNLOAD") {
    try {
      if (chrome.downloads && typeof chrome.downloads.show === "function") chrome.downloads.show(msg.id);
      send({ ok: true });
    } catch (e) {
      send({ ok: false, error: core.cleanError(e) });
    }
    return false;
  }
  return false;
});

void reconcileStoredState();
scheduleDockRecovery(1200);

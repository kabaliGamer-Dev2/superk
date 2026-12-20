/* offscreen.js — DOM-capable ZIP worker for v2.0.6.
   Owns the fast fetch/ZIP pipeline (shared lib/download-core.js + zip-build.js).
   Offscreen documents only get chrome.runtime, so the service worker performs
   chrome.downloads and tracks real completion. */

const core = globalThis.SuperKCore;
const ziplib = globalThis.SuperKZip;

let active = null;

function subjectFromMessage(msg) {
  return core.sanitize(msg.subject || "Subject").slice(0, 60) || "Subject";
}

function report(jobId, update) {
  const message = Object.assign({ type: "PU_ZIP_PROGRESS", jobId: jobId }, update);
  try { Promise.resolve(chrome.runtime.sendMessage(message)).catch(function () {}); } catch (e) { /* worker gone */ }
}

function finish(jobId, payload) {
  try { Promise.resolve(chrome.runtime.sendMessage(Object.assign({ type: "PU_ZIP_DONE", jobId: jobId }, payload))).catch(function () {}); } catch (e) { /* worker gone */ }
}

function requestSave(url, filename, jobId) {
  return new Promise(function (resolve, reject) {
    try {
      chrome.runtime.sendMessage({ type: "PU_ZIP_SAVE", url: url, filename: filename, jobId: jobId }, function (res) {
        const err = chrome.runtime.lastError;
        if (err) { reject(new Error(err.message || "save message failed")); return; }
        if (res && res.ok) resolve(res.id);
        else reject(new Error((res && res.error) || "download failed"));
      });
    } catch (e) { reject(e); }
  });
}

function blobToDataUrl(blob) {
  return blob.arrayBuffer().then(function (buf) {
    let bin = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return "data:application/zip;base64," + btoa(bin);
  });
}

async function saveAndFinish(jobId, result, subject, msg) {
  let blobUrl = null;
  try {
    const blob = result.blob;
    const filename = result.filename || ("Parul/" + subject + ".zip");
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      blobUrl = URL.createObjectURL(blob);
      try {
        report(jobId, { phase: "save", done: result.total, total: result.total, ok: result.zipped, fail: result.failed, bytesDone: result.bytes, zipName: filename });
        const id = await requestSave(blobUrl, filename, jobId);
        finish(jobId, {
          ok: true, zipped: result.zipped, failed: result.failed,
          downloadId: id, zipName: filename, total: result.total, bytes: result.bytes,
          failedItems: result.failedItems || []
        });
      } catch (e) {
        if (typeof blob.size === "number" && blob.size < 10 * 1024 * 1024) {
          const dataUrl = await blobToDataUrl(blob);
          report(jobId, { phase: "save", done: result.total, total: result.total, ok: result.zipped, fail: result.failed, bytesDone: result.bytes, zipName: filename });
          const id = await requestSave(dataUrl, filename, jobId);
          finish(jobId, {
            ok: true, zipped: result.zipped, failed: result.failed,
            downloadId: id, zipName: filename, total: result.total, bytes: result.bytes,
            failedItems: result.failedItems || []
          });
          return;
        }
        finish(jobId, { ok: false, reason: "save", error: core.cleanError(e), zipped: result.zipped, failed: result.failed });
      }
    } else {
      const dataUrl = await blobToDataUrl(blob);
      const id = await requestSave(dataUrl, filename, jobId);
      finish(jobId, { ok: true, zipped: result.zipped, failed: result.failed, downloadId: id, zipName: filename, total: result.total, bytes: result.bytes, failedItems: result.failedItems || [] });
    }
  } catch (e) {
    finish(jobId, { ok: false, reason: "save", error: core.cleanError(e) });
  } finally {
    if (blobUrl) setTimeout(function () { try { URL.revokeObjectURL(blobUrl); } catch (e) { /* already gone */ } }, 60000);
  }
}

async function handleZipJob(msg) {
  if (active) {
    finish(msg.jobId, { ok: false, reason: "busy", error: "another zip job is active" });
    return;
  }
  const jobId = msg.jobId;
  const controller = new AbortController();
  active = { jobId: jobId, controller: controller };
  const subject = subjectFromMessage(msg);
  const items = Array.isArray(msg.items) ? msg.items : [];
  const concurrency = Math.max(2, Math.min(8, Math.floor(Number(msg.concurrency) || core.FETCH_CONCURRENCY)));
  let lastPhase = "";

  try {
    if (!globalThis.SuperKZip || !globalThis.SuperKCore) {
      finish(jobId, { ok: false, reason: "lib", error: "shared ZIP library failed to load" });
      return;
    }
    report(jobId, { phase: "preflight", done: 0, total: items.length, ok: 0, fail: 0, bytesDone: 0, zipName: "Parul/" + subject + ".zip" });

    let budget = null;
    /* G-04: only run HEAD pre-flight when a live CDN validation proved it
       reliable. It stays disabled until that evidence exists. */
    if (core.HEAD_PREFLIGHT_VALIDATED) {
      const probe = await core.probeSizes(items, { signal: controller.signal });
      if (probe.knownTotal > core.ZIP_CAP) {
        finish(jobId, { ok: false, reason: "too-big", total: probe.knownTotal, fail: 0 });
        return;
      }
      budget = probe;
    }
    void budget;

    const result = await ziplib.runZipPipeline({
      items: items,
      subject: subject,
      JSZip: globalThis.JSZip,
      type: "blob",
      signal: controller.signal,
      concurrency: concurrency,
      onProgress: function (p) {
        lastPhase = p.phase;
        report(jobId, {
          phase: p.phase, done: p.done, total: p.total, ok: p.ok, fail: p.fail,
          bytesDone: p.bytesDone, bytesTotal: p.bytesTotal,
          zipPercent: p.zipPercent, zipName: "Parul/" + subject + ".zip"
        });
      }
    });

    if (!result.ok) {
      finish(jobId, {
        ok: false, reason: result.reason || "error",
        error: result.error || "", fail: result.failed || result.fail || 0,
        total: result.total, bytes: result.bytes
      });
      return;
    }
    await saveAndFinish(jobId, result, subject, msg);
  } catch (e) {
    finish(jobId, { ok: false, reason: e && e.reason ? e.reason : (lastPhase === "zip" ? "generate" : "error"), error: core.cleanError(e) });
  } finally {
    if (active && active.jobId === jobId) active = null;
  }
}

chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
  if (!msg) return;
  if (msg.type === "PU_ZIP_START") { void handleZipJob(msg); return; }
  if (msg.type === "PU_ZIP_CANCEL") {
    if (active && (!msg.jobId || msg.jobId === active.jobId)) {
      try { active.controller.abort(); } catch (e) { /* already aborted */ }
    }
  }
  if (msg.type === "PU_ZIP_STATUS") {
    try { sendResponse({ ok: true, activeJobId: active ? active.jobId : null }); } catch (e) { /* port closed */ }
  }
});

/* zip-build.js — shared fetch-pool + ZIP assembly pipeline for v2.0.5.
   The caller supplies the JSZip global and (in the offscreen document) saves
   the returned Blob. Keeping the pipeline here means the fallback path and
   the normal offscreen path cannot drift apart. */
(function (root, factory) {
  const core = (typeof module === "object" && module.exports)
    ? require("./download-core.js")
    : root.SuperKCore;
  const api = factory(core, root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SuperKZip = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (core, root) {
  "use strict";

  function abortError() {
    const e = new Error("cancelled");
    e.name = "AbortError";
    e.reason = "cancelled";
    return e;
  }

  function throwIfAborted(signal) {
    if (signal && signal.aborted) throw abortError();
  }

  /* A signed/expired URL can return an HTML 200 page or an empty body. Accept
     normal PDFs by locating the PDF header within the first 1 KB. */
  function looksLikePdf(buffer) {
    if (!buffer || !buffer.byteLength) return false;
    const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024));
    for (let i = 0; i <= bytes.length - 5; i++) {
      if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2D) return true;
    }
    return false;
  }

  function looksLikeHtml(buffer) {
    const head = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 512))).trimStart().toLowerCase();
    return head.startsWith("<!doctype html") || head.startsWith("<html") || head.startsWith("<head") || head.startsWith("<body");
  }

  function looksLikeOfficeZip(buffer) {
    const b = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4));
    return b.length >= 2 && b[0] === 0x50 && b[1] === 0x4b;
  }

  function looksLikeMp4(buffer) {
    if (buffer.byteLength < 12) return false;
    const b = new Uint8Array(buffer, 0, 12);
    return b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70; // "ftyp"
  }

  function looksLikeWebm(buffer) {
    if (buffer.byteLength < 4) return false;
    const b = new Uint8Array(buffer, 0, 4);
    return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  }

  /* Validate per extension rather than assuming every classroom file is a
     PDF: OOXML files are ZIP containers, videos are ISO-BMFF/WebM, and an
     unknown future type is still accepted as long as it is not an HTML
     session/login page. */
  function looksLikeExpectedFile(buffer, ext) {
    if (!buffer || !buffer.byteLength) return false;
    if (looksLikeHtml(buffer)) return false;
    const e = String(ext || "").toLowerCase();
    if (e === "pdf") return looksLikePdf(buffer);
    if (e === "pptx" || e === "docx" || e === "xlsx" || e === "odt" || e === "ods" || e === "odp" || e === "zip") return looksLikeOfficeZip(buffer);
    if (e === "mp4" || e === "m4v" || e === "mov") return looksLikeMp4(buffer);
    if (e === "webm" || e === "mkv") return looksLikeWebm(buffer);
    return true;
  }

  function sleep(ms, signal) {
    return new Promise(function (resolve, reject) {
      if (signal && signal.aborted) { reject(abortError()); return; }
      const timer = setTimeout(function () {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      function onAbort() {
        clearTimeout(timer);
        reject(abortError());
      }
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  function compositeController(signal) {
    const ctl = new AbortController();
    function onAbort() { ctl.abort(); }
    if (signal) {
      if (signal.aborted) ctl.abort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    return {
      signal: ctl.signal,
      abort: function () { ctl.abort(); },
      dispose: function () { if (signal) signal.removeEventListener("abort", onAbort); }
    };
  }

  async function buildZip(entries, options) {
    const opts = options || {};
    const JSZipCtor = opts.JSZip || root.JSZip || (typeof globalThis !== "undefined" && globalThis.JSZip);
    if (typeof JSZipCtor !== "function") {
      const e = new Error("zip library failed to load inside the extension");
      e.reason = "lib";
      throw e;
    }
    throwIfAborted(opts.signal);
    const zip = new JSZipCtor();
    for (const entry of entries) zip.file(entry.zipPath, entry.data);
    let output;
    try {
      output = await zip.generateAsync({
        type: opts.type || "blob",
        compression: "STORE"
      }, function (meta) {
        if (opts.onProgress) opts.onProgress(meta.percent || 0);
      });
    } catch (e) {
      e.reason = e.reason || "generate";
      throw e;
    }
    throwIfAborted(opts.signal);
    return output;
  }

  /* Fetch in bounded parallel, hard-cap the real bytes, then build a STORE zip.
     Returns {ok:true, zipped, failed, blob, filename, bytes, failedItems} or
     {ok:false, reason, ...} for cancelled / too-big / expired / all-failed. */
  async function runZipPipeline(options) {
    const opts = options || {};
    const items = Array.from(opts.items || []);
    const cap = Number.isFinite(opts.cap) ? opts.cap : core.ZIP_CAP;
    const concurrency = Math.max(1, Math.min(8, Math.floor(Number(opts.concurrency) || core.FETCH_CONCURRENCY)));
    const subject = core.sanitize(opts.subject || "Subject").slice(0, 60) || "Subject";
    const filename = "Parul/" + subject + ".zip";
    const plan = core.planZipEntries(items);
    const progress = typeof opts.onProgress === "function" ? opts.onProgress : function () {};
    const parent = opts.signal;
    const local = compositeController(parent);
    const fetchImpl = opts.fetchImpl || fetch;
    const timeoutMs = Number.isFinite(opts.fileTimeoutMs) ? opts.fileTimeoutMs : core.FILE_TIMEOUT;
    const results = new Array(plan.length);
    const failures = [];
    let ok = 0, fail = 0, denied = 0, lastError = "";
    let bytesReceived = 0;
    let capExceeded = false;
    let tooBigTotal = 0;
    let aborted = false;
    const started = Date.now();

    function emit(phase, extra) {
      const payload = Object.assign({
        phase: phase,
        done: ok + fail,
        total: plan.length,
        ok: ok,
        fail: fail,
        bytesDone: bytesReceived,
        elapsedMs: Date.now() - started
      }, extra || {});
      try { progress(payload); } catch (e) { /* UI progress must never break a job */ }
    }

    emit("fetch", { bytesTotal: 0 });

    await core.runPool(plan, concurrency, async function (entry, index) {
      if (local.signal.aborted || capExceeded) return;
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const buf = await core.fetchToBuffer(entry.url, {
            signal: local.signal,
            fetchImpl: fetchImpl,
            timeoutMs: timeoutMs,
            remainingBytes: cap,
            onBytes: function (n) {
              if (n > cap) {
                const e = new Error("ZIP memory ceiling exceeded");
                e.reason = "too-big";
                e.total = n;
                e.tooBig = true;
                throw e;
              }
            }
          });
          if (capExceeded) return;
          bytesReceived += buf.byteLength;
          if (bytesReceived > cap) {
            capExceeded = true;
            tooBigTotal = bytesReceived;
            local.abort();
            return;
          }
          if (!looksLikeExpectedFile(buf, entry.ext || core.fileExtension(entry.zipFileName))) {
            const bad = new Error("Response was not the expected file (empty, HTML or corrupt body)");
            bad.invalidFile = true;
            throw bad;
          }
          results[index] = { zipPath: entry.zipPath, data: buf };
          ok++;
          lastErr = null;
          emit("fetch");
          return;
        } catch (e) {
          if (e && e.tooBig) {
            capExceeded = true;
            tooBigTotal = Math.max(tooBigTotal, e.total || bytesReceived + (e.total || 0));
            local.abort();
            return;
          }
          if (e && e.aborted) {
            if (e.cause === "cancelled" || (parent && parent.aborted)) { aborted = true; local.abort(); }
            return;
          }
          lastErr = e;
          if ((e && (e.status === 429 || e.status === 503)) && attempt === 0) {
            try { await sleep(opts.retryDelayMs == null ? 500 : opts.retryDelayMs, local.signal); }
            catch (abort) { aborted = true; return; }
            continue;
          }
          break;
        }
      }
      if (lastErr) {
        fail++;
        const msg = core.cleanError(lastErr);
        lastError = msg;
        failures[index] = { url: entry.url, name: entry.zipFileName, status: lastErr.status || null, error: msg };
        if (lastErr.status === 403 || lastErr.status === 404) denied++;
        emit("fetch");
      }
    }, local.signal);

    local.dispose();

    if (capExceeded) return { ok: false, reason: "too-big", total: tooBigTotal || bytesReceived, fail: fail };
    if (aborted || (parent && parent.aborted)) {
      return { ok: false, reason: "cancelled", fail: fail, error: "", failedItems: failures.filter(Boolean) };
    }
    if (!ok) {
      return {
        ok: false,
        reason: denied === fail && fail > 0 ? "expired" : "all-failed",
        fail: fail,
        error: lastError,
        failedItems: failures.filter(Boolean)
      };
    }

    emit("zip", { zipPercent: 0 });
    let blob;
    try {
      blob = await buildZip(
        results.filter(Boolean),
        {
          JSZip: opts.JSZip,
          type: opts.type || "blob",
          signal: parent,
          onProgress: function (pct) { emit("zip", { zipPercent: Math.round(pct) }); }
        }
      );
    } catch (e) {
      if (e && e.name === "AbortError") return { ok: false, reason: "cancelled", fail: fail };
      return { ok: false, reason: e.reason === "lib" ? "lib" : "generate", fail: fail, error: core.cleanError(e) };
    }
    if (parent && parent.aborted) return { ok: false, reason: "cancelled", fail: fail };

    return {
      ok: true,
      zipped: ok,
      failed: fail,
      blob: blob,
      filename: filename,
      bytes: bytesReceived,
      failedItems: failures.filter(Boolean),
      zippedItems: plan.filter(function (p) { return !!results[p.index]; }).map(function (p) { return p.item; }),
      total: plan.length
    };
  }

  return {
    buildZip: buildZip, runZipPipeline: runZipPipeline, sleep: sleep,
    looksLikePdf: looksLikePdf, looksLikeExpectedFile: looksLikeExpectedFile
  };
});

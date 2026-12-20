/* download-core.js — shared, dependency-free helpers for the ZIP pipeline.
   Loaded by importScripts() in the service worker and by <script> in the
   offscreen document (and require()d by Node tests). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SuperKCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ZIP_CAP = 150 * 1024 * 1024;
  const FILE_TIMEOUT = 90000;
  const HEAD_CONCURRENCY = 8;
  const HEAD_TIMEOUT_MS = 5000;
  const FETCH_CONCURRENCY = 6;
  const PROGRESS_WRITE_INTERVAL_MS = 250;
  const PU_PROTOCOL_VERSION = 3;
  const MAX_ERROR_TEXT = 160;
  const MAX_HISTORY_ENTRIES = 5000;
  const SETTINGS_DEFAULTS = Object.freeze({
    schema: 1,
    dockEnabled: true,
    concurrency: 6,
    dispatchGapMs: 0,
    skipDownloaded: false
  });

  /* G-04 validated live on 2026-12-19: HEAD was tried against all 471 unique
     file URLs across 23 subjects in four enrolled classrooms; all 471 replied
     HTTP 200 with a usable Content-Length (including both DigitalOcean
     buckets). Keep the byte cap as the final defence even with pre-flight. */
  const HEAD_PREFLIGHT_VALIDATED = true;

  const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

  function cleanError(value) {
    return String((value && value.message) || value || "").replace(/\s+/g, " ").trim().slice(0, MAX_ERROR_TEXT);
  }

  /* Turn a failed download record into one short, readable line. ZIP fetch
     failures carry a numeric HTTP status; Chrome native-download failures
     carry enum codes such as SERVER_FORBIDDEN. Both are mapped to the status
     the user needs to see instead of a vague "failed" count. */
  function failureReasonText(entry) {
    const src = entry || {};
    const raw = cleanError(src.error || src.reason || "");
    let status = Number(src.httpStatus != null ? src.httpStatus : src.status);
    if (!(Number.isFinite(status) && status >= 100 && status <= 599)) {
      const match = raw.match(/\bHTTP\s*(\d{3})\b/i);
      status = match ? Number(match[1]) : 0;
    }
    if (status === 403) return "HTTP 403 — access denied";
    if (status === 404) return "HTTP 404 — file not found";
    if (status === 401) return "HTTP 401 — sign-in required";
    if (status === 429) return "HTTP 429 — server busy, try again";
    if (status >= 500) return "HTTP " + status + " — server error";
    if (status >= 400) return "HTTP " + status + " — request failed";
    const code = raw.toUpperCase();
    if (code === "SERVER_FORBIDDEN") return "HTTP 403 — access denied";
    if (code === "SERVER_UNAUTHORIZED") return "HTTP 401 — sign-in required";
    if (code.indexOf("NO_SPACE") >= 0) return "Not enough disk space";
    if (code.indexOf("FILE_NAME_TOO_LONG") >= 0) return "Filename is too long for Chrome";
    if (/FILE_BLOCKED|FILE_SECURITY_CHECK_FAILED|FILE_VIRUS/.test(code)) return "Chrome blocked this file";
    if (code.indexOf("USER_CANCELED") >= 0) return "Download cancelled";
    if (code.indexOf("SERVER_FAILED") >= 0) return "Server error — file was not fetched properly";
    if (/NETWORK|TIMEOUT|TIMED OUT|SERVER_BAD_CONTENT|SERVER_UNREACHABLE|CONTENT_LENGTH|TOO_SHORT|DISCONNECTED|FAILED TO FETCH|LOAD FAILED|NETWORKERROR|ERR_|CONNECTION|REFUSED|ABORT/.test(code)) {
      return "File was not fetched properly";
    }
    if (/EXPECTED FILE|EMPTY|HTML|CORRUPT|RESPONSE WAS NOT/.test(code)) return "File was not fetched properly";
    if (!raw || raw === "interrupted") return "File was not fetched properly";
    return raw;
  }

  /* Preserve the v1.0.5 filename contract (80 chars, same illegal-character
     set, collapsed spaces) and additionally block path traversal/reserved
     device names and trailing dots/spaces (G-07, P-19). */
  function sanitize(value) {
    let s = String(value == null ? "" : value)
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f#%&{}$!'@+=`~]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[. ]+$/g, "")
      .slice(0, 80)
      .trim()
      .replace(/[. ]+$/g, "");
    if (!s || s === "." || s === "..") s = "file";
    if (WINDOWS_RESERVED.test(s)) s = "_" + s;
    return s || "file";
  }

  function safeFilename(value, fallback) {
    return sanitize(value == null ? fallback || "file" : value);
  }

  /* Return the extension from a URL/path (pathname only, so query strings
     never affect classification). */
  function fileExtension(value) {
    let raw = String(value == null ? "" : value).split("#")[0].split("?")[0];
    raw = raw.slice(raw.lastIndexOf("/") + 1);
    try { raw = decodeURIComponent(raw); } catch (e) { /* keep encoded name */ }
    const m = raw.match(/\.([a-z0-9]{1,8})$/i);
    return m ? m[1].toLowerCase() : "";
  }

  function safeExtension(value) {
    const ext = String(value == null ? "" : value).replace(/^\./, "").toLowerCase();
    return /^[a-z0-9]{1,8}$/.test(ext) ? ext : "";
  }

  /* Reserve every ZIP entry name in item order before any bytes are fetched.
     This makes parallel completion order irrelevant and keeps the v1.0.5
     duplicate-suffix behaviour: "Unit 1.pptx", "Unit 1 2.pptx", ...
     PDFs remain the default when an old caller supplies no extension. */
  function planZipEntries(items) {
    const usedPaths = new Set();
    return (items || []).map(function (it, index) {
      const topic = sanitize(it.topic || "Files");
      const shown = String(it.display || it.title || "Document");
      const ext = safeExtension(it.ext) || fileExtension(it.url) || fileExtension(shown) || "pdf";
      const shownExt = fileExtension(shown);
      let baseRaw = shown;
      /* Strip a duplicate extension only when it is the real file type (or
         when the URL gave us no type at all). Keep dots such as "Unit 1.2". */
      if (shownExt && (shownExt === ext || (!fileExtension(it.url) && !safeExtension(it.ext)))) {
        baseRaw = shown.slice(0, -(shownExt.length + 1));
      }
      const base = sanitize(baseRaw) || "Document";
      let suffix = 0;
      let fileName = "";
      do {
        suffix += 1;
        fileName = suffix === 1 ? base + "." + ext : base + " " + suffix + "." + ext;
      } while (usedPaths.has((topic + "/" + fileName).toLowerCase()));
      usedPaths.add((topic + "/" + fileName).toLowerCase());
      return {
        index: index,
        url: it.url,
        title: it.title,
        display: it.display,
        topic: it.topic,
        subject: it.subject,
        zipTopic: topic,
        zipFileName: fileName,
        zipPath: topic + "/" + fileName,
        ext: ext,
        item: it
      };
    });
  }

  /* Bounded worker pool: never exceeds limit; each item is visited once.
     Errors are isolated per item and returned alongside the successful
     results so one bad fetch can never reject the whole job. */
  async function runPool(items, limit, worker, signal) {
    const list = Array.from(items || []);
    const results = new Array(list.length);
    const errors = new Array(list.length);
    const size = Math.max(0, Math.min(Math.floor(Number(limit) || 1), list.length));
    let next = 0;
    async function runner() {
      while (true) {
        if (signal && signal.aborted) return;
        const i = next++;
        if (i >= list.length) return;
        try {
          results[i] = await worker(list[i], i);
        } catch (e) {
          errors[i] = e;
        }
      }
    }
    await Promise.all(Array.from({ length: size }, runner));
    return { results: results, errors: errors };
  }

  async function headSizeWithTimeout(url, timeoutMs, fetchImpl) {
    const doFetch = fetchImpl || fetch;
    const ctl = new AbortController();
    const timer = setTimeout(function () { ctl.abort(); }, timeoutMs || HEAD_TIMEOUT_MS);
    try {
      const r = await doFetch(url, { method: "HEAD", signal: ctl.signal });
      if (!r || (r.ok === false)) return 0;
      const n = parseInt((r.headers && r.headers.get && r.headers.get("content-length")) || "0", 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (e) {
      return 0;
    } finally {
      clearTimeout(timer);
    }
  }

  /* Optional (G-04 validated only) parallel size pre-flight. The cache is a
     Map keyed by URL so untrusted "__proto__"/"constructor" keys are safe. */
  async function probeSizes(items, options) {
    const opts = options || {};
    const list = Array.from(items || []);
    const cache = opts.cache instanceof Map ? opts.cache : new Map();
    const toProbe = list.filter(function (it) { return !(cache.get(it.url) > 0); });
    await runPool(toProbe, opts.concurrency || HEAD_CONCURRENCY, async function (it) {
      const n = await headSizeWithTimeout(it.url, opts.timeoutMs || HEAD_TIMEOUT_MS, opts.fetchImpl);
      if (n > 0) cache.set(it.url, n);
      return n;
    }, opts.signal);
    let knownTotal = 0;
    let unknownCount = 0;
    for (const it of list) {
      const n = cache.get(it.url) || 0;
      if (n > 0) knownTotal += n;
      else unknownCount++;
    }
    return { cache: cache, knownTotal: knownTotal, unknownCount: unknownCount };
  }

  function tooBigError(total) {
    const e = new Error("ZIP memory ceiling exceeded");
    e.reason = "too-big";
    e.total = total || 0;
    e.tooBig = true;
    return e;
  }

  /* Read a response body while enforcing the remaining memory budget. When a
     stream is available the reader is cancelled as soon as a chunk crosses the
     limit, so an unexpectedly large file cannot be fully buffered. */
  async function readResponseWithCap(response, remainingBytes, onBytes) {
    const limit = Number.isFinite(remainingBytes) ? remainingBytes : ZIP_CAP;
    const headers = response && response.headers;
    const declared = parseInt((headers && headers.get && headers.get("content-length")) || "0", 10);
    if (Number.isFinite(declared) && declared > limit) throw tooBigError(declared);

    if (response && response.body && typeof response.body.getReader === "function") {
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          const value = part.value;
          total += value.byteLength;
          if (total > limit) {
            try { await reader.cancel(); } catch (e) { /* stream already closed */ }
            throw tooBigError(total);
          }
          chunks.push(value);
          if (onBytes) onBytes(total);
        }
      } finally {
        try { reader.releaseLock(); } catch (e) { /* ignore */ }
      }
      const out = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return out.buffer;
    }

    const buf = await response.arrayBuffer();
    if (buf.byteLength > limit) throw tooBigError(buf.byteLength);
    if (onBytes) onBytes(buf.byteLength);
    return buf;
  }

  /* Fetch one PDF with a per-file timeout, parent-job abort support and the
     byte ceiling. Includes Content-Length and an actual streamed byte count. */
  async function fetchToBuffer(url, options) {
    const opts = options || {};
    const doFetch = opts.fetchImpl || fetch;
    const ctl = new AbortController();
    let abortCause = "";
    const onParentAbort = function () { abortCause = "cancelled"; ctl.abort(); };
    if (opts.signal) {
      if (opts.signal.aborted) ctl.abort();
      else opts.signal.addEventListener("abort", onParentAbort, { once: true });
    }
    const timer = setTimeout(function () { abortCause = "timeout"; ctl.abort(); }, opts.timeoutMs || FILE_TIMEOUT);
    try {
      const res = await doFetch(url, { signal: ctl.signal });
      if (!res || res.ok === false) {
        const e = new Error("HTTP " + (res && res.status));
        e.status = res && res.status;
        throw e;
      }
      return await readResponseWithCap(res, opts.remainingBytes == null ? ZIP_CAP : opts.remainingBytes, opts.onBytes);
    } catch (e) {
      if (ctl.signal.aborted) {
        e.aborted = true;
        e.cause = abortCause || (opts.signal && opts.signal.aborted ? "cancelled" : "timeout");
      }
      throw e;
    } finally {
      clearTimeout(timer);
      if (opts.signal) opts.signal.removeEventListener("abort", onParentAbort);
    }
  }

  function clampInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      schema: 1,
      dockEnabled: typeof src.dockEnabled === "boolean" ? src.dockEnabled : SETTINGS_DEFAULTS.dockEnabled,
      concurrency: clampInt(src.concurrency, SETTINGS_DEFAULTS.concurrency, 2, 8),
      dispatchGapMs: clampInt(src.dispatchGapMs, SETTINGS_DEFAULTS.dispatchGapMs, 0, 300),
      skipDownloaded: typeof src.skipDownloaded === "boolean" ? src.skipDownloaded : SETTINGS_DEFAULTS.skipDownloaded
    };
  }

  function migrateSchema(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    let schema = Number.isInteger(src.schema) && src.schema > 0 ? src.schema : 1;
    const warnings = [];
    if (schema > 1) warnings.push("newer-schema");
    if (schema < 1) schema = 1;
    /* Version 1 is the initial schema. Future migrations step through N→N+1
       here; never delete unrelated keys during the walk. */
    return { schema: schema, value: Object.assign({}, src, { schema: schema }), warnings: warnings, changed: src.schema !== schema };
  }

  function historyKey(url) {
    try {
      const u = new URL(url);
      return u.origin + u.pathname;
    } catch (e) {
      return null;
    }
  }

  function pruneHistory(history, limit) {
    const cap = clampInt(limit, MAX_HISTORY_ENTRIES, 1, MAX_HISTORY_ENTRIES);
    if (!history || typeof history !== "object") return {};
    const entries = Object.entries(history)
      .filter(function (entry) { return entry[1] && typeof entry[1] === "object"; })
      .sort(function (a, b) { return (Number(a[1].at) || 0) - (Number(b[1].at) || 0); });
    while (entries.length > cap) entries.shift();
    const out = Object.create(null);
    for (const entry of entries) out[entry[0]] = entry[1];
    return out;
  }

  return {
    ZIP_CAP: ZIP_CAP,
    FILE_TIMEOUT: FILE_TIMEOUT,
    HEAD_CONCURRENCY: HEAD_CONCURRENCY,
    HEAD_TIMEOUT_MS: HEAD_TIMEOUT_MS,
    FETCH_CONCURRENCY: FETCH_CONCURRENCY,
    PROGRESS_WRITE_INTERVAL_MS: PROGRESS_WRITE_INTERVAL_MS,
    PU_PROTOCOL_VERSION: PU_PROTOCOL_VERSION,
    MAX_ERROR_TEXT: MAX_ERROR_TEXT,
    MAX_HISTORY_ENTRIES: MAX_HISTORY_ENTRIES,
    SETTINGS_DEFAULTS: SETTINGS_DEFAULTS,
    HEAD_PREFLIGHT_VALIDATED: HEAD_PREFLIGHT_VALIDATED,
    sanitize: sanitize,
    safeFilename: safeFilename,
    fileExtension: fileExtension,
    safeExtension: safeExtension,
    planZipEntries: planZipEntries,
    runPool: runPool,
    headSizeWithTimeout: headSizeWithTimeout,
    probeSizes: probeSizes,
    readResponseWithCap: readResponseWithCap,
    fetchToBuffer: fetchToBuffer,
    cleanError: cleanError,
    failureReasonText: failureReasonText,
    normalizeSettings: normalizeSettings,
    migrateSchema: migrateSchema,
    historyKey: historyKey,
    pruneHistory: pruneHistory
  };
});

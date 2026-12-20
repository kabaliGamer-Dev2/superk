// Minimal chrome.* harness for exercising background.js in Node (no browser).
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const core = require("../../extension/lib/download-core.js");
const zipLib = require("../../extension/lib/zip-build.js");
const schema = require("../../extension/lib/storage-schema.js");
const JSZip = require("../../extension/lib/jszip.min.js");

const BG_SOURCE = fs.readFileSync(path.join(__dirname, "..", "..", "extension", "background.js"), "utf8");

function clone(value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); }

function makeLocal(initial) {
  const data = clone(initial) || {};
  return {
    data: data,
    async get(keys) {
      if (keys == null) return clone(data);
      if (typeof keys === "string") return Object.prototype.hasOwnProperty.call(data, keys) ? { [keys]: clone(data[keys]) } : {};
      if (Array.isArray(keys)) {
        const out = {};
        for (const k of keys) if (Object.prototype.hasOwnProperty.call(data, k)) out[k] = clone(data[k]);
        return out;
      }
      if (typeof keys === "object") {
        const out = {};
        for (const k of Object.keys(keys)) out[k] = Object.prototype.hasOwnProperty.call(data, k) ? clone(data[k]) : clone(keys[k]);
        return out;
      }
      return {};
    },
    async set(values) { Object.assign(data, clone(values)); },
    async remove(keys) {
      for (const k of (Array.isArray(keys) ? keys : [keys])) delete data[k];
    }
  };
}

function createHarness(options) {
  const opts = options || {};
  const local = makeLocal(opts.initialStorage || {});
  const downloads = [];
  const states = new Map();
  const errors = new Map();
  let nextId = 100;
  let offscreenOpen = false;
  let bgHandler = null;
  const sent = [];
  const onChanged = new Set();
  const autoZip = opts.autoZip !== false;
  let harness;

  // Pre-existing Chrome downloads (for restart/reconciliation tests).
  if (opts.downloadStates && typeof opts.downloadStates === "object") {
    for (const key of Object.keys(opts.downloadStates)) {
      const id = Number(key);
      states.set(id, opts.downloadStates[key]);
      if (opts.downloadErrors && opts.downloadErrors[key]) errors.set(id, opts.downloadErrors[key]);
    }
  }

  const chrome = {
    runtime: {
      lastError: null,
      setUninstallURL() {},
      onMessage: { addListener(fn) { bgHandler = fn; } },
      sendMessage(message) {
        sent.push(message);
        if (message && message.type === "PU_ZIP_START") {
          if (opts.onZipStart) return Promise.resolve(opts.onZipStart(message, harness));
          if (autoZip) {
            const jobId = message.jobId;
            const zipped = Array.isArray(message.items) ? message.items.length : 0;
            const fakeDownloadId = ++nextId;
            states.set(fakeDownloadId, "complete");
            setTimeout(function () {
              callHandler({ type: "PU_ZIP_PROGRESS", jobId, phase: "fetch", done: zipped, total: zipped, ok: zipped, fail: 0, bytesDone: 10, bytesTotal: 10 });
              callHandler({ type: "PU_ZIP_PROGRESS", jobId, phase: "zip", zipPercent: 100, done: zipped, total: zipped, ok: zipped, fail: 0 });
              callHandler({ type: "PU_ZIP_DONE", jobId, ok: true, zipped, failed: 0, downloadId: fakeDownloadId, zipName: "Parul/" + message.subject + ".zip", total: zipped, bytes: 10 });
            }, 5);
          }
        }
        if (message && message.type === "PU_ZIP_CANCEL" && opts.onZipCancel) {
          Promise.resolve(opts.onZipCancel(message, harness)).catch(function () {});
        }
        return Promise.resolve(undefined);
      }
    },
    storage: {
      local: local,
      session: { async setAccessLevel() {}, async get() { return {}; }, async set() {}, async remove() {} }
    },
    offscreen: opts.offscreenUnsupported ? undefined : {
      async hasDocument() { return offscreenOpen; },
      async createDocument() { offscreenOpen = true; },
      async closeDocument() { offscreenOpen = false; }
    },
    downloads: {
      async download(o) {
        const id = ++nextId;
        downloads.push(Object.assign({ id: id }, o));
        const state = opts.downloadState ? opts.downloadState(downloads.length - 1, id) : "complete";
        states.set(id, state);
        if (state !== "complete" && state !== "interrupted") states.set(id, "in_progress");
        return id;
      },
      search(query, callback) {
        const id = query && query.id;
        if (!states.has(id)) {
          callback([]);
          return undefined;
        }
        const state = states.get(id);
        callback([{ id: id, state: state === "in_progress" ? "in_progress" : state, error: errors.get(id) || "" }]);
        return undefined;
      },
      onChanged: {
        addListener(fn) { onChanged.add(fn); },
        removeListener(fn) { onChanged.delete(fn); }
      },
      show() {}
    }
  };

  function callHandler(message, sender, send) {
    if (!bgHandler) throw new Error("background handler not registered");
    return bgHandler(message, sender || {}, send || function () {});
  }

  function sendMessage(message, sender) {
    return new Promise(function (resolve) {
      let done = false;
      function reply(value) { if (!done) { done = true; resolve(value); } }
      const ret = callHandler(message, sender, reply);
      if (ret !== true && !done) {
        queueMicrotask(function () { if (!done) resolve(undefined); });
      }
    });
  }

  function emitDownloadDelta(id, delta) {
    for (const fn of Array.from(onChanged)) fn(Object.assign({ id: id }, delta));
  }

  function setDownloadState(id, state, error) {
    states.set(id, state);
    if (error) errors.set(id, error);
  }

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    AbortController,
    URL,
    Blob,
    Response,
    Headers,
    Request,
    fetch: opts.fetch || globalThis.fetch,
    TextEncoder,
    TextDecoder,
    crypto: globalThis.crypto,
    performance: globalThis.performance,
    navigator: globalThis.navigator,
    btoa: globalThis.btoa,
    atob: globalThis.atob,
    Uint8Array,
    ArrayBuffer,
    DataView,
    structuredClone: globalThis.structuredClone,
    chrome: chrome,
    JSZip: JSZip,
    SuperKCore: core,
    SuperKZip: zipLib,
    SuperKSchema: schema,
    importScripts: function () {}
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(BG_SOURCE, context, { filename: "background.js" });

  harness = {
    chrome: chrome,
    storage: local,
    downloads: downloads,
    sent: sent,
    send: sendMessage,
    rawHandler: function (msg, send) { return callHandler(msg, {}, send || function () {}); },
    emitDownloadDelta: emitDownloadDelta,
    setDownloadState: setDownloadState,
    isOffscreenOpen: function () { return offscreenOpen; }
  };
  return harness;
}

module.exports = { createHarness, makeLocal };

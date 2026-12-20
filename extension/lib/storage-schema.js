/* storage-schema.js — pure settings/history/job-shape helpers and the small
   storage wrappers shared by background.js, options and popup. */
(function (root, factory) {
  const core = (typeof module === "object" && module.exports)
    ? require("./download-core.js")
    : root.SuperKCore;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SuperKSchema = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (core) {
  "use strict";

  const SCHEMA_VERSION = 1;
  const ACTIVE_JOB_PHASES = ["preflight", "fetch", "zip", "save"];
  const STORAGE_KEYS = Object.freeze({
    schema: "pu_schema",
    settings: "pu_settings",
    job: "pu_job",
    jobItems: "pu_job_items",
    jobDownloads: "pu_job_downloads",
    zipResult: "pu_zip_result",
    history: "pu_history",
    sizes: "pu_sizes",
    dockDismissed: "pu_dock_dismissed"
  });

  function isActiveJob(job) {
    return !!(job && ACTIVE_JOB_PHASES.includes(job.phase));
  }

  function isStaleJob(job, now, thresholdMs) {
    if (!isActiveJob(job)) return false;
    const at = Number(job.updatedAt) || 0;
    return (now || Date.now()) - at > (thresholdMs == null ? 30000 : thresholdMs);
  }

  async function readSettings(storage) {
    try {
      const v = await storage.get(STORAGE_KEYS.settings);
      return core.normalizeSettings(v && v.pu_settings);
    } catch (e) {
      return core.normalizeSettings(null);
    }
  }

  async function readHistory(storage) {
    try {
      const v = await storage.get(STORAGE_KEYS.history);
      const h = v && v.pu_history;
      return h && typeof h === "object" ? h : Object.create(null);
    } catch (e) {
      return Object.create(null);
    }
  }

  /* Read the per-classroom cache written by content.js (D-09), falling back
     to the legacy global record only when it belongs to this classroom. */
  async function readClassroomCache(storage, cid) {
    const keys = ["pu_bridge", "pu_v", "pu_items", "pu_classroomId", "pu_current", "pu_fallback",
      "pu_noAuth", "pu_error", "pu_scannedAt"];
    if (cid) keys.push("pu_items_" + cid, "pu_meta_" + cid);
    const v = await storage.get(keys);
    const out = {
      bridge: v.pu_bridge || null,
      v: v.pu_v == null ? null : v.pu_v,
      classroomId: v.pu_classroomId || null,
      current: v.pu_current || null,
      items: Array.isArray(v.pu_items) ? v.pu_items : [],
      fallback: !!v.pu_fallback,
      noAuth: !!v.pu_noAuth,
      error: v.pu_error || null,
      scannedAt: Number(v.pu_scannedAt) || 0
    };
    if (cid && Array.isArray(v["pu_items_" + cid])) {
      const meta = v["pu_meta_" + cid] || {};
      out.items = v["pu_items_" + cid];
      out.bridge = meta.bridge || v.pu_bridge || null;
      out.v = meta.v == null ? null : meta.v;
      out.classroomId = meta.classroomId || cid;
      out.current = meta.current || null;
      out.fallback = !!meta.fallback;
      out.noAuth = !!meta.noAuth;
      out.error = meta.error || null;
      out.scannedAt = Number(meta.scannedAt) || 0;
    } else if (cid && v.pu_classroomId && v.pu_classroomId !== cid) {
      out.items = [];
      out.current = null;
    }
    return out;
  }

  async function readSchema(storage) {
    try {
      const v = await storage.get(STORAGE_KEYS.schema);
      return core.migrateSchema({ schema: v && v.pu_schema }).schema;
    } catch (e) {
      return SCHEMA_VERSION;
    }
  }

  /* Never delete unrelated keys. Writes are done once for an absent old
     schema; malformed settings are normalised and persisted by the caller. */
  async function ensureSchema(storage) {
    const v = await storage.get(STORAGE_KEYS.schema);
    if (v && Number.isInteger(v.pu_schema) && v.pu_schema >= 1) {
      return core.migrateSchema({ schema: v.pu_schema }).schema;
    }
    try { await storage.set({ [STORAGE_KEYS.schema]: SCHEMA_VERSION }); } catch (e) { /* quota */ }
    return SCHEMA_VERSION;
  }

  /* History is keyed by origin+pathname (signed query strings rotate).
     Never keep tokens or query parameters. */
  function addHistoryEntry(history, item, now) {
    const key = core.historyKey(item.url);
    if (!key) return history;
    const next = Object.assign(Object.create(null), history || {});
    next[key] = {
      name: String(item.display || item.title || "Document").slice(0, 160),
      subject: String(item.subject || "").slice(0, 120),
      topic: String(item.topic || "").slice(0, 120),
      at: Number(now) || Date.now()
    };
    delete next.__proto__;
    return core.pruneHistory(next, core.MAX_HISTORY_ENTRIES);
  }

  function hasHistory(history, url) {
    const key = core.historyKey(url);
    return !!(key && history && Object.prototype.hasOwnProperty.call(history, key));
  }

  function applySettingsPatch(current, patch) {
    const src = Object.assign({}, current || {}, patch || {});
    return core.normalizeSettings(src);
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    ACTIVE_JOB_PHASES: ACTIVE_JOB_PHASES,
    STORAGE_KEYS: STORAGE_KEYS,
    isActiveJob: isActiveJob,
    isStaleJob: isStaleJob,
    readSettings: readSettings,
    readHistory: readHistory,
    readClassroomCache: readClassroomCache,
    readSchema: readSchema,
    ensureSchema: ensureSchema,
    addHistoryEntry: addHistoryEntry,
    hasHistory: hasHistory,
    applySettingsPatch: applySettingsPatch
  };
});

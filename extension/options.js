/* options.js — options page wiring for v2.0.2. */
(function () {
  "use strict";
  const core = globalThis.SuperKCore;
  const schema = globalThis.SuperKSchema;
  const $ = function (id) { return document.getElementById(id); };

  function status(id, message, bad) {
    const el = $(id);
    el.textContent = message;
    el.classList.toggle("bad", !!bad);
  }

  function fill(settings) {
    $("dockEnabled").checked = settings.dockEnabled;
    $("concurrency").value = String(settings.concurrency);
    $("dispatchGapMs").value = String(settings.dispatchGapMs);
    $("skipDownloaded").checked = settings.skipDownloaded;
  }

  async function saveSettings() {
    const next = core.normalizeSettings({
      schema: 1,
      dockEnabled: $("dockEnabled").checked,
      concurrency: $("concurrency").value,
      dispatchGapMs: $("dispatchGapMs").value,
      skipDownloaded: $("skipDownloaded").checked
    });
    try {
      await chrome.storage.local.set({ pu_settings: next });
      fill(next);
      status("settingsStatus", "Settings saved.");
    } catch (e) {
      status("settingsStatus", "Could not save settings: " + core.cleanError(e), true);
    }
  }

  async function resetSettings() {
    const def = core.normalizeSettings(null);
    try {
      await chrome.storage.local.set({ pu_settings: def });
      fill(def);
      status("settingsStatus", "Settings reset to defaults.");
    } catch (e) {
      status("settingsStatus", "Could not reset settings: " + core.cleanError(e), true);
    }
  }

  async function clearHistory() {
    await chrome.storage.local.remove("pu_history");
    status("actionStatus", "Download history cleared.");
  }

  function isCacheKey(key) {
    return key === "pu_items" || key.indexOf("pu_items_") === 0 || key.indexOf("pu_meta_") === 0 ||
      key === "pu_classroomId" || key === "pu_current" || key === "pu_fallback" || key === "pu_noAuth" ||
      key === "pu_error" || key === "pu_scannedAt" || key === "pu_bridge" || key === "pu_v" ||
      key === "pu_job" || key === "pu_job_items" || key === "pu_zip_result";
  }

  async function clearCache() {
    try {
      const all = await chrome.storage.local.get(null);
      const remove = Object.keys(all).filter(isCacheKey);
      if (remove.length) await chrome.storage.local.remove(remove);
      if (chrome.storage.session) {
        const sessionKeys = [];
        if (typeof chrome.storage.session.remove === "function") {
          await chrome.storage.session.remove(["pu_sizes", "pu_dock_dismissed"]);
        }
        void sessionKeys;
      }
      status("actionStatus", "Cached scan data and job progress cleared.");
    } catch (e) {
      status("actionStatus", "Could not clear cache data: " + core.cleanError(e), true);
    }
  }

  function diagnosticsText(job) {
    const manifest = chrome.runtime.getManifest();
    const lines = [
      "SuperK diagnostics",
      "version: " + manifest.version,
      "protocol: " + core.PU_PROTOCOL_VERSION,
      "phase: " + ((job && job.phase) || "idle"),
      "jobKind: " + ((job && job.kind) || "none"),
      "jobCounts: done=" + ((job && job.done) || 0) + "/" + ((job && job.total) || 0) +
        " ok=" + ((job && job.ok) || 0) + " fail=" + ((job && job.fail) || 0),
      "reasonCode: " + ((job && job.reason) || "none"),
      "offscreenSupported: " + (typeof chrome.offscreen !== "undefined"),
      "capturedAt: " + new Date().toISOString()
    ];
    return lines.join("\n");
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }

  async function copyDiagnostics() {
    try {
      const v = await chrome.storage.local.get("pu_job");
      await copyText(diagnosticsText(v && v.pu_job));
      status("actionStatus", "Diagnostics copied. Nothing was uploaded.");
    } catch (e) {
      status("actionStatus", "Could not copy diagnostics: " + core.cleanError(e), true);
    }
  }

  async function init() {
    const manifest = chrome.runtime.getManifest();
    $("optionsVersion").textContent = "v" + manifest.version;
    fill(await schema.readSettings(chrome.storage.local));
    $("saveSettings").addEventListener("click", saveSettings);
    $("resetSettings").addEventListener("click", resetSettings);
    $("clearHistory").addEventListener("click", clearHistory);
    $("clearCache").addEventListener("click", clearCache);
    $("copyDiagnostics").addEventListener("click", copyDiagnostics);
  }

  document.addEventListener("DOMContentLoaded", init);
})();

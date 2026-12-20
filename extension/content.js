/* content.js — isolated world bridge: injects injected.js, relays results to storage.
   v2.0.5 writes per-classroom cache keys in addition to the legacy record so two
   open classroom tabs cannot clobber each other (D-09 / P-12). */
(function () {
  const MSG = "PU_PDFS";
  const PROTOCOL_VERSION = 3;
  const BRIDGE_ID = "3.0.0";
  if (window.__puBridge) return;
  window.__puBridge = true;

  function bridgeAlive() {
    try {
      return typeof chrome !== "undefined" && !!chrome.runtime && !!chrome.runtime.id;
    } catch (e) {
      return false;
    }
  }

  function roomCacheKeys(cid) {
    return { itemsKey: "pu_items_" + cid, metaKey: "pu_meta_" + cid };
  }

  let injected = false;
  try {
    if (bridgeAlive()) {
      const s = document.createElement("script");
      s.src = chrome.runtime.getURL("injected.js");
      s.onload = function () { s.remove(); };
      (document.head || document.documentElement).appendChild(s);
      injected = true;
    }
  } catch (e) { /* dead on arrival — popup will flag the stale tab */ }

  function writeScan(d) {
    const cid = d.classroomId || null;
    const items = Array.isArray(d.items) ? d.items : [];
    const scannedAt = Date.now();
    const payload = {
      pu_bridge: BRIDGE_ID,
      pu_v: d.v || null,
      pu_classroomId: cid,
      pu_current: d.currentSubject || null,
      pu_items: items,
      pu_fallback: !!d.fallback,
      pu_noAuth: !!d.noAuth,
      pu_error: d.error || null,
      pu_scannedAt: scannedAt
    };
    if (cid) {
      const keys = roomCacheKeys(cid);
      payload[keys.itemsKey] = items;
      payload[keys.metaKey] = {
        bridge: BRIDGE_ID,
        v: d.v || null,
        classroomId: cid,
        current: d.currentSubject || null,
        fallback: !!d.fallback,
        noAuth: !!d.noAuth,
        error: d.error || null,
        scannedAt: scannedAt
      };
    }
    try { chrome.storage.local.set(payload).catch(function () {}); } catch (e) { /* invalidated context */ }
    try {
      chrome.runtime.sendMessage({ type: "PU_DONE", count: items.length, classroomId: cid }).catch(function () {});
    } catch (e) { /* noop */ }
  }

  window.addEventListener("message", function (ev) {
    try {
      if (!injected || !bridgeAlive()) return;
      if (ev.source !== window) return;
      const d = ev.data;
      if (!d || d.type !== MSG || d.status !== "done") return;
      writeScan(d);
    } catch (e) { /* dead bridge mid-flight — popup flags the stale tab */ }
  });

  if (bridgeAlive()) {
    chrome.runtime.onMessage.addListener(function (msg, _s, send) {
      try {
        if (msg && msg.type === "PU_RESCAN") {
          window.postMessage({ type: "PU_SCAN" }, "*");
          send({ ok: true });
          return true;
        }
        if (msg && msg.type === "PU_GET") {
          chrome.storage.local.get(
            ["pu_v", "pu_items", "pu_classroomId", "pu_current", "pu_fallback", "pu_noAuth", "pu_error", "pu_scannedAt", "pu_bridge"],
            function (v) { try { send(v); } catch (e) { /* noop */ } }
          );
          return true;
        }
      } catch (e) { /* invalidated mid-call */ }
      return false;
    });
  }
  void PROTOCOL_VERSION;
})();

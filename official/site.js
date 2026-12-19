/* SuperK official site — shared behavior.
   1) Scroll reveal: one-shot fade-up via IntersectionObserver. Never scroll-linked —
      an element is either hidden (not yet reached) or fully visible (once revealed).
      If JS is disabled the CSS never hides anything; if this file fails to load, the
      inline head script un-hides everything after 2.5s (data-reveal-ready handshake).
   2) Download gate: fullscreen layout (terms + Instagram) before any ZIP download. */
(function () {
  "use strict";

  var docEl = document.documentElement;

  /* ---------- 1. scroll reveal ---------- */
  var reveals = [].slice.call(document.querySelectorAll(".reveal"));
  function showAll() {
    for (var i = 0; i < reveals.length; i++) reveals[i].classList.add("is-visible");
  }
  try {
    if (!("IntersectionObserver" in window) || !reveals.length) {
      showAll();
    } else {
      var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            entries[i].target.classList.add("is-visible");
            io.unobserve(entries[i].target);
          }
        }
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0 });
      for (var j = 0; j < reveals.length; j++) io.observe(reveals[j]);
    }
  } catch (err) {
    showAll();
  }
  docEl.setAttribute("data-reveal-ready", "");

  /* ---------- 2. download gate ---------- */
  var ZIP_HREF = "releases/superk-2.0.3.zip";
  var ZIP_NAME = "superk-2.0.3.zip";
  var IG_URL = "https://www.instagram.com/kabali.gamer/";
  var K_TERMS = "superk.gate.terms.v2";
  var K_IG = "superk.gate.instagram.v1";

  function readKey(k) {
    try { return window.localStorage.getItem(k); } catch (e) { return null; }
  }
  function writeKey(k, on) {
    try { if (on) window.localStorage.setItem(k, "1"); else window.localStorage.removeItem(k); } catch (e) {}
  }

  var IC_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 13 4 4L19 7" /></svg>';
  var IC_IG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none" /></svg>';
  var IC_DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11" /><path d="m7 11 5 5 5-5" /><path d="M4 20h16" /></svg>';
  var IC_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12" /><path d="M18 6 6 18" /></svg>';

  var gate = document.createElement("div");
  gate.className = "gate";
  gate.id = "skGate";
  gate.hidden = true;
  gate.setAttribute("role", "dialog");
  gate.setAttribute("aria-modal", "true");
  gate.setAttribute("aria-labelledby", "skGateTitle");
  gate.innerHTML =
    '<div class="gate-top">' +
      '<span class="gate-brand"><img src="assets/logo.svg" alt="" aria-hidden="true" /><b>SuperK</b></span>' +
      '<button class="gate-x" id="skGateX" type="button" aria-label="Close and cancel download">' + IC_X + "</button>" +
    "</div>" +
    '<div class="gate-body">' +
      '<p class="eyebrow">Before you download</p>' +
      '<h2 id="skGateTitle" tabindex="-1">One quick agreement. Then it\u2019s yours.</h2>' +
      '<p class="gate-sub">No account, no email \u2014 just a quick agreement. Accepting the terms unlocks the ZIP button below; the Instagram follow is optional.</p>' +
      '<div class="gate-step" id="skStepTerms">' +
        '<span class="gate-n" aria-hidden="true"><span class="n-num">1</span><span class="n-ok">' + IC_CHECK + "</span></span>" +
        "<div>" +
          "<h3>Accept the terms</h3>" +
          '<label class="fb-check"><input type="checkbox" id="skGateTerms" /><span>I have read and agree to the <a href="terms.html" target="_blank" rel="noopener">Terms &amp; Conditions</a> and the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>' +
        "</div>" +
      "</div>" +
      // Only step 1 (terms) is required; the Instagram follow is optional,
  // so its badge reads "?" rather than a step number.
  '<div class="gate-step" id="skStepIg">' +
        '<span class="gate-n gate-n-opt" aria-hidden="true"><span class="n-num">?</span><span class="n-ok">' + IC_CHECK + "</span></span>" +
        "<div>" +
          '<h3>Follow <span class="gate-handle">@kabali.gamer</span> on Instagram <span class="gate-opt">(optional)</span></h3>' +
          '<p class="gate-hint" id="skIgHint">Optional: opens Instagram in a new tab. Follow if you\u2019d like to support the project \u2014 it is not required.</p>' +
          '<div class="gate-ig-row">' +
            '<a class="btn btn-paper btn-sm gate-follow" id="skGateFollow" href="' + IG_URL + '" target="_blank" rel="noopener">' + IC_IG + "Follow on Instagram</a>" +
            '<span class="gate-done-pill" id="skIgDone">' + IC_CHECK + "Done</span>" +
          "</div>" +
        "</div>" +
      "</div>" +
      '<button class="btn btn-ink gate-dl" id="skGateDl" type="button" aria-disabled="true">' + IC_DL + "<span>Download " + ZIP_NAME + "</span></button>" +
      '<p class="gate-lock" id="skGateLock" aria-live="polite">Accept the terms to unlock the download button.</p>' +
    "</div>";
  document.body.appendChild(gate);

  var xBtn = gate.querySelector("#skGateX");
  var title = gate.querySelector("#skGateTitle");
  var stepTerms = gate.querySelector("#skStepTerms");
  var stepIg = gate.querySelector("#skStepIg");
  var termsBox = gate.querySelector("#skGateTerms");
  var followBtn = gate.querySelector("#skGateFollow");
  var igHint = gate.querySelector("#skIgHint");
  var dlBtn = gate.querySelector("#skGateDl");
  var lockLine = gate.querySelector("#skGateLock");
  var igHintDone = "Thanks \u2014 you can reopen Instagram from this step anytime.";
  var lastFocus = null;
  var passing = false;

  function unlockedNow() { return termsBox.checked; }
  function refresh() {
    stepTerms.classList.toggle("done", termsBox.checked);
    var open = unlockedNow();
    dlBtn.classList.toggle("unlocked", open);
    dlBtn.setAttribute("aria-disabled", open ? "false" : "true");
    lockLine.textContent = open ? "You\u2019re all set \u2014 grab the ZIP." : "Accept the terms to unlock the download button.";
  }
  /* make everything behind the gate non-interactive (a11y + honest modal) */
  function setBackgroundInert(on) {
    var kids = document.body.children;
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (el === gate) continue;
      if (on) {
        el.setAttribute("inert", "");
        el.setAttribute("aria-hidden", "true");
      } else {
        el.removeAttribute("inert");
        el.removeAttribute("aria-hidden");
      }
    }
  }
  function openGate() {
    lastFocus = document.activeElement;
    gate.hidden = false;
    docEl.classList.add("gate-lock");
    var nav = document.querySelector(".links.open");
    if (nav) nav.classList.remove("open");
    refresh();
    setBackgroundInert(true);
    title.focus();
  }
  function closeGate() {
    gate.hidden = true;
    docEl.classList.remove("gate-lock");
    setBackgroundInert(false);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function startDownload() {
    passing = true;
    var a = document.createElement("a");
    a.href = ZIP_HREF;
    a.download = ZIP_NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
    passing = false;
    closeGate();
    document.dispatchEvent(new CustomEvent("superk:download"));
  }

  /* restore remembered progress (per browser, localStorage) */
  if (readKey(K_TERMS)) termsBox.checked = true;
  if (readKey(K_IG)) {
    stepIg.classList.add("done");
    igHint.textContent = igHintDone;
  }
  refresh();

  termsBox.addEventListener("change", function () {
    writeKey(K_TERMS, termsBox.checked);
    refresh();
  });
  followBtn.addEventListener("click", function () {
    writeKey(K_IG, true);
    stepIg.classList.add("done");
    igHint.textContent = igHintDone;
    refresh();
  });
  xBtn.addEventListener("click", closeGate);
  dlBtn.addEventListener("click", function () {
    if (!unlockedNow()) {
      if (!termsBox.checked) termsBox.focus();
      else followBtn.focus();
      return;
    }
    startDownload();
  });
  document.addEventListener("click", function (e) {
    if (passing || !e.target || !e.target.closest) return;
    var link = e.target.closest('a[href*="' + ZIP_HREF + '"]');
    if (!link) return;
    e.preventDefault();
    openGate();
  });
  document.addEventListener("keydown", function (e) {
    if (gate.hidden) return;
    if (e.key === "Escape") { closeGate(); return; }
    if (e.key !== "Tab") return;
    var focusables = gate.querySelectorAll("a[href], button:not([disabled]), input:not([disabled])");
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === title)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
})();

/* SuperK view counter — privacy-preserving per-page totals.
   One +1 per page load into pageStats/{slug}. No cookies, no identifiers.
   Lazy-loads the Firestore SDK after window load so render is unaffected;
   every failure is silent by design (blockers, offline, denied writes). */
(function () {
  "use strict";
  try {
    var path = (window.location.pathname || "/").toLowerCase();
    if (path.indexOf("shiva-777-kd") !== -1) return;
    if (!/^https?:$/.test(window.location.protocol)) return;
    var slug = "index";
    if (path.indexOf("feedback") !== -1) slug = "feedback";
    else if (path.indexOf("updates") !== -1) slug = "updates";
    else if (path.indexOf("story") !== -1) slug = "story";
    else if (path.indexOf("installation") !== -1) slug = "installation";
    else if (path.indexOf("terms") !== -1) slug = "terms";
    else if (path.indexOf("privacy") !== -1) slug = "privacy";
    else if (path.indexOf("cookies") !== -1) slug = "cookies";
    else if (path.indexOf("coffee") !== -1) slug = "coffee";

    var FB = {
      apiKey: "AIzaSyCd6YhayL6gAgnMXGV4s00asli8b1hbI3gw",
      authDomain: "superk-official.firebaseapp.com",
      projectId: "superk-official",
      storageBucket: "superk-official.firebasestorage.app",
      messagingSenderId: "486363490825",
      appId: "1:486363490825:web:ad14cf58a120f8b32ae6d8"
    };

    function send() {
      try {
        if (!window.firebase || !firebase.firestore) return;
        if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(FB);
        firebase.firestore().collection("pageStats").doc(slug).set({
          total: firebase.firestore.FieldValue.increment(1),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).catch(function () {});
      } catch (e) {}
    }

    function load() {
      try {
        if (window.firebase && firebase.firestore) { send(); return; }
        var s1 = document.createElement("script");
        s1.src = "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js";
        s1.async = true;
        s1.onload = function () {
          var s2 = document.createElement("script");
          s2.src = "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js";
          s2.async = true;
          s2.onload = send;
          s2.onerror = function () {};
          document.head.appendChild(s2);
        };
        s1.onerror = function () {};
        document.head.appendChild(s1);
      } catch (e) {}
    }

    if (document.readyState === "complete") setTimeout(load, 1500);
    else window.addEventListener("load", function () { setTimeout(load, 1500); });
  } catch (e) {}
})();

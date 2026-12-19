/* SuperK Desk — private console.
   Sign-in guard + reports inbox + page-view totals.
   Safety rules: session-only persistence, no inline HTML building
   (every user value goes through textContent), no raw error codes
   shown (one generic message), all sign-outs wipe state via reload. */
(function () {
  "use strict";

  var SUPERK_FB = {
    apiKey: "AIzaSyD2he1OP2CEUw-M0-uwNjsX0EeKKTlqV_Y",
    authDomain: "superk-official.firebaseapp.com",
    projectId: "superk-official",
    storageBucket: "superk-official.firebasestorage.app",
    messagingSenderId: "486363490825",
    appId: "1:486363490825:web:ad14cf58a120f8b32ae6d8"
  };

  function $(id) { return document.getElementById(id); }

  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }

  function fmtDate(ts) {
    try {
      if (!ts || !ts.toDate) return "—";
      return ts.toDate().toLocaleString();
    } catch (e) { return "—"; }
  }

  function escCsv(v) {
    var s = (v === null || v === undefined) ? "" : String(v);
    if (/^[=+\-@\t\r\n]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  /* ---------- init ---------- */
  var auth = null, db = null;
  try {
    if (!window.firebase) throw new Error("sdk");
    if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(SUPERK_FB);
    auth = firebase.auth();
    db = firebase.firestore();
    try { db.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (e) {}
    auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).catch(function () {});
  } catch (e) {
    var se = $("signErr");
    if (se) { se.textContent = "The desk could not start (blocked scripts or offline). Try again with blockers off."; se.hidden = false; }
    return;
  }

  var viewSign = $("viewSign"), viewDesk = $("viewDesk");
  try { $("dkBuild").textContent = "build 2026-10-24d"; } catch (e) {}
  var signForm = $("signForm"), signErr = $("signErr"), coolErr = $("coolErr");
  var dkEmail = $("dkEmail"), dkPass = $("dkPass"), dkSend = $("dkSend");

  var failCount = 0, coolUntil = 0, coolTimer = null;

  function genericFail() {
    failCount++;
    if (failCount >= 3) {
      coolUntil = Date.now() + 30000;
      tickCool();
    }
  }
  function tickCool() {
    if (coolTimer) { clearInterval(coolTimer); coolTimer = null; }
    function paint() {
      var left = Math.ceil((coolUntil - Date.now()) / 1000);
      if (left <= 0) {
        coolErr.hidden = true;
        dkSend.disabled = false;
        return;
      }
      coolErr.textContent = "Too many tries. Wait " + left + "s, then try once more.";
      coolErr.hidden = false;
      dkSend.disabled = true;
      coolTimer = setTimeout(paint, 1000);
    }
    paint();
  }

  /* show / hide password */
  $("dkShow").addEventListener("click", function () {
    var show = dkPass.type === "password";
    dkPass.type = show ? "text" : "password";
    this.textContent = show ? "Hide" : "Show";
    this.setAttribute("aria-pressed", show ? "true" : "false");
    dkPass.focus();
  });
  dkPass.addEventListener("keyup", function (e) {
    try { $("dkCaps").hidden = !(e.getModifierState && e.getModifierState("CapsLock")); }
    catch (err) {}
  });
  dkPass.addEventListener("input", function () {
    var v = dkPass.value;
    $("dkSpace").hidden = !(v && /^\s|\s$/.test(v));
  });

  signForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (Date.now() < coolUntil) return;
    signErr.hidden = true;
    var email = dkEmail.value.trim().toLowerCase();
    var pw = dkPass.value;
    if (!email || !pw) {
      signErr.textContent = "Enter the email and password.";
      signErr.hidden = false;
      return;
    }
    dkSend.disabled = true;
    dkSend.textContent = "Signing in…";
    auth.signInWithEmailAndPassword(email, pw).then(function () {
      dkPass.value = "";
    }).catch(function (ex) {
      genericFail();
      var code = String((ex && ex.code) || "");
      if (code === "auth/network-request-failed") {
        signErr.textContent = "Can't reach the sign-in service. Check your connection, turn off blockers or VPN for this page, then try again.";
      } else {
        signErr.textContent = "Sign-in failed. Check the email and password, then try again."
          + (failCount >= 2 ? " Tip: press Show and verify every character — extra spaces count too." : "");
      }
      signErr.hidden = false;
    }).then(function () {
      dkSend.textContent = "Sign in";
      if (Date.now() < coolUntil) { tickCool(); } else { dkSend.disabled = false; }
    });
  });

  /* ---------- auth guard ---------- */
  var deskLive = false, myUid = "", myEmail = "";
  var cache = [], lastDoc = null, endReached = false, loading = false;
  var pageGen = 0, visitsGen = 0;
  var current = null; // {id, d}
  var PAGE = 100;

  auth.onAuthStateChanged(function (user) {
    if (!user) { showSign(); return; }
    resolveDesk(user);
  });

  function showSign() {
    deskLive = false;
    viewDesk.hidden = true;
    viewSign.hidden = false;
  }

  function resolveDesk(user) {
    signErr.hidden = true;
    user.reload().then(function () {
      var fresh = auth.currentUser;
      if (!fresh) { showSign(); return; }
      if (!fresh.emailVerified) {
        fresh.sendEmailVerification().catch(function () {});
        return auth.signOut().then(function () {
          signErr.textContent = "This sign-in is not verified yet. Check your inbox for the verify link, then sign in again.";
          signErr.hidden = false;
          showSign();
        });
      }
      return db.collection("deskAccess").doc(fresh.uid).get().then(function (snap) {
        var ok = snap.exists && snap.data() && snap.data().role === "owner";
        if (!ok) {
          return auth.signOut().then(function () {
            signErr.textContent = "No access for this sign-in.";
            signErr.hidden = false;
            showSign();
          });
        }
        myUid = fresh.uid;
        myEmail = fresh.email || "";
        enterDesk();
      });
    }).catch(function () {
      auth.signOut().catch(function () {});
      signErr.textContent = "Could not confirm access. Try again.";
      signErr.hidden = false;
      showSign();
    });
  }

  function enterDesk() {
    deskLive = true;
    viewSign.hidden = true;
    viewDesk.hidden = false;
    $("dkWho").textContent = myEmail;
    $("deskTitle").focus();
    resetIdle();
    refreshAll();
  }

  $("dkOut").addEventListener("click", function () {
    auth.signOut().catch(function () {}).then(function () { window.location.reload(); });
  });

  /* ---------- reports ---------- */
  function baseQuery() {
    var q = db.collection("feedback").orderBy("createdAt", "desc").limit(PAGE);
    if (lastDoc) q = db.collection("feedback").orderBy("createdAt", "desc").startAfter(lastDoc).limit(PAGE);
    return q;
  }

  function refreshAll() {
    cache = []; lastDoc = null; endReached = false;
    // A refresh can race an in-flight page request or a slow "Load more".
    // Bump the generation and ignore every response that belongs to the old
    // list; clearing `loading` lets the fresh first page start immediately.
    pageGen++;
    loading = false;
    fetchPage(true);
    loadVisits();
  }

  $("btnRefresh").addEventListener("click", refreshAll);

  function fetchPage(first) {
    if (loading || endReached) return;
    loading = true;
    var gen = pageGen;
    var le = $("listErr");
    le.hidden = true;
    baseQuery().get().then(function (snap) {
      if (gen !== pageGen) return;
      snap.forEach(function (doc) { cache.push({ id: doc.id, d: doc.data() }); });
      if (snap.docs.length) lastDoc = snap.docs[snap.docs.length - 1];
      if (snap.docs.length < PAGE) endReached = true;
      $("more").hidden = endReached;
      renderList();
    }).catch(function () {
      if (gen !== pageGen) return;
      le.textContent = "Could not load reports. Check the connection, then Refresh.";
      le.hidden = false;
    }).then(function () { if (gen === pageGen) loading = false; });
  }

  $("more").addEventListener("click", function () { fetchPage(false); });

  ["q", "fType", "fStatus", "fRating"].forEach(function (id) {
    $(id).addEventListener("input", renderList);
    $(id).addEventListener("change", renderList);
  });

  function statusOf(d) {
    return (d && typeof d.status === "string" && d.status) ? d.status : "new";
  }

  function filtered() {
    var q = $("q").value.trim().toLowerCase();
    var ft = $("fType").value, fs = $("fStatus").value, fr = $("fRating").value;
    return cache.filter(function (r) {
      var d = r.d;
      if (ft && d.type !== ft) return false;
      if (fs && statusOf(d) !== fs) return false;
      if (fr !== "") {
        var want = parseInt(fr, 10);
        var got = (typeof d.rating === "number") ? d.rating : 0;
        if (got !== want) return false;
      }
      if (q) {
        var hay = [d.name, d.email, d.phone, d.message, r.id].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderList() {
    var list = $("list");
    list.replaceChildren();
    var rows = filtered();
    var cNew = 0, cOpen = 0, cRes = 0;
    cache.forEach(function (r) {
      var s = statusOf(r.d);
      if (s === "new") cNew++;
      else if (s === "open") cOpen++;
      else if (s === "resolved") cRes++;
    });
    $("statTotal").textContent = String(cache.length);
    $("statNew").textContent = String(cNew);
    $("statOpen").textContent = String(cOpen);
    $("statResolved").textContent = String(cRes);
    if (!rows.length) {
      list.appendChild(mk("div", "dk-empty", cache.length ? "Nothing matches these filters." : "No reports yet."));
      return;
    }
    rows.forEach(function (r) {
      var d = r.d;
      var box = mk("div", "dk-cardbox");
      var b = mk("button", "dk-item");
      b.type = "button";
      var row = mk("div", "dk-item-row");
      row.appendChild(mk("span", "dk-pill", d.type || "—"));
      var st = statusOf(d);
      row.appendChild(mk("span", "dk-pill st-" + st, st));
      var right = mk("span", "dk-right");
      if (typeof d.rating === "number" && d.rating > 0) {
        var stars = mk("span", "dk-stars");
        stars.setAttribute("aria-label", d.rating + " out of 5 stars");
        stars.appendChild(mk("span", null, "★".repeat(d.rating)));
        stars.appendChild(mk("span", "off", "☆".repeat(5 - d.rating)));
        right.appendChild(stars);
      }
      right.appendChild(mk("span", "dk-date", fmtDate(d.createdAt)));
      row.appendChild(right);
      b.appendChild(row);
      var nm = (d.name || "").trim();
      b.appendChild(mk("div", "dk-name" + (nm ? "" : " unknown"), nm || "Name not given"));
      var contact = d.email || "—";
      if (d.phone) contact += " · " + d.phone;
      b.appendChild(mk("div", "dk-mail", contact));
      b.appendChild(mk("p", "dk-ex", d.message || ""));
      b.addEventListener("click", function () { openDetail(r); });
      box.appendChild(b);
      var copyrow = mk("div", "dk-copyrow");
      var cE = mk("button", "dk-copy", "Copy email");
      cE.type = "button";
      if (!d.email) { cE.disabled = true; }
      else cE.addEventListener("click", function () { copyText(d.email, cE, "Copy email"); });
      var cM = mk("button", "dk-copy", "Copy message");
      cM.type = "button";
      if (!d.message) { cM.disabled = true; }
      else cM.addEventListener("click", function () { copyText(d.message, cM, "Copy message"); });
      copyrow.appendChild(cE);
      copyrow.appendChild(cM);
      box.appendChild(copyrow);
      list.appendChild(box);
    });
  }

  /* ---------- detail ---------- */
  var dlg = $("dlg"), dErr = $("dErr");
  var lastFocus = null;

  function openDetail(r) {
    current = r;
    lastFocus = document.activeElement;
    dErr.hidden = true;
    var d = r.d;
    $("dTitle").textContent = "Report · " + (d.type || "—");
    $("dMeta").textContent = r.id + " · " + fmtDate(d.createdAt);
    $("dMsg").textContent = d.message || "";
    var dl = $("dContact");
    dl.replaceChildren();
    function pair(k, v) {
      dl.appendChild(mk("dt", null, k));
      dl.appendChild(mk("dd", null, v === undefined || v === null || v === "" ? "—" : v));
    }
    pair("name", d.name);
    pair("email", d.email);
    pair("phone", d.phone);
    pair("issues", (d.issues || []).join(", "));
    pair("browser", d.browser);
    pair("platform", d.platform);
    pair("ext version", d.extVersion);
    pair("page", d.page);
    pair("rating", (typeof d.rating === "number") ? String(d.rating) : "—");
    pair("kept until", fmtDate(d.expireAt));
    pair("state", statusOf(d));
    var shot = $("dShot"), shotWrap = $("dShotWrap");
    if (typeof d.screenshot === "string" && /^https:\/\//i.test(d.screenshot)) {
      shot.href = d.screenshot;
      shot.textContent = "Open screenshot link";
      shotWrap.hidden = false;
    } else {
      shotWrap.hidden = true;
      shot.removeAttribute("href");
    }
    $("dStatus").value = statusOf(d);
    $("dNotes").value = (typeof d.deskNotes === "string") ? d.deskNotes : "";
    var del = $("dDelete");
    del.textContent = "Delete";
    del.classList.remove("armed");
    dlg.hidden = false;
    $("dStatus").focus();
  }

  function closeDetail() {
    dlg.hidden = true;
    current = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  $("dClose").addEventListener("click", closeDetail);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !dlg.hidden) closeDetail();
  });

  $("dSave").addEventListener("click", function () {
    if (!current) return;
    dErr.hidden = true;
    var notes = $("dNotes").value;
    if (notes.length > 2000) {
      dErr.textContent = "Notes are over the 2000 limit.";
      dErr.hidden = false;
      return;
    }
    var ref = db.collection("feedback").doc(current.id);
    ref.update({
      status: $("dStatus").value,
      deskNotes: notes,
      reviewedAt: firebase.firestore.FieldValue.serverTimestamp(),
      reviewedBy: myUid
    }).then(function () {
      current.d.status = $("dStatus").value;
      current.d.deskNotes = notes;
      renderList();
      closeDetail();
    }).catch(function () {
      dErr.textContent = "Save failed. Check the connection and try again.";
      dErr.hidden = false;
    });
  });

  $("dDelete").addEventListener("click", function () {
    if (!current) return;
    var del = $("dDelete");
    if (!del.classList.contains("armed")) {
      del.textContent = "Confirm delete";
      del.classList.add("armed");
      return;
    }
    dErr.hidden = true;
    var id = current.id;
    db.collection("feedback").doc(id).delete().then(function () {
      cache = cache.filter(function (r) { return r.id !== id; });
      renderList();
      closeDetail();
    }).catch(function () {
      dErr.textContent = "Delete failed. Check the connection and try again.";
      dErr.hidden = false;
    });
  });

  $("dCopy").addEventListener("click", function () {
    if (!current || !current.d.email) return;
    var done = function () { $("dCopy").textContent = "Copied"; setTimeout(function () { $("dCopy").textContent = "Copy email"; }, 1500); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(current.d.email).then(done).catch(function () { fallbackCopy(current.d.email, done); });
      } else fallbackCopy(current.d.email, done);
    } catch (e) { fallbackCopy(current.d.email, done); }
  });

  $("dCopyMsg").addEventListener("click", function () {
    if (!current || !current.d.message) return;
    copyText(current.d.message, $("dCopyMsg"), "Copy message");
  });

  function copyText(text, btn, label) {
    if (!text) return;
    var done = function () {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = label; }, 1500);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
      } else fallbackCopy(text, done);
    } catch (e) { fallbackCopy(text, done); }
  }

  function fallbackCopy(text, done) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      done();
    } catch (e) {}
  }

  $("dReply").addEventListener("click", function () {
    if (!current || !current.d.email) return;
    var d = current.d;
    var sub = "Re: your SuperK report (" + (d.type || "feedback") + ")";
    var body = "Hi " + (d.name || "there") + ",\n\nThanks for writing in about SuperK. ";
    window.location.href = "mailto:" + d.email + "?subject=" + encodeURIComponent(sub) + "&body=" + encodeURIComponent(body);
  });

  /* ---------- CSV ---------- */
  $("btnCsv").addEventListener("click", function () {
    var rows = filtered();
    if (!rows.length) return;
    var head = ["id", "type", "state", "name", "email", "phone", "message", "issues",
      "browser", "platform", "extVersion", "screenshot", "rating", "page",
      "createdAt", "expireAt", "notes", "reviewedAt", "reviewedBy"];
    var lines = [head.map(escCsv).join(",")];
    rows.forEach(function (r) {
      var d = r.d;
      lines.push([
        r.id, d.type || "", statusOf(d), d.name || "", d.email || "", d.phone || "",
        d.message || "", (d.issues || []).join("; "), d.browser || "", d.platform || "",
        d.extVersion || "", d.screenshot || "",
        (typeof d.rating === "number") ? d.rating : "",
        d.page || "", fmtDate(d.createdAt), fmtDate(d.expireAt),
        d.deskNotes || "", fmtDate(d.reviewedAt), d.reviewedBy || ""
      ].map(escCsv).join(","));
    });
    var blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    var stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    a.href = URL.createObjectURL(blob);
    a.download = "superk-reports-" + stamp + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });

  /* ---------- visits ---------- */
  function loadVisits() {
    var gen = ++visitsGen;
    var ve = $("visErr");
    ve.hidden = true;
    db.collection("pageStats").get().then(function (snap) {
      if (gen !== visitsGen) return;
      var body = $("visitsBody");
      body.replaceChildren();
      var total = 0, rows = [];
      snap.forEach(function (doc) {
        var d = doc.data() || {};
        var n = (typeof d.total === "number") ? d.total : 0;
        total += n;
        rows.push({ slug: doc.id, total: n, when: d.updatedAt });
      });
      rows.sort(function (a, b) { return b.total - a.total; });
      $("statVisits").textContent = String(total);
      if (!rows.length) {
        var tr = document.createElement("tr");
        tr.appendChild(mk("td", null, "No counts yet — they appear after real page loads."));
        tr.appendChild(mk("td", "num", "—"));
        tr.appendChild(mk("td", null, "—"));
        body.appendChild(tr);
        return;
      }
      rows.forEach(function (r) {
        var tr2 = document.createElement("tr");
        tr2.appendChild(mk("td", null, r.slug));
        tr2.appendChild(mk("td", "num", String(r.total)));
        tr2.appendChild(mk("td", null, fmtDate(r.when)));
        body.appendChild(tr2);
      });
    }).catch(function () {
      if (gen !== visitsGen) return;
      ve.textContent = "Could not load view counts.";
      ve.hidden = false;
    });
  }

  /* ---------- idle lock: 20 min quiet, 60 s warning ---------- */
  var IDLE_MS = 20 * 60 * 1000, WARN_MS = 60 * 1000;
  var idleT = null, warnT = null, countT = null;

  function resetIdle() {
    if (!deskLive) return;
    if (idleT) clearTimeout(idleT);
    if (warnT) clearTimeout(warnT);
    if (countT) clearInterval(countT);
    $("idleDlg").hidden = true;
    var chip = $("dkIdle");
    chip.hidden = true;
    idleT = setTimeout(showWarn, IDLE_MS);
  }

  function showWarn() {
    var left = 60;
    $("idleCount").textContent = String(left);
    $("idleDlg").hidden = false;
    $("dkIdle").hidden = false;
    countT = setInterval(function () {
      left--;
      if (left <= 0) {
        clearInterval(countT);
        auth.signOut().catch(function () {}).then(function () { window.location.reload(); });
        return;
      }
      $("idleCount").textContent = String(left);
      $("dkIdle").textContent = "Lock in " + left + "s";
    }, 1000);
    $("dkIdle").textContent = "Lock in 60s";
  }

  ["mousemove", "keydown", "mousedown", "touchstart", "click"].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (!deskLive) return;
      if (!$("idleDlg").hidden) {
        if (e && e.target && (e.target.id === "idleOut")) return;
        resetIdle();
      } else {
        resetIdle();
      }
    }, { passive: true });
  });

  $("idleStay").addEventListener("click", resetIdle);
  $("idleOut").addEventListener("click", function () {
    auth.signOut().catch(function () {}).then(function () { window.location.reload(); });
  });

})();

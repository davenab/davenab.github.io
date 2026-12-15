/* Grammar Self-Correction Trainer: TEST COPY at /grammar-self-correction/test/ (Dec 2026 rework, PR #47).
   Reads the live app's data and texts. Delete this folder when the rework goes live.
   Plain JavaScript, no framework, no build step. Mode 1 makes no network calls
   except loading this app's own files (codes, links, practice texts). */
(function () {
  "use strict";

  var CFG = window.GSC_CONFIG || {};
  var KEY = CFG.storageKey || "gsc-v1";
  var MAX_WORDS = CFG.maxWords || 150;
  var PREVIEW = /[?&]preview=1(&|$)/.test(location.search);
  var AI_VISIBLE = !!CFG.aiEnabled || PREVIEW;   // Mode 2 is hidden unless switched on, or teacher preview
  var app = document.getElementById("app");

  /* ================= data ================= */
  var D = { codes: [], otherCodes: [], codeMap: {}, links: {}, texts: [], textMap: {}, issues: {}, warm: [] };

  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " " + r.status);
      return r.json();
    });
  }

  function loadData() {
    return Promise.all([getJSON("../data/codes.json"), getJSON("../data/links.json"), getJSON("../texts/index.json")])
      .then(function (res) {
        D.codes = res[0].codes || [];
        D.otherCodes = res[0].otherCodes || [];
        D.codes.forEach(function (c) { D.codeMap[c.code] = c; });
        D.links = (res[1] && res[1].links) || {};
        getJSON("../data/warmup.json").then(function (w) {
          D.warm = ((w && w.items) || []).filter(function (it) { return it.text && it.wrong && it.text.indexOf(it.wrong) !== -1; });
        }).catch(function () { D.issues["warmup.json"] = ["The warm-up file could not be read. Check the commas and brackets."]; });
        var files = (res[2] && res[2].texts) || [];
        return Promise.all(files.map(function (f) {
          return getJSON("../texts/" + f).then(function (t) { return prepareText(t, f); })
            .catch(function () { D.issues[f] = ["This file could not be read. Check the commas and brackets."]; return null; });
        }));
      }).then(function (texts) {
        D.texts = texts.filter(Boolean);
        D.texts.forEach(function (t) { D.textMap[t.id] = t; });
      });
  }

  // Check each error's position. If start/end are missing or wrong, find the wrong words in the text.
  function prepareText(t, file) {
    var issues = [], errs = [], from = 0;
    (t.errors || []).slice().sort(function (a, b) { return (a.start || 0) - (b.start || 0); }).forEach(function (e, i) {
      var s = e.start, en = e.end;
      if (typeof s !== "number" || t.text.slice(s, en) !== e.wrong) {
        var at = t.text.indexOf(e.wrong, from);
        if (at === -1) { issues.push("Error " + (i + 1) + ": the words \"" + e.wrong + "\" are not in the text. It was skipped."); return; }
        if (typeof s === "number") issues.push("Error " + (i + 1) + ": start/end did not match \"" + e.wrong + "\". The app found it at " + at + " instead.");
        s = at; en = at + e.wrong.length;
      }
      if (s < from) { issues.push("Error " + (i + 1) + " overlaps the error before it. It was skipped."); return; }
      if (!D.codeMap[e.code]) issues.push("Error " + (i + 1) + ": the code \"" + e.code + "\" is not in the code list.");
      if (!e.acceptedAnswers || !e.acceptedAnswers.length) issues.push("Error " + (i + 1) + " has no accepted answers.");
      errs.push({ start: s, end: en, wrong: e.wrong, code: e.code, acceptedAnswers: e.acceptedAnswers || [], ruleReminder: e.ruleReminder || "", explanation: e.explanation || "" });
      from = en;
    });
    var words = (t.text.match(/\S+/g) || []).length;
    if (words < 80 || words > 120) issues.push("The text has " + words + " words (aim for 80 to 120).");
    if (errs.length < 6 || errs.length > 8) issues.push("The text has " + errs.length + " errors (aim for 6 to 8).");
    if (issues.length) D.issues[t.id || file] = issues;
    return { id: t.id || file, title: t.title || "Untitled", topic: t.topic || "", level: t.level || "", verified: t.verified === true, text: t.text, errors: errs, file: file };
  }

  /* ================= storage (never required) ================= */
  var STORE_OK = true;
  function blank() { return { v: 1, sessions: [], rules: [], name: "" }; }
  var DB = blank();
  function loadDB() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var d = JSON.parse(raw); if (d && Array.isArray(d.sessions)) { DB = blank(); DB.sessions = d.sessions; DB.rules = Array.isArray(d.rules) ? d.rules : []; DB.name = typeof d.name === "string" ? d.name : ""; } }
      localStorage.setItem(KEY + "-test", "1"); localStorage.removeItem(KEY + "-test");
    } catch (e) { STORE_OK = false; }
  }
  // Saved progress from before the switch to the course codes (2025) is renamed here.
  var OLD_CODES = { VT: "T", VF: "vf", SVA: "sv", Art: "art", Pl: "N", Prep: "prep", WF: "wf", WC: "ww", WO: "wo", X: "/" };
  function migrate() {
    var m = function (c) { return OLD_CODES[c] || c; };
    DB.sessions.forEach(function (ss) {
      (ss.results || []).forEach(function (r) { r.c = m(r.c); });
      if (Array.isArray(ss.focus)) ss.focus = ss.focus.map(m);
    });
    DB.rules.forEach(function (r) { if (Array.isArray(r.c)) r.c = r.c.map(m); });
  }
  function saveDB() { try { localStorage.setItem(KEY, JSON.stringify(DB)); STORE_OK = true; } catch (e) { STORE_OK = false; } }

  /* ================= helpers ================= */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) {
    return String(s || "").replace(/[\u2018\u2019\u0060\u00b4]/g, "'").replace(/[\u201c\u201d]/g, '"')
      .replace(/\s+/g, " ").replace(/\s+([,.;:?!])/g, "$1").trim().toLowerCase();
  }
  function code(c) { return D.codeMap[c] || { code: c, name: c, meaning: "", wrong: "", right: "", rule: "", fullHintEarly: false }; }
  function codeName(c) { return code(c).name; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function today() { try { return new Date().toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return new Date().toDateString(); } }
  function why(text) { return '<p class="why"><b>Why this helps</b>' + esc(text) + "</p>"; }
  function storeNote() { return STORE_OK ? "" : '<p class="notice small">Your browser is not saving progress right now. You can still practise, but your profile will be lost when you close this page.</p>'; }
  function timesDone(id) { return DB.sessions.filter(function (s) { return s.textId === id; }).length; }

  /* ================= routing ================= */
  var route = "";
  function parseRoute() { return (location.hash.replace(/^#\/?/, "").split("/")[0] || "home"); }
  window.addEventListener("hashchange", function () { render(true); });

  function setNav() {
    var nav = document.getElementById("appnav");
    if (AI_VISIBLE && !nav.querySelector('[data-r="mine"]')) {
      var a = document.createElement("a");
      a.href = "#/mine"; a.dataset.r = "mine"; a.textContent = PREVIEW && !CFG.aiEnabled ? "My writing (preview)" : "My own writing";
      nav.insertBefore(a, nav.children[1]);
    }
    nav.querySelectorAll("a").forEach(function (a) {
      var on = a.dataset.r === route || (a.dataset.r === "setup" && (route === "session" || route === "warmup"));
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  function render(routeChanged) {
    var r = parseRoute();
    if (r === "mine" && !AI_VISIBLE) { location.replace("#/"); return; }
    if (r !== "mine") M = null;               // Mode 2: forget the pasted text when the student leaves
    if (r !== "warmup") stopTimer();
    if (r === "session" && !S) { location.replace("#/setup"); return; }
    route = r; setNav();
    var html;
    switch (r) {
      case "setup": html = viewSetup(); break;
      case "session": html = viewSession(S); break;
      case "warmup": html = viewWarmup(); break;
      case "profile": html = viewProfile(); break;
      case "codes": html = viewCodes(); break;
      case "about": html = viewAbout(); break;
      case "mine": html = viewMine(); break;
      case "teacher": html = viewTeacher(); break;
      default: route = "home"; html = viewHome();
    }
    app.innerHTML = '<div class="wrap page">' + html + "</div>";
    if (routeChanged) { window.scrollTo(0, 0); focusHeading(); }
  }
  function focusHeading() { var h = app.querySelector("h1"); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } }
  function rerender(focusSel, scrollTop) {
    render(false);
    if (scrollTop) window.scrollTo(0, 0);
    var el = focusSel && app.querySelector(focusSel);
    if (el) { el.focus({ preventScroll: true }); if (!scrollTop) el.scrollIntoView({ block: "center" }); }
    else if (scrollTop) focusHeading();
  }

  /* ================= views: home, about, codes ================= */
  function viewHome() {
    var n = DB.sessions.length;
    return '<p class="eyebrow">Grammar practice for EAP</p>' +
      '<h1>Find and fix your own <em>grammar errors</em></h1>' +
      '<p class="lead">Your teacher marks errors with codes like T (wrong tense) or art (article). This app helps you practise acting on them. It shows you where an error is. You do the fixing.</p>' +
      '<div class="btnrow"><a class="btn primary" href="#/setup">' + (n ? "Practise again" : "Start practising") + '</a><a class="btn" href="#/warmup">Two-minute warm-up</a><a class="btn" href="#/codes">Open the code key</a></div>' +
      storeNote() +
      '<div class="grid three" style="margin-top:28px">' +
      '<div class="card"><h2>1. Choose</h2><p class="muted">Pick one or two error types, or mixed practice. Then choose how much help you want.</p></div>' +
      '<div class="card"><h2>2. Fix</h2><p class="muted">Correct each error yourself. Ask for a hint only when you need one. Hints start small.</p></div>' +
      '<div class="card"><h2>3. Notice</h2><p class="muted">Write a rule in your own words. Your profile shows which errors you repeat.</p></div>' +
      "</div>" +
      (n ? '<p style="margin-top:20px"><a href="#/profile">See my error profile</a> (' + plural(n, "session") + " so far)</p>" : "") +
      why("When a teacher or an AI tool fixes your errors, you copy the fix and learn little. Finding and fixing errors yourself is the skill university writing needs.");
  }

  function viewAbout() {
    return '<h1>About this app</h1>' +
      '<div class="card"><h2>Hints, not corrections</h2><p>This app shows you where an error is and what type it is. It does not fix the error for you. Fixing your own errors is how you improve, because you have to think about the rule. If you are stuck, the hints give you a little more help each time. The answer comes last.</p></div>' +
      '<div class="card"><h2>Where the practice texts come from</h2><p>The practice paragraphs were drafted with AI and checked by the teacher.</p><p>The app does not use AI when you practise. It compares your answer with a list of answers the teacher expects. If your answer is different, it may still be right, so you decide by comparing it with a model answer.</p></div>' +
      '<div class="card"><h2>What is stored, and where</h2><ul><li>Your results, your saved rules and your error profile are stored only in this browser on this device (localStorage).</li><li>Nothing is sent to a server. There is no sign-in, no tracking and no analytics.</li><li>The teacher pack PDF is made on this device. It goes only where you send it.</li><li>If you use a shared computer, use <b>Clear my data</b> on your profile page when you finish.</li><li>Clearing your browser data also deletes your progress.</li></ul></div>' +
      (AI_VISIBLE ? '<div class="card"><h2>My own writing</h2><p>This part uses an AI service. AI suggestions can be wrong or miss errors. Your pasted text is not saved after the session. Check your course rules before using AI tools on assessed work.</p></div>' : "") +
      '<div class="card"><h2>Made by</h2><p>Dave Nab, EAP teacher. <a href="../apps/">More learning apps</a>.</p></div>';
  }

  function codeId(c) { return "code-" + String(c).replace(/[^A-Za-z0-9]/g, function (ch) { return "_" + ch.charCodeAt(0); }); }
  function codeBlock(c, withLinks) {
    var links = (D.links[c.code] || []);
    return '<section class="code" id="' + esc(codeId(c.code)) + '">' +
      '<h3><span class="codepill">' + esc(c.code) + "</span> " + esc(c.name) + "</h3>" +
      "<p>" + esc(c.meaning) + "</p>" +
      (c.wrong ? '<div class="wr"><p class="w"><span>✗ Wrong</span>' + esc(c.wrong) + '</p><p class="r"><span>✓ Right</span>' + esc(c.right) + "</p></div>" : "") +
      (c.rule ? '<p class="rule"><b>Remember:</b> ' + esc(c.rule) + "</p>" : "") +
      (withLinks && links.length ? '<p class="small"><b>Study more:</b> ' + links.map(function (l) { return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.title) + "</a>"; }).join(" · ") + "</p>" : "") +
      "</section>";
  }
  function viewCodes() {
    return '<h1>Code key</h1><p class="lead">These are the codes your teacher uses. Each one tells you the type of error, not the answer.</p>' +
      '<div class="card">' + D.codes.map(function (c) { return codeBlock(c, true); }).join("") + "</div>" +
      (D.otherCodes.length ? '<h2 style="margin-top:28px">Other codes your teacher uses</h2><p class="muted">These codes are about spelling, style and organisation. They are not practised in this app.</p>' +
        '<div class="card">' + D.otherCodes.map(function (c) { return codeBlock(c, true); }).join("") + "</div>" : "") +
      why("When you know what each code means, you can fix errors in your own writing without waiting for the teacher.");
  }

  /* ================= setup ================= */
  var SETUP = { focus: [], level: "guide", textId: "", cefr: "B2", showTexts: false };
  var LEVEL_NAMES = { guide: "Guide me", sentence: "Show me the sentence", hunt: "Let me hunt" };
  function cefrOK(t) { return SETUP.cefr === "any" || t.level === SETUP.cefr; }

  function activeErrors(t, focus) { return t.errors.filter(function (e) { return !focus.length || focus.indexOf(e.code) !== -1; }); }

  function viewSetup() {
    var f = SETUP.focus;
    var list = D.texts.filter(function (t) { return cefrOK(t) && activeErrors(t, f).length > 0; });
    if (SETUP.textId && !list.some(function (t) { return t.id === SETUP.textId; })) SETUP.textId = "";
    var chips = D.codes.map(function (c) {
      var on = f.indexOf(c.code) !== -1;
      return '<button type="button" class="chip" data-act="focus" data-code="' + esc(c.code) + '" aria-pressed="' + on + '"><b>' + esc(c.code) + "</b> " + esc(c.name) + "</button>";
    }).join("");
    var texts = '<ul class="textlist">' +
      '<li><button type="button" class="tile" data-act="text" data-id="" aria-pressed="' + (!SETUP.textId) + '"><b>Choose one for me</b><span>A text you have practised least.</span></button></li>' +
      list.map(function (t) {
        var n = activeErrors(t, f).length, d = timesDone(t.id);
        return '<li><button type="button" class="tile" data-act="text" data-id="' + esc(t.id) + '" aria-pressed="' + (SETUP.textId === t.id) + '"><b>' + esc(t.title) + "</b><span>" + esc(t.level) + " · " + esc(t.topic) + " · " + plural(n, "error") + " to fix" + (d ? " · done " + plural(d, "time") : "") + "</span></button></li>";
      }).join("") + "</ul>";
    var pickOpen = SETUP.showTexts || !!SETUP.textId;
    var chosen = SETUP.textId && D.textMap[SETUP.textId];
    texts = '<p class="hint-text">' + (chosen ? "Your text: <b>" + esc(chosen.title) + "</b>" : "The app chooses a text you have practised least.") + "</p>" +
      '<details class="pick" id="textPick"' + (pickOpen ? " open" : "") + '><summary>Choose a text yourself (' + list.length + ")</summary>" + texts + "</details>";
    return '<h1>Set up your practice</h1>' +
      '<p class="muted">One session takes about 8 to 12 minutes.</p>' +
      '<fieldset><legend>1. What do you want to practise?</legend>' +
      '<div class="chips" style="margin-bottom:10px"><button type="button" class="chip" data-act="focus" data-code="" aria-pressed="' + (!f.length) + '"><b>Mixed</b> all error types</button></div>' +
      '<p class="hint-text" id="focusHelp">Or choose one or two codes:</p>' +
      '<div class="chips" aria-describedby="focusHelp">' + chips + "</div>" +
      (f.length === 2 ? '<p class="hint-text">You have chosen two codes. Tap one again to remove it.</p>' : "") +
      "</fieldset>" +
      '<fieldset><legend>2. How much help do you want?</legend><div class="tiles three">' +
      '<button type="button" class="tile" data-act="level" data-level="guide" aria-pressed="' + (SETUP.level === "guide") + '"><b>Guide me</b><span>The errors are marked from the start.</span></button>' +
      '<button type="button" class="tile" data-act="level" data-level="sentence" aria-pressed="' + (SETUP.level === "sentence") + '"><b>Show me the sentence</b><span>The sentences with errors are marked. You find the wrong words.</span></button>' +
      '<button type="button" class="tile" data-act="level" data-level="hunt" aria-pressed="' + (SETUP.level === "hunt") + '"><b>Let me hunt</b><span>First, you find the errors. Then you see what you found and missed.</span></button>' +
      "</div></fieldset>" +
      '<fieldset><legend>3. Which level?</legend><div class="chips">' +
      [["B1", "B1 intermediate"], ["B2", "B2 upper-intermediate"], ["C1", "C1 advanced"], ["any", "Any level"]].map(function (l) {
        return '<button type="button" class="chip" data-act="cefr" data-cefr="' + l[0] + '" aria-pressed="' + (SETUP.cefr === l[0]) + '">' + l[1] + "</button>";
      }).join("") + "</div></fieldset>" +
      (f.length
        ? '<fieldset><legend>4. What you get</legend><p class="notice">' + setCount(f) + " sentences with " + (f.length === 2 ? "these errors" : "this error") + ", taken from different texts and topics.</p></fieldset>" +
          '<div class="btnrow"><button type="button" class="btn primary" data-act="start"' + (setCount(f) ? "" : " disabled") + ">Start</button></div>"
        : '<fieldset><legend>4. Which text?</legend>' + (list.length ? texts : '<p class="notice">No texts found for this level.</p>') + "</fieldset>" +
          '<div class="btnrow"><button type="button" class="btn primary" data-act="start"' + (list.length ? "" : " disabled") + ">Start</button></div>") +
      '<p style="margin-top:16px">Short on time? <a href="#/warmup">Try a two-minute warm-up</a>.</p>' +
      why("Practising one or two error types at a time helps you notice the same pattern again and again.");
  }

  /* ---------- focused practice: a set of sentences with the chosen code(s) ----------
     Each text has only about one error of each type, so a chosen code gives SET_SIZE sentences instead:
     sentences cut from the practice texts (other errors in them corrected) and warm-up sentences. */
  var SET_SIZE = 8;
  var SENT_RE = /[^.!?]+[.!?]+["')]*\s*|[^.!?]+$/g;
  function sentenceItems(c) {
    var out = [];
    D.texts.forEach(function (t) {
      var spans = [], m; SENT_RE.lastIndex = 0;
      while ((m = SENT_RE.exec(t.text))) spans.push([m.index, m.index + m[0].replace(/\s+$/, "").length]);
      t.errors.forEach(function (e, k) {
        if (e.code !== c) return;
        var a = spans.filter(function (sp) { return e.start < sp[1] && e.end > sp[0]; });
        if (!a.length) return;
        var s0 = a[0][0], s1 = a[a.length - 1][1];
        if (t.errors.some(function (o) { return o !== e && o.start < s1 && o.end > s0 && (o.start < s0 || o.end > s1); })) return;
        var txt = "", pos = s0, at = -1;
        t.errors.forEach(function (o) {
          if (o.start < s0 || o.end > s1) return;
          txt += t.text.slice(pos, o.start);
          if (o === e) { at = txt.length; txt += o.wrong; } else txt += o.acceptedAnswers[0] || o.wrong;
          pos = o.end;
        });
        txt += t.text.slice(pos, s1);
        out.push({ key: t.id + ":" + k, level: t.level, text: txt.trim(), at: at - (txt.length - txt.replace(/^\s+/, "").length), wrong: e.wrong, code: c,
          acceptedAnswers: e.acceptedAnswers, ruleReminder: e.ruleReminder, explanation: e.explanation });
      });
    });
    return out;
  }
  function warmItems(c) {
    return D.warm.filter(function (it) { return it.code === c; }).map(function (it) {
      return { key: it.id, level: "", text: it.text, at: it.text.indexOf(it.wrong), wrong: it.wrong, code: c,
        acceptedAnswers: it.acceptedAnswers || [], ruleReminder: code(c).rule, explanation: it.explanation || "" };
    });
  }
  function setPool(c) {
    var fromTexts = sentenceItems(c);
    var mine = fromTexts.filter(function (x) { return SETUP.cefr === "any" || x.level === SETUP.cefr; });
    var other = fromTexts.filter(function (x) { return mine.indexOf(x) === -1; });
    return shuffle(mine).concat(shuffle(warmItems(c)), shuffle(other));
  }
  function setCount(focus) {
    var n = 0; focus.forEach(function (c) { n += sentenceItems(c).length + warmItems(c).length; });
    return Math.min(SET_SIZE, n);
  }
  function buildSet(focus) {
    var pools = focus.map(setPool), items = [], k = 0;
    while (items.length < SET_SIZE && pools.some(function (p) { return p.length; })) {   // take in turn from each code
      var p = pools[k % pools.length]; if (p.length) items.push(p.shift()); k++;
    }
    if (!items.length) return null;
    items = shuffle(items);
    var text = "", errors = [];
    items.forEach(function (it, i) {
      if (i) text += "\n\n";   // a blank line between sentences
      errors.push({ start: text.length + it.at, end: text.length + it.at + it.wrong.length, wrong: it.wrong, code: it.code,
        acceptedAnswers: it.acceptedAnswers, ruleReminder: it.ruleReminder, explanation: it.explanation });
      text += it.text;
    });
    return { id: "set-" + focus.join("+"), title: focus.map(codeName).join(" + ") + ": " + items.length + " sentences", topic: "Sentences from different texts",
      level: SETUP.cefr === "any" ? "" : SETUP.cefr, verified: true, text: text, errors: errors, isSet: true };
  }

  function pickText(focus) {
    var list = D.texts.filter(function (t) { return cefrOK(t) && activeErrors(t, focus).length > 0; });
    if (!list.length) return null;
    list.sort(function (a, b) { return (timesDone(a.id) - timesDone(b.id)) || (activeErrors(b, focus).length - activeErrors(a, focus).length); });
    var best = list.filter(function (t) { return timesDone(t.id) === timesDone(list[0].id) && activeErrors(t, focus).length === activeErrors(list[0], focus).length; });
    return best[Math.floor(Math.random() * best.length)];
  }

  /* ================= session model (used by Mode 1 and Mode 2) ================= */
  var S = null;   // Mode 1 session
  var M = null;   // Mode 2 session (memory only, never stored)

  // Build the text the student sees. In focus mode, errors of other types are already corrected.
  function buildSession(t, focus, level, mode) {
    var display = "", errs = [], pos = 0, n = 0;
    t.errors.forEach(function (e) {
      display += t.text.slice(pos, e.start);
      var active = !focus.length || focus.indexOf(e.code) !== -1;
      if (active) {
        n++;
        errs.push({ n: n, ds: display.length, de: display.length + e.wrong.length, wrong: e.wrong, code: e.code,
          acceptedAnswers: e.acceptedAnswers, ruleReminder: e.ruleReminder, explanation: e.explanation,
          level: mode === "ai" ? 1 : 2, tries: 0, status: "open", outcome: null, answer: e.wrong, final: null, self: false, found: false });
        display += e.wrong;
      } else display += e.acceptedAnswers[0] || e.wrong;
      pos = e.end;
    });
    display += t.text.slice(pos);
    var tokens = [], m, re = /\S+/g;
    while ((m = re.exec(display))) tokens.push({ s: m.index, e: m.index + m[0].length, w: m[0] });
    var sents = [], sm, sre = /[^.!?]+[.!?]+["')]*\s*|[^.!?]+$/g;
    while ((sm = sre.exec(display))) {
      var st = sm.index, en = sm.index + sm[0].replace(/\s+$/, "").length;
      sents.push({ s: st, e: en, n: errs.filter(function (x) { return x.ds >= st && x.ds < en; }).length });
    }
    return { mode: mode, text: t, focus: focus.slice(), level: level, display: display, errs: errs, tokens: tokens, sents: sents,
      taps: {}, stage: mode === "ai" || level === "guide" ? "fix" : "hunt", cur: 0, recorded: false, ruleSaved: false };
  }

  function chunks(X, finalText) {
    // split the display text into plain parts and error parts
    var out = [], pos = 0;
    X.errs.forEach(function (e, i) {
      if (e.ds > pos) out.push({ t: X.display.slice(pos, e.ds), s: pos });
      out.push({ i: i, t: finalText ? (e.final != null ? e.final : e.wrong) : e.wrong });
      pos = e.de;
    });
    if (pos < X.display.length) out.push({ t: X.display.slice(pos), s: pos });
    return out;
  }

  // Join plain parts and marks. Punctuation right after a mark stays on the same line as the mark,
  // so a line never starts with "." or ",".
  function glue(parts, markFn) {
    var html = "";
    parts.forEach(function (c, k) {
      if (c.i != null) {
        var next = parts[k + 1], m = next && next.i == null && /^[.,;:!?)\]]+/.exec(next.t);
        if (m) { html += '<span class="mkwrap">' + markFn(c) + esc(m[0]) + "</span>"; next.t = next.t.slice(m[0].length); next.s += m[0].length; }
        else html += markFn(c);
      } else html += esc(c.t);
    });
    return html;
  }

  // Practice and warm-up start with the code shown (level 2). Hints: 3 = rule, 4 = example, 5 = answer.
  // My own writing (AI) keeps the older ladder: 1 = marked, 2 = code, 3 = rule, 4 = suggestion.
  function newLadder(X) { return X.mode !== "ai"; }
  function topLevel(X) { return newLadder(X) ? 5 : 4; }
  function hintsUsed(X, e) { return Math.max(0, e.level - (newLadder(X) ? 2 : 1)); }
  function hintLabel(X, e) {
    if (newLadder(X)) return (e.level === 2 ? "Show me the rule" : e.level === 3 ? "Show me an example" : "Show me the answer") + " (hint " + (e.level - 1) + " of 3)";
    var full = code(e.code).fullHintEarly;
    if (e.level === 1) return full ? "Show me the code and the rule" : "Show me the code";
    if (e.level === 2) return full ? "Show me another example" : "Show me the rule";
    return X.mode === "ai" ? "Show me a suggestion" : "Show me the answer";
  }

  /* ================= session views ================= */
  function viewSession(X) {
    if (X.mode === "again") return viewAgainFix(X);
    var t = X.text, head = "";
    if (X.mode === "practice") {
      head = '<div class="sessmeta">' + [t.topic, X.focus.length ? "Focus: " + X.focus.map(codeName).join(" + ") : "Mixed practice", LEVEL_NAMES[X.level] || "", t.level]
        .filter(Boolean).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div>";
    }
    var body = "";
    switch (X.stage) {
      case "hunt": body = viewHunt(X); break;
      case "huntResult": body = viewHuntResult(X); break;
      case "fix": body = viewFix(X); break;
      case "summary": body = viewSummary(X); break;
      case "reflect": body = viewReflect(X); break;
    }
    return '<div class="sess' + (t.isSet ? " isset" : "") + '">' + head + body + "</div>";
  }

  function ruleBox(X) {
    if (X.mode !== "practice") return "";
    if (!X.focus.length) return '<p class="small muted">Not sure what a code means? <a href="#/codes">Open the code key</a>.</p>';
    var started = X.errs.some(function (e) { return e.status === "done" || e.tries; }) || Object.keys(X.taps || {}).length || X.stage === "huntResult";
    return '<details class="card rulebox"' + (started ? "" : " open") + '><summary><h2>The rule' + (X.focus.length > 1 ? "s" : "") + " for this practice</h2></summary>" + X.focus.map(function (k) {
      var c = code(k); if (!c || !c.name) return "";
      return '<div class="rb"><h3><span class="codepill">' + esc(c.code) + "</span> " + esc(c.name) + "</h3><p>" + esc(c.meaning) + "</p>" +
        (c.rule ? '<p><b>Rule:</b> ' + esc(c.rule) + "</p>" : "") +
        (c.wrong && c.right ? '<div class="wr"><p class="w"><span>✗ Wrong</span>' + esc(c.wrong) + '</p><p class="r"><span>✓ Right</span>' + esc(c.right) + "</p></div>" : "") + "</div>";
    }).join("") + "</details>";
  }


  function tokButton(X, tk, k) {
    return '<button type="button" class="tok" data-act="tap" data-k="' + k + '" aria-pressed="' + (!!X.taps[k]) + '">' + esc(tk.w) + "</button>";
  }
  function viewHunt(X) {
    var html = "", pos = 0, bySent = X.level === "sentence";
    if (bySent) {
      var sn = 0;
      X.sents.forEach(function (se) {
        html += esc(X.display.slice(pos, se.s));
        if (!se.n) { html += esc(X.display.slice(se.s, se.e)); pos = se.e; return; }
        sn++;
        var inner = "", p2 = se.s;
        X.tokens.forEach(function (tk, k) {
          if (tk.s < se.s || tk.e > se.e) return;
          inner += esc(X.display.slice(p2, tk.s)) + tokButton(X, tk, k); p2 = tk.e;
        });
        inner += esc(X.display.slice(p2, se.e));
        html += '<span class="sent"><span class="sent-tag">S' + sn + " · " + plural(se.n, "error") + "</span> " + inner + "</span>";
        pos = se.e;
      });
      html += esc(X.display.slice(pos));
    } else {
      X.tokens.forEach(function (tk, k) {
        html += esc(X.display.slice(pos, tk.s)) + tokButton(X, tk, k);
        pos = tk.e;
      });
    }
    var nt = Object.keys(X.taps).length;
    return '<h1>' + esc(X.text.title) + "</h1>" + ruleBox(X) + '<h2 class="step">' + (bySent ? "Find the wrong words" : "Hunt for the errors") + "</h2>" +
      (bySent
        ? '<p class="lead">The marked sentences have errors' + (X.focus.length ? " (" + X.focus.map(esc).join(" and ") + ")" : "") + ". Each label says how many. Tap the words you think are wrong. Tap again to undo.</p>"
        : '<p class="lead">There ' + (X.errs.length === 1 ? "is 1 error" : "are " + X.errs.length + " errors") + (X.text.isSet ? " in these sentences" : " in this paragraph") + (X.focus.length ? " (" + X.focus.map(esc).join(" and ") + ")" : "") + ". Tap the words you think are wrong. Tap again to undo.</p>") +
      '<p class="para" aria-label="Paragraph. Each word is a button.">' + html + "</p>" +
      '<p class="hint-text" aria-live="polite">You have tapped ' + plural(nt, "word") + ".</p>" +
      '<div class="btnrow"><button type="button" class="btn primary" data-act="huntDone">I have finished looking</button><button type="button" class="btn" data-act="openKey">Code key</button></div>' +
      why(bySent ? "Knowing which sentence has a problem, then finding it yourself, is a step towards checking your own writing." : "Looking for errors yourself trains the skill you need when you check your own writing.");
  }

  function huntScore(X) {
    var found = 0, falseTaps = [];
    X.errs.forEach(function (e) { e.found = false; });
    Object.keys(X.taps).forEach(function (k) {
      var tk = X.tokens[k], hit = false;
      X.errs.forEach(function (e) { if (tk.s < e.de && tk.e > e.ds) { e.found = true; hit = true; } });
      if (!hit) falseTaps.push(+k);
    });
    X.errs.forEach(function (e) { if (e.found) found++; });
    X.hunt = { found: found, total: X.errs.length, falseTaps: falseTaps.length, falseList: falseTaps };
  }

  function viewHuntResult(X) {
    var h = X.hunt, html = "", falseSet = {};
    h.falseList.forEach(function (k) { falseSet[k] = 1; });
    chunks(X, false).forEach(function (c) {
      if (c.i == null) {
        var part = c.t, base = c.s, pos = 0;
        X.tokens.forEach(function (tk, k) {
          if (!falseSet[k] || tk.s < base || tk.e > base + part.length) return;
          html += esc(part.slice(pos, tk.s - base)) + '<span class="falsetap">' + esc(tk.w) + "</span>";
          pos = tk.e - base;
        });
        html += esc(part.slice(pos));
      } else {
        var e = X.errs[c.i];
        html += '<span class="mk static ' + (e.found ? "found" : "missed") + '"><span class="n">' + e.n + "</span>" + esc(e.wrong) + "</span>";
      }
    });
    return '<h1>You found ' + h.found + " of " + h.total + "</h1>" +
      '<p class="lead">' + (h.found === h.total ? "Excellent. You found every error." : "The marks show the errors you found and the ones you missed.") +
      (h.falseTaps ? " " + plural(h.falseTaps, "word") + " you tapped " + (h.falseTaps === 1 ? "was" : "were") + " not one of the planted errors." : "") + "</p>" +
      '<p class="para">' + html + "</p>" +
      '<p class="legend"><span>Underline + number + "found": you found it</span><span>Dashed underline + "missed": you missed it</span><span>Dashed box: not an error</span></p>' +
      '<div class="btnrow"><button type="button" class="btn primary" data-act="startFix">Start fixing</button></div>' +
      why("Seeing what you found and missed shows you which errors you do not notice yet.");
  }

  function markHTML(X, e, i) {
    var cls = "mk", label = "Error " + e.n;
    if (e.status === "done") { cls += e.outcome === "kept" ? " kept" : " done"; label += ", done"; }
    if (i === X.cur && e.status !== "done") { cls += " cur"; label += ", selected"; }
    var showCode = e.level >= 2 || e.status === "done";
    if (showCode) label += ", code " + e.code + " " + codeName(e.code);
    var txt = e.status === "done" ? (e.final != null ? e.final : e.wrong) : e.wrong;
    return '<button type="button" class="' + cls + '" data-act="pick" data-i="' + i + '" aria-label="' + esc(label + ": " + txt) + '"><span class="n" aria-hidden="true">' + e.n + "</span>" + esc(txt) +
      (showCode ? '<span class="c" aria-hidden="true">' + esc(e.code) + "</span>" : "") + "</button>";
  }

  function paraWithMarks(X) {
    return '<p class="para">' + glue(chunks(X, false), function (c) { return markHTML(X, X.errs[c.i], c.i); }) + "</p>";
  }

  function viewFix(X) {
    var done = X.errs.filter(function (e) { return e.status === "done"; }).length;
    var e = X.errs[X.cur];
    var top = X.mode === "ai"
      ? '<h1>Fix your errors</h1><p class="notice strong"><b>AI suggestions. They can be wrong or miss errors.</b></p>'
      : "<h1>" + esc(X.text.title) + "</h1>" + (X.mode === "practice" ? ruleBox(X) : "");
    var dots = '<div class="progressline"><span>' + done + " of " + X.errs.length + ' fixed</span><span class="dots" aria-hidden="true">' + X.errs.map(function (x) { return "<i" + (x.status === "done" ? ' class="d"' : "") + "></i>"; }).join("") + "</span></div>";
    if (!X.errs.length) {
      return top + '<p class="para plain">' + esc(X.display) + "</p>" +
        '<p class="notice">The AI did not suggest any errors this time. This does not mean your text is error-free. Check it again yourself, using the code key.</p>' +
        '<div class="btnrow"><button type="button" class="btn primary" data-act="mineAgain">Try another paragraph</button><button type="button" class="btn" data-act="openKey">Code key</button></div>';
    }
    return top + dots +
      '<p class="hint-text">Tap a numbered error to work on it.</p>' + paraWithMarks(X) +
      '<div class="card panel" id="panel">' + panelHTML(X, e) + "</div>" +
      '<div class="btnrow"><button type="button" class="btn" data-act="openKey" data-code="' + esc(e.code) + '">Code key</button></div>' +
      why("Fixing an error yourself helps you remember the rule. That is why the hints start small.");
  }

  function hintsHTML(X, e) {
    var c = code(e.code), full = c.fullHintEarly, out = "";
    if (newLadder(X)) {
      out += '<p class="codeline"><span class="codepill">' + esc(e.code) + "</span> <b>" + esc(c.name) + ".</b> " + esc(c.meaning) + "</p>";
      if (e.level >= 3) out += '<div class="hintbox"><span class="lbl">Hint 1: the rule</span><p>' + esc(e.ruleReminder || c.rule) + "</p></div>";
      if (e.level >= 4 && c.wrong) out += '<div class="hintbox"><span class="lbl">Hint 2: an example</span><div class="wr"><p class="w"><span>✗ Wrong</span>' + esc(c.wrong) + '</p><p class="r"><span>✓ Right</span>' + esc(c.right) + "</p></div></div>";
      return out;
    }
    if (e.level >= 2) {
      out += '<div class="hintbox"><span class="lbl">Hint: the code</span><p><span class="codepill">' + esc(e.code) + "</span> <b>" + esc(c.name) + ".</b> " + esc(c.meaning) + "</p>";
      if (full) out += "<p><b>Rule:</b> " + esc(e.ruleReminder || c.rule) + "</p>";
      out += "</div>";
    }
    if (e.level >= 3) {
      out += '<div class="hintbox"><span class="lbl">Hint: ' + (full ? "another example" : "the rule") + "</span>" +
        (full ? "" : "<p>" + esc(e.ruleReminder || c.rule) + "</p>") +
        (c.wrong ? '<div class="wr"><p class="w"><span>✗ Wrong</span>' + esc(c.wrong) + '</p><p class="r"><span>✓ Right</span>' + esc(c.right) + "</p></div>" : "") + "</div>";
    }
    return out;
  }

  function answerHTML(e) {
    var a = e.acceptedAnswers[0];
    return (a != null ? "<p><b>" + (e.outcome === "revealed" && !e.self ? "Answer" : "Model answer") + ":</b> " + esc(a) + "</p>" : "") +
      (e.explanation ? "<p>" + esc(e.explanation) + "</p>" : "");
  }

  function panelHTML(X, e) {
    var i = X.cur, head = '<h2 id="panelTitle" tabindex="-1">' + (X.mode === "warmup" || X.mode === "again" ? "Sentence " : "Error ") + e.n + " of " + X.errs.length + ": <q>" + esc(e.wrong) + "</q></h2>";
    var next = nextOpen(X, i);
    var nextBtn = next === -1
      ? '<button type="button" class="btn primary" data-act="toSummary">See my summary</button>'
      : '<button type="button" class="btn primary" data-act="next">' + (X.mode === "warmup" || X.mode === "again" ? "Next sentence" : "Next error") + "</button>";

    if (e.status === "done") {
      var msg;
      if (e.outcome === "fixed") msg = '<div class="fb good" role="status"><b>Yes, that works.</b> ' + esc(e.final) + "</div>" + (e.explanation ? "<p>" + esc(e.explanation) + "</p>" : "");
      else if (e.outcome === "self") msg = '<div class="fb" role="status">Good. You checked your answer against the rule.</div>' + answerHTML(e);
      else if (e.outcome === "kept") msg = '<div class="fb" role="status">OK. You kept your original words. AI suggestions can be wrong.</div>';
      else msg = '<div class="fb" role="status">Here is the answer. Read the explanation, then try to say the rule in your own words.</div>' + answerHTML(e);
      return head + hintsHTML(X, e) + msg + '<div class="btnrow">' + nextBtn + "</div>";
    }

    if (e.awaitSelf) {
      var hasModel = e.acceptedAnswers.length > 0;
      return head + hintsHTML(X, e) +
        '<div class="fb" role="status">' + (hasModel ? "This is not one of the answers I expected. Here is a model answer." : "I cannot check this one automatically.") + "</div>" +
        "<p><b>Your answer:</b> " + esc(e.answer) + "</p>" +
        (hasModel ? "<p><b>Model answer:</b> " + esc(e.acceptedAnswers[0]) + "</p>" : "") +
        '<p id="selfQ"><b>' + (hasModel ? "Does yours mean the same and follow the rule?" : "Does yours follow the rule?") + "</b></p>" +
        '<div class="btnrow" role="group" aria-labelledby="selfQ"><button type="button" class="btn primary" data-act="selfYes">Yes, mine works</button><button type="button" class="btn" data-act="selfNo">No, mine was wrong</button></div>';
    }

    var fb = "";
    if (e.tries === 1) fb = '<div class="fb" role="status">' + (newLadder(X) ? esc(tryAgainMsg(e)) + " Have one more try." : "This is not one of the answers I expected. Look again and have one more try.") + "</div>";
    var canAnswer = !(X.mode === "ai" && e.level === 3 && e.tries === 0);
    var hintBtn = '<button type="button" class="btn" data-act="hint"' + (canAnswer ? "" : " disabled") + ">" + esc(hintLabel(X, e)) + "</button>";
    return head +
      (e.level === 1 ? '<p class="muted small">The error is marked.</p>' : "") +
      (newLadder(X) && e.level === 2 && !e.tries ? '<p class="muted small">Use the code to fix it. Ask for a hint only if you need one.</p>' : "") +
      hintsHTML(X, e) +
      '<form data-form="check" autocomplete="off">' +
      '<label class="q" for="ans">What should this be?</label>' +
      '<input type="text" id="ans" name="ans" value="' + esc(e.answer) + '" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-describedby="ansHelp">' +
      '<p class="hint-text" id="ansHelp">Change the marked words so they are correct. Type the whole marked part.</p>' +
      fb +
      '<div class="btnrow"><button type="submit" class="btn primary">Check my answer</button>' + hintBtn +
      (X.mode === "ai" ? '<button type="button" class="btn" data-act="keep">I think this is correct</button>' : "") + "</div>" +
      (canAnswer ? "" : '<p class="hint-text">Try once first. Then you can see a suggestion.</p>') +
      "</form>";
  }

  // What to look at, per code, after a first wrong try (short sentences for B1-B2).
  var CODE_TIP = {
    "T": "Look for time words in the sentence. Which time is it: past, present or future?",
    "vf": "Look at the word before the verb (has, is, to, can). Which form comes after it?",
    "sv": "Find the subject. Is it one thing or many? Make the verb match.",
    "art": "Look at the noun. Is it countable? Is it the first time you mention it?",
    "N": "Do you mean one or many? Check the noun ending.",
    "uncn/cn": "Can you count this noun? Some nouns have no plural.",
    "prep": "Which small word goes with the word before it? Try a different one.",
    "wf": "Do you need a noun, verb, adjective or adverb here?",
    "ww": "The meaning is not right. Which word usually goes with the words around it?",
    "wo": "The words are right, but the order is wrong. Try a different order.",
    "P": "Check the commas, full stops and capital letters.",
    "SS": "Read the whole sentence. Is a part missing, doubled or in the wrong place?",
    "i.s.": "Does the sentence have a subject and a main verb?",
    "^": "A word is missing. What do you need to add?",
    "/": "A word is not needed. What can you take out?"
  };
  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) d[i] = [i];
    for (j = 1; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  function tryAgainMsg(e) {
    var v = norm(e.answer), w = norm(e.wrong), acc = e.acceptedAnswers.map(norm);
    if (v === w) return "You have not changed it yet.";
    var close = acc.some(function (a) { return a.length > 3 && lev(a, v) <= 2; });
    if (close) return "Very close. Check the spelling and the word endings.";
    if (acc.some(function (a) { return a && v.indexOf(a) !== -1; })) return "The right words are there, but you added something extra.";
    if (acc.some(function (a) { return v && a.indexOf(v) !== -1; })) return "Nearly. Something is still missing.";
    return "Not yet. " + (CODE_TIP[e.code] || "Read the code again.");
  }

  function nextOpen(X, from) {
    if (X.timeUp) return -1;
    for (var k = 1; k <= X.errs.length; k++) { var j = (from + k) % X.errs.length; if (X.errs[j].status !== "done") return j; }
    return -1;
  }

  function bucket(e, X) {
    if (e.outcome === "kept") return "kept";
    if (e.outcome === "revealed") return "revealed";
    if (X && newLadder(X)) {
      if (e.outcome === "self") return "self";
      var h = e.level - 2;
      return h <= 0 ? "none" : h === 1 ? "rule" : "example";
    }
    return e.level <= 1 ? "none" : e.level === 2 ? "code" : "rule";
  }

  function viewSummary(X) {
    var b = { none: 0, code: 0, rule: 0, example: 0, self: 0, revealed: 0, kept: 0 };
    var isAI = X.mode === "ai";
    X.errs.forEach(function (e) { b[bucket(e, X)]++; });
    var orig = "", fixed = "";
    chunks(X, true).forEach(function (c) {
      if (c.i == null) { orig += esc(c.t); fixed += esc(c.t); return; }
      var e = X.errs[c.i];
      orig += '<span class="del">' + esc(e.wrong) + "<sup>" + e.n + "</sup></span>";
      // Practice: show the model answer. Mode 2: show the student's own fixes (there is no model paragraph).
      var model = isAI ? (e.final != null ? e.final : e.wrong) : (e.acceptedAnswers[0] || e.wrong);
      fixed += '<span class="ins">' + esc(model) + "<sup>" + e.n + "</sup></span>";
    });
    var rows = X.errs.map(function (e) {
      var how = { none: isAI ? "No hint" : "With the code only", code: "With the code", rule: "With the rule", example: "With an example", self: "You marked it right", revealed: "Answer shown", kept: "Kept as it was" }[bucket(e, X)];
      return "<tr><td>" + e.n + "</td><td>" + esc(e.code) + "</td><td>" + esc(e.wrong) + " → " + esc(e.final != null ? e.final : "") + "</td><td>" + how + "</td></tr>";
    }).join("");
    var huntLine = X.hunt ? '<p>In the hunt, you found <b>' + X.hunt.found + " of " + X.hunt.total + "</b> errors" + (X.hunt.falseTaps ? " and tapped " + plural(X.hunt.falseTaps, "word") + " that " + (X.hunt.falseTaps === 1 ? "was" : "were") + " not errors" : "") + ".</p>" : "";
    return "<h1>Your summary</h1>" + huntLine +
      (isAI
        ? '<div class="tally"><div><b>' + b.none + "</b><span>fixed with no hint</span></div><div><b>" + b.code + "</b><span>fixed with the code only</span></div><div><b>" + b.rule + "</b><span>fixed with the rule</span></div><div><b>" + b.revealed + "</b><span>answer shown</span></div></div>"
        : '<div class="tally"><div><b>' + b.none + "</b><span>fixed with the code only</span></div><div><b>" + (b.rule + b.example) + "</b><span>fixed with a hint</span></div><div><b>" + b.self + "</b><span>you marked right yourself</span></div><div><b>" + b.revealed + "</b><span>answer shown</span></div></div>") +
      againHTML(X) +
      (isAI && b.kept ? '<p class="small muted" style="margin-top:8px">You kept ' + plural(b.kept, "suggestion") + " as it was.</p>" : "") +
      '<div class="compare" style="margin-top:18px"><div><h2>' + (isAI ? "Your paragraph" : "Original") + '</h2><p class="para plain">' + orig + '</p></div><div><h2>' + (isAI ? "With your fixes" : "Corrected") + '</h2><p class="para plain">' + fixed + "</p></div></div>" +
      '<div class="tablewrap" style="margin-top:16px"><table><caption class="sr">Each error and how you fixed it</caption><thead><tr><th>#</th><th>Code</th><th>Your change</th><th>Help used</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<div class="btnrow">' + (isAI ? '<button type="button" class="btn primary" data-act="mineAgain">Try another paragraph</button>' : '<button type="button" class="btn primary" data-act="toReflect">Next: write your rule</button>') + "</div>" +
      why("Seeing how much help you needed shows what you already know and what to practise next.");
  }

  function viewReflect(X) {
    var codesHere = uniq(X.errs.map(function (e) { return e.code; }));
    if (X.ruleSaved) {
      return "<h1>Rule saved</h1><p>Well done. You finished this text.</p>" +
        '<div class="btnrow"><a class="btn primary" href="#/setup">Practise another text</a><a class="btn" href="#/profile">See my error profile</a></div>' + (window.DNNext ? DNNext.html("grammar") : "") +
        why("Coming back to your own rules before you write helps you avoid the same errors.");
    }
    return "<h1>Write your rule</h1>" +
      '<form data-form="rule"><label class="q" for="rule">Write one rule you want to remember, in your own words.</label>' +
      '<p class="hint-text" id="ruleHelp">For example: "After has, I use the past participle: has become, not has became." Codes in this text: ' + codesHere.map(esc).join(", ") + ".</p>" +
      '<textarea id="rule" name="rule" maxlength="400" aria-describedby="ruleHelp" autocorrect="on" spellcheck="true"></textarea>' +
      '<div class="btnrow"><button type="submit" class="btn primary">Save my rule</button><button type="button" class="linkbtn" data-act="skipRule">Skip this time</button></div></form>' +
      storeNote() +
      why("Writing a rule in your own words helps you remember it and use it next time you write.");
  }

  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  function recordSession(X) {
    if (X.recorded || X.mode === "ai") return;
    X.recorded = true;
    var warm = X.mode === "warmup";
    DB.sessions.push({
      date: Date.now(), kind: warm ? "warmup" : "text", textId: warm ? null : X.text.id, title: X.text.title, focus: X.focus, level: X.level,
      // warm-ups show the code from the start, so their help level is counted from there (h - 1)
      results: X.errs.filter(function (e) { return e.status === "done"; }).map(function (e) { return { c: e.code, h: hintsUsed(X, e), o: e.outcome, v: 2 }; })
        .concat((X.againErrs || []).filter(function (e) { return e.status === "done"; }).map(function (e) { return { c: e.code, h: hintsUsed(X, e), o: e.outcome, v: 2, a: 1 }; })),
      hunt: X.hunt ? { found: X.hunt.found, total: X.hunt.total, falseTaps: X.hunt.falseTaps } : null
    });
    saveDB();
  }

  /* ================= profile ================= */
  // Help points per error: see helpPts().
  function stats() {
    var s = {};
    DB.sessions.forEach(function (ss) {
      (ss.results || []).forEach(function (r) {
        var x = s[r.c] || (s[r.c] = { code: r.c, n: 0, help: 0, rev: 0, none: 0 });
        var pts = helpPts(r);
        x.n++; x.help += pts; if (r.o === "revealed") x.rev++; if (pts === 0) x.none++;
      });
    });
    var list = Object.keys(s).map(function (k) { var x = s[k]; x.avg = x.help / x.n; return x; });
    list.sort(function (a, b) { return (b.avg - a.avg) || (b.n - a.n); });
    return list;
  }
  function weakCodes() { return stats().filter(function (x) { return x.avg > 0; }).slice(0, 3); }

  function viewProfile() {
    var st = stats(), weak = weakCodes(), n = DB.sessions.length;
    if (!n && !DB.rules.length) {
      return "<h1>My error profile</h1>" + storeNote() + '<p class="lead">Your profile is empty. Finish a practice text and your results will appear here.</p><div class="btnrow"><a class="btn primary" href="#/setup">Start practising</a></div>' +
        why("Seeing your patterns helps you check for your own common errors when you write.");
    }
    var total = 0, none = 0;
    st.forEach(function (x) { total += x.n; none += x.none; });
    var bars = '<ul class="bars">' + st.map(function (x) {
      var pct = Math.round(x.avg / 3 * 100);
      return '<li><span class="codepill">' + esc(x.code) + '</span><span class="meter" role="img" aria-label="' + esc(codeName(x.code)) + ": average help " + x.avg.toFixed(1) + ' out of 3"><i style="width:' + pct + '%"></i></span>' +
        '<span class="meta">' + esc(codeName(x.code)) + " · " + plural(x.n, "error") + " · average help " + x.avg.toFixed(1) + " of 3" + (x.rev ? " · answer shown " + plural(x.rev, "time") : "") + "</span></li>";
    }).join("") + "</ul>";
    var weakHTML = weak.length ? "<ol>" + weak.map(function (x) {
      var c = code(x.code), links = D.links[x.code] || [];
      return "<li><b>" + esc(x.code) + " · " + esc(c.name) + "</b><br><span class=\"muted\">" + esc(c.rule) + "</span>" +
        (links.length ? '<br><span class="small">Study: ' + links.slice(0, 2).map(function (l) { return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.title) + "</a>"; }).join(" · ") + "</span>" : "") + "</li>";
    }).join("") + "</ol>" : "<p>You have not needed hints so far. Try <b>Let me hunt</b> for a bigger challenge.</p>";
    var rules = DB.rules.length ? '<ul class="rules">' + DB.rules.slice().reverse().map(function (r) {
      return '<li><span class="when">' + esc(r.d) + (r.c && r.c.length ? " · " + r.c.map(esc).join(", ") : "") + "</span><br>" + esc(r.t) + "</li>";
    }).join("") + "</ul>" : '<p class="muted">No rules saved yet.</p>';
    return "<h1>My error profile</h1>" + storeNote() +
      "<p>" + plural(DB.sessions.filter(function (x) { return x.kind !== "warmup"; }).length, "text") + " · " + plural(DB.sessions.filter(function (x) { return x.kind === "warmup"; }).length, "warm-up") + " · " + plural(total, "error") + " fixed · " + none + " with the code only</p>" +
      '<div class="card"><h2>Top three to work on</h2>' + weakHTML + (weak.length ? '<div class="btnrow"><a class="btn sm" href="#/warmup">Two-minute warm-up on my weakest code</a></div>' : "") + "</div>" +
      '<div class="card"><h2>My progress over time</h2>' + progressChart() + trendHTML() + "</div>" +
      '<div class="card"><h2>Which codes needed the most help</h2><p class="small muted">Help per error: code only = 0, rule = 1, example = 2, answer shown = 3.</p>' + (st.length ? bars : "<p>No results yet.</p>") + "</div>" +
      '<div class="card"><h2>My rules</h2>' + rules + "</div>" +
      '<div class="btnrow">' + (weak.length ? '<button type="button" class="btn primary" data-act="weak">Practise my weak areas</button>' : "") +
      '<button type="button" class="btn" data-act="copy">Copy summary</button><button type="button" class="btn" data-act="print">Print</button><button type="button" class="btn" data-act="clear">Clear my data</button></div>' +
      '<div class="card" style="margin-top:18px"><h2>Teacher pack</h2><p>Make a PDF report of your practice to send to your teacher. It is made on this device. Nothing is uploaded.</p>' +
      '<label class="q" for="stuName">Your name (shown on the PDF)</label><input type="text" id="stuName" value="' + esc(DB.name) + '" maxlength="60" autocomplete="name">' +
      '<div class="btnrow"><button type="button" class="btn primary" data-act="pdf">Download teacher pack (PDF)</button></div></div>' +
      '<p class="hint-text" id="copyMsg" role="status"></p>' +
      why("Seeing your patterns helps you check for your own common errors when you write.");
  }

  function trendHTML() {
    var t = trendByCode();
    if (!t.length) return "";
    return '<h3 style="margin-top:18px">Earlier → recent, by code</h3><ul class="trend">' + t.map(function (x) {
      return '<li><span class="codepill">' + esc(x.code) + "</span> " + esc(codeName(x.code)) + ": <b>" + x.earlier.toFixed(1) + " → " + x.recent.toFixed(1) + "</b> <span class=\"muted\">(" + trendWord(x) + ")</span></li>";
    }).join("") + '</ul><p class="small muted">Compares your first half of errors for each code with your second half. Codes need 4 or more errors.</p>';
  }

  function summaryText() {
    var st = stats(), weak = weakCodes(), lines = ["My grammar error profile (Grammar Self-Correction Trainer)", (DB.name ? "Name: " + DB.name + "\n" : "") + "Date: " + today(), "Sessions: " + DB.sessions.length, ""];
    lines.push("Average help per code (0 = code only, 3 = answer shown):");
    st.forEach(function (x) { lines.push("- " + x.code + " " + codeName(x.code) + ": " + x.avg.toFixed(1) + " (" + plural(x.n, "error") + ")"); });
    var tr = trendByCode();
    if (tr.length) { lines.push("", "Earlier -> recent:"); tr.forEach(function (x) { lines.push("- " + x.code + ": " + x.earlier.toFixed(1) + " -> " + x.recent.toFixed(1) + " (" + trendWord(x).replace(" ✓", "") + ")"); }); }
    if (weak.length) { lines.push("", "Top areas to work on:"); weak.forEach(function (x, i) { lines.push((i + 1) + ". " + x.code + " " + codeName(x.code)); }); }
    if (DB.rules.length) { lines.push("", "My rules:"); DB.rules.forEach(function (r) { lines.push("- " + r.t); }); }
    return lines.join("\n");
  }

  function copyText(txt) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(txt);
    return new Promise(function (res, rej) {
      var ta = document.createElement("textarea"); ta.value = txt; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy") ? res() : rej(); } catch (e) { rej(e); } finally { document.body.removeChild(ta); }
    });
  }


  /* ================= two-minute warm-up ================= */
  var W = null, WARM_PICK = null, timerId = null;
  var WARM_SECONDS = 120, WARM_ITEMS = 5;

  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
  function fmtTime(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ":" + ("0" + sec % 60).slice(-2); }

  function warmCodesAvailable() { return D.codes.filter(function (c) { return D.warm.some(function (it) { return it.code === c.code; }); }); }

  function viewWarmup() {
    if (W && W.stage === "fix") { if (!timerId && !W.timeUp) timerId = setInterval(tick, 1000); return viewWarmFix(W); }
    if (W && W.stage === "summary") return viewWarmSummary(W);
    var weak = weakCodes(), avail = warmCodesAvailable();
    if (WARM_PICK == null) WARM_PICK = weak.length && avail.some(function (c) { return c.code === weak[0].code; }) ? weak[0].code : "";
    var chips = '<button type="button" class="chip" data-act="warmCode" data-code="" aria-pressed="' + (WARM_PICK === "") + '"><b>Mixed</b>' + (weak.length ? " my weak codes" : " all codes") + "</button>" +
      avail.map(function (c) {
        var isWeak = weak.some(function (x) { return x.code === c.code; });
        return '<button type="button" class="chip" data-act="warmCode" data-code="' + esc(c.code) + '" aria-pressed="' + (WARM_PICK === c.code) + '"><b>' + esc(c.code) + "</b> " + esc(c.name) + (isWeak ? " (weak)" : "") + "</button>";
      }).join("");
    return '<p class="eyebrow">Quick practice</p><h1>Two-minute warm-up</h1>' +
      '<p class="lead">' + WARM_ITEMS + " short sentences. Each one has one error. The error and its code are marked. You fix it. You have two minutes.</p>" +
      (weak.length ? '<p class="small muted">Your weakest code is <b>' + esc(weak[0].code) + " · " + esc(codeName(weak[0].code)) + "</b>, so it is chosen for you.</p>" : "") +
      '<fieldset><legend>Which code?</legend><div class="chips">' + chips + "</div></fieldset>" +
      '<div class="btnrow"><button type="button" class="btn primary" data-act="warmStart"' + (D.warm.length ? "" : " disabled") + ">Start the timer</button></div>" +
      '<p class="small muted" style="margin-top:12px">The timer does not stop you mid-sentence. When time is up, you finish the sentence you are on.</p>' +
      why("A short, focused warm-up before you write reminds you of the errors you make most often.");
  }

  function startWarmup() {
    var pool;
    if (WARM_PICK) pool = D.warm.filter(function (it) { return it.code === WARM_PICK; });
    else {
      var weak = weakCodes().map(function (x) { return x.code; });
      pool = weak.length ? D.warm.filter(function (it) { return weak.indexOf(it.code) !== -1; }) : D.warm;
      if (pool.length < WARM_ITEMS) pool = D.warm;
    }
    var items = shuffle(pool).slice(0, WARM_ITEMS);
    if (!items.length) return;
    W = {
      mode: "warmup", stage: "fix", cur: 0, timeUp: false, recorded: false, level: "warmup", focus: WARM_PICK ? [WARM_PICK] : [],
      text: { id: "warmup", title: "Two-minute warm-up", topic: "", level: "", verified: true },
      endAt: Date.now() + WARM_SECONDS * 1000,
      errs: items.map(function (it, i) {
        var at = it.text.indexOf(it.wrong);
        return { n: i + 1, sentence: it.text, before: it.text.slice(0, at), after: it.text.slice(at + it.wrong.length),
          wrong: it.wrong, code: it.code, acceptedAnswers: it.acceptedAnswers || [], ruleReminder: code(it.code).rule, explanation: it.explanation || "",
          level: 2, tries: 0, status: "open", outcome: null, answer: it.wrong, final: null, self: false };
      })
    };
    stopTimer();
    timerId = setInterval(tick, 1000);
    rerender("#ans", true);
  }

  function tick() {
    if (!W || W.stage !== "fix") { stopTimer(); return; }
    var left = (W.endAt - Date.now()) / 1000, el = document.getElementById("timer");
    if (el) el.textContent = left > 0 ? fmtTime(left) : "0:00";
    if (left <= 30 && left > 29) { var a = document.getElementById("timerSay"); if (a) a.textContent = "30 seconds left."; }
    if (left <= 0 && !W.timeUp) {
      W.timeUp = true; stopTimer();
      var msg = document.getElementById("timeUpMsg"), say = document.getElementById("timerSay");
      if (msg) msg.hidden = false;
      if (say) say.textContent = "Time is up. Finish this sentence, then see your summary.";
      var nb = app.querySelector('[data-act="next"]');
      if (nb) { nb.textContent = "See my summary"; }
    }
  }

  function viewWarmFix(X) {
    var e = X.errs[X.cur], done = X.errs.filter(function (x) { return x.status === "done"; }).length;
    var left = (X.endAt - Date.now()) / 1000;
    return '<div class="warmbar"><span class="timer" role="timer" aria-label="Time left"><span id="timer">' + (X.timeUp ? "0:00" : fmtTime(left)) + "</span></span>" +
      '<span>' + done + " of " + X.errs.length + ' fixed</span><span class="dots" aria-hidden="true">' + X.errs.map(function (x) { return "<i" + (x.status === "done" ? ' class="d"' : "") + "></i>"; }).join("") + "</span></div>" +
      '<p class="sr" id="timerSay" aria-live="assertive"></p>' +
      '<p class="notice strong" id="timeUpMsg"' + (X.timeUp ? "" : " hidden") + "><b>Time is up.</b> Finish this sentence, then see your summary.</p>" +
      "<h1>Fix the error</h1>" +
      '<p class="para warm">' + esc(e.before) + markHTML(X, e, X.cur) + esc(e.after) + "</p>" +
      '<div class="card panel" id="panel">' + panelHTML(X, e) + "</div>" +
      '<div class="btnrow"><button type="button" class="btn" data-act="openKey" data-code="' + esc(e.code) + '">Code key</button></div>';
  }

  function viewWarmSummary(X) {
    var b = { none: 0, rule: 0, revealed: 0, missed: 0 };
    X.errs.forEach(function (e) {
      if (e.status !== "done") b.missed++;
      else if (e.outcome === "revealed") b.revealed++;
      else if (e.outcome === "self" || e.level > 2) b.rule++;
      else b.none++;
    });
    var list = X.errs.map(function (e) {
      var fixed = e.status === "done" ? (e.outcome === "fixed" || e.outcome === "self" ? e.final : e.acceptedAnswers[0]) : e.acceptedAnswers[0];
      return "<li><span class=\"codepill\">" + esc(e.code) + "</span> " + esc(e.before) + '<span class="ins">' + esc(fixed) + "</span>" + esc(e.after) +
        (e.status !== "done" ? ' <span class="badge">not reached</span>' : "") + '<br><span class="small muted">' + esc(e.explanation) + "</span></li>";
    }).join("");
    return "<h1>Warm-up done</h1>" +
      '<div class="tally"><div><b>' + b.none + "</b><span>fixed with the code only</span></div><div><b>" + b.rule + "</b><span>fixed with a hint</span></div><div><b>" + b.revealed + "</b><span>answer shown</span></div><div><b>" + b.missed + "</b><span>not reached</span></div></div>" +
      '<ol class="warmlist">' + list + "</ol>" +
      '<div class="btnrow"><button type="button" class="btn primary" data-act="warmAgain">Do another warm-up</button><a class="btn" href="#/setup">Practise a full text</a><a class="btn" href="#/profile">My profile</a></div>' +
      (window.DNNext ? DNNext.html("grammar") : "") +
      why("Short, regular practice on your weakest errors helps the correct form become automatic.");
  }

  /* ================= second chance: new sentences for the errors that needed help ================= */
  var AGAIN_MAX = 3;
  function needsAgain(e) { return e.status === "done" && (e.outcome === "revealed" || e.outcome === "self" || e.level >= 4); }
  function buildAgain(X) {
    var codes = uniq(X.errs.filter(needsAgain).map(function (e) { return e.code; })).slice(0, AGAIN_MAX), items = [];
    codes.forEach(function (c) {
      var pool = shuffle(D.warm.filter(function (it) { return it.code === c && X.display.indexOf(it.text) === -1; }));
      if (pool.length) items.push(pool[0]);
    });
    if (!items.length) return null;
    return {
      mode: "again", stage: "fix", cur: 0, parent: X, focus: codes, level: "again", recorded: true,
      text: { id: "again", title: "One more try", topic: "", level: "", verified: true },
      errs: items.map(function (it, i) {
        var at = it.text.indexOf(it.wrong);
        return { n: i + 1, sentence: it.text, before: it.text.slice(0, at), after: it.text.slice(at + it.wrong.length),
          wrong: it.wrong, code: it.code, acceptedAnswers: it.acceptedAnswers || [], ruleReminder: code(it.code).rule, explanation: it.explanation || "",
          level: 2, tries: 0, status: "open", outcome: null, answer: it.wrong, final: null, self: false };
      })
    };
  }
  function viewAgainFix(X) {
    var e = X.errs[X.cur], done = X.errs.filter(function (x) { return x.status === "done"; }).length;
    return '<div class="progressline"><span>' + done + " of " + X.errs.length + ' done</span><span class="dots" aria-hidden="true">' + X.errs.map(function (x) { return "<i" + (x.status === "done" ? ' class="d"' : "") + "></i>"; }).join("") + "</span></div>" +
      "<h1>One more try</h1>" +
      '<p class="lead">You needed help with ' + (X.errs.length === 1 ? "this code" : "these codes") + ". Here " + (X.errs.length === 1 ? "is a new sentence" : "are " + X.errs.length + " new sentences") + " with the same kind of error.</p>" +
      '<p class="para warm">' + esc(e.before) + markHTML(X, e, X.cur) + esc(e.after) + "</p>" +
      '<div class="card panel" id="panel">' + panelHTML(X, e) + "</div>" +
      why("Trying the same kind of error again, in a new sentence, shows whether you can use the rule on your own.");
  }
  function againHTML(X) {
    var A = X.againErrs;
    if (!A || !A.length) return "";
    var ok = A.filter(function (e) { return e.status === "done" && (e.outcome === "fixed") && e.level === 2; }).length;
    return '<div class="card" style="margin-top:16px"><h2>One more try: ' + ok + " of " + A.length + " with the code only</h2><ul class=\"textlist\">" + A.map(function (e) {
      var fixed = e.status === "done" && (e.outcome === "fixed" || e.outcome === "self") ? e.final : e.acceptedAnswers[0];
      return '<li><span class="codepill">' + esc(e.code) + "</span> " + esc(e.before) + '<span class="ins">' + esc(fixed) + "</span>" + esc(e.after) + "</li>";
    }).join("") + "</ul></div>";
  }

  /* ================= progress over time ================= */
  function sessionPoints(ss) {
    var r = ss.results || [];
    if (!r.length) return null;
    var t = 0; r.forEach(function (x) { t += helpPts(x); });
    return t / r.length;
  }
  // v2 results (Dec 2026) store the number of hints used: 0 = code only, 1 = rule, 2 = example, 3 = answer shown.
  // Older results stored the level: 1 = marked, 2 = code, 3 = rule.
  function helpPts(r) {
    if (r.o === "revealed") return 3;
    if (r.v === 2) return Math.min(3, r.o === "self" ? Math.max(1, r.h || 0) : (r.h || 0));
    return Math.max(0, Math.min(3, (r.h || 1) - 1));
  }
  function shortDate(ms) { try { return new Date(ms).toLocaleDateString("en-AU", { day: "numeric", month: "short" }); } catch (e) { return ""; } }

  function trendByCode() {
    var seq = {};
    DB.sessions.forEach(function (ss) { (ss.results || []).forEach(function (r) { (seq[r.c] = seq[r.c] || []).push(helpPts(r)); }); });
    return Object.keys(seq).filter(function (c) { return seq[c].length >= 4; }).map(function (c) {
      var a = seq[c], half = Math.floor(a.length / 2);
      var avg = function (xs) { var t = 0; xs.forEach(function (x) { t += x; }); return t / xs.length; };
      return { code: c, earlier: avg(a.slice(0, half)), recent: avg(a.slice(half)), n: a.length };
    });
  }

  function trendWord(t) {
    var d = t.recent - t.earlier;
    return d <= -0.25 ? "needs less help now ✓" : d >= 0.25 ? "needs more help now" : "about the same";
  }

  function progressChart() {
    var list = DB.sessions.map(function (ss) { return { ss: ss, v: sessionPoints(ss) }; }).filter(function (x) { return x.v != null; }).slice(-12);
    if (list.length < 2) return '<p class="muted">Finish two or more sessions to see your progress.</p>';
    var W0 = 600, H0 = 190, L = 34, B = 26, T = 10, plotW = W0 - L - 8, plotH = H0 - B - T;
    var step = plotW / list.length, bw = Math.min(34, step * 0.6);
    var grid = [0, 1, 2, 3].map(function (g) {
      var y = T + plotH - g / 3 * plotH;
      return '<line x1="' + L + '" x2="' + (W0 - 8) + '" y1="' + y + '" y2="' + y + '" class="gl"/><text x="' + (L - 8) + '" y="' + (y + 4) + '" class="ax" text-anchor="end">' + g + "</text>";
    }).join("");
    var bars = list.map(function (x, i) {
      var h = Math.max(2, x.v / 3 * plotH), cx = L + step * i + step / 2, y = T + plotH - h;
      var label = (x.ss.kind === "warmup" ? "Warm-up" : (x.ss.title || "Text")) + ", " + shortDate(x.ss.date) + ": average help " + x.v.toFixed(1) + " of 3";
      return '<g class="bar" tabindex="0" aria-label="' + esc(label) + '"><title>' + esc(label) + "</title>" +
        '<rect class="hit" x="' + (cx - step / 2) + '" y="' + T + '" width="' + step + '" height="' + plotH + '"/>' +
        '<path class="mk-bar" d="M' + (cx - bw / 2) + "," + (T + plotH) + "V" + (y + 4) + "q0,-4 4,-4h" + (bw - 8) + "q4,0 4,4V" + (T + plotH) + 'Z"/>' +
        '<text x="' + cx + '" y="' + (H0 - 8) + '" class="ax" text-anchor="middle">' + (i + 1) + "</text></g>";
    }).join("");
    var rows = list.map(function (x, i) { return "<tr><td>" + (i + 1) + "</td><td>" + esc(shortDate(x.ss.date)) + "</td><td>" + esc(x.ss.kind === "warmup" ? "Warm-up" : x.ss.title || "") + "</td><td>" + x.v.toFixed(1) + "</td></tr>"; }).join("");
    return '<figure class="chart"><figcaption class="small muted">Average help per error in your last ' + list.length + " sessions (0 = the code only, 3 = answer shown). Lower is better.</figcaption>" +
      '<svg viewBox="0 0 ' + W0 + " " + H0 + '" role="group" aria-label="Bar chart: average help per error for each session">' + grid + bars + "</svg>" +
      '<details><summary>Show as a table</summary><div class="tablewrap"><table><thead><tr><th>#</th><th>Date</th><th>Session</th><th>Average help</th></tr></thead><tbody>' + rows + "</tbody></table></div></details></figure>";
  }

  /* ================= teacher pack (PDF, made on the device) ================= */
  var pdfLib = null;
  function loadPdfLib() {
    if (window.jspdf) return Promise.resolve(window.jspdf);
    if (pdfLib) return pdfLib;
    pdfLib = new Promise(function (res, rej) {
      var sc = document.createElement("script");
      sc.src = "../vendor/jspdf.umd.min.js";
      sc.onload = function () { window.jspdf ? res(window.jspdf) : rej(new Error("no jspdf")); };
      sc.onerror = function () { pdfLib = null; rej(new Error("load")); };
      document.head.appendChild(sc);
    });
    return pdfLib;
  }

  // The PDF's built-in font covers Western European characters only.
  function pdfText(s) {
    return String(s == null ? "" : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-")
      .replace(/→/g, "->").replace(/✓/g, "").replace(/…/g, "...").replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "?");
  }

  function makeTeacherPack() {
    var msg = app.querySelector("#copyMsg");
    if (msg) msg.textContent = "Making your PDF…";
    loadPdfLib().then(function (lib) {
      var doc = new lib.jsPDF({ unit: "mm", format: "a4" });
      var PW = 210, PH = 297, M0 = 16, y = 0, CW = PW - M0 * 2;
      var INK = [31, 58, 95], TEXT = [27, 35, 48], MUTED = [90, 97, 109], LINE = [226, 221, 210];
      function color(c) { doc.setTextColor(c[0], c[1], c[2]); }
      function need(h) { if (y + h > PH - 20) { doc.addPage(); y = 18; } }
      function para(t, size, c, bold, indent) {
        doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size || 10); color(c || TEXT);
        var lines = doc.splitTextToSize(pdfText(t), CW - (indent || 0)), lh = (size || 10) * 0.45;
        lines.forEach(function (ln) { need(lh); doc.text(ln, M0 + (indent || 0), y + lh * 0.8); y += lh; });
        y += 1;
      }
      function heading(t) { y += 3; need(12); para(t, 12.5, INK, true); doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.line(M0, y, PW - M0, y); y += 3; }
      function table(cols, rows) {
        var lh = 4.6;
        need(lh * 2);
        doc.setFontSize(9); doc.setFont("helvetica", "bold"); color(MUTED);
        cols.forEach(function (c) { doc.text(pdfText(c.t), M0 + c.x, y + 3.5); }); y += lh + 1;
        doc.setFont("helvetica", "normal"); color(TEXT);
        rows.forEach(function (r) {
          var cells = r.map(function (v, i) { return doc.splitTextToSize(pdfText(v), cols[i].w); });
          var h = Math.max.apply(null, cells.map(function (c) { return c.length; })) * 4.1 + 1.6;
          need(h);
          cells.forEach(function (c, i) { c.forEach(function (ln, k) { doc.text(ln, M0 + cols[i].x, y + 3.5 + k * 4.1); }); });
          y += h; doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.line(M0, y - 0.6, PW - M0, y - 0.6);
        });
        y += 2;
      }

      var st = stats(), weak = weakCodes(), trend = {}, texts = 0, warms = 0, total = 0, by = [0, 0, 0, 0], hf = 0, ht = 0;
      trendByCode().forEach(function (t) { trend[t.code] = t; });
      DB.sessions.forEach(function (ss) {
        if (ss.kind === "warmup") warms++; else texts++;
        (ss.results || []).forEach(function (r) { total++; by[helpPts(r)]++; });
        if (ss.hunt) { hf += ss.hunt.found; ht += ss.hunt.total; }
      });
      var first = DB.sessions.length ? DB.sessions[0].date : Date.now(), last = DB.sessions.length ? DB.sessions[DB.sessions.length - 1].date : Date.now();

      // header
      doc.setFillColor(255, 255, 0); doc.roundedRect(M0, 14, 11, 11, 2.5, 2.5, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(20, 24, 31); doc.text("DN", M0 + 5.5, 21.2, { align: "center" });
      doc.setFontSize(16); color(TEXT); doc.text("Grammar self-correction: teacher pack", M0 + 15, 20.5);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); color(MUTED);
      doc.text(pdfText("Made on " + today() + " by the student, from the Grammar Self-Correction Trainer"), M0 + 15, 25.5);
      y = 33;
      para("Student: " + (DB.name ? DB.name : "(name not given)"), 11, TEXT, true);
      para("Practice period: " + shortDate(first) + " to " + shortDate(last) + " · " + texts + " text" + (texts === 1 ? "" : "s") + " · " + warms + " warm-up" + (warms === 1 ? "" : "s"), 10, MUTED);

      heading("Overview");
      para(total + " errors practised. Help used: " + by[0] + " with the code only, " + by[1] + " with one hint, " + by[2] + " with two hints, " + by[3] + " answer shown.");
      if (total) para(Math.round(by[0] / total * 100) + "% of errors were fixed with the code only. Average help per error: " + ((by[1] + by[2] * 2 + by[3] * 3) / total).toFixed(1) + " of 3.");
      if (ht) para("Hunting for errors (no marks shown): found " + hf + " of " + ht + " errors (" + Math.round(hf / ht * 100) + "%).");

      heading("Top areas to work on");
      if (weak.length) weak.forEach(function (x, i) { para((i + 1) + ". " + x.code + " - " + codeName(x.code) + ": average help " + x.avg.toFixed(1) + " of 3", 10.5, TEXT, true); para(code(x.code).rule, 9.5, MUTED, false, 5); });
      else para("No weak areas yet: the student needed no hints so far.");

      heading("Help needed by code");
      table([{ t: "Code", x: 0, w: 14 }, { t: "Error type", x: 15, w: 52 }, { t: "Errors", x: 70, w: 16 }, { t: "Avg help", x: 88, w: 20 }, { t: "Answer shown", x: 110, w: 24 }, { t: "Earlier -> recent", x: 136, w: 42 }],
        st.map(function (x) {
          var t = trend[x.code];
          return [x.code, codeName(x.code), String(x.n), x.avg.toFixed(1), String(x.rev), t ? t.earlier.toFixed(1) + " -> " + t.recent.toFixed(1) + " (" + trendWord(t).replace(" ✓", "") + ")" : "not enough data"];
        }));

      heading("Recent sessions");
      table([{ t: "Date", x: 0, w: 18 }, { t: "Practice", x: 19, w: 62 }, { t: "Level", x: 83, w: 34 }, { t: "Help used", x: 119, w: 59 }],
        DB.sessions.slice(-10).reverse().map(function (ss) {
          var c = [0, 0, 0, 0]; (ss.results || []).forEach(function (r) { c[helpPts(r)]++; });
          var what = ss.kind === "warmup" ? "Two-minute warm-up" : (ss.title || "") + (ss.focus && ss.focus.length ? " (focus " + ss.focus.join(" + ") + ")" : "");
          return [shortDate(ss.date), what, ss.kind === "warmup" ? "-" : LEVEL_NAMES[ss.level] || "", c[0] + " code only, " + c[1] + " 1 hint, " + c[2] + " 2 hints, " + c[3] + " answer" + (ss.hunt ? "; found " + ss.hunt.found + "/" + ss.hunt.total : "")];
        }));

      heading("Rules the student wrote");
      if (DB.rules.length) DB.rules.slice(-15).forEach(function (r) { para("- " + r.t, 10, TEXT); para((r.d || "") + (r.c && r.c.length ? " · codes " + r.c.join(", ") : ""), 8.5, MUTED, false, 3); });
      else para("No rules saved yet.", 10, MUTED);

      var pages = doc.getNumberOfPages();
      for (var pg = 1; pg <= pages; pg++) {
        doc.setPage(pg); doc.setFont("helvetica", "normal"); doc.setFontSize(8); color(MUTED);
        doc.text("Help scale: 0 = code only, 1 = rule, 2 = example, 3 = answer shown (older sessions: 1 = code, 2 = rule). Made on the student's device; no data was sent anywhere.", M0, PH - 10);
        doc.text("davenab.com/grammar-self-correction · page " + pg + " of " + pages, PW - M0, PH - 6, { align: "right" });
      }
      var d = new Date(), stamp = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
      var safeName = (DB.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      doc.save("grammar-teacher-pack-" + (safeName ? safeName + "-" : "") + stamp + ".pdf");
      if (msg) msg.textContent = "Your teacher pack PDF has been saved to your downloads.";
    }).catch(function () {
      if (msg) msg.textContent = "Sorry, the PDF could not be made. Please check your connection and try again, or use Print.";
    });
  }

  /* ================= Mode 2: my own writing ================= */
  function wordCount(s) { return (s.match(/\S+/g) || []).length; }
  function viewMine() {
    var demo = !CFG.aiEnabled;
    var banner = demo ? '<p class="banner" role="note">Demo only, not real feedback. This preview uses sample data.</p>' : "";
    if (M && M.stage !== "paste") return banner + viewSession(M);
    var txt = demo ? window.GSC_AI.SAMPLE.text : (M && M.draft) || "";
    var wc = wordCount(txt);
    return banner + "<h1>My own writing</h1>" +
      '<p class="notice strong"><b>Check your course rules before using AI tools on assessed work.</b></p>' +
      '<p class="lead">Paste one paragraph (up to ' + MAX_WORDS + " words). The app marks possible errors with codes. It does not rewrite your paragraph. You do the fixing.</p>" +
      '<form data-form="mine"><label class="q" for="mineText">Your paragraph</label>' +
      '<textarea id="mineText" name="mineText" rows="7" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-describedby="mineCount"' + (demo ? " readonly" : "") + ">" + esc(txt) + "</textarea>" +
      '<p class="hint-text" id="mineCount" aria-live="polite">' + wc + " of " + MAX_WORDS + " words." + (demo ? " In the preview, the sample paragraph is used." : "") + "</p>" +
      '<div class="btnrow"><button type="submit" class="btn primary" id="mineGo"' + (wc > MAX_WORDS || !wc ? " disabled" : "") + ">Mark my errors</button></div>" +
      '<p class="hint-text" id="mineMsg" role="status"></p></form>' +
      "<p class=\"small muted\">Your paragraph is not saved. It is deleted when you leave this page or start again.</p>" +
      why("Marks without corrections make you do the thinking, which is how you learn to check your own work.");
  }

  function startMine(text) {
    var codes = D.codes.map(function (c) { return c.code; });
    var msg = app.querySelector("#mineMsg");
    var p;
    if (!CFG.aiEnabled) {
      var s = window.GSC_AI.SAMPLE;
      p = Promise.resolve(window.GSC_AI.validate(s.text, s, codes));
      text = s.text;
    } else {
      if (msg) msg.textContent = "Checking… this can take a few seconds.";
      p = window.GSC_AI.requestFeedback(text, codes);
    }
    p.then(function (errs) {
      if (route !== "mine") return;
      var t = { id: "mine", title: "My own writing", topic: "", verified: true, text: text, errors: errs };
      M = buildSession(t, [], "guide", "ai");
      rerender(null, true);
    }).catch(function () {
      if (msg) msg.textContent = "Sorry, the hints could not be loaded. Please try again later.";
    });
  }

  /* ================= teacher check page (#/teacher) ================= */
  function viewTeacher() {
    var html = "<h1>Teacher: check the practice texts</h1>" +
      '<p class="lead">This page is not linked for students. Use it to check each text and its answers before you set "verified": true.</p>' +
      "<p>" + D.texts.length + " texts loaded (" + D.texts.filter(function (t) { return t.level === "B1"; }).length + " B1, " + D.texts.filter(function (t) { return t.level === "B2"; }).length + " B2, " + D.texts.filter(function (t) { return t.level === "C1"; }).length + " C1) · " + D.texts.filter(function (t) { return t.verified; }).length + " verified. Warm-up sentences are at the end of this page.</p>";
    Object.keys(D.issues).forEach(function (k) { if (!D.textMap[k]) html += '<p class="issue">' + esc(k) + ": " + D.issues[k].map(esc).join(" ") + "</p>"; });
    D.texts.forEach(function (t) {
      var X = buildSession(t, [], "guide", "practice");
      X.errs.forEach(function (e) { e.final = e.acceptedAnswers[0]; });
      var orig = "", fixed = "";
      chunks(X, true).forEach(function (c) {
        if (c.i == null) { orig += esc(c.t); fixed += esc(c.t); return; }
        var e = X.errs[c.i];
        orig += '<span class="del">' + esc(e.wrong) + "<sup>" + e.n + " " + esc(e.code) + "</sup></span>";
        fixed += '<span class="ins">' + esc(e.final) + "<sup>" + e.n + "</sup></span>";
      });
      var issues = D.issues[t.id];
      html += '<div class="card" id="t-' + esc(t.id) + '"><h2>' + esc(t.title) + " <span class=\"badge\">" + esc(t.file) + "</span> <span class=\"badge\">" + esc(t.level) + "</span>" + (t.verified ? ' <span class="badge">verified</span>' : ' <span class="badge">not verified yet</span>') + "</h2>" +
        '<p class="small muted">' + esc(t.topic) + " · " + wordCount(t.text) + " words · " + plural(t.errors.length, "error") + " · codes: " + uniq(t.errors.map(function (e) { return e.code; })).map(esc).join(", ") + "</p>" +
        (issues ? '<p class="issue">Problems: ' + issues.map(esc).join(" ") + "</p>" : '<p class="small">Positions checked: all match.</p>') +
        '<div class="compare"><div><h3>With errors</h3><p class="para plain">' + orig + '</p></div><div><h3>Corrected</h3><p class="para plain">' + fixed + "</p></div></div>" +
        '<div class="tablewrap"><table><thead><tr><th>#</th><th>Code</th><th>Wrong</th><th>Accepted answers</th><th>Rule reminder / explanation</th></tr></thead><tbody>' +
        X.errs.map(function (e) { return "<tr><td>" + e.n + "</td><td>" + esc(e.code) + "</td><td>" + esc(e.wrong) + "</td><td>" + e.acceptedAnswers.map(esc).join("<br>") + "</td><td>" + esc(e.ruleReminder) + "<br><span class=\"muted\">" + esc(e.explanation) + "</span></td></tr>"; }).join("") +
        "</tbody></table></div></div>";
    });
    html += '<div class="card" id="warmups"><h2>Warm-up sentences <span class="badge">data/warmup.json</span></h2><p class="small muted">' + D.warm.length + ' sentences. Each has one error.</p><div class="tablewrap"><table><thead><tr><th>Code</th><th>Sentence (error in bold)</th><th>Accepted answers</th></tr></thead><tbody>' +
      D.warm.map(function (it) { var at = it.text.indexOf(it.wrong); return "<tr><td>" + esc(it.code) + "</td><td>" + esc(it.text.slice(0, at)) + "<b>" + esc(it.wrong) + "</b>" + esc(it.text.slice(at + it.wrong.length)) + "</td><td>" + (it.acceptedAnswers || []).map(esc).join("<br>") + "</td></tr>"; }).join("") +
      "</tbody></table></div></div>";
    return html;
  }

  /* ================= events ================= */
  function cur() { return route === "mine" ? M : route === "warmup" ? W : S; }

  var ACT = {
    focus: function (b) {
      var c = b.dataset.code, f = SETUP.focus;
      if (!c) SETUP.focus = [];
      else if (f.indexOf(c) !== -1) f.splice(f.indexOf(c), 1);
      else { if (f.length >= 2) f.shift(); f.push(c); }
      rerender('[data-act="focus"][data-code="' + cssEsc(c) + '"]');
    },
    cefr: function (b) { SETUP.cefr = b.dataset.cefr; rerender('[data-act="cefr"][data-cefr="' + b.dataset.cefr + '"]'); },
    warmCode: function (b) { WARM_PICK = b.dataset.code; rerender('[data-act="warmCode"][data-code="' + cssEsc(b.dataset.code) + '"]'); },
    warmStart: function () { startWarmup(); },
    warmAgain: function () { W = null; rerender(null, true); },
    pdf: function () { makeTeacherPack(); },
    level: function (b) { SETUP.level = b.dataset.level; rerender('[data-act="level"][data-level="' + b.dataset.level + '"]'); },
    text: function (b) { SETUP.textId = b.dataset.id; rerender('[data-act="text"][data-id="' + cssEsc(b.dataset.id) + '"]'); },
    start: function () {
      var t = SETUP.focus.length ? buildSet(SETUP.focus) : SETUP.textId ? D.textMap[SETUP.textId] : pickText(SETUP.focus);
      if (!t) return;
      S = buildSession(t, SETUP.focus, SETUP.level, "practice");
      if (location.hash === "#/session") rerender(null, true); else location.hash = "#/session";
    },
    tap: function (b) {
      var X = cur(), k = b.dataset.k;
      if (X.taps[k]) delete X.taps[k]; else X.taps[k] = 1;
      b.setAttribute("aria-pressed", !!X.taps[k]);
      var n = Object.keys(X.taps).length, live = app.querySelector(".hint-text[aria-live]");
      if (live) live.textContent = "You have tapped " + plural(n, "word") + ".";
    },
    huntDone: function () { var X = cur(); huntScore(X); X.stage = "huntResult"; rerender(null, true); },
    startFix: function () { var X = cur(); X.stage = "fix"; X.cur = 0; rerender(null, true); },
    pick: function (b) {
      var X = cur(); X.cur = +b.dataset.i;
      var e = X.errs[X.cur];
      rerender(e.status === "done" || e.awaitSelf ? "#panelTitle" : "#ans");
    },
    hint: function () {
      var X = cur(), e = X.errs[X.cur];
      var top = topLevel(X);
      if (e.level >= top) return;
      e.level++;
      if (e.level === top) {
        e.status = "done"; e.outcome = "revealed"; e.final = e.acceptedAnswers[0] != null ? e.acceptedAnswers[0] : e.wrong;
        rerender("#panelTitle");
      } else rerender("#ans");
    },
    selfYes: function () { var X = cur(), e = X.errs[X.cur]; e.awaitSelf = false; e.status = "done"; e.outcome = "self"; e.self = true; e.final = e.answer; rerender("#panelTitle"); },
    selfNo: function () { var X = cur(), e = X.errs[X.cur]; e.awaitSelf = false; e.status = "done"; e.outcome = "revealed"; e.self = true; e.final = e.acceptedAnswers[0] != null ? e.acceptedAnswers[0] : e.wrong; rerender("#panelTitle"); },
    keep: function () { var X = cur(), e = X.errs[X.cur]; e.status = "done"; e.outcome = "kept"; e.final = e.wrong; rerender("#panelTitle"); },
    next: function () { var X = cur(), j = nextOpen(X, X.cur); if (j === -1) { ACT.toSummary(); return; } X.cur = j; rerender("#ans"); },
    toSummary: function () {
      var X = cur();
      if (X.mode === "again") { var P = X.parent; P.againErrs = X.errs; S = P; X = P; }
      else if (X.mode === "practice" && !X.againErrs) { var Y = buildAgain(X); if (Y) { S = Y; rerender("#ans", true); return; } }
      X.stage = "summary"; if (X.mode === "warmup") stopTimer(); recordSession(X); rerender(null, true);
    },
    toReflect: function () { var X = cur(); X.stage = "reflect"; rerender("#rule", true); },
    skipRule: function () { var X = cur(); X.ruleSaved = true; rerender(null, true); },
    openKey: function (b) { openKey(b.dataset.code); },
    weak: function () {
      SETUP.focus = weakCodes().slice(0, 2).map(function (x) { return x.code; });
      SETUP.textId = ""; location.hash = "#/setup";
    },
    copy: function () {
      var msg = app.querySelector("#copyMsg");
      copyText(summaryText()).then(function () { if (msg) msg.textContent = "Copied. You can paste it into an email or a document."; })
        .catch(function () { if (msg) msg.textContent = "Sorry, copying did not work in this browser."; });
    },
    print: function () { window.print(); },
    clear: function () {
      if (!window.confirm("Delete all your results and saved rules from this device? This cannot be undone.")) return;
      DB = blank(); try { localStorage.removeItem(KEY); } catch (e) {}
      S = null; rerender(null, true);
    },
    mineAgain: function () { M = null; rerender(null, true); }
  };

  function cssEsc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&"); }

  app.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-act]");
    if (!b || !app.contains(b) || b.disabled) return;
    var f = ACT[b.dataset.act];
    if (f) { ev.preventDefault(); f(b, ev); }
  });

  // "toggle" does not bubble, so listen in the capture phase
  app.addEventListener("toggle", function (ev) { if (ev.target.id === "textPick") SETUP.showTexts = ev.target.open; }, true);

  app.addEventListener("submit", function (ev) {
    var form = ev.target, kind = form.dataset.form;
    ev.preventDefault();
    if (kind === "check") {
      var X = cur(), e = X.errs[X.cur], val = form.ans.value;
      if (!val.trim()) { form.ans.focus(); return; }
      e.answer = val;
      var ok = e.acceptedAnswers.some(function (a) { return norm(a) === norm(val); });
      if (ok) { e.status = "done"; e.outcome = "fixed"; e.final = val.trim().replace(/\s+/g, " "); rerender("#panelTitle"); return; }
      e.tries++;
      if (e.tries >= 2 || !e.acceptedAnswers.length) e.awaitSelf = true;
      rerender(e.awaitSelf ? "#panelTitle" : "#ans");
    } else if (kind === "rule") {
      var t = form.rule.value.trim();
      if (!t) { form.rule.focus(); return; }
      var Y = cur();
      DB.rules.push({ d: today(), t: t.slice(0, 400), c: uniq(Y.errs.map(function (x) { return x.code; })), title: Y.text.title });
      saveDB(); Y.ruleSaved = true; rerender(null, true);
    } else if (kind === "mine") {
      var txt = form.mineText.value.trim();
      if (!txt || wordCount(txt) > MAX_WORDS) return;
      startMine(txt);
    }
  });

  app.addEventListener("input", function (ev) {
    if (ev.target.id === "stuName") { DB.name = ev.target.value.slice(0, 60); saveDB(); return; }
    if (ev.target.id !== "mineText") return;
    var wc = wordCount(ev.target.value), c = app.querySelector("#mineCount"), go = app.querySelector("#mineGo");
    if (c) c.textContent = wc + " of " + MAX_WORDS + " words." + (wc > MAX_WORDS ? " Please shorten your paragraph." : "");
    if (go) go.disabled = wc > MAX_WORDS || !wc;
  });

  /* code key dialog (keeps your place in a session) */
  var dlg = document.getElementById("keyDlg");
  function openKey(c) {
    var body = document.getElementById("keyDlgBody");
    body.innerHTML = D.codes.map(function (x) { return codeBlock(x, false); }).join("");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    var target = c && body.querySelector("#" + codeId(c));
    if (target) target.scrollIntoView({ block: "start" });
  }
  document.getElementById("keyDlgClose").addEventListener("click", function () { if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); });
  dlg.addEventListener("click", function (ev) { if (ev.target === dlg && dlg.close) dlg.close(); });

  /* theme toggle (same "theme" key as davenab.com) */
  document.getElementById("theme").addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", root.dataset.theme); } catch (e) {}
  });

  /* ================= start ================= */
  loadDB(); migrate();
  loadData().then(function () { render(false); })
    .catch(function () {
      app.innerHTML = '<div class="wrap page"><h1>Sorry, the app could not load</h1><p>Please check your internet connection and reload the page. If you opened the file directly from your computer, open it from the website instead.</p></div>';
    });
})();

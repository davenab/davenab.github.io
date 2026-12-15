/* Vocabulary Level Check (live since 16 Dec 2026), davenab.com/level-check/vocabulary/
   About 5-6 minutes. Part 1 "Word or not?": 60 letter strings (40 real words: 8 from each frequency group
   2k, 3k, 4k, 5k and 8 academic words; 20 made-up words). The student taps Yes (I know this word) or No.
   Score (0-100) = average of % real words marked Yes and % made-up words marked No (LexTALE's main score).
   Part 2 "Meaning check": up to 10 four-option meaning questions on real words the student marked Yes
   (2 per group where possible). It flags possible guessing and adds missed words to the study list.
   It does NOT change the score yet: the pilot decides.
   Level: provisional cut-offs in data/vq.json ("cuts", 0-100): C1 from 80, B2 from 60, otherwise "B1 or below".
   Pilot form (#/pilot-form): 100 letter strings (70 real, 30 made-up) + 10 meaning questions, so the best items
   can be kept for the live test. Teachers paste "name, known level, code" lines into #/pilot.
   Data: data/vq.json, built by _tools/vocab-check/build.py. Pages: #/ #/pilot-form #/part1 #/part2 #/result
   #/teacher #/pilot #/check (Dave's word check, not linked) #/about.
   Storage: localStorage "vocabcheck-v1" on this device only. No server, no AI, nothing sent. */
(function () {
  "use strict";
  var KEY = "vocabcheck-v1";
  var app = document.getElementById("app");
  var P = null, VHUB = [];
  var LEVELS = ["B1 or below", "B2", "C1"];
  var TOKEN = { "B1 or below": "B1", B2: "B2", C1: "C1" };
  var BANDS = {
    "B1 or below": "You know many common words, but less common and academic words are still new. Build your word knowledge step by step: common word partners first, then academic words.",
    B2: "You know most common words and many less common ones. Next: academic words and word partners for essays.",
    C1: "You know a wide range of words, including many less common and academic ones. Next: precise academic word partners and style."
  };

  /* ---------- storage ---------- */
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  var S = load();

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function on(sel, ev, fn) { var el = $(sel); if (el) el.addEventListener(ev, fn); }
  function focusTop() { var h = $("h1", app) || $("h2", app); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } window.scrollTo(0, 0); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function item(id) { return id[0] === "w" ? P.words[+id.slice(1)] : P.pseudo[+id.slice(1)]; }
  function draftTag() { return ""; } // public since 16 Dec 2026 (Dave: "go public"); words still marked unchecked in vq.json

  on("#theme", "click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", root.dataset.theme); } catch (e) {}
  });

  /* ---------- load ---------- */
  Promise.all([
    fetch("data/vq.json").then(function (r) { return r.json(); }),
    fetch("../../vocabulary-hub/data/units.json").then(function (r) { return r.json(); }).catch(function () { return { units: [] }; })
  ]).then(function (res) {
    P = res[0]; VHUB = (res[1].units || []).filter(function (u) { return !u.archived; });
    if (S && S.version !== P.version) S = null;
    window.addEventListener("hashchange", route); route();
  }).catch(function () { app.innerHTML = '<div class="wrap narrow player"><p class="notice">Sorry, the test could not be loaded. Please check your connection and reload.</p></div>'; });

  function setNav(r) { $$(".appnav a").forEach(function (a) { if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }); }
  function route() {
    var h = location.hash || "#/";
    document.onkeydown = null;
    if (h === "#/part1" && S && !S.done) { setNav("home"); viewPart1(); }
    else if (h === "#/part2" && S && !S.done) { setNav("home"); viewPart2(); }
    else if (h === "#/result" && S && S.done) { setNav("home"); viewResult(); }
    else if (h === "#/pilot-form") { setNav("teacher"); viewStart("P"); }
    else if (h === "#/teacher") { setNav("teacher"); viewTeacher(); }
    else if (h === "#/pilot") { setNav("teacher"); viewPilot(); }
    else if (h === "#/check") { setNav("teacher"); viewCheck(); }
    else if (h === "#/about") { setNav("about"); viewAbout(); }
    else { setNav("home"); viewStart("L"); }
  }

  /* =====================================================================
     START
     ===================================================================== */
  function viewStart(form) {
    var n = P.order[form].length, pilot = form === "P";
    var h = '<div class="wrap narrow player"><p class="eyebrow">Free · about ' + (pilot ? "8" : "5") + " minutes · B1 to C1</p><h1>Vocabulary level check" + draftTag() + "</h1>" +
      (pilot ? '<p class="notice small">This is the longer pilot version for teachers’ classes (' + n + " words). Students who take it help us choose the best words for the short test.</p>" : "") +
      '<p class="lead muted">Part 1: decide if ' + n + " words are real English words that you know. Part 2: answer up to 10 quick meaning questions. You get an estimate of your level and a list of words to study.</p>";
    if (S && !S.done) h += '<div class="panel continue"><div class="grow"><p class="small muted">You have a test in progress</p><p><b>' + (S.stage === "part2" ? "Part 2, question " + (S.q + 1) + " of " + S.mc.length : "Part 1, word " + (S.i + 1) + " of " + S.items.length) + '</b></p></div><a class="btn primary" href="#/' + (S.stage === "part2" ? "part2" : "part1") + '">Continue</a></div>';
    if (S && S.done) h += '<div class="panel continue"><div class="grow"><p class="small muted">Your last result (' + esc(S.date) + ')</p><p><b>' + esc(S.result.level) + '</b></p></div><a class="btn primary" href="#/result">See my result</a></div>';
    h += '<div class="stage" style="margin-top:18px"><h2>How Part 1 works</h2>' +
      "<p>You see one word at a time. Some are real English words. Some are made up and are not English words.</p>" +
      "<p>Tap <b>Yes</b> only if it is a real word and you know what it means. Tap <b>No</b> if it is not a real word, or if you don’t know it.</p>" +
      '<div class="ex-row"><b>' + esc(P.example.real) + '</b><span>You know this word, so tap <b>Yes</b>.</span></div>' +
      '<div class="ex-row"><b>' + esc(P.example.pseudo) + '</b><span>This is not an English word, so tap <b>No</b>.</span></div>' +
      "<h2>Before you start</h2><ul>" +
      "<li>Do it in one go. Don’t use a dictionary, a translator or AI.</li>" +
      "<li>Don’t guess. Saying Yes to made-up words lowers your score.</li>" +
      "<li>Work quickly. Your first idea is usually right.</li></ul>" +
      '<label class="q" for="nm" style="display:block;font-weight:700;margin:14px 0 6px">Your first name (optional: it is only shown on your result, on this device)</label><input class="input" id="nm" autocomplete="given-name" maxlength="40" value="' + esc((S && S.name) || "") + '">' +
      '<div class="actions"><button class="btn primary" type="button" id="go">' + (S && !S.done ? "Start a new test" : "Start the test") + "</button></div></div>" +
      (pilot ? "" : '<p class="small muted" style="margin-top:14px">Teachers: <a href="#/teacher">how to use this test with your class</a>.</p>') + "</div>";
    app.innerHTML = h;
    on("#go", "click", function () { start(form); });
    focusTop();
  }
  function start(form) {
    var nm = ($("#nm") && $("#nm").value.trim()) || (S && S.name) || "";
    S = { version: P.version, form: form, name: nm.slice(0, 40), started: Date.now(), date: today(), stage: "part1", items: P.order[form].slice(), i: 0, yn: {}, mc: [], q: 0, mcAns: {}, done: false };
    save(); location.hash = "#/part1"; if (location.hash === "#/part1") route();
  }

  /* =====================================================================
     PART 1: WORD OR NOT?
     ===================================================================== */
  function viewPart1() {
    S.stage = "part1"; save();
    var n = S.items.length, id = S.items[S.i], it = item(id), ans = S.yn[id];
    app.innerHTML = '<div class="wrap narrow player"><div class="stage">' +
      '<div class="stage-top"><span>Part 1 · Word ' + (S.i + 1) + " of " + n + '</span><span class="bar" aria-hidden="true"><i style="width:' + Math.round(80 * S.i / n) + '%"></i></span></div>' +
      '<div class="yn-card"><h1 class="small muted" style="font-size:.95rem;font-weight:600;margin:0">Is this a real English word that you know?</h1>' +
      '<p class="yn-word" lang="en">' + esc(it.w) + "</p>" +
      '<div class="yn-btns" role="group" aria-label="Your answer"><button class="btn primary" type="button" data-a="1" aria-pressed="' + (ans === 1) + '">Yes, I know it</button><button class="btn" type="button" data-a="0" aria-pressed="' + (ans === 0) + '">No</button></div>' +
      '<p class="small muted yn-hint">Keyboard: <span class="kbd">Y</span> yes · <span class="kbd">N</span> no</p></div>' +
      '<div class="lc-nav"><button class="btn ghost" type="button" id="back"' + (S.i === 0 ? " disabled" : "") + ">← Back</button></div></div></div>";
    $$(".yn-btns .btn").forEach(function (b) { b.addEventListener("click", function () { answer(+b.dataset.a); }); });
    on("#back", "click", function () { if (S.i > 0) { S.i--; save(); viewPart1(); } });
    document.onkeydown = function (e) {
      if (location.hash !== "#/part1" || e.target.tagName === "INPUT") return;
      var k = (e.key || "").toLowerCase();
      if (k === "y") answer(1); else if (k === "n") answer(0);
    };
    focusTop();
  }
  function answer(a) {
    var id = S.items[S.i]; S.yn[id] = a;
    if (S.i + 1 < S.items.length) { S.i++; save(); viewPart1(); }
    else { S.p1min = Math.max(1, Math.round((Date.now() - S.started) / 60000)); pickMC(); save(); if (S.mc.length) location.hash = "#/part2"; else finish(); }
  }

  /* =====================================================================
     PART 2: MEANING CHECK
     ===================================================================== */
  function pickMC() { // up to 10 real words marked Yes: 2 per group where possible, then fill from other groups
    var yes = S.items.filter(function (id) { return id[0] === "w" && S.yn[id] === 1; });
    var byG = {}; P.groups.forEach(function (g) { byG[g.id] = shuffle(yes.filter(function (id) { return item(id).g === g.id; })); });
    var pick = [];
    P.groups.forEach(function (g) { pick = pick.concat(byG[g.id].splice(0, 2)); });
    var rest = shuffle([].concat.apply([], P.groups.map(function (g) { return byG[g.id]; })));
    while (pick.length < 10 && rest.length) pick.push(rest.shift());
    S.mc = shuffle(pick).map(function (id) { var w = item(id); return { id: id, opts: shuffle([w.m].concat(w.d)) }; });
    S.q = 0; S.mcAns = {};
  }
  function viewPart2() {
    S.stage = "part2"; save();
    var n = S.mc.length, q = S.mc[S.q], w = item(q.id), ans = S.mcAns[q.id];
    app.innerHTML = '<div class="wrap narrow player"><div class="stage">' +
      '<div class="stage-top"><span>Part 2 · Question ' + (S.q + 1) + " of " + n + '</span><span class="bar" aria-hidden="true"><i style="width:' + Math.round(80 + 20 * S.q / n) + '%"></i></span></div>' +
      (S.q === 0 ? '<p class="notice small" style="margin:0 0 12px">You said you know these words. Choose the best meaning. If you’re not sure, choose <b>Not sure</b>.</p>' : "") +
      '<h1 class="q" style="font-weight:600">What does <b>' + esc(w.w) + "</b> mean?</h1>" +
      '<div class="opts" role="group" aria-label="Meanings">' + q.opts.map(function (o, m) { return '<button class="opt' + (ans === o ? " chosen" : "") + '" type="button" data-m="' + m + '" aria-pressed="' + (ans === o) + '"><span class="k" aria-hidden="true">' + "ABCD"[m] + "</span><span>" + esc(o) + "</span></button>"; }).join("") +
      '<button class="opt idk' + (ans === "?" ? " chosen" : "") + '" type="button" data-m="-1" aria-pressed="' + (ans === "?") + '"><span class="k" aria-hidden="true">?</span><span>Not sure</span></button></div>' +
      '<div class="lc-nav"><button class="btn" type="button" id="back"' + (S.q === 0 ? " disabled" : "") + '>← Back</button><button class="btn primary" type="button" id="next"' + (ans === undefined ? " disabled" : "") + ">" + (S.q + 1 < n ? "Next →" : "Finish and see my result") + "</button></div></div></div>";
    $$(".opt").forEach(function (b) {
      b.addEventListener("click", function () {
        var m = +b.dataset.m; S.mcAns[q.id] = m < 0 ? "?" : q.opts[m]; save();
        $$(".opt").forEach(function (x) { var c = x === b; x.classList.toggle("chosen", c); x.setAttribute("aria-pressed", c); });
        $("#next").disabled = false;
        if (S.q + 1 < n) { var at = S.q; setTimeout(function () { if (S.q === at && location.hash === "#/part2") { S.q++; save(); viewPart2(); } }, 280); }
        else $("#next").focus();
      });
    });
    on("#back", "click", function () { if (S.q > 0) { S.q--; save(); viewPart2(); } });
    on("#next", "click", function () { if (S.q + 1 < n) { S.q++; save(); viewPart2(); } else finish(); });
    document.onkeydown = function (e) {
      if (location.hash !== "#/part2" || e.target.tagName === "INPUT") return;
      var k = "abcd".indexOf((e.key || "").toLowerCase());
      if (k > -1 && q.opts[k] !== undefined) $$(".opt")[k].click();
      if (e.key === "?") $(".idk").click();
    };
    focusTop();
  }

  /* =====================================================================
     SCORING
     ===================================================================== */
  function levelOf(pct, cuts) { return pct >= cuts.C1 ? "C1" : pct >= cuts.B2 ? "B2" : "B1 or below"; }
  function pctOf(wYes, wN, pNo, pN) { return Math.round(50 * (wYes / wN + pNo / pN)); }
  function score() {
    var real = S.items.filter(function (id) { return id[0] === "w"; }), fake = S.items.filter(function (id) { return id[0] === "p"; });
    var wYes = real.filter(function (id) { return S.yn[id] === 1; }).length, pYes = fake.filter(function (id) { return S.yn[id] === 1; }).length;
    var pct = pctOf(wYes, real.length, fake.length - pYes, fake.length);
    var mcRight = S.mc.filter(function (q) { return S.mcAns[q.id] === item(q.id).m; }).length;
    var mcWrong = S.mc.length - mcRight;
    var byG = P.groups.map(function (g) {
      var ids = real.filter(function (id) { return item(id).g === g.id; });
      return { id: g.id, label: g.label, yes: ids.filter(function (id) { return S.yn[id] === 1; }).length, n: ids.length };
    });
    var pseudoLimit = Math.ceil(P.flags.pseudoYes * fake.length / 20);
    var flag = pYes >= pseudoLimit || (S.mc.length >= 5 && mcWrong >= P.flags.mcWrong);
    return { pct: pct, level: levelOf(pct, P.cuts), wYes: wYes, wN: real.length, pYes: pYes, pN: fake.length, mcRight: mcRight, mcN: S.mc.length, byG: byG, flag: flag };
  }
  function finish() {
    var un = S.mc.findIndex(function (q) { return S.mcAns[q.id] === undefined; });
    if (un > -1) { S.q = un; save(); location.hash = "#/part2"; viewPart2(); return; }
    S.result = score(); S.done = true; S.minutes = Math.max(1, Math.round((Date.now() - S.started) / 60000)); save();
    location.hash = "#/result";
  }
  function bitsToHex(bits) { var h = ""; for (var i = 0; i < bits.length; i += 4) { h += parseInt((bits.slice(i, i + 4).join("") + "000").slice(0, 4), 2).toString(16); } return h.toUpperCase(); }
  function hexToBits(hex, n) { var b = []; hex.split("").forEach(function (c) { var v = parseInt(c, 16).toString(2); b = b.concat(("0000" + v).slice(-4).split("").map(Number)); }); return b.slice(0, n); }
  function formWords(form) { return P.words.map(function (w, i) { return i; }).filter(function (i) { return form === "P" || P.words[i].live; }); }
  function formPseudo(form) { return P.pseudo.map(function (w, i) { return i; }).filter(function (i) { return form === "P" || P.pseudo[i].live; }); }
  function codeOf(s) { // e.g. VQ1.B2.72.L.WFFF0….N000….M8-10.6  (W: real words marked Yes, N: made-up words marked Yes, in word-list order)
    var r = s.result;
    var w = formWords(s.form).map(function (i) { return s.yn["w" + i] === 1 ? 1 : 0; });
    var p = formPseudo(s.form).map(function (i) { return s.yn["p" + i] === 1 ? 1 : 0; });
    return P.version + "." + TOKEN[r.level] + "." + r.pct + "." + s.form + ".W" + bitsToHex(w) + ".N" + bitsToHex(p) + ".M" + r.mcRight + "-" + r.mcN + "." + s.minutes;
  }
  function studyWords() { // real words marked No, then words marked Yes but missed in Part 2
    var no = S.items.filter(function (id) { return id[0] === "w" && S.yn[id] !== 1; }).map(item);
    var missed = S.mc.filter(function (q) { return S.mcAns[q.id] !== item(q.id).m; }).map(function (q) { return item(q.id); });
    var order = ["aw", "2k", "3k", "4k", "5k"];
    function byOrder(a, b) { return order.indexOf(a.g) - order.indexOf(b.g); }
    return missed.sort(byOrder).concat(no.sort(byOrder));
  }

  /* =====================================================================
     RESULT
     ===================================================================== */
  function hubLinks(level) {
    var want = level === "C1" ? ["C1"] : level === "B2" ? ["B2", "C1"] : ["B1", "B2"];
    var units = VHUB.filter(function (u) { return want.indexOf(u.level) > -1 || (u.quick && level !== "C1"); }).slice(0, 4);
    return '<ul><li><a href="../../vocabulary-hub/#/topics">IELTS Task 2 topic lessons</a> <span class="small muted">· word partners for essays</span></li>' +
      '<li><a href="../../vocabulary-hub/#/collocations">Collocations</a> <span class="small muted">· how words go together</span></li>' +
      units.map(function (u) { return '<li><a href="../../vocabulary-hub/#/u/' + esc(u.id) + '">' + esc(u.title) + '</a> <span class="lvl-tag" data-level="' + esc(u.level) + '">' + esc(u.level) + "</span></li>"; }).join("") + "</ul>";
  }
  function viewResult() {
    var r = S.result, code = codeOf(S), list = studyWords(), g = {}; P.groups.forEach(function (x) { g[x.id] = x.label; });
    var h = '<div class="wrap narrow player"><p class="eyebrow">Your result' + (S.name ? " · " + esc(S.name) : "") + " · " + esc(S.date) + "</p>" +
      (P.cutsProvisional ? '<p class="notice small">This is a new test, so treat your level as a first estimate. We are still checking the cut-off scores with students whose level is known.</p>' : "") +
      '<div class="stage"><p class="small muted" style="margin:0">Your estimated vocabulary level <span class="prov">estimate only</span></p><p class="result-level">' + esc(r.level) + "</p>" +
      "<p>" + esc(BANDS[r.level]) + "</p>" +
      (r.flag ? '<p class="notice">Some answers suggest guessing: you said Yes to ' + r.pYes + " made-up word" + (r.pYes === 1 ? "" : "s") + (r.mcN ? " and got " + (r.mcN - r.mcRight) + " of " + r.mcN + " meanings wrong" : "") + ". Your real level may be lower. Try again and only tap Yes for words you know.</p>" : "") +
      '<p class="small muted">Score: ' + r.pct + " out of 100. You said Yes to " + r.wYes + " of " + r.wN + " real words and No to " + (r.pN - r.pYes) + " of " + r.pN + " made-up words" + (r.mcN ? ". Meaning check: " + r.mcRight + " of " + r.mcN + " right" : "") + ". Time: " + S.minutes + " minute" + (S.minutes === 1 ? "" : "s") + ".</p>" +
      '<p class="small muted">This is a quick estimate of the words you know when you read. It doesn’t test speaking, listening or writing, and it can’t predict an IELTS score. For a fuller picture, also try the <a href="../">Level Check</a> (grammar and reading, about 18 minutes).</p></div>' +
      '<div class="panel" style="margin-top:14px"><h2>Words to study</h2>' +
      (list.length ? '<p class="small muted">Words you didn’t know, or whose meaning you missed in Part 2.</p><ul class="studylist">' + list.slice(0, 20).map(function (w) { return "<li><b>" + esc(w.w) + "</b> " + esc(w.m) + ' <span class="small muted">· ' + esc(g[w.g]) + "</span></li>"; }).join("") + "</ul>" +
        (list.length > 20 ? '<p class="small muted">Showing 20 of ' + list.length + " words.</p>" : "") +
        '<div class="actions lc-print-hide"><button class="btn" type="button" id="copylist">Copy my word list</button></div>' : "<p>You knew every word in this test. Well done.</p>") +
      "<h3>Keep building your vocabulary</h3>" + hubLinks(r.level) + "</div>" +
      '<div class="panel" style="margin-top:14px"><h2>Your result code</h2><p class="small">If your teacher asks for it, send this code. It contains only your answers and scores, not your name.</p><p class="code" id="code">' + esc(code) + '</p><div class="actions lc-print-hide"><button class="btn primary" type="button" id="copy">Copy my result code</button><button class="btn" type="button" id="print">Print or save as PDF</button><a class="btn ghost" href="#/">Back to start</a></div><p class="small" id="msg" role="status"></p></div>' +
      (window.DNNext ? DNNext.html("vocabcheck") : "") + "</div>";
    app.innerHTML = h;
    function copy(text, okMsg) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { $("#msg").textContent = okMsg; }, function () { $("#msg").textContent = "Copying didn’t work. Select the text and copy it."; }); }
    on("#copy", "click", function () { copy(code, "Result code copied."); });
    on("#copylist", "click", function () { copy(list.map(function (w) { return w.w + ": " + w.m; }).join("\n"), "Word list copied."); });
    on("#print", "click", function () { window.print(); });
    focusTop();
  }

  /* =====================================================================
     TEACHERS: GUIDE AND PILOT SHEET
     ===================================================================== */
  function viewTeacher() {
    app.innerHTML = '<div class="wrap narrow player"><p class="eyebrow">For teachers</p><h1>Using the Vocabulary Level Check' + draftTag() + '</h1><div class="stage">' +
      "<p>A quick estimate of how many common and academic words a student knows (about 5 minutes). Part 1 is a “Word or not?” test: 40 real words and 20 made-up words. Part 2 asks the meaning of up to 10 words the student said they know, to catch guessing. The cut-off scores are placeholders until a pilot sets them.</p>" +
      "<h2>Help with the pilot (about 10 minutes in class)</h2><ol>" +
      "<li>Choose students whose level you already know well, for example from a recent placement test or IELTS result. About 30 at each level (B1, B2, C1) across all classes is the aim.</li>" +
      '<li>Share the pilot version: <b>davenab.com/level-check/vocabulary/#/pilot-form</b>. It has 100 words instead of 60, so we can keep the best ones. No dictionaries, translators or AI.</li>' +
      "<li>Students press <b>Copy my result code</b> and send it to you.</li>" +
      "<li>For each student, write one line: name, the level you already know, and the code. For example: <code>Mina, B2, VQ1.B2.72.P.W…</code></li>" +
      '<li>Paste all the lines into the <a href="#/pilot">pilot sheet</a>. It shows how well the test agrees with the levels you know, suggests cut-off scores, checks reliability and flags words that don’t work. Download the CSV and send it to Dave.</li></ol>' +
      "<h2>How the score works</h2><ul>" +
      "<li>Score out of 100 = the average of two percentages: real words marked Yes, and made-up words marked No. Saying Yes to everything gives about 50.</li>" +
      "<li>Current cut-off scores (placeholders, from LexTALE’s rough bands): B2 from " + P.cuts.B2 + ", C1 from " + P.cuts.C1 + ". Below " + P.cuts.B2 + " is “B1 or below”.</li>" +
      "<li>A result is flagged as possible guessing when a student says Yes to " + P.flags.pseudoYes + " or more of the 20 made-up words, or gets " + P.flags.mcWrong + " or more meanings wrong in Part 2. Part 2 does not change the score yet.</li></ul>" +
      "<h2>Before you use the results</h2><ul><li>Only use students’ results for the pilot if your school allows it, and send codes without full names.</li></ul>" +
      '<div class="actions"><a class="btn primary" href="#/pilot">Open the pilot sheet</a><a class="btn" href="#/pilot-form">Open the pilot version</a></div></div></div>';
    focusTop();
  }
  function parseLine(line) {
    var m = line.match(/VQ\d+\.(B1|B2|C1)\.(\d+)\.([LP])\.W([0-9A-F]+)\.N([0-9A-F]+)\.M(\d+)-(\d+)\.(\d+)/i);
    if (!m) return null;
    var pre = line.slice(0, m.index), lv = pre.match(/\b(A1|A2|B1|B2|C1|C2)\b(?![\s\S]*\b(A1|A2|B1|B2|C1|C2)\b)/i);
    var known = lv ? lv[1].toUpperCase() : "";
    var name = (lv ? pre.slice(0, lv.index) : pre).replace(/[,:;|\t-]+\s*$/, "").replace(/[,:;|\t]/g, " ").trim();
    var form = m[3].toUpperCase(), wi = formWords(form), pi = formPseudo(form);
    var wb = hexToBits(m[4].toUpperCase(), wi.length), pb = hexToBits(m[5].toUpperCase(), pi.length);
    var yes = {}; wi.forEach(function (i, k) { yes["w" + i] = wb[k]; }); pi.forEach(function (i, k) { yes["p" + i] = pb[k]; });
    // live-form score, so both forms can be compared on the same 60 items
    var lw = formWords("L"), lp = formPseudo("L");
    var lwYes = lw.filter(function (i) { return yes["w" + i] === 1; }).length, lpYes = lp.filter(function (i) { return yes["p" + i] === 1; }).length;
    return { name: name || "(no name)", known: known, form: form, pct: +m[2], live: pctOf(lwYes, lw.length, lp.length - lpYes, lp.length), yes: yes, mc: [+m[6], +m[7]], min: +m[8] };
  }
  function knownGroup(k) { return k === "A1" || k === "A2" || k === "B1" ? 0 : k === "B2" ? 1 : k === "C1" || k === "C2" ? 2 : -1; }
  function bestCut(lower, upper) { // contrasting groups: the score that misclassifies the fewest students between two adjacent levels
    if (!lower.length || !upper.length) return null;
    var best = [], min = Infinity;
    for (var c = 0; c <= 101; c++) {
      var e = lower.filter(function (x) { return x >= c; }).length + upper.filter(function (x) { return x < c; }).length;
      if (e < min) { min = e; best = [c]; } else if (e === min) best.push(c);
    }
    return { cut: Math.round((best[0] + best[best.length - 1]) / 2), errors: min };
  }
  function kr20(rows, ids) { // items scored 1 = real word marked Yes or made-up word marked No
    var n = rows.length, k = ids.length; if (n < 5 || k < 2) return null;
    var tot = rows.map(function (r) { return ids.reduce(function (a, id) { return a + itemScore(r, id); }, 0); });
    var mean = tot.reduce(function (a, b) { return a + b; }, 0) / n, v = tot.reduce(function (a, b) { return a + Math.pow(b - mean, 2); }, 0) / (n - 1);
    var pq = ids.reduce(function (a, id) { var p = rows.reduce(function (s, r) { return s + itemScore(r, id); }, 0) / n; return a + p * (1 - p); }, 0);
    return v ? (k / (k - 1)) * (1 - pq / v) : null;
  }
  function itemScore(r, id) { var y = r.yes[id]; return id[0] === "w" ? (y === 1 ? 1 : 0) : (y === 0 ? 1 : 0); }
  function viewPilot() {
    app.innerHTML = '<div class="wrap player"><p class="eyebrow">For teachers</p><h1>Pilot sheet</h1><p class="muted">Paste one student per line: name, the level you already know, and their result code. For example <code>Mina, B2, VQ1.B2.72.P.W…</code>. Codes from the short and the pilot version can be mixed. Nothing is sent anywhere: this works only in your browser.</p>' +
      '<label for="codes" class="small muted">Result lines</label><textarea class="input" id="codes" rows="8" spellcheck="false"></textarea>' +
      '<div class="actions"><button class="btn primary" type="button" id="run">Analyse</button><button class="btn" type="button" id="csv" disabled>Download CSV</button></div><div id="out" aria-live="polite"></div></div>';
    var rows = [];
    on("#run", "click", function () {
      rows = $("#codes").value.split(/\n/).map(parseLine).filter(Boolean);
      var out = $("#out");
      if (!rows.length) { out.innerHTML = '<p class="notice">No result codes found. Check that each line has a code that starts with VQ</p>'; $("#csv").disabled = true; return; }
      $("#csv").disabled = false;
      var known = rows.filter(function (x) { return knownGroup(x.known) > -1; });
      var by = { 0: [], 1: [], 2: [] }; known.forEach(function (x) { by[knownGroup(x.known)].push(x.live); });
      function mean(a) { return a.length ? (a.reduce(function (p, q) { return p + q; }, 0) / a.length).toFixed(1) : "–"; }
      var cB2 = bestCut(by[0], by[1]), cC1 = bestCut(by[1], by[2]);
      var sugg = { B2: cB2 ? cB2.cut : P.cuts.B2, C1: cC1 ? cC1.cut : P.cuts.C1 };
      function agree(c) { var a = known.filter(function (x) { return levelOf(x.live, c) === LEVELS[knownGroup(x.known)]; }).length; return known.length ? Math.round(100 * a / known.length) + "% (" + a + " of " + known.length + ")" : "–"; }
      var few = [0, 1, 2].some(function (k) { return by[k].length && by[k].length < 20; }) || known.length < 60;
      var liveIds = formWords("L").map(function (i) { return "w" + i; }).concat(formPseudo("L").map(function (i) { return "p" + i; }));
      var pilotRows = rows.filter(function (r) { return r.form === "P"; });
      var allIds = formWords("P").map(function (i) { return "w" + i; }).concat(formPseudo("P").map(function (i) { return "p" + i; }));
      var rel = kr20(rows, liveIds), relP = kr20(pilotRows, allIds);
      var h = '<h2 style="margin-top:22px">Agreement with the levels you know</h2>' +
        '<p class="small muted">Scores below use the 60 words of the short test, so both versions can be compared.</p>' +
        '<div class="scroll-x"><table class="lc-table"><thead><tr><th>Known level</th><th class="num">Students</th><th class="num">Average score /100</th></tr></thead><tbody>' +
        [0, 1, 2].map(function (k) { return "<tr><td>" + LEVELS[k] + '</td><td class="num">' + by[k].length + '</td><td class="num">' + mean(by[k]) + "</td></tr>"; }).join("") + "</tbody></table></div>" +
        "<ul><li>Current cut-offs (B2 " + P.cuts.B2 + ", C1 " + P.cuts.C1 + ") agree with the known level for <b>" + agree(P.cuts) + "</b>.</li>" +
        "<li>Suggested cut-offs (B2 " + sugg.B2 + ", C1 " + sugg.C1 + ") would agree for <b>" + agree(sugg) + "</b>.</li>" +
        "<li>Reliability (KR-20), short test: <b>" + (rel === null ? "needs 5+ students" : rel.toFixed(2)) + "</b>" + (pilotRows.length ? "; pilot version (" + pilotRows.length + " students): <b>" + (relP === null ? "needs 5+ students" : relP.toFixed(2)) + "</b>" : "") + ".</li></ul>" +
        '<p class="small muted">Suggested cut-offs use the contrasting groups method: for each pair of neighbouring levels, the score that puts the fewest students on the wrong side. A1–B1 are grouped as “B1 or below”, C1–C2 as “C1”.</p>' +
        (!(sugg.B2 <= sugg.C1) ? '<p class="notice small">The suggested cut-offs overlap, so the levels are not separating yet. More students are needed.</p>' : "") +
        (few ? '<p class="notice small">Too few students to trust these suggestions yet. Aim for about 30 at each level before changing the cut-offs.</p>' : "");
      // item analysis (each item uses only the students who saw it)
      var flagged = [];
      allIds.forEach(function (id) {
        var seen = rows.filter(function (r) { return r.yes[id] !== undefined; }); if (!seen.length) return;
        var it = item(id), pYes = seen.filter(function (r) { return r.yes[id] === 1; }).length / seen.length;
        var lvl = [0, 1, 2].map(function (k) { var s = seen.filter(function (r) { return knownGroup(r.known) === k; }); return s.length ? s.filter(function (r) { return r.yes[id] === 1; }).length / s.length : null; });
        var why = [];
        if (id[0] === "p") { if (pYes >= 0.2) why.push("many students say it is a word"); }
        else {
          if (pYes >= 0.95) why.push("almost everyone says Yes");
          if (pYes <= 0.05) why.push("almost no one says Yes");
          if (lvl[0] !== null && lvl[2] !== null && lvl[2] < lvl[0]) why.push("C1 students say Yes less often than B1 students");
        }
        if (why.length) flagged.push("<tr><td>" + esc(it.w) + "</td><td>" + (id[0] === "p" ? "made-up" : esc(it.g)) + (it.live ? "" : " (pilot)") + '</td><td class="num">' + Math.round(pYes * 100) + "%</td><td>" + why.join("; ") + "</td></tr>");
      });
      h += "<h2>Words to check</h2>" + (rows.length < 20 ? '<p class="small muted">Word checks need at least 20 students to mean much.</p>' : "") +
        (flagged.length ? '<div class="scroll-x"><table class="lc-table"><thead><tr><th>Word</th><th>Group</th><th class="num">Yes</th><th>Why</th></tr></thead><tbody>' + flagged.join("") + "</tbody></table></div>" : "<p>No words flagged.</p>");
      h += "<h2>Students</h2>" + '<div class="scroll-x"><table class="lc-table"><thead><tr><th>Name</th><th>Known</th><th>Test</th><th class="num">Score</th><th>Form</th><th class="num">Meanings</th><th class="num">Min</th></tr></thead><tbody>' +
        rows.map(function (x) { var t = levelOf(x.live, P.cuts), g = knownGroup(x.known), miss = g > -1 && LEVELS[g] !== t; return "<tr><td>" + esc(x.name) + "</td><td>" + esc(x.known || "–") + "</td><td><b>" + esc(t) + "</b>" + (miss ? ' <span class="flag">differs</span>' : "") + '</td><td class="num">' + x.live + "</td><td>" + (x.form === "P" ? "pilot" : "short") + '</td><td class="num">' + x.mc[0] + "/" + x.mc[1] + '</td><td class="num">' + x.min + "</td></tr>"; }).join("") + "</tbody></table></div>";
      out.innerHTML = h;
    });
    on("#csv", "click", function () {
      var ids = formWords("P").map(function (i) { return "w" + i; }).concat(formPseudo("P").map(function (i) { return "p" + i; }));
      var head = ["Name", "Known level", "Form", "Score /100 (short-test items)", "Meanings right", "Meanings asked", "Minutes"].concat(ids.map(function (id) { return (id[0] === "w" ? "W_" + item(id).g + "_" : "N_") + item(id).w; }));
      var lines = [head.join(",")].concat(rows.map(function (x) {
        return ['"' + x.name.replace(/"/g, '""') + '"', x.known, x.form, x.live, x.mc[0], x.mc[1], x.min].concat(ids.map(function (id) { return x.yes[id] === undefined ? "" : x.yes[id]; })).join(",");
      }));
      var blob = new Blob([lines.join("\n")], { type: "text/csv" }), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "vocab-level-check-pilot.csv"; document.body.appendChild(a); a.click(); a.remove();
    });
    focusTop();
  }
  function viewCheck() { // for Dave: every word, meaning, wrong options and made-up word. Not linked from the student pages.
    var g = {}; P.groups.forEach(function (x) { g[x.id] = x.label; });
    app.innerHTML = '<div class="wrap player"><p class="eyebrow">For Dave</p><h1>Check the words' + draftTag() + '</h1><p class="notice small">' + (P.verified ? "Checked." : "Not yet checked: words are marked verified: no in words.txt.") + '</p><p class="muted">Every real word with its group, frequency rank, meaning and the three wrong meanings used in Part 2, then every made-up word. “Live” items are in the 60-word test; the rest are in the pilot version only. To change anything, edit <code>_tools/vocab-check/words.txt</code> or <code>pseudo.txt</code> and run the build. Please don’t share this page with students.</p>' +
      P.groups.map(function (gr) {
        return '<div class="stage" style="margin-top:14px"><h2>' + esc(gr.label) + '</h2><div class="scroll-x"><table class="lc-table check-table"><thead><tr><th>Word</th><th>Type</th><th class="num">Rank</th><th>Meaning</th><th>Wrong options</th></tr></thead><tbody>' +
          P.words.filter(function (w) { return w.g === gr.id; }).map(function (w) { return "<tr><td>" + esc(w.w) + (w.live ? "" : ' <span class="small muted">(pilot)</span>') + "</td><td>" + esc(w.pos) + '</td><td class="num">' + (w.rank || "–") + "</td><td>" + esc(w.m) + '</td><td class="small muted">' + w.d.map(esc).join("<br>") + "</td></tr>"; }).join("") + "</tbody></table></div></div>";
      }).join("") +
      '<div class="stage" style="margin-top:14px"><h2>Made-up words</h2><p>' + P.pseudo.map(function (p) { return esc(p.w) + (p.live ? "" : ' <span class="small muted">(pilot)</span>'); }).join(" · ") + "</p></div></div>";
    focusTop();
  }
  function viewAbout() {
    app.innerHTML = '<div class="wrap narrow player"><p class="eyebrow">About</p><h1>About the Vocabulary Level Check' + draftTag() + '</h1><div class="stage">' +
      "<p>This free test was written by Dave Nab, an EAP teacher, for university and IELTS students at about B1 to C1 (CEFR). It was released in December 2026.</p>" +
      "<ul><li>Part 1 is a “Word or not?” test. This format is quick and widely used in research, for example in LexTALE (Lemhöfer and Broersma, 2012). Made-up words show when someone says Yes to words they don’t know.</li>" +
      "<li>Part 2 checks the meaning of some words you said you know.</li>" +
      "<li>Your level is an estimate. The cut-off scores are first estimates until we have checked the test with students whose level is already known.</li>" +
      "<li>No sign-in. Your answers and result are saved only in this browser on this device. Nothing is sent to a server, and no AI is used.</li></ul>" +
      "<h2>Word lists and credits</h2><ul>" +
      "<li>Common words: frequency ranks from the New General Service List 1.2 (Browne, Culligan and Phillips) and, after word 2,809, from wordfreq (Speer). Academic words: the New Academic Word List 1.2 (Browne, Culligan and Phillips).</li>" +
      "<li>These lists are shared under the Creative Commons Attribution-ShareAlike 4.0 licence, so this test’s word data (<code>data/vq.json</code>) is shared under the same licence. The meanings and made-up words were written for this test.</li></ul>" +
      '<div class="actions"><button class="btn" type="button" id="clear">Clear my data</button></div><p class="small" id="msg" role="status"></p></div></div>';
    on("#clear", "click", function () { try { localStorage.removeItem(KEY); } catch (e) {} S = null; $("#msg").textContent = "Your saved answers and result have been cleared."; });
    focusTop();
  }
})();

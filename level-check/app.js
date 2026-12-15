/* Level Check (about 18 minutes), davenab.com/level-check/ (live since 15 Dec 2026; the earlier 51-question test is at /level-check/v1/)
   Part 1 (the level): three short academic C-texts, 20 gaps each (rule of two: the second half of every
   second word is missing; the student types the missing letters). Score out of 60.
   Part 2 (the study list): 12 multiple-choice questions from the main Level Check. They choose the
   Grammar Hub and Vocabulary Hub units to study next and do NOT count towards the level.
   Level: cut-off scores in data/ctest.json ("cuts"). They are PROVISIONAL until the pilot sets them:
   teachers paste result codes with each student's known level into #/pilot, which suggests cut-offs
   (contrasting groups) and flags gaps that don't separate levels.
   Data: data/ctest.json, built by _tools/level-check-pilot/build.py from _tools/level-check-pilot/texts.txt.
   Pages: #/ #/text/1-3 #/quiz #/result #/teacher #/pilot #/check (answers, not linked) #/about
   Storage: localStorage "levelcheck-pilot-v1" on this device only. No server, no AI, nothing sent. */
(function () {
  "use strict";
  var KEY = "levelcheck-pilot-v1";
  var app = document.getElementById("app");
  var P = null, HUBS = { grammar: [], vocab: [] };
  var LEVELS = ["B1", "B2", "C1"], RANK = { A2: 0, B1: 1, B2: 2, C1: 3 };
  var BANDS = {
    "Below B1": "You can understand and use common everyday English. Build a strong B1 base first: tenses, questions, articles and common word partners.",
    B1: "You can deal with familiar topics and simple academic texts, and connect ideas with basic linking words. Next: more complex sentences and academic word partners.",
    B2: "You can follow most academic texts and write clear, connected paragraphs. Next: precision, formal structures and academic collocations.",
    C1: "You can understand demanding academic texts and use complex structures flexibly. Next: accuracy under pressure, style and nuance."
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
  function norm(s) { return String(s || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, "").trim(); }
  function gaps(t) { return t.parts.filter(function (p) { return p.gap; }); }

  on("#theme", "click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", root.dataset.theme); } catch (e) {}
  });

  /* ---------- load ---------- */
  Promise.all([
    fetch("data/ctest.json").then(function (r) { return r.json(); }),
    fetch("../grammar-hub/data/units.json").then(function (r) { return r.json(); }).catch(function () { return { units: [] }; }),
    fetch("../vocabulary-hub/data/units.json").then(function (r) { return r.json(); }).catch(function () { return { units: [] }; })
  ]).then(function (res) {
    P = res[0]; HUBS.grammar = res[1].units || []; HUBS.vocab = res[2].units || [];
    if (S && S.version !== P.version) S = null;
    window.addEventListener("hashchange", route); route();
  }).catch(function () { app.innerHTML = '<div class="wrap narrow player"><p class="notice">Sorry, the test could not be loaded. Please check your connection and reload.</p></div>'; });

  function setNav(r) { $$(".appnav a").forEach(function (a) { if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }); }
  function route() {
    var h = location.hash || "#/", m = h.match(/^#\/text\/([1-3])$/);
    document.onkeydown = null;
    if (m && S && !S.done) { setNav("home"); viewText(+m[1] - 1); }
    else if (h === "#/quiz" && S && !S.done) { setNav("home"); viewQuiz(); }
    else if (h === "#/result" && S && S.done) { setNav("home"); viewResult(); }
    else if (h === "#/teacher") { setNav("teacher"); viewTeacher(); }
    else if (h === "#/pilot") { setNav("teacher"); viewPilot(); }
    else if (h === "#/check") { setNav("teacher"); viewCheck(); }
    else if (h === "#/about") { setNav("about"); viewAbout(); }
    else { setNav("home"); viewStart(); }
  }
  function where() { return S.stage === "quiz" ? "#/quiz" : "#/text/" + (S.text + 1); }

  /* =====================================================================
     START
     ===================================================================== */
  function viewStart() {
    var h = '<div class="wrap narrow player"><p class="eyebrow">Free · about 18 minutes · B1 to C1</p><h1>English level check</h1>' +
      '<p class="lead muted">Part 1: complete three short academic texts (about 12 minutes). Part 2: answer 12 quick questions (about 6 minutes). You get your level and the units to study next.</p>' +
      '<p class="notice small" style="margin-top:12px"><b>New version.</b> Your level is a first estimate while we check the test with real students.</p>';
    if (S && !S.done) h += '<div class="panel continue"><div class="grow"><p class="small muted">You have a test in progress</p><p><b>' + (S.stage === "quiz" ? "Part 2, question " + (S.q + 1) + " of " + P.diag.length : "Part 1, text " + (S.text + 1) + " of 3") + '</b></p></div><a class="btn primary" href="' + where() + '">Continue</a><button class="btn" type="button" id="restart">Start again</button></div>';
    if (S && S.done) h += '<div class="panel continue"><div class="grow"><p class="small muted">Your last result (' + esc(S.date) + ')</p><p><b>' + esc(S.result.level) + '</b></p></div><a class="btn primary" href="#/result">See my result</a></div>';
    h += '<div class="stage" style="margin-top:18px"><h2>How Part 1 works</h2>' +
      "<p>In each text, the first sentence is complete. After that, some words have their second half missing. Type the missing letters.</p>" +
      '<p class="example">The weather was <span class="stem">co</span><span class="ans">ld</span> and wet, so we stayed inside.<br><span class="small muted">You see “co” and type “ld” to make <b>cold</b>.</span></p>' +
      "<h2>Before you start</h2><ul>" +
      "<li>Find a quiet place and do it in one go: about 4 minutes for each text.</li>" +
      "<li>Don’t use a dictionary, a translator or AI. Spelling counts.</li>" +
      "<li>If you can’t think of a word, leave it empty and keep going.</li>" +
      "<li>You can go back and change answers before you finish.</li></ul>" +
      '<label class="q" for="nm" style="display:block;font-weight:700;margin:14px 0 6px">Your first name (optional: it is only shown on your result, on this device)</label><input class="input" id="nm" autocomplete="given-name" maxlength="40" value="' + esc((S && S.name) || "") + '">' +
      '<div class="actions"><button class="btn primary" type="button" id="go">' + (S && !S.done ? "Start a new test" : "Start the test") + "</button></div></div>" +
      '<p class="small muted" style="margin-top:14px">Teachers: <a href="#/teacher">how to use this test with your class</a>.</p></div>';
    app.innerHTML = h;
    on("#go", "click", start); on("#restart", "click", start);
    focusTop();
  }
  function start() {
    var nm = ($("#nm") && $("#nm").value.trim()) || (S && S.name) || "";
    var order = {}; P.diag.forEach(function (it) { order[it.id] = shuffle(it.o.map(function (_, k) { return k; })); });
    S = { version: P.version, name: nm.slice(0, 40), started: Date.now(), date: today(), stage: "text", text: 0, q: 0, typed: {}, answers: {}, order: order, done: false };
    save(); location.hash = "#/text/1"; if (location.hash === "#/text/1") route();
  }

  /* =====================================================================
     PART 1: C-TEXTS
     ===================================================================== */
  function key(ti, g) { return ti + "-" + g; }
  function viewText(ti) {
    S.stage = "text"; S.text = ti; save();
    var t = P.texts[ti];
    var body = t.parts.map(function (p) {
      if (!p.gap) return esc(p.t);
      var v = S.typed[key(ti, p.gap)] || "";
      return '<span class="w"><span class="stem">' + esc(p.stem) + '</span><input type="text" data-g="' + p.gap + '" value="' + esc(v) + '"' + (v ? ' class="filled"' : "") +
        ' autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" maxlength="20" aria-label="Gap ' + p.gap + ": the word starts with " + esc(p.stem) + '"></span>';
    }).join("");
    app.innerHTML = '<div class="wrap narrow player"><div class="stage">' +
      '<div class="stage-top"><span>Part 1 · Text ' + (ti + 1) + ' of 3</span><span class="bar" aria-hidden="true"><i style="width:' + Math.round(100 * ti / 4) + '%"></i></span></div>' +
      (ti === 0 ? '<p class="notice small" style="margin:0 0 12px">Type the missing letters to complete each word. Spelling counts. Leave a gap empty if you don’t know.</p>' : "") +
      "<h1 class=\"instr\" style=\"font-size:1.1rem\">" + esc(t.title) + '</h1><div class="ctext">' + body + "</div>" +
      '<div class="lc-nav"><button class="btn" type="button" id="back"' + (ti === 0 ? " disabled" : "") + '>← Back</button><button class="btn primary" type="button" id="next">' + (ti < 2 ? "Next text →" : "Go to Part 2 →") + "</button></div>" +
      '<p class="small muted" id="left" role="status" style="margin-top:10px"></p></div></div>';
    var inputs = $$(".ctext input");
    function left() { var n = inputs.filter(function (x) { return !x.value.trim(); }).length; $("#left").textContent = n ? n + " gap" + (n > 1 ? "s" : "") + " still empty." : "All gaps filled."; }
    inputs.forEach(function (inp, i) {
      inp.addEventListener("input", function () { S.typed[key(ti, inp.dataset.g)] = inp.value; inp.classList.toggle("filled", !!inp.value.trim()); save(); left(); });
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else $("#next").focus(); } });
    });
    left();
    on("#back", "click", function () { location.hash = "#/text/" + ti; });
    on("#next", "click", function () {
      if (ti < 2) location.hash = "#/text/" + (ti + 2);
      else { S.stage = "quiz"; S.q = 0; S.p1min = Math.max(1, Math.round((Date.now() - S.started) / 60000)); save(); location.hash = "#/quiz"; }
    });
    focusTop();
  }
  function gapRight(t, ti, p) {
    var typed = norm(S.typed[key(ti, p.gap)]); if (!typed) return false;
    var stem = norm(p.stem);
    return p.a.some(function (a) { a = norm(a); return stem + typed === a || typed === a; });
  }

  /* =====================================================================
     PART 2: STUDY-LIST QUESTIONS (do not count towards the level)
     ===================================================================== */
  function viewQuiz() {
    S.stage = "quiz"; save();
    var n = P.diag.length, it = P.diag[S.q], ord = S.order[it.id], ans = S.answers[it.id];
    app.innerHTML = '<div class="wrap narrow player"><div class="stage">' +
      '<div class="stage-top"><span>Part 2 · Question ' + (S.q + 1) + " of " + n + '</span><span class="bar" aria-hidden="true"><i style="width:' + Math.round(100 * (3 + S.q / n) / 4) + '%"></i></span></div>' +
      (S.q === 0 ? '<p class="notice small" style="margin:0 0 12px">Choose the best answer. These questions help choose what you should study next.</p>' : "") +
      '<h1 class="q" style="font-weight:600">' + esc(it.q).replace(/___/g, '<span class="blank" aria-label="gap"></span>') + "</h1>" +
      '<div class="opts" role="group" aria-label="Answers">' + ord.map(function (k, m) { return '<button class="opt' + (ans === k ? " chosen" : "") + '" type="button" data-k="' + k + '" aria-pressed="' + (ans === k) + '"><span class="k" aria-hidden="true">' + "ABCD"[m] + "</span><span>" + esc(it.o[k]) + "</span></button>"; }).join("") +
      '<button class="opt idk' + (ans === -1 ? " chosen" : "") + '" type="button" data-k="-1" aria-pressed="' + (ans === -1) + '"><span class="k" aria-hidden="true">?</span><span>I don’t know</span></button></div>' +
      '<div class="lc-nav"><button class="btn" type="button" id="back">← Back</button><button class="btn primary" type="button" id="next"' + (ans === undefined ? " disabled" : "") + ">" + (S.q + 1 < n ? "Next →" : "Finish and see my result") + "</button></div></div></div>";
    $$(".opt").forEach(function (b) {
      b.addEventListener("click", function () {
        S.answers[it.id] = +b.dataset.k; save();
        $$(".opt").forEach(function (x) { var c = x === b; x.classList.toggle("chosen", c); x.setAttribute("aria-pressed", c); });
        $("#next").disabled = false;
        if (S.q + 1 < n) { var at = S.q; setTimeout(function () { if (S.q === at && location.hash === "#/quiz") { S.q++; save(); viewQuiz(); } }, 280); }
        else $("#next").focus();
      });
    });
    on("#back", "click", function () { if (S.q > 0) { S.q--; save(); viewQuiz(); } else location.hash = "#/text/3"; });
    on("#next", "click", function () { if (S.q + 1 < n) { S.q++; save(); viewQuiz(); } else finish(); });
    document.onkeydown = function (e) {
      if (location.hash !== "#/quiz" || e.target.tagName === "INPUT") return;
      var k = "abcd".indexOf((e.key || "").toLowerCase());
      if (k > -1 && ord[k] !== undefined) $$(".opt")[k].click();
      if (e.key === "?") $(".idk").click();
    };
    focusTop();
  }

  /* =====================================================================
     SCORING
     ===================================================================== */
  function levelOf(total, cuts) { return total >= cuts.C1 ? "C1" : total >= cuts.B2 ? "B2" : total >= cuts.B1 ? "B1" : "Below B1"; }
  function score() {
    var perText = [], bits = [];
    P.texts.forEach(function (t, ti) { var n = 0; gaps(t).forEach(function (p) { var r = gapRight(t, ti, p); bits.push(r ? 1 : 0); if (r) n++; }); perText.push(n); });
    var total = perText.reduce(function (a, b) { return a + b; }, 0);
    var dbits = P.diag.map(function (it) { return S.answers[it.id] === it.a ? 1 : 0; });
    var empty = 0; P.texts.forEach(function (t, ti) { gaps(t).forEach(function (p) { if (!norm(S.typed[key(ti, p.gap)])) empty++; }); });
    return { total: total, max: bits.length, perText: perText, level: levelOf(total, P.cuts), gbits: bits, dbits: dbits, empty: empty };
  }
  function finish() {
    var un = P.diag.filter(function (it) { return S.answers[it.id] === undefined; }).length;
    if (un) { var first = P.diag.findIndex(function (it) { return S.answers[it.id] === undefined; }); S.q = first; save(); viewQuiz(); return; }
    S.result = score(); S.done = true; S.minutes = Math.max(1, Math.round((Date.now() - S.started) / 60000)); save();
    location.hash = "#/result";
  }
  function bitsToHex(bits) { var h = ""; for (var i = 0; i < bits.length; i += 4) { h += parseInt((bits.slice(i, i + 4).join("") + "000").slice(0, 4), 2).toString(16); } return h.toUpperCase(); }
  function hexToBits(hex, n) { var b = []; hex.split("").forEach(function (c) { var v = parseInt(c, 16).toString(2); b = b.concat(("0000" + v).slice(-4).split("").map(Number)); }); return b.slice(0, n); }
  function codeOf(s) { // e.g. LP2.B2.20-10-6.DAAA.GFFFFFFFC00F9000.17
    var r = s.result;
    return P.version + "." + (r.level === "Below B1" ? "A2" : r.level) + "." + r.perText.join("-") + ".D" + bitsToHex(r.dbits) + ".G" + bitsToHex(r.gbits) + "." + s.minutes;
  }

  /* =====================================================================
     RESULT
     ===================================================================== */
  function recs(level) {
    var want = level === "Below B1" ? ["A2", "B1"] : level === "C1" ? ["C1"] : [level, { B1: "B2", B2: "C1" }[level]];
    var ceiling = RANK[want[want.length - 1]], missed = {};
    P.diag.forEach(function (it) { if (it.unit && S.answers[it.id] !== it.a) missed[it.unit] = (missed[it.unit] || 0) + 1; });
    function list(hub, path, pre) {
      var units = HUBS[hub].filter(function (u) { return !u.archived; });
      var fromAnswers = units.filter(function (u) { return missed[pre + u.id] && RANK[u.level] <= ceiling; });
      var byLevel = units.filter(function (u) { return fromAnswers.indexOf(u) < 0 && (want.indexOf(u.level) > -1 || (u.quick && level !== "C1")); });
      return fromAnswers.concat(byLevel).slice(0, 6).map(function (u) {
        return '<li><a href="../' + path + "/#/u/" + esc(u.id) + '">' + esc(u.title) + '</a> <span class="lvl-tag" data-level="' + esc(u.level) + '">' + esc(u.level) + "</span>" + (missed[pre + u.id] ? ' <span class="small muted">· from your answers</span>' : "") + "</li>";
      }).join("");
    }
    return '<div class="panel" style="margin-top:14px"><h2>What to study next</h2><p class="small muted">Units marked “from your answers” teach points you missed in Part 2. The rest suit your level.</p><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))"><div><h3>Grammar Hub</h3><ul>' + list("grammar", "grammar-hub", "g:") + '</ul></div><div><h3>Vocabulary Hub</h3><ul>' + list("vocab", "vocabulary-hub", "v:") + "</ul></div></div></div>";
  }
  function viewResult() {
    var r = S.result, code = codeOf(S);
    var h = '<div class="wrap narrow player"><p class="eyebrow">Your result' + (S.name ? " · " + esc(S.name) : "") + " · " + esc(S.date) + '</p><div class="stage">' +
      '<p class="small muted" style="margin:0">Your estimated level <span class="prov">first estimate</span></p><p class="result-level">' + esc(r.level) + "</p>" +
      (r.level === "Below B1" ? '<p class="small muted" style="margin-top:0">This means A2 or lower.</p>' : "") +
      "<p>" + esc(BANDS[r.level]) + "</p>" +
      '<p class="small muted">This is a new version of the test, so treat your level as a first estimate. It is based on Part 1 only (' + r.total + " of " + r.max + " gaps right). The test checks reading, grammar and vocabulary in short academic texts. It does not test listening, speaking or writing, and it can’t predict an IELTS score.</p>" +
      "<h2>Your Part 1 scores</h2><div class=\"levelbars\">" + P.texts.map(function (t, i) {
        var v = r.perText[i], n = gaps(t).length;
        return '<div class="lb t3"><span>Text ' + (i + 1) + '</span><span class="track nomark"><i style="width:' + Math.round(100 * v / n) + '%"></i></span><span class="pass">' + v + "/" + n + "</span></div>";
      }).join("") + '</div><p class="small muted">The texts get harder from Text 1 to Text 3. Empty gaps: ' + r.empty + " · Time: " + S.minutes + " minutes</p></div>" +
      '<div class="panel" style="margin-top:14px"><h2>Your result code</h2><p class="small">Your estimated level: <b>' + esc(r.level) + '</b>. If your teacher asks for it, send this code. It contains only your level and scores, not your name.</p><p class="code" id="code">' + esc(code) + '</p><div class="actions lc-print-hide"><button class="btn primary" type="button" id="copy">Copy my result code</button><button class="btn" type="button" id="print">Print or save as PDF</button><a class="btn ghost" href="#/">Back to start</a></div><p class="small" id="msg" role="status"></p></div>' +
      recs(r.level) + (window.DNNext ? DNNext.html("levelcheck") : "") + "</div>";
    app.innerHTML = h;
    on("#copy", "click", function () {
      (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(function () { $("#msg").textContent = "Copied."; }, function () { $("#msg").textContent = "Select the code above and copy it."; });
    });
    on("#print", "click", function () { window.print(); });
    focusTop();
  }

  /* =====================================================================
     TEACHERS: PILOT GUIDE AND PILOT SHEET
     ===================================================================== */
  function viewTeacher() {
    app.innerHTML = '<div class="wrap narrow player"><p class="eyebrow">For teachers</p><h1>Using the Level Check with your class</h1><div class="stage">' +
      "<p>This version is shorter (about 18 minutes) and gets the level from three academic C-texts, a format with strong research evidence for reliability. Its cut-off scores are placeholders until a pilot sets them. You can help by trying it with students whose level you already know.</p>" +
      "<h2>In class (about 25 minutes)</h2><ol>" +
      "<li>To help set the cut-off scores, include students whose level you already know well, for example from a recent placement test or IELTS result. About 30 at each level (B1, B2, C1) across all classes is the aim.</li>" +
      "<li>Share the link <b>davenab.com/level-check</b>. Rules: no dictionaries, translators or AI; about 18 minutes; leave a gap empty if you don’t know.</li>" +
      "<li>Students press <b>Copy my result code</b> and send it to you.</li>" +
      "<li>For each student, write one line: name, the level you already know, and the code. For example: <code>Mina, B2, LP2.B2.20-10-6.DAAA.GFFFFFFFC00F9000.17</code></li>" +
      '<li>Paste all the lines into the <a href="#/pilot">pilot sheet</a>. It shows how well the test agrees with the levels you know, suggests better cut-off scores and lists gaps that don’t work. Download the CSV and send it to Dave.</li></ol>' +
      "<h2>How the level is worked out</h2><ul>" +
      "<li>Part 1 has three texts with 20 gaps each (60 in total). Each correctly completed word scores 1. Spelling counts; a few other correct words are accepted.</li>" +
      "<li>Current cut-off scores (placeholders): B1 from " + P.cuts.B1 + ", B2 from " + P.cuts.B2 + ", C1 from " + P.cuts.C1 + " out of 60.</li>" +
      "<li>Part 2 (12 questions from the main Level Check) only chooses the study list. It does not change the level.</li></ul>" +
      "<h2>Before you use the results</h2><ul><li>Only use students’ results for the pilot if your school allows it, and send codes without full names.</li></ul>" +
      '<div class="actions"><a class="btn primary" href="#/pilot">Open the pilot sheet</a></div><p class="small muted" style="margin-top:12px">Codes from the earlier 51-question test (they start with LC1) still work in <a href="v1/#/class">its class summary</a>.</p></div></div>';
    focusTop();
  }
  function parseLine(line) {
    var m = line.match(/LP\d+\.(A2|B1|B2|C1)\.(\d+)-(\d+)-(\d+)\.D([0-9A-F]+)\.G([0-9A-F]+)\.(\d+)/i);
    if (!m) return null;
    var pre = line.slice(0, m.index), lv = pre.match(/\b(A1|A2|B1|B2|C1|C2)\b(?![\s\S]*\b(A1|A2|B1|B2|C1|C2)\b)/i);
    var known = lv ? lv[1].toUpperCase() : "";
    var name = (lv ? pre.slice(0, lv.index) : pre).replace(/[,:;|\t-]+\s*$/, "").replace(/[,:;|\t]/g, " ").trim();
    var t = [+m[2], +m[3], +m[4]], total = t[0] + t[1] + t[2];
    return { name: name || "(no name)", known: known, level: m[1].toUpperCase() === "A2" ? "Below B1" : m[1].toUpperCase(), t: t, total: total, d: hexToBits(m[5].toUpperCase(), P.diag.length), g: hexToBits(m[6].toUpperCase(), 60), min: +m[7] };
  }
  function knownRank(k) { return k === "A1" || k === "A2" ? 0 : k === "B1" ? 1 : k === "B2" ? 2 : k === "C1" || k === "C2" ? 3 : -1; }
  function bestCut(lower, upper) { // contrasting groups: the score that misclassifies the fewest students between two adjacent levels
    if (!lower.length || !upper.length) return null;
    var best = [], min = Infinity;
    for (var c = 0; c <= 61; c++) {
      var e = lower.filter(function (x) { return x >= c; }).length + upper.filter(function (x) { return x < c; }).length;
      if (e < min) { min = e; best = [c]; } else if (e === min) best.push(c);
    }
    return { cut: Math.round((best[0] + best[best.length - 1]) / 2), errors: min, n: lower.length + upper.length };
  }
  function corr(x, y) {
    var n = x.length; if (n < 3) return null;
    var mx = x.reduce(function (a, b) { return a + b; }, 0) / n, my = y.reduce(function (a, b) { return a + b; }, 0) / n, sxy = 0, sx = 0, sy = 0;
    for (var i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sx += Math.pow(x[i] - mx, 2); sy += Math.pow(y[i] - my, 2); }
    return sx && sy ? sxy / Math.sqrt(sx * sy) : null;
  }
  function viewPilot() {
    app.innerHTML = '<div class="wrap player"><p class="eyebrow">For teachers</p><h1>Pilot sheet</h1><p class="muted">Paste one student per line: name, the level you already know, and their result code. For example <code>Mina, B2, LP2.B2.20-10-6.DAAA.GFFFFFFFC00F9000.17</code>. Nothing is sent anywhere: this works only in your browser.</p>' +
      '<label for="codes" class="small muted">Result lines</label><textarea class="input" id="codes" rows="8" spellcheck="false"></textarea>' +
      '<div class="actions"><button class="btn primary" type="button" id="run">Analyse</button><button class="btn" type="button" id="csv" disabled>Download CSV</button></div><div id="out" aria-live="polite"></div></div>';
    var rows = [];
    on("#run", "click", function () {
      rows = $("#codes").value.split(/\n/).map(parseLine).filter(Boolean);
      var out = $("#out");
      if (!rows.length) { out.innerHTML = '<p class="notice">No result codes found. Check that each line has a code that starts with LP</p>'; $("#csv").disabled = true; return; }
      $("#csv").disabled = false;
      var known = rows.filter(function (x) { return knownRank(x.known) > -1; });
      var by = { 0: [], 1: [], 2: [], 3: [] }; known.forEach(function (x) { by[knownRank(x.known)].push(x.total); });
      var names = ["Below B1", "B1", "B2", "C1"];
      function mean(a) { return a.length ? (a.reduce(function (p, q) { return p + q; }, 0) / a.length).toFixed(1) : "–"; }
      var cuts = { B1: bestCut(by[0], by[1]), B2: bestCut(by[1], by[2]), C1: bestCut(by[2], by[3]) };
      var sugg = { B1: cuts.B1 ? cuts.B1.cut : P.cuts.B1, B2: cuts.B2 ? cuts.B2.cut : P.cuts.B2, C1: cuts.C1 ? cuts.C1.cut : P.cuts.C1 };
      function agree(c) { var a = known.filter(function (x) { return levelOf(x.total, c) === names[knownRank(x.known)]; }).length; return known.length ? Math.round(100 * a / known.length) + "% (" + a + " of " + known.length + ")" : "–"; }
      var few = [0, 1, 2, 3].some(function (k) { return by[k].length && by[k].length < 20; }) || known.length < 60;
      var h = '<h2 style="margin-top:22px">Agreement with the levels you know</h2>' +
        '<div class="scroll-x"><table class="lc-table"><thead><tr><th>Known level</th><th class="num">Students</th><th class="num">Average score /60</th></tr></thead><tbody>' +
        [0, 1, 2, 3].map(function (k) { return "<tr><td>" + names[k] + '</td><td class="num">' + by[k].length + '</td><td class="num">' + mean(by[k]) + "</td></tr>"; }).join("") + "</tbody></table></div>" +
        "<ul><li>Current cut-offs (B1 " + P.cuts.B1 + ", B2 " + P.cuts.B2 + ", C1 " + P.cuts.C1 + ") agree with the known level for <b>" + agree(P.cuts) + "</b>.</li>" +
        "<li>Suggested cut-offs (B1 " + sugg.B1 + ", B2 " + sugg.B2 + ", C1 " + sugg.C1 + ") would agree for <b>" + agree(sugg) + "</b>.</li></ul>" +
        '<p class="small muted">Suggested cut-offs use the contrasting groups method: for each pair of neighbouring levels, the score that puts the fewest students on the wrong side. A level with no students keeps its current cut-off.</p>' +
        (!(sugg.B1 <= sugg.B2 && sugg.B2 <= sugg.C1) ? '<p class="notice small">The suggested cut-offs overlap, so the levels are not separating yet. More students are needed.</p>' : "") +
        (few ? '<p class="notice small">Too few students to trust these suggestions yet. Aim for about 30 at each level before changing the cut-offs.</p>' : "");
      // gap analysis
      var all = P.texts.reduce(function (a, t, ti) { return a.concat(gaps(t).map(function (p) { return { ti: ti, p: p }; })); }, []);
      var flagged = [];
      all.forEach(function (g, i) {
        var col = rows.map(function (x) { return x.g[i]; }), rest = rows.map(function (x) { return x.total - x.g[i]; });
        var fac = col.reduce(function (a, b) { return a + b; }, 0) / rows.length, r = corr(col, rest);
        var why = [];
        if (fac >= 0.95) why.push("almost everyone right");
        if (fac <= 0.05) why.push("almost no one right");
        if (r !== null && r < 0.2) why.push("doesn’t separate stronger and weaker students (r = " + r.toFixed(2) + ")");
        if (why.length) flagged.push("<tr><td>Text " + (g.ti + 1) + ", gap " + g.p.gap + "</td><td>" + esc(g.p.a[0]) + '</td><td class="num">' + Math.round(fac * 100) + "%</td><td>" + why.join("; ") + "</td></tr>");
      });
      h += "<h2>Gaps to check</h2>" + (rows.length < 20 ? '<p class="small muted">Gap checks need at least 20 students to mean much.</p>' : "") +
        (flagged.length ? '<div class="scroll-x"><table class="lc-table"><thead><tr><th>Gap</th><th>Word</th><th class="num">Right</th><th>Why</th></tr></thead><tbody>' + flagged.join("") + "</tbody></table></div>" : "<p>No gaps flagged.</p>");
      h += "<h2>Students</h2>" + '<div class="scroll-x"><table class="lc-table"><thead><tr><th>Name</th><th>Known</th><th>Test</th><th class="num">T1</th><th class="num">T2</th><th class="num">T3</th><th class="num">Total</th><th class="num">Min</th></tr></thead><tbody>' +
        rows.map(function (x) { var miss = x.known && knownRank(x.known) > -1 && names[knownRank(x.known)] !== x.level; return "<tr><td>" + esc(x.name) + "</td><td>" + esc(x.known || "–") + "</td><td><b>" + esc(x.level) + "</b>" + (miss ? ' <span class="flag">differs</span>' : "") + '</td><td class="num">' + x.t.join('</td><td class="num">') + '</td><td class="num">' + x.total + '</td><td class="num">' + x.min + "</td></tr>"; }).join("") + "</tbody></table></div>";
      out.innerHTML = h;
    });
    on("#csv", "click", function () {
      var gh = []; P.texts.forEach(function (t, ti) { gaps(t).forEach(function (p) { gh.push("T" + (ti + 1) + "G" + p.gap + "_" + p.a[0]); }); });
      var dh = P.diag.map(function (it) { return "Q_" + it.id; });
      var lines = [["Name", "Known level", "Test level", "Text 1", "Text 2", "Text 3", "Total /60", "Minutes"].concat(gh, dh).join(",")].concat(rows.map(function (x) {
        return ['"' + x.name.replace(/"/g, '""') + '"', x.known, x.level].concat(x.t, [x.total, x.min], x.g, x.d).join(",");
      }));
      var blob = new Blob([lines.join("\n")], { type: "text/csv" }), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "level-check-pilot.csv"; document.body.appendChild(a); a.click(); a.remove();
    });
    focusTop();
  }
  function viewCheck() { // for Dave: every gap and accepted answer. Not linked from the student pages.
    app.innerHTML = '<div class="wrap player"><p class="eyebrow">For Dave</p><h1>Check the texts and answers</h1><p class="muted">Every gap with the answers the test accepts. To change a text or add an accepted answer, edit <code>_tools/level-check-pilot/texts.txt</code> and run the build. Please don’t share this page with students.</p>' +
      P.texts.map(function (t, ti) {
        return '<div class="stage" style="margin-top:14px"><h2>Text ' + (ti + 1) + ": " + esc(t.title) + ' <span class="lvl-tag" data-level="' + esc(t.aim) + '">' + esc(t.aim) + '</span></h2><p class="ctext">' +
          t.parts.map(function (p) { return p.gap ? "<b>" + esc(p.stem) + "</b><u>" + esc(p.a[0].slice(p.stem.length)) + "</u><sup>" + p.gap + "</sup>" : esc(p.t); }).join("") + "</p>" +
          '<p class="small">' + gaps(t).map(function (p) { return p.gap + ". " + esc(p.a.join(" / ")); }).join(" · ") + "</p></div>";
      }).join("") + "</div>";
    focusTop();
  }
  function viewAbout() {
    app.innerHTML = '<div class="wrap narrow player"><p class="eyebrow">About</p><h1>About the Level Check</h1><div class="stage">' +
      "<p>This free test was written by Dave Nab, an EAP teacher, for university and IELTS students at about B1 to C1 (CEFR). It replaced the earlier 51-question version in December 2026.</p>" +
      "<ul><li>Part 1 uses C-texts: short texts where the second half of some words is missing. Research on this format shows high reliability and a strong link with reading and listening ability.</li>" +
      "<li>Your level comes from Part 1. The cut-off scores are first estimates until we have checked the test with students whose level is already known.</li>" +
      "<li>Part 2 only chooses the units you should study next.</li>" +
      "<li>No sign-in. Your answers and result are saved only in this browser on this device. Nothing is sent to a server, and no AI is used.</li></ul>" +
      '<div class="actions"><button class="btn" type="button" id="clear">Clear my data</button></div><p class="small" id="msg" role="status"></p></div></div>';
    on("#clear", "click", function () { try { localStorage.removeItem(KEY); } catch (e) {} S = null; $("#msg").textContent = "Your saved answers and result have been cleared."; });
    focusTop();
  }
})();

/* Register Swapper (hidden test copy, Dec 2026).
   Teaches the swaps that make writing sound spoken, then quick practice, sentence rewrites and one paragraph.
   Plain static page: no framework, no build step, no sign-in. Progress stays in localStorage on this device.
   Optional AI feedback (a button) goes to Dave's Cloudflare Worker route /register through /assets/ai.js.
   Content lives in data/*.json; every item is "verified": false until Dave checks it. */
(function () {
  "use strict";

  /* ---------------- settings ---------------- */
  var APP = "register";
  var STORE = "rs-v1";
  var AI_PER_HOUR = 20;                  // AI checks per hour on this device (assets/ai.js)
  var REVIEW = [1, 2, 4, 8, 16];          // sessions until an item comes back, by box 1-5
  var PLAN = ["spot", "choose", "gap", "choose", "spot", "gap", "tm", "choose", "gap", "rewrite", "rewrite", "para"];
  var LEVELS = ["B1", "B2", "C1"];
  var LEVEL_NAMES = { 1: "Spoken", 2: "Mostly spoken", 3: "Neutral", 4: "Mostly academic", 5: "Academic" };
  var SELF_CHECK = ["Does it sound like an essay, not like speech?", "Is the meaning the same as the original?", "Is it natural, not over the top?"];

  var app = document.getElementById("app");
  var D = { lessons: [], byCode: {}, items: [], byId: {}, paras: [], scan: [], problems: [], loaded: false, error: "" };
  var RUN = null;          // the current session (memory only)
  var XRAY = { text: "", res: null, busy: false };

  /* ---------------- helpers ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function words(t) { return (String(t || "").match(/\S+/g) || []).length; }
  function norm(t) {
    var s = String(t || "").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
    var stripped = s.replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "");
    s = stripped || s;
    return s.split(" ").map(function (w) { return /^[a-z]{4,}iz(e|es|ed|ing|ation)$/.test(w) && !/^(seiz|capsiz)/.test(w) ? w.replace(/iz(e|es|ed|ing|ation)$/, "is$1") : w; }).join(" ");
  }
  function codeName(c) { var l = D.byCode[c]; return l ? l.name : c; }
  function codeChip(c) { return '<span class="code' + (c === "TM" ? " formal" : "") + '" title="' + esc(codeName(c)) + '">' + esc(c) + "</span>"; }
  function focusH() { var h = $("#app h1, #app h2"); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } window.scrollTo(0, 0); }
  function aiOn() { return !!(window.DNAI && DNAI.available()); }
  function aiPost(payload) { return DNAI.post("/register", payload, { app: APP, perHour: AI_PER_HOUR, timeout: 25000 }); }
  function draftTag() { return '<span class="tag draft" title="Dave has not checked this content yet">Draft content</span>'; }

  /* ---------------- storage (works without it) ---------------- */
  function blank() { return { v: 1, sessions: 0, level: 0, items: {}, swaps: {}, cards: {}, mine: [], history: [] }; }
  var S = (function () { try { var x = JSON.parse(localStorage.getItem(STORE) || "null"); if (x && x.v === 1) return Object.assign(blank(), x); } catch (e) {} return blank(); })();
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} }
  function itemState(id) { return S.items[id] || (S.items[id] = { box: 0, due: 0, right: 0, wrong: 0 }); }
  function record(it, ok) {
    var st = itemState(it.id);
    if (ok) { st.right++; st.box = Math.min(5, (st.box || 0) + 1); } else { st.wrong++; st.box = 1; }
    st.due = S.sessions + 1 + REVIEW[st.box - 1];
    var sw = S.swaps[it.swap] || (S.swaps[it.swap] = { right: 0, total: 0 });
    sw.total++; if (ok) sw.right++;
    S.cards[it.swap] = true;
    save();
  }
  function addMine(from, to, code) {
    from = String(from || "").trim(); to = String(to || "").trim();
    if (!from || !to || norm(from) === norm(to) || /^\(/.test(to) || words(from) > 6 || words(to) > 8) return;
    if (S.mine.some(function (m) { return norm(m.from) === norm(from) && norm(m.to) === norm(to); })) return;
    S.mine.unshift({ from: from, to: to, code: code, at: new Date().toISOString().slice(0, 10) });
    S.mine = S.mine.slice(0, 300); save();
  }

  /* ---------------- data ---------------- */
  function load() {
    var files = ["lessons", "items", "paragraphs", "scan"];
    return Promise.all(files.map(function (f) { return fetch("data/" + f + ".json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(f); return r.json(); }); }))
      .then(function (r) {
        D.lessons = r[0].swaps || []; D.lessons.forEach(function (l) { D.byCode[l.code] = l; });
        D.paras = r[2].paragraphs || [];
        D.scan = (r[3].patterns || []).map(function (p) { try { return Object.assign({}, p, { rx: new RegExp("(^|[^A-Za-z'\u2019])(" + p.re + ")(?![A-Za-z])", "gi") }); } catch (e) { D.problems.push("Scan pattern " + p.re + ": bad pattern"); return null; } }).filter(Boolean);
        (r[1].items || []).forEach(function (it) { var p = checkItem(it); if (p) D.problems.push(it.id + ": " + p); else { D.items.push(it); D.byId[it.id] = it; } });
        D.loaded = true;
      }).catch(function () { D.error = "The practice files could not be loaded. Check your internet connection and reload the page."; });
  }
  function checkItem(it) {
    if (!it.id || !D.byCode[it.swap]) return "unknown swap code";
    if (it.type === "spot") { var ch = chunks(it.prompt).map(function (t) { return norm(t.text); }); if (!(it.targets || []).length) return "no targets"; for (var i = 0; i < it.targets.length; i++) if (ch.indexOf(norm(it.targets[i].t)) < 0) return "target '" + it.targets[i].t + "' is not a [chunk] in the prompt"; return ""; }
    if (it.type === "choose") return (it.options || []).filter(function (o) { return o.ok; }).length === 1 ? "" : "needs exactly one option with ok: true";
    if (it.type === "gap") return it.frame && it.frame.indexOf("___") >= 0 && (it.accepted || []).length ? "" : "needs a frame with ___ and accepted answers";
    if (it.type === "rewrite") return (it.models || []).length ? "" : "needs model answers";
    return "unknown type";
  }

  /* ---------------- register scan (instant, in the browser) ---------------- */
  function scanText(text) {
    var found = [];
    function add(start, end, code, strength, q) { found.push({ start: start, end: end, code: code, kind: code === "TM" ? "formal" : "spoken", strength: strength, hint: q, src: "scan" }); }
    D.scan.forEach(function (p) {
      p.rx.lastIndex = 0; var m;
      while ((m = p.rx.exec(text))) { var s = m.index + m[1].length; add(s, s + m[2].length, p.code, p.s, p.q); if (m[0].length === 0) p.rx.lastIndex++; }
    });
    var rc = /[A-Za-z]+(?:n['\u2019]t|['\u2019](?:re|ve|ll|m|d))(?![A-Za-z])|\b(?:it|that|there|here|what|who|where|he|she|how)['\u2019]s(?![A-Za-z])/gi, m2;
    while ((m2 = rc.exec(text))) add(m2.index, m2.index + m2[0].length, "CT", "definite", "How do you write this without the apostrophe?");
    var rs = /(^|[.!?]\s+)(And|But|So|Also|Plus)\b/g, m3;
    while ((m3 = rs.exec(text))) { var s3 = m3.index + m3[1].length; add(s3, s3 + m3[2].length, "SO", "definite", "Which linking word could start this sentence instead?"); }
    var rq = /[?!]/g, m4;
    while ((m4 = rq.exec(text))) add(m4.index, m4.index + 1, "QX", "definite", m4[0] === "?" ? "Can you make this question a statement?" : "Essays use a full stop, not !");
    found.sort(function (a, b) { return (a.strength === b.strength ? 0 : a.strength === "definite" ? -1 : 1) || (b.end - b.start) - (a.end - a.start); });
    var out = [];
    found.forEach(function (f) { if (!out.some(function (o) { return f.start < o.end && f.end > o.start; })) out.push(f); });
    return out.sort(function (a, b) { return a.start - b.start; });
  }
  function merge(aiSpans, scanSpans) {
    var out = (aiSpans || []).map(function (s) { return Object.assign({ strength: "definite", src: "ai" }, s); });
    scanSpans.forEach(function (f) { if (f.strength === "definite" && !out.some(function (o) { return f.start < o.end && f.end > o.start; })) out.push(f); });
    return out.sort(function (a, b) { return a.start - b.start; });
  }
  function estimate(text, flags) {
    var n = Math.max(1, words(text)), w = 0;
    flags.forEach(function (f) { w += f.strength === "check" ? 0.5 : 1; });
    var d = w / n * 10;
    return d === 0 ? 4 : d < 0.6 ? 3 : d < 1.4 ? 2 : 1;
  }
  function annotate(text, flags) {
    var html = "", at = 0;
    flags.forEach(function (f, i) {
      html += esc(text.slice(at, f.start));
      html += '<span class="flag ' + f.kind + (f.strength === "check" ? " maybe" : "") + '">' + esc(text.slice(f.start, f.end)) + '<sup aria-label="code ' + esc(codeName(f.code)) + '">' + (i + 1) + " " + esc(f.code) + "</sup></span>";
      at = f.end;
    });
    return html + esc(text.slice(at));
  }
  function meterHtml(level, est) {
    var cells = ""; for (var i = 1; i <= 5; i++) cells += '<span class="' + (i <= level ? "on" : "") + '"></span>';
    return '<div class="meter" role="img" aria-label="How academic it sounds: ' + esc(LEVEL_NAMES[level]) + '"><p class="mnow">Sounds: ' + esc(LEVEL_NAMES[level]) + (est ? ' <span class="small muted">(estimate)</span>' : "") + '</p><div class="mbar">' + cells + '</div><div class="mlabels"><span>Spoken</span><span>Neutral</span><span>Academic</span></div></div>';
  }
  function flagList(text, flags, withHints) {
    if (!flags.length) return "";
    return '<ol class="flaglist">' + flags.map(function (f, i) {
      return "<li>" + codeChip(f.code) + "<span><b>" + (i + 1) + ". " + esc(text.slice(f.start, f.end)) + "</b>: " + esc(codeName(f.code)) + (f.strength === "check" ? " (maybe)" : "") + (withHints && f.hint ? "<br>" + esc(f.hint) : "") + "</span></li>";
    }).join("") + "</ol>";
  }

  /* ---------------- lesson card ---------------- */
  function card(code, open) {
    var l = D.byCode[code]; if (!l) return "";
    return '<details class="lcard"' + (open ? " open" : "") + '><summary>' + codeChip(code) + " " + esc(l.name) + ': <span class="muted">' + esc(l.fold) + '</span><span class="more">Show lesson</span></summary><div class="lc-body">' +
      "<p><b>Why:</b> " + esc(l.why) + "</p><p><b>How:</b> " + esc(l.how) + "</p>" +
      '<ul class="ex">' + l.examples.map(function (e) { return '<li><span class="from">' + esc(e[0]) + '</span><span aria-hidden="true">→</span><span class="sr">becomes</span><span class="to">' + esc(e[1]) + "</span></li>"; }).join("") + "</ul>" +
      '<p class="watch"><b>Watch out:</b> ' + esc(l.watch) + "</p></div></details>";
  }

  /* ---------------- choosing items ---------------- */
  function pool(type) {
    return D.items.filter(function (it) {
      if (type === "tm") return it.swap === "TM" && it.type === "choose";
      if (type === "choose") return it.type === "choose" && it.swap !== "TM";
      return it.type === type;
    });
  }
  function score(it, usedSwaps) {
    var st = S.items[it.id], lvl = LEVELS.indexOf(it.level), s = 0;
    if (st && st.box && st.due <= S.sessions + 1) s += 100;           // due for review
    else if (!st || !(st.right + st.wrong)) s += 50;                   // new
    else s += 10 - (st.box || 0);                                      // seen: weakest first
    s -= Math.abs(lvl - S.level) * 20;
    if (usedSwaps[it.swap]) s -= 30 * usedSwaps[it.swap];
    return s + Math.random() * 8;
  }
  function pick(type, used, usedSwaps, onlySwap) {
    var list = pool(type).filter(function (it) { return !used[it.id] && (!onlySwap || it.swap === onlySwap); });
    if (!list.length) return null;
    list.sort(function (a, b) { return score(b, usedSwaps) - score(a, usedSwaps); });
    return list[0];
  }
  function buildSession(onlySwap) {
    var used = {}, usedSwaps = {}, list = [];
    if (onlySwap) {
      var mine = D.items.filter(function (it) { return it.swap === onlySwap; });
      var quick = mine.filter(function (it) { return it.type !== "rewrite"; }).sort(function (a, b) { return score(b, {}) - score(a, {}); }).slice(0, 8);
      var rw = mine.filter(function (it) { return it.type === "rewrite"; }).sort(function (a, b) { return score(b, {}) - score(a, {}); }).slice(0, 2);
      var order = { spot: 0, choose: 1, gap: 2 };
      return quick.sort(function (a, b) { return order[a.type] - order[b.type]; }).concat(rw).map(function (it) { return { kind: "item", it: it }; });
    }
    PLAN.forEach(function (t) {
      if (t === "para") {
        var ps = D.paras.slice().sort(function (a, b) { return ((S.items[a.id] || {}).right || 0) + ((S.items[a.id] || {}).wrong || 0) - (((S.items[b.id] || {}).right || 0) + ((S.items[b.id] || {}).wrong || 0)) || Math.abs(LEVELS.indexOf(a.level) - S.level) - Math.abs(LEVELS.indexOf(b.level) - S.level) || Math.random() - 0.5; });
        if (ps[0]) list.push({ kind: "para", it: ps[0] });
        return;
      }
      var it = pick(t, used, usedSwaps);
      if (it) { used[it.id] = 1; usedSwaps[it.swap] = (usedSwaps[it.swap] || 0) + 1; list.push({ kind: "item", it: it }); }
    });
    return list;
  }
  function startRun(onlySwap, retryList) {
    var list = retryList || buildSession(onlySwap);
    RUN = { swap: onlySwap || "", list: list, i: 0, res: [], retry: !!retryList, single: !!retryList && retryList.length === 1 && /^#\/try\//.test(location.hash) };
    if (location.hash === "#/go") { goPage(); focusH(); } else location.hash = "#/go";
  }

  /* ---------------- spot it: [chunks] in the prompt ---------------- */
  function chunks(prompt) {
    var out = [], re = /\[([^\]]+)\]|(\S+)|(\s+)/g, m, space = false;
    while ((m = re.exec(prompt))) {
      if (m[3]) { space = true; continue; }
      if (m[1] != null) { out.push({ text: m[1], space: space }); space = false; continue; }
      var w = m[2], parts = w.split(/(\[[^\]]*\])/).filter(Boolean);
      parts.forEach(function (p, k) { var c = /^\[(.*)\]$/.exec(p); out.push({ text: c ? c[1] : p, space: k === 0 ? space : false }); });
      space = false;
    }
    return out;
  }
  function renderSpot(it, box, done) {
    // Every word is its own button, so the chunk boundaries do not give the answer away.
    // Words of one [chunk] belong together: tapping one of them selects the whole chunk.
    var toks = chunks(it.prompt), targets = it.targets.map(function (t) { return norm(t.t); }), hintN = 0, btns = "";
    toks.forEach(function (t, g) {
      t.text.split(/\s+/).forEach(function (w, k) {
        btns += ((t.space || k) && (g || k) ? '<span aria-hidden="true"> </span>' : "") + '<button type="button" class="tok" aria-pressed="false" data-g="' + g + '">' + esc(w) + "</button>";
      });
    });
    box.innerHTML = '<p class="question" id="q">Tap the words that sound spoken or too informal for an essay.</p>' +
      '<div class="tokens" role="group" aria-labelledby="q">' + btns + "</div>" +
      '<div id="hintbox" aria-live="polite"></div><div class="actions"><button class="btn primary" type="button" id="chk">Check my answer</button><button class="btn quiet" type="button" id="hint">Hint</button></div><div id="fb" aria-live="polite"></div>';
    function group(g) { return $$('.tok[data-g="' + g + '"]', box); }
    $$(".tok", box).forEach(function (b) { b.addEventListener("click", function () { if (b.disabled) return; var on = b.getAttribute("aria-pressed") !== "true"; group(b.dataset.g).forEach(function (x) { x.setAttribute("aria-pressed", on ? "true" : "false"); }); }); });
    $("#hint", box).addEventListener("click", function () {
      hintN++;
      if (hintN <= 2) $("#hintbox", box).innerHTML += '<p class="hint">' + esc(it.hint[hintN - 1] || "") + "</p>";
      if (hintN >= 2) { $("#hint", box).textContent = "Show the answer"; }
      if (hintN >= 3) finish(true);
    });
    $("#chk", box).addEventListener("click", function () {
      if (!$$('.tok[aria-pressed="true"]', box).length) { $("#fb", box).innerHTML = '<p class="notice">Tap at least one word first, or press Hint.</p>'; return; }
      finish(false);
    });
    function finish(shown) {
      var right = 0, wrongPick = 0, nT = 0;
      toks.forEach(function (t, g) {
        var isT = targets.indexOf(norm(t.text)) >= 0, bs = group(g), on = bs.length && bs[0].getAttribute("aria-pressed") === "true";
        bs.forEach(function (b) { b.disabled = true; b.classList.add(isT && on ? "ok" : isT ? "miss" : on ? "bad" : "x"); });
        if (isT) nT++;
        if (isT && on) right++; else if (!isT && on) wrongPick++;
      });
      var ok = !shown && right === nT && !wrongPick;
      $(".actions", box).hidden = true;
      $("#fb", box).innerHTML = '<div class="feedback ' + (ok ? "ok" : "bad") + '"><h2 tabindex="-1">' + (ok ? "✓ Well spotted" : shown ? "Here is the answer" : "✗ Not quite: you found " + right + " of " + nT + (wrongPick ? ", and tapped " + wrongPick + " that " + (wrongPick > 1 ? "are" : "is") + " fine" : "")) + "</h2>" +
        '<ul class="flaglist">' + it.targets.map(function (t) { return "<li>" + codeChip(t.code) + "<span><b>" + esc(t.t) + "</b> → " + esc(t.fix) + "</span></li>"; }).join("") + "</ul>" +
        '<p><b>Academic version:</b> ' + esc(it.model) + "</p></div>";
      $("#fb h2", box).focus();
      if (ok) it.targets.forEach(function (t) { addMine(t.t, t.fix, t.code); });
      done(ok);
    }
  }

  /* ---------------- choose ---------------- */
  function promptHtml(p) { return esc(p).replace(/\[\[(.+?)\]\]/g, '<mark>$1</mark>'); }
  function renderChoose(it, box, done) {
    var opts = shuffle(it.options), hintN = 0;
    var q = it.question || (/\[\[/.test(it.prompt) ? "Which is the best academic choice for the highlighted words?" : "Which is best in an essay?");
    box.innerHTML = '<p class="prompt">' + promptHtml(it.prompt) + '</p><p class="question" id="q">' + esc(q) + '</p><div class="opts" role="group" aria-labelledby="q">' +
      opts.map(function (o, i) { return '<button class="opt" type="button" data-i="' + i + '">' + esc(o.t) + "</button>"; }).join("") + '</div><div id="hintbox" aria-live="polite"></div><div class="actions"><button class="btn quiet" type="button" id="hint">Hint</button></div><div id="fb" aria-live="polite"></div>';
    $("#hint", box).addEventListener("click", function () {
      hintN++;
      if (hintN <= 2) $("#hintbox", box).innerHTML += '<p class="hint">' + esc(it.hint[hintN - 1] || "") + "</p>";
      if (hintN >= 2) $("#hint", box).hidden = true;
    });
    $$(".opt", box).forEach(function (b) {
      b.addEventListener("click", function () {
        var o = opts[+b.dataset.i], good = opts.filter(function (x) { return x.ok; })[0];
        $$(".opt", box).forEach(function (x) { x.disabled = true; var oo = opts[+x.dataset.i]; if (oo.ok) x.classList.add("ok"); });
        b.setAttribute("aria-pressed", "true");
        if (!o.ok) b.classList.add("bad");
        $(".actions", box).hidden = true;
        var others = opts.filter(function (x) { return x !== o && !x.ok; });
        $("#fb", box).innerHTML = '<div class="feedback ' + (o.ok ? "ok" : "bad") + '"><h2 tabindex="-1">' + (o.ok ? "✓ Right" : "✗ Not the best choice") + "</h2>" +
          (o.ok ? "<p>" + esc(o.why) + "</p>" : "<p><b>" + esc(o.t) + ":</b> " + esc(o.why) + "</p><p><b>Best:</b> " + esc(good.t) + ". " + esc(good.why) + "</p>") +
          (others.length ? "<details><summary>Why not the others?</summary><ul>" + others.map(function (x) { return "<li><b>" + esc(x.t) + ":</b> " + esc(x.why) + "</li>"; }).join("") + "</ul></details>" : "") + "</div>";
        $("#fb h2", box).focus();
        var hl = /\[\[(.+?)\]\]/.exec(it.prompt);
        if (o.ok && hl) addMine(hl[1], good.t, it.swap);
        done(o.ok && hintN < 2);
      });
    });
  }

  /* ---------------- gap ---------------- */
  function renderGap(it, box, done) {
    var tries = 0, hintN = 0, origHtml = esc(it.prompt);
    var oi = it.prompt.toLowerCase().indexOf(String(it.original).toLowerCase());
    if (oi >= 0) origHtml = esc(it.prompt.slice(0, oi)) + "<mark>" + esc(it.prompt.slice(oi, oi + it.original.length)) + "</mark>" + esc(it.prompt.slice(oi + it.original.length));
    var parts = it.frame.split("___");
    box.innerHTML = '<div class="spoken-box"><span class="lbl">Spoken</span>' + origHtml + '</div><p class="question" id="q">Write a more academic word or phrase for the highlighted words.</p>' +
      '<p class="frame">' + esc(parts[0]) + '<label class="sr" for="gapin">Your word or phrase</label><input id="gapin" class="gap" type="text" autocomplete="off" autocapitalize="off" spellcheck="false">' + esc(parts.slice(1).join("___")) + "</p>" +
      '<div id="hintbox" aria-live="polite"></div><div class="actions"><button class="btn primary" type="button" id="chk">Check my answer</button><button class="btn quiet" type="button" id="hint">Hint</button></div><div id="fb" aria-live="polite"></div>';
    var inp = $("#gapin", box);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); check(); } });
    $("#chk", box).addEventListener("click", check);
    $("#hint", box).addEventListener("click", function () {
      hintN++;
      if (hintN <= 2) $("#hintbox", box).innerHTML += '<p class="hint">' + esc(it.hint[hintN - 1] || "") + "</p>";
      if (hintN >= 2) $("#hint", box).textContent = "Show the answer";
      if (hintN >= 3) end(false, "Here is the answer");
    });
    function acceptedHtml() { return "<p><b>Good answers:</b> " + it.accepted.map(esc).join(", ") + "</p><p class=\"small muted\">" + esc(it.why || "") + "</p>"; }
    function end(ok, title, extra) {
      inp.disabled = true; $(".actions", box).hidden = true;
      $("#fb", box).innerHTML = '<div class="feedback ' + (ok ? "ok" : "bad") + '"><h2 tabindex="-1">' + esc(title) + "</h2>" + (extra || "") + acceptedHtml() + "</div>";
      $("#fb h2", box).focus();
      if (ok) addMine(it.original, inp.value, it.swap);
      done(ok && tries === 1 && hintN < 2);
    }
    function retry(msg) {
      $("#fb", box).innerHTML = '<div class="feedback bad"><h2 tabindex="-1">✗ Not yet</h2><p>' + esc(msg) + "</p><p>" + (tries < 2 ? "Try once more." : "") + "</p></div>";
      $("#fb h2", box).focus();
      if (tries >= 2) setTimeout(function () { end(false, "Here is the answer", "<p>" + esc(msg) + "</p>"); }, 50);
      else inp.select();
    }
    function check() {
      var v = inp.value.trim(); if (!v) { inp.focus(); return; }
      tries++;
      var n = norm(v);
      if (it.accepted.some(function (a) { return norm(a) === n; })) return end(true, "✓ Right");
      var near = it.near || {}, key = Object.keys(near).filter(function (k) { return norm(k) === n; })[0];
      if (key) {
        var nm = near[key];
        if (nm[0] === "ok_rare") return end(true, "✓ Correct, but…", "<p>" + esc(nm[1]) + "</p>");
        return retry(nm[1]);
      }
      if (!aiOn()) return selfJudge(v);
      $("#fb", box).innerHTML = '<p class="muted"><span class="spin" aria-hidden="true"></span> Checking your answer with AI…</p>';
      $("#chk", box).disabled = true;
      aiPost({ mode: "word", source: it.prompt, original: it.original, frame: it.frame, accepted: it.accepted, answer: v }).then(function (r) {
        $("#chk", box).disabled = false;
        var why = r.reason ? esc(r.reason) : "";
        if (r.status === "good") return end(true, "✓ That works", (why ? "<p>" + why + "</p>" : "") + '<p class="small muted">Checked by AI. It can be wrong or miss things.</p>');
        if (r.status === "ok_rare") return end(true, "✓ Correct, but…", (why ? "<p>" + why + "</p>" : "") + '<p class="small muted">Checked by AI. It can be wrong or miss things.</p>');
        var label = { informal: "This still sounds informal.", too_formal: "This is too formal for an essay.", wrong_meaning: "This changes the meaning.", grammar: "This does not fit the sentence grammatically." }[r.status] || "This is not quite right.";
        retry(label + (r.reason ? " " + r.reason : "") + " (AI check: it can be wrong.)");
      }).catch(function () { $("#chk", box).disabled = false; selfJudge(v); });
    }
    function selfJudge(v) {
      $("#fb", box).innerHTML = '<div class="feedback neutral"><h2 tabindex="-1">This is not one of the answers I expected</h2><p>Your answer: <b>' + esc(v) + "</b></p>" + acceptedHtml() + '<p>Compare. Is yours just as academic, with the same meaning?</p><div class="actions"><button class="btn primary" type="button" data-j="1">✓ Mine works too</button><button class="btn" type="button" data-j="0">✗ Mine needs work</button></div></div>';
      $(".actions", box).hidden = true; inp.disabled = true; $("#fb h2", box).focus();
      $$("[data-j]", box).forEach(function (b) { b.addEventListener("click", function () { $$("[data-j]", box).forEach(function (x) { x.disabled = true; }); if (b.dataset.j === "1") addMine(it.original, v, it.swap); done(b.dataset.j === "1" && tries === 1 && hintN < 2); }); });
    }
  }

  /* ---------------- rewrite coach (sentences and paragraphs) ----------------
     Check 1: underlines + codes.  Check 2: + question hints, meaning, grammar.  Check 3 or "Show me": models + self-check. */
  function renderRewrite(it, box, done, isPara) {
    var checks = 0, finished = false, lastFlags = [], lastText = "", before = scanText(it.text || it.prompt).length;
    var original = isPara ? it.text : it.prompt;
    var points = it.points || [];
    box.innerHTML = (isPara ? '<p class="small muted">' + esc(it.setting) + "</p>" : "") +
      '<div class="spoken-box"><span class="lbl">Spoken</span>' + esc(original) + "</div>" +
      '<p class="question" id="q">' + (isPara ? "Rewrite this paragraph in academic style. Keep every idea." : "Rewrite this sentence in academic style. Keep the meaning.") + "</p>" +
      '<label class="sr" for="rw">Your academic version</label><textarea id="rw" rows="' + (isPara ? 7 : 3) + '" spellcheck="true"></textarea>' +
      '<div class="row small"><button class="linkbtn" type="button" id="copy">Copy the original here to edit it</button><span class="muted" id="wc"></span></div>' +
      '<div id="hintbox" aria-live="polite"></div>' +
      '<div class="actions"><button class="btn primary" type="button" id="chk">Check</button><button class="btn quiet" type="button" id="hint">Hint</button><button class="btn quiet" type="button" id="show">Show me good answers</button></div>' +
      '<div id="fb" aria-live="polite"></div>';
    var ta = $("#rw", box), hintN = 0;
    function wc() { var n = words(ta.value); $("#wc", box).textContent = n ? n + " words" : ""; }
    ta.addEventListener("input", wc);
    $("#copy", box).addEventListener("click", function () { ta.value = original; wc(); ta.focus(); });
    $("#hint", box).addEventListener("click", function () {
      hintN++;
      var hints = it.hint || ["Look for the swap codes you have learnt: CT, AM, PV, VN, WV, VR, YM, QX, SO, NE."];
      if (hintN <= hints.length) $("#hintbox", box).innerHTML += '<p class="hint">' + esc(hints[hintN - 1]) + "</p>";
      if (hintN >= hints.length) $("#hint", box).hidden = true;
    });
    $("#show", box).addEventListener("click", function () { reveal(false); });
    $("#chk", box).addEventListener("click", check);

    function check() {
      var v = ta.value.trim();
      if (words(v) < 3) { $("#fb", box).innerHTML = '<p class="notice">Write your version first (at least a few words).</p>'; ta.focus(); return; }
      if (norm(v) === norm(original)) { $("#fb", box).innerHTML = '<p class="notice">This is the same as the original. Change the spoken parts first.</p>'; ta.focus(); return; }
      if (lastText && norm(v) === norm(lastText)) { var nt = $("#fb .notice.same", box); if (!nt) $("#fb", box).insertAdjacentHTML("afterbegin", '<p class="notice same">You have not changed anything since the last check. Fix the underlined words first, or press Show me good answers.</p>'); ta.focus(); return; }
      lastText = v;
      checks++;
      var sc = scanText(v);
      if (!aiOn()) return show(v, null, sc, "AI feedback is switched off, so only the word scan ran. Check the meaning yourself.");
      $("#fb", box).innerHTML = '<p class="muted"><span class="spin" aria-hidden="true"></span> Checking… (check ' + checks + " of 3)</p>";
      $("#chk", box).disabled = true;
      aiPost({ mode: "rewrite", source: original, models: it.models, meaningPoints: points, answer: v, paragraph: !!isPara }).then(function (r) {
        $("#chk", box).disabled = false; show(v, r, sc, "");
      }).catch(function (e) {
        $("#chk", box).disabled = false; show(v, null, sc, (e && e.message ? e.message + " " : "") + "Only the word scan ran this time. Check the meaning yourself.");
      });
    }
    function show(v, r, sc, note) {
      var flags = r ? merge(r.spans, sc) : sc;
      lastFlags = flags;
      var level = r ? Math.min(r.level || 3, flags.length ? 4 : 5) : estimate(v, flags);
      var works = r ? r.verdict === "works" && !flags.length : false;
      var html = '<div class="feedback ' + (works ? "ok" : "neutral") + '"><p class="checkno">Check ' + checks + " of 3</p>";
      if (works) {
        html += '<h2 tabindex="-1">✓ This works</h2>' + (r.well ? "<p><b>Good:</b> " + esc(r.well) + "</p>" : "") + meterHtml(level, false) +
          (isPara ? '<p class="count">Spoken features: ' + before + " → 0</p>" : "") +
          "<p><b>Other good answers:</b></p><ul class=\"models\">" + it.models.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>" +
          '<p class="small muted">Checked by AI. It can be wrong or miss things.</p></div>';
        finish(true, html); return;
      }
      html += '<h2 tabindex="-1">' + (flags.length ? (flags.length === 1 ? "1 place to look at" : flags.length + " places to look at") : r && r.meaning !== "kept" ? "Check the meaning" : r ? "Almost" : "No spoken words found") + "</h2>";
      html += '<div class="annot">' + annotate(v, flags) + "</div>";
      html += flagList(v, flags, checks >= 2);
      if (checks === 1 && flags.length) html += '<p class="small muted">Fix what you can, then press Check again. The next check adds a hint for each place.</p>';
      if (r) {
        if (r.meaning === "kept") html += '<p class="okline">✓ Meaning: kept</p>';
        else html += "<p><b>Meaning:</b> " + (r.meaning === "lost" ? "an idea is missing." : "an idea has changed.") + (checks >= 2 && r.meaningHint ? " " + esc(r.meaningHint) : checks < 2 ? " The next check says which idea." : "") + "</p>";
        if (checks >= 2 && r.grammar) html += "<p><b>Grammar:</b> “" + esc(r.grammar.quote) + "”: " + esc(r.grammar.hint) + "</p>";
        if (r.well && checks >= 2) html += "<p><b>Good:</b> " + esc(r.well) + "</p>";
      }
      if (isPara) html += '<p class="count">Spoken features: ' + before + " → " + flags.length + "</p>";
      html += meterHtml(level, !r);
      if (note) html += '<p class="small muted">' + esc(note) + "</p>";
      else html += '<p class="small muted">AI feedback. It can be wrong or miss things.</p>';
      html += "</div>";
      $("#fb", box).innerHTML = html; $("#fb h2", box).focus();
      if (checks >= 3) reveal(true);
      else $("#chk", box).textContent = "Check again";
    }
    function reveal(afterChecks) {
      if (finished) return;
      var v = ta.value.trim();
      var html = '<div class="feedback neutral"><h2 tabindex="-1">Compare with good answers</h2>' + (v ? '<p class="mine">Yours: ' + esc(v) + "</p>" : "") +
        '<ul class="models">' + it.models.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>" +
        (points.length ? "<p><b>Ideas to keep:</b> " + points.map(esc).join(" · ") + "</p>" : "") +
        (it.why ? '<p class="small muted">' + esc(it.why) + "</p>" : "") +
        "<p><b>Check yours:</b></p><ul class=\"checklist\">" + SELF_CHECK.map(function (c, i) { return '<li><label><input type="checkbox" id="sc' + i + '"> <span>' + esc(c) + "</span></label></li>"; }).join("") + "</ul>" +
        (v ? '<div class="actions" id="judge"><button class="btn primary" type="button" data-j="1">✓ Mine works</button><button class="btn" type="button" data-j="0">✗ Mine needs work</button></div>' : "") + "</div>";
      var fb = $("#fb", box);
      fb.insertAdjacentHTML(afterChecks ? "beforeend" : "afterbegin", html);
      if (!afterChecks) fb.innerHTML = html;
      $$(".feedback h2", fb).pop().focus();
      $(".actions", box).hidden = true; ta.readOnly = true;
      if (!v) { finish(false, null); return; }
      $$("[data-j]", fb).forEach(function (b) { b.addEventListener("click", function () { $$("[data-j]", fb).forEach(function (x) { x.disabled = true; }); finish(b.dataset.j === "1", null, true); }); });
    }
    function finish(ok, html, self) {
      if (finished) return; finished = true;
      if (html) { $("#fb", box).innerHTML = html; $("#fb h2", box).focus(); }
      $(".actions", box).hidden = true; ta.readOnly = true;
      done(ok, { self: !!self, checks: checks, before: before, after: ok ? 0 : lastFlags.length });
    }
  }

  /* ---------------- session ---------------- */
  function goPage() {
    if (!RUN || !RUN.list.length) { location.hash = "#/"; return; }
    if (RUN.i >= RUN.list.length) return finishPage();
    var step = RUN.list[RUN.i], it = step.it, n = RUN.list.length;
    var isPara = step.kind === "para";
    var code = isPara ? null : it.swap;
    var label = isPara ? "Paragraph swap" : { spot: "Spot it", choose: it.swap === "TM" ? "Too much?" : "Pick the swap", gap: "Swap it", rewrite: "Rewrite the sentence" }[it.type];
    app.innerHTML = '<div class="wrap page"><div class="progressline"><span>' + (RUN.i + 1) + " of " + n + " · " + esc(label) + "</span><span>" + draftTag() + ' <span class="tag">' + esc(it.level) + "</span></span></div>" +
      '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + RUN.i + '"><span style="width:' + Math.round(RUN.i / n * 100) + '%"></span></div>' +
      (code ? card(code, !S.cards[code] || !!RUN.swap && RUN.i === 0) : "") +
      '<section class="card" aria-labelledby="h"><h1 class="sr" id="h">' + esc(label) + '</h1><div id="itembox"></div><div id="next" class="actions" hidden><button class="btn primary" type="button" id="nextbtn">' + (RUN.i + 1 < n ? "Next" : "See my results") + "</button></div></section>" +
      '<p class="small"><button class="linkbtn" type="button" id="quit">Stop and see my results</button></p></div>';
    var box = $("#itembox");
    function done(ok, extra) {
      RUN.res[RUN.i] = { id: it.id, kind: step.kind, type: isPara ? "para" : it.type, swap: code, ok: ok, extra: extra || {} };
      if (isPara) { var st = itemState(it.id); if (ok) st.right++; else st.wrong++; save(); }
      else record(it, ok);
      $("#next").hidden = false;
    }
    if (isPara) renderRewrite(it, box, done, true);
    else if (it.type === "spot") renderSpot(it, box, done);
    else if (it.type === "choose") renderChoose(it, box, done);
    else if (it.type === "gap") renderGap(it, box, done);
    else renderRewrite(it, box, done, false);
    $("#nextbtn").addEventListener("click", function () { RUN.i++; goPage(); focusH(); });
    $("#quit").addEventListener("click", function () { RUN.list = RUN.list.slice(0, RUN.i + (RUN.res[RUN.i] ? 1 : 0)); finishPage(); focusH(); });
  }
  function finishPage() {
    var res = RUN.res.filter(Boolean);
    if (!res.length) { RUN = null; location.hash = "#/"; return; }
    var quick = res.filter(function (r) { return r.type === "spot" || r.type === "choose" || r.type === "gap"; });
    var qRight = quick.filter(function (r) { return r.ok; }).length;
    var rw = res.filter(function (r) { return r.type === "rewrite"; }), rwOk = rw.filter(function (r) { return r.ok; }).length;
    var para = res.filter(function (r) { return r.type === "para"; })[0];
    if (!RUN.counted && !RUN.single) {
      RUN.counted = true;
      S.sessions++;
      var pct = quick.length ? Math.round(qRight / quick.length * 100) : null;
      S.history.unshift({ at: new Date().toISOString().slice(0, 10), q: qRight, qn: quick.length, rw: rwOk, rwn: rw.length, para: para ? [para.extra.before, para.extra.after] : null, swap: RUN.swap || "" });
      S.history = S.history.slice(0, 30);
      RUN.levelMsg = "";
      if (!RUN.swap && !RUN.retry && pct != null && quick.length >= 5) {
        var prev = S.history[1];
        var prevPct = prev && prev.qn ? prev.q / prev.qn * 100 : 0;
        if (pct >= 80 && prevPct >= 80 && S.level < 2) { S.level++; RUN.levelMsg = "Two strong sessions in a row: next time you get more " + LEVELS[S.level] + " items."; }
        else if (pct < 50 && S.level > 0) { S.level--; RUN.levelMsg = "Next time you get more " + LEVELS[S.level] + " items, to build up again."; }
      }
      save();
    }
    var missed = res.filter(function (r) { return !r.ok && r.kind === "item"; });
    var bySwap = {};
    res.forEach(function (r) { if (!r.swap) return; var b = bySwap[r.swap] || (bySwap[r.swap] = { ok: 0, n: 0 }); b.n++; if (r.ok) b.ok++; });
    var summary = "Register Swapper session (" + new Date().toLocaleDateString("en-AU") + "): quick items " + qRight + "/" + quick.length + (rw.length ? ", rewrites " + rwOk + "/" + rw.length : "") + (para ? ", paragraph spoken features " + para.extra.before + " → " + para.extra.after : "") + ".";
    app.innerHTML = '<div class="wrap page"><p class="eyebrow">Session finished</p><h1>Your results</h1>' +
      '<div class="statgrid"><div class="stat"><b>' + qRight + "/" + quick.length + "</b><span>quick items right first time</span></div>" +
      (rw.length ? '<div class="stat"><b>' + rwOk + "/" + rw.length + "</b><span>rewrites that work</span></div>" : "") +
      (para ? '<div class="stat"><b>' + para.extra.before + " → " + para.extra.after + "</b><span>spoken features in the paragraph</span></div>" : "") + "</div>" +
      (RUN.levelMsg ? '<p class="goal">' + esc(RUN.levelMsg) + "</p>" : "") +
      '<section class="card"><h2>By swap</h2>' + Object.keys(bySwap).map(function (c) { var b = bySwap[c]; return '<div class="swaprow"><span>' + codeChip(c) + " " + esc(codeName(c)) + '</span><div class="bar" aria-hidden="true"><span style="width:' + Math.round(b.ok / b.n * 100) + '%"></span></div><span class="small">' + b.ok + "/" + b.n + "</span></div>"; }).join("") + "</section>" +
      (missed.length ? '<section class="card"><h2>Swaps to review</h2><p>These come back in your next sessions.</p><ul>' + missed.map(function (r) { return "<li>" + codeChip(r.swap) + " " + esc(codeName(r.swap)) + ": " + esc((D.byId[r.id] || {}).prompt || "").replace(/\[\[?|\]\]?/g, "") + "</li>"; }).join("") + "</ul></section>" : "") +
      '<div class="actions no-print">' + (missed.length ? '<button class="btn primary" type="button" id="again1">One more try (' + missed.length + ")</button>" : "") +
      '<button class="btn' + (missed.length ? "" : " primary") + '" type="button" id="again">Practise again</button><button class="btn quiet" type="button" id="copysum">Copy summary</button><a class="btn quiet" href="#/swaps">My swaps</a></div>' +
      '<p class="small muted" id="copied" aria-live="polite"></p>' + (window.DNNext ? DNNext.html("register") : "") + "</div>";
    $("#again").addEventListener("click", function () { startRun(RUN.swap || ""); });
    if ($("#again1")) $("#again1").addEventListener("click", function () { startRun("", missed.map(function (r) { return { kind: "item", it: D.byId[r.id] }; })); });
    $("#copysum").addEventListener("click", function () { copy(summary); });
  }
  function copy(t) {
    var ok = function () { var c = $("#copied"); if (c) c.textContent = "Copied."; };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(ok, function () {});
  }

  /* ---------------- pages ---------------- */
  function due() { return D.items.filter(function (it) { var s = S.items[it.id]; return s && s.box && s.due <= S.sessions + 1; }).length; }
  function homePage() {
    var d = due();
    app.innerHTML = '<div class="wrap page hero"><p class="eyebrow">Academic register</p><h1>Make everyday English sound <em>academic</em></h1>' +
      '<p class="lead">Learn the swaps that make writing sound spoken, then practise them. 12 quick swaps · about 7 minutes.</p>' +
      '<p class="row">' + draftTag() + ' <span class="tag">Your level: ' + LEVELS[S.level] + "</span>" + (d ? ' <span class="tag">' + d + " to review</span>" : "") + "</p>" +
      '<div class="actions"><button class="btn primary" type="button" id="go">Start swapping</button><a class="btn quiet" href="#/xray">Check my own writing</a></div>' +
      '<section class="card" style="margin-top:22px"><h2>Choose a swap</h2><p class="small muted">Practise one swap: a short lesson, then up to 10 items.</p><ul class="swapgrid">' +
      D.lessons.map(function (l) { var st = S.swaps[l.code]; return '<li><a class="swapbtn" href="#/swap/' + l.code + '"><b>' + codeChip(l.code) + " " + esc(l.name) + "</b><span>" + esc(l.fold) + (st && st.total ? " · " + Math.round(st.right / st.total * 100) + "%" : "") + "</span></a></li>"; }).join("") + "</ul></section>" +
      '<section class="card"><h2>How it works</h2><ol><li>A short lesson card shows why and how, with examples.</li><li>Quick items: spot, pick and swap words.</li><li>Rewrite sentences and one paragraph. Press Check up to 3 times: each check gives a little more help. AI feedback is optional.</li></ol></section></div>';
    $("#go").addEventListener("click", function () { startRun(""); });
  }
  function learnPage() {
    app.innerHTML = '<div class="wrap page"><p class="eyebrow">Lessons</p><h1>The 10 swaps, and one warning</h1><p class="lead">Each card shows why, how, examples and one thing to watch out for.</p>' +
      D.lessons.map(function (l) { return card(l.code, true) + '<p class="small" style="margin:-6px 0 18px"><a href="#/swap/' + l.code + '">Practise ' + esc(l.name.toLowerCase()) + " →</a></p>"; }).join("") + "</div>";
  }
  function swapPage(code) {
    if (!D.byCode[code]) { location.hash = "#/"; return; }
    startRun(code);
  }
  function xrayPage() {
    app.innerHTML = '<div class="wrap page"><p class="eyebrow">Register X-ray</p><h1>Check my own writing</h1><p class="lead">Paste up to 160 words of your own essay writing. The scan marks words that may sound spoken. The AI check also rates each sentence.</p>' +
      '<section class="card"><label for="xt">Your paragraph</label><textarea id="xt" rows="8" maxlength="1400" spellcheck="true"></textarea><p class="small muted" id="xwc"></p>' +
      '<div class="actions"><button class="btn primary" type="button" id="xscan">Scan</button><button class="btn" type="button" id="xai">Deeper check with AI</button></div>' +
      '<p class="small muted">Nothing is saved. Your text leaves this device only if you press the AI button, and the AI service does not store it.</p><div id="xout" aria-live="polite"></div></section></div>';
    var ta = $("#xt"); ta.value = XRAY.text;
    function wc() { var n = words(ta.value); $("#xwc").textContent = n + " / 160 words"; XRAY.text = ta.value; }
    ta.addEventListener("input", wc); wc();
    if (!aiOn()) $("#xai").hidden = true;
    $("#xscan").addEventListener("click", function () {
      var v = ta.value.trim(); if (words(v) < 5) { $("#xout").innerHTML = '<p class="notice">Paste at least a sentence or two first.</p>'; return; }
      var f = scanText(v);
      $("#xout").innerHTML = '<h2 tabindex="-1">' + (f.length ? f.length + " possible spoken feature" + (f.length > 1 ? "s" : "") : "No spoken words found by the scan") + '</h2><div class="annot">' + annotate(v, f) + "</div>" + flagList(v, f, true) + meterHtml(estimate(v, f), true) +
        '<p class="small muted">The scan looks for words only. It cannot judge meaning, and some flags (marked maybe) can be fine. Fix what you agree with, then scan again.</p>';
      $("#xout h2").focus();
    });
    $("#xai").addEventListener("click", function () {
      var v = ta.value.trim(); if (words(v) < 5) { $("#xout").innerHTML = '<p class="notice">Paste at least a sentence or two first.</p>'; return; }
      if (words(v) > 160) { $("#xout").innerHTML = '<p class="notice">Please shorten your text to 160 words or fewer.</p>'; return; }
      $("#xout").innerHTML = '<p class="muted"><span class="spin" aria-hidden="true"></span> Checking with AI…</p>'; $("#xai").disabled = true;
      aiPost({ mode: "xray", text: v }).then(function (r) {
        $("#xai").disabled = false;
        var f = merge(r.spans, scanText(v));
        $("#xout").innerHTML = '<h2 tabindex="-1">' + (f.length ? f.length + " place" + (f.length > 1 ? "s" : "") + " to look at" : "No spoken words found") + '</h2><div class="annot">' + annotate(v, f) + "</div>" + flagList(v, f, true) +
          (r.well ? "<p><b>Good:</b> " + esc(r.well) + "</p>" : "") + "<h3>Sentence by sentence</h3><ol class=\"sentmeter\">" + (r.sentences || []).map(function (s) { return '<li><p class="stext">' + esc(s.text) + "</p>" + meterHtml(s.level, false) + "</li>"; }).join("") + "</ol>" +
          '<p class="small muted">AI feedback. It can be wrong or miss things. Fix what you agree with, then check again.</p>';
        $("#xout h2").focus();
      }).catch(function (e) { $("#xai").disabled = false; $("#xout").innerHTML = '<p class="notice">' + esc(e && e.message || "The AI check is not available right now.") + " You can still use Scan.</p>"; });
    });
  }
  function swapsPage() {
    var groups = {};
    S.mine.forEach(function (m) { (groups[m.code] = groups[m.code] || []).push(m); });
    var text = S.mine.map(function (m) { return m.from + " → " + m.to; }).join("\n");
    app.innerHTML = '<div class="wrap page"><p class="eyebrow">My swaps</p><h1>Swaps you have made</h1><p class="lead">Every swap you get right is saved here, on this device.</p>' +
      (S.mine.length ? D.lessons.filter(function (l) { return groups[l.code]; }).map(function (l) { return '<section class="card"><h2>' + codeChip(l.code) + " " + esc(l.name) + '</h2><ul class="mylist">' + groups[l.code].map(function (m) { return '<li><span class="from">' + esc(m.from) + '</span><span aria-hidden="true">→</span><span class="sr">becomes</span><b>' + esc(m.to) + "</b></li>"; }).join("") + "</ul></section>"; }).join("") +
        '<div class="actions"><button class="btn" type="button" id="copyl">Copy my list</button><button class="btn quiet" type="button" id="clr">Clear my swaps</button></div><p class="small muted" id="copied" aria-live="polite"></p>'
        : '<p class="notice">Nothing here yet. Start a session, and your correct swaps will appear here.</p><p><a class="btn primary" href="#/">Start swapping</a></p>') + "</div>";
    if ($("#copyl")) $("#copyl").addEventListener("click", function () { copy(text); });
    if ($("#clr")) $("#clr").addEventListener("click", function () { var b = this; if (b.dataset.sure) { S.mine = []; save(); swapsPage(); } else { b.dataset.sure = "1"; b.textContent = "Press again to clear"; } });
  }
  function progressPage() {
    var seen = Object.keys(S.items).filter(function (k) { var s = S.items[k]; return s.right + s.wrong > 0 && D.byId[k]; }).length;
    var mastered = Object.keys(S.items).filter(function (k) { return S.items[k].box >= 4; }).length;
    app.innerHTML = '<div class="wrap page"><p class="eyebrow">My progress</p><h1>Your progress</h1>' +
      '<div class="statgrid"><div class="stat"><b>' + S.sessions + '</b><span>sessions</span></div><div class="stat"><b>' + LEVELS[S.level] + '</b><span>item level now</span></div><div class="stat"><b>' + seen + "/" + D.items.length + '</b><span>items seen</span></div><div class="stat"><b>' + mastered + '</b><span>items mastered (box 4 or 5)</span></div></div>' +
      '<section class="card"><h2>By swap</h2>' + D.lessons.map(function (l) { var b = S.swaps[l.code] || { right: 0, total: 0 }; return '<div class="swaprow"><span>' + codeChip(l.code) + " " + esc(l.name) + '</span><div class="bar" aria-hidden="true"><span style="width:' + (b.total ? Math.round(b.right / b.total * 100) : 0) + '%"></span></div><span class="small">' + (b.total ? b.right + "/" + b.total : "–") + "</span></div>"; }).join("") + "</section>" +
      (S.history.length ? '<section class="card"><h2>Recent sessions</h2>' + S.history.slice(0, 8).map(function (h) { return '<div class="kv"><span>' + esc(h.at) + (h.swap ? " · " + esc(codeName(h.swap)) : "") + "</span><span>" + h.q + "/" + h.qn + (h.rwn ? " · rewrites " + h.rw + "/" + h.rwn : "") + (h.para ? " · paragraph " + h.para[0] + " → " + h.para[1] : "") + "</span></div>"; }).join("") + "</section>" : "") +
      '<div class="actions"><button class="btn quiet" type="button" id="clear">Clear my data</button></div></div>';
    $("#clear").addEventListener("click", function () { var b = this; if (b.dataset.sure) { S = blank(); save(); progressPage(); } else { b.dataset.sure = "1"; b.textContent = "Press again to delete all progress on this device"; } });
  }
  function aboutPage() {
    var unv = D.items.filter(function (i) { return !i.verified; }).length + D.paras.filter(function (p) { return !p.verified; }).length;
    app.innerHTML = '<div class="wrap page"><p class="eyebrow">About</p><h1>About Register Swapper</h1>' +
      '<section class="card"><h2>What it is</h2><p>Short lessons and practice on the 10 swaps that most often make student writing sound spoken, plus one warning: academic does not mean the longest word. For B1 to C1 students of academic English and IELTS.</p><p>This is a test copy. ' + unv + " items and paragraphs are still marked as draft until Dave Nab checks them.</p></section>" +
      '<section class="card"><h2>How answers are checked</h2><ul><li><b>Spot it, Pick the swap, Too much:</b> fixed answers. Every wrong option has its own reason.</li><li><b>Swap it:</b> a list of good answers, then known near misses, then (if you press Check and the answer is new) an AI check.</li><li><b>Rewrites and the paragraph:</b> a word scan in your browser, then optional AI feedback in up to 3 checks, then good answers and a self-check.</li></ul><p>AI feedback. It can be wrong or miss things. It never writes the answer for you.</p></section>' +
      '<section class="card"><h2>Your data</h2><p>Your progress, review schedule and My swaps list are stored in this browser only (localStorage). There is no sign-in. Text you type is sent to the AI service only when you press Check on a rewrite, the AI check on a typed answer, or Deeper check with AI. The service does not store or log it. You can delete everything on <a href="#/progress">My progress</a>.</p></section>' +
      '<section class="card"><h2>Content check</h2><p>' + (D.problems.length ? "Some items were skipped: <br>" + D.problems.map(esc).join("<br>") : "All " + D.items.length + " items, " + D.paras.length + " paragraphs and " + D.scan.length + " scan patterns loaded with no problems.") + '</p><p><a href="#/check">Teacher check page</a> (all items with answers).</p></section></div>';
  }
  function checkPage() {
    function list(a) { return (a || []).map(esc).join(", "); }
    var html = '<div class="wrap page"><p class="eyebrow">For Dave</p><h1>Teacher check page</h1><p>Every item with its answers. Change "verified": false to true in data/items.json or data/paragraphs.json once an item is right.</p>';
    D.lessons.forEach(function (l) {
      html += '<section class="card"><h2>' + codeChip(l.code) + " " + esc(l.name) + "</h2>" + card(l.code, false);
      D.items.filter(function (it) { return it.swap === l.code; }).forEach(function (it) {
        html += '<div class="chk-item"><h3>' + esc(it.id) + " · " + esc(it.type) + " · " + esc(it.level) + " · " + esc(it.topic) + (it.verified ? ' <span class="okline">verified</span>' : ' <span class="tag draft">not checked</span>') + ' · <a href="#/try/' + esc(it.id) + '">Try it</a></h3><p>' + promptHtml(it.prompt).replace(/\[([^\]]+)\]/g, "<u>$1</u>") + "</p>";
        if (it.type === "spot") html += "<ul>" + it.targets.map(function (t) { return "<li>" + esc(t.code) + ": <b>" + esc(t.t) + "</b> → " + esc(t.fix) + "</li>"; }).join("") + "</ul><p>Model: " + esc(it.model) + "</p>";
        if (it.type === "choose") html += (it.question ? "<p><i>" + esc(it.question) + "</i></p>" : "") + "<ul>" + it.options.map(function (o) { return "<li>" + (o.ok ? "✓ " : "✗ ") + "<b>" + esc(o.t) + "</b>: " + esc(o.why) + "</li>"; }).join("") + "</ul>";
        if (it.type === "gap") html += "<p>" + esc(it.frame) + "</p><p>Accepted: " + list(it.accepted) + "</p>" + (it.near ? "<ul>" + Object.keys(it.near).map(function (k) { return "<li>" + esc(k) + " (" + esc(it.near[k][0]) + "): " + esc(it.near[k][1]) + "</li>"; }).join("") + "</ul>" : "");
        if (it.type === "rewrite") html += "<p>Models:</p><ul>" + it.models.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul><p>Ideas to keep: " + list(it.points) + "</p>";
        html += '<p class="small muted">Hints: ' + list(it.hint) + (it.why ? " · Why: " + esc(it.why) : "") + "</p></div>";
      });
      html += "</section>";
    });
    html += '<section class="card"><h2>Paragraphs</h2>' + D.paras.map(function (p) { return '<div class="chk-item"><h3>' + esc(p.id) + " · " + esc(p.level) + " · " + esc(p.topic) + " · " + esc(p.setting) + ' · <a href="#/try/' + esc(p.id) + '">Try it</a></h3><p>' + esc(p.text) + "</p><p>Model: " + p.models.map(esc).join(" | ") + "</p><p>Ideas: " + list(p.points) + "</p></div>"; }).join("") + "</section>";
    html += '<section class="card"><h2>Scan patterns</h2><ul>' + D.scan.map(function (p) { return "<li>" + esc(p.code) + " · " + esc(p.s) + " · <code>" + esc(p.re) + "</code>: " + esc(p.q) + "</li>"; }).join("") + "</ul></section></div>";
    app.innerHTML = html;
  }

  /* ---------------- router and theme ---------------- */
  function route() {
    if (D.error) { app.innerHTML = '<div class="wrap page"><p class="notice">' + esc(D.error) + "</p></div>"; return; }
    var h = location.hash.replace(/^#\/?/, ""), parts = h.split("/");
    var r = parts[0] || "home";
    $$(".appnav a").forEach(function (a) { if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (r === "go") goPage();
    else if (r === "swap") swapPage(parts[1]);
    else if (r === "learn") learnPage();
    else if (r === "xray") xrayPage();
    else if (r === "swaps") swapsPage();
    else if (r === "progress") progressPage();
    else if (r === "about") aboutPage();
    else if (r === "check") checkPage();
    else if (r === "try" && (D.byId[parts[1]] || D.paras.some(function (p) { return p.id === parts[1]; }))) { var one = D.byId[parts[1]]; startRun("", [one ? { kind: "item", it: one } : { kind: "para", it: D.paras.filter(function (p) { return p.id === parts[1]; })[0] }]); return; }
    else homePage();
    focusH();
  }
  function theme() {
    var b = document.getElementById("theme"); if (!b) return;
    b.addEventListener("click", function () {
      var cur = document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      var nx = cur === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = nx;
      try { localStorage.setItem("theme", nx); } catch (e) {}
    });
  }
  theme();
  window.addEventListener("hashchange", route);
  load().then(route);
})();

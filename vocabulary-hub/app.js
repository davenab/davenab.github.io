/* Vocabulary Hub (vocabulary-hub/app.js): topic vocabulary for IELTS Writing Task 2 and university essays, B1–C1.
   Forked from the Grammar Hub engine (grammar-hub/app.js) in Dec 2026. The shared engine in assets/hub/hub.js
   is no longer used by this page.

   Two kinds of lesson, both explanation first with optional exercises underneath:
   - Topic lessons (data/topics.json, built by _tools/vocab_topics.py): #/t/<id> shows three Task 2 questions,
     about 24 word partners in four groups (pattern, meaning, example, level, listen, save), band 6 to band 7
     upgrades, a model paragraph, an ideas bank and common mistakes. Exercises: /ex/1 Meaning check (match),
     /ex/2 Word partners (type the missing word), /ex/3 Upgrade and correct (edit a paragraph, fix mistakes),
     /write (one Task 2 paragraph, checklist, model, optional AI feedback). /list is a printable word list.
   - Essay language and quick fix units (data/units.json): #/u/<id>, the same layout as the Grammar Hub.
   Collocations: every topic word partner has a pattern ("c": verb-noun, adj-noun, noun-noun, adverb, prep, phrase).
   #/collocations explains them; #/c/<type> lists one pattern with its common mistakes; #/c/<type>/practice is 10 gap
   sentences drawn from the topics (missed ones go to Review under the topic's key); #/find searches every word partner.
   Saved words ("My words", #/words) come back in Review after 1, 3 and 7 days as typed recall cards.
   Menu: Topics (#/topics, five themes) · Collocations · Essay language (#/essay, with Quick fixes at #/quick) · Review · My words.
   Pages: #/  #/topics  #/t/<id>  #/t/<id>/ex/<1-3>  #/t/<id>/write  #/t/<id>/list  #/u/<id>  #/u/<id>/ex/<1-3>
          #/u/<id>/write  #/collocations  #/c/<type>  #/c/<type>/practice  #/find  #/essay  #/quick
          #/words  #/review  #/progress  #/about  #/check (teachers)
   Storage: localStorage "dnhub-vocab-v2" (copied once from "dnhub-vocab-v1", the old shared engine's key).
   Optional anonymous score sharing and AI feedback go to the davenab-api Worker only if apiBase is set. */
(function () {
  "use strict";
  var H = window.HUB || { id: "vocab", name: "Vocabulary Hub", data: "data/units.json", topics: "data/topics.json" };
  var CFG = window.DN_HUB_CONFIG || {};
  var API = String(CFG.apiBase || "").replace(/\/+$/, "");
  var AI_ON = !!(API && CFG.aiFeedback);
  var KEY = "dnhub-vocab-v2", OLD_KEY = "dnhub-vocab-v1";
  var app = document.getElementById("app");
  var D = null, T = [], BY = {}, ORDER = [];
  var F = { q: "", th: "", fb: null, wb: null, pb: null };
  function exDone(r) { return r && r.ex ? Object.keys(r.ex).length : 0; }
  var REVIEW_GAPS = [1, 3, 7]; // days

  /* ---------- storage ---------- */
  function blank() { return { v: 2, units: {}, review: {}, saved: {}, share: null }; }
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.v === 2) { s.saved = s.saved || {}; return s; } } catch (e) {}
    var n = blank();
    try { // carry over scores and review items from the old shared engine
      var o = JSON.parse(localStorage.getItem(OLD_KEY) || "null");
      if (o && o.v === 1) {
        n.share = o.share == null ? null : o.share;
        Object.keys(o.units || {}).forEach(function (id) {
          var r = o.units[id];
          n.units[id] = { pre: r.pre, post: r.post, best: r.best, step: 0, max: r.done ? 3 : 0, done: !!r.done, at: r.at };
        });
        n.review = o.review || {};
      }
    } catch (e) {}
    return n;
  }
  var S = load(); save();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function rec(id) { return S.units[id] || (S.units[id] = { pre: null, post: null, best: null, step: 0, max: 0, done: false }); }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function strip(s) { return String(s || "").replace(/<[^>]+>/g, ""); }
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function today(off) { var d = new Date(); d.setDate(d.getDate() + (off || 0)); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function norm(s) {
    return String(s || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-")
      .replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim().replace(/[.!?]+$/, "").trim();
  }
  function pct(x, n) { return n ? Math.round(100 * x / n) : 0; }
  function words(s) { var m = String(s || "").trim().match(/\S+/g); return m ? m.length : 0; }
  function isTopic(u) { return u && u.kind === "topic"; }
  function visible(u) { return !u.archived; }
  function focusTitle() { var h = $("h1", app) || $("h2", app); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } }
  function dueItems() { var t = today(); return Object.keys(S.review).filter(function (k) { return S.review[k].due <= t && findItem(k); }); }
  var REVIEWABLE = { mcq: 1, gap: 1, fix: 1, order: 1, transform: 1 };
  function findItem(key) { var p = key.split("|"); var u = BY[p[0]]; return u && u[p[1]] && u[p[1]][+p[2]] && REVIEWABLE[u[p[1]][+p[2]].t] ? { unit: u, item: u[p[1]][+p[2]] } : null; }
  function addReview(u, section, i) {
    var it = u[section][i]; if (!REVIEWABLE[it.t]) return;
    var k = u.id + "|" + section + "|" + i, r = S.review[k];
    if (r) { r.box = 0; r.due = today(1); } else S.review[k] = { box: 0, due: today(1) };
  }
  function send(kind, u, pre, post) {
    if (!API || S.share !== true) return;
    try {
      fetch(API + "/e", { method: "POST", headers: { "Content-Type": "text/plain" }, keepalive: true,
        body: JSON.stringify({ v: 1, hub: H.id, unit: u.id, level: u.level, kind: kind, pre: pre, post: post }) }).catch(function () {});
    } catch (e) {}
  }
  function hl(ex) { // "[[{place} too much emphasis on]]" → highlighted word partner
    return esc(ex).replace(/\[\[(.+?)\]\]/g, "<b class=\"wp\">$1</b>").replace(/\{([^}]+)\}/g, function (_, a) { return a.split("/")[0]; });
  }
  function plain(ex) { return String(ex).replace(/\[\[|\]\]/g, "").replace(/\{([^}]+)\}/g, function (_, a) { return a.split("/")[0]; }); }
  function wkey(t, n) { return t.id + "|gaps|" + n; }
  function isSaved(t, n) { return !!S.saved[wkey(t, n)]; }
  function toggleSave(t, n) {
    var k = wkey(t, n);
    if (S.saved[k]) { delete S.saved[k]; if (S.review[k] && S.review[k].from === "star") delete S.review[k]; }
    else { S.saved[k] = today(); if (!S.review[k]) S.review[k] = { box: 0, due: today(1), from: "star" }; }
    save(); setNav(null);
    return !!S.saved[k];
  }
  function savedCount() { return Object.keys(S.saved).filter(function (k) { return findItem(k); }).length; }

  /* ---------- listen (the browser's own voice; nothing is sent anywhere) ---------- */
  var SPEECH = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  function voice() {
    var vs = SPEECH ? speechSynthesis.getVoices() : [];
    return vs.filter(function (v) { return /^en[-_]AU/i.test(v.lang); })[0] || vs.filter(function (v) { return /^en[-_]GB/i.test(v.lang); })[0] || vs.filter(function (v) { return /^en/i.test(v.lang); })[0] || null;
  }
  function speak(text) {
    if (!SPEECH) return;
    try { speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(text); var v = voice(); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-AU"; u.rate = 0.9; speechSynthesis.speak(u); } catch (e) {}
  }
  var ICON_PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  var ICON_STAR = '<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>';

  /* ---------- theme ---------- */
  var themeBtn = $("#theme");
  if (themeBtn) themeBtn.addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", root.dataset.theme); } catch (e) {}
  });

  /* ---------- build the exercises for a topic (fixed order, so review keys stay the same) ---------- */
  function blankWord(w, ans) { // hide the answer inside the headword, so the hint doesn't give it away
    var out = w;
    ans.forEach(function (a) { out = out.replace(new RegExp("\\b" + a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i"), "___"); });
    if (out === w) out = w.split(" ").map(function (x) { return x.slice(0, 4).toLowerCase() === ans[0].slice(0, 4).toLowerCase() ? "___" : x; }).join(" ");
    return out;
  }
  function prepTopic(t, i) {
    t.kind = "topic"; t.num = i + 1;
    t.items = []; t.gaps = [];
    t.groups.forEach(function (g, gi) {
      g.items.forEach(function (it, k) {
        var n = t.items.length;
        it.g = gi; it.n = n; it.k = k;
        t.items.push(it);
        var m = it.ex.match(/\{([^}]+)\}/), ans = m ? m[1].split("/") : [""];
        var q = esc(it.ex.replace(/\[\[|\]\]/g, "")).replace(/\{[^}]+\}/, "___");
        t.gaps.push({ t: "gap", q: q, a: ans,
          instr: "Type the missing word. Meaning: <i>" + esc(it.m) + "</i>",
          hint: "It starts with “" + esc(ans[0].charAt(0)) + "”. The word partner is <b>" + esc(blankWord(it.w, ans)) + "</b>.",
          why: "<b>" + esc(it.w) + "</b>: " + esc(it.m) + ". Pattern: " + esc(it.p) + "." + (it.watch ? " " + esc(it.watch) : "") });
      });
    });
    // Exercise 1: two matching rounds of six (three word partners from each group)
    function pairs(gs) { var out = []; gs.forEach(function (gi) { t.groups[gi].items.forEach(function (it, k) { if (k % 2 === 1 && k < 6) out.push([it.w, it.m]); }); }); return out; }
    t.ex1 = [
      { t: "match", instr: "Match each word partner with its meaning.", pairs: pairs([0, 1]), why: "These come from “" + esc(t.groups[0].name) + "” and “" + esc(t.groups[1].name) + "”." },
      { t: "match", instr: "Match each word partner with its meaning.", pairs: pairs([2, 3]), why: "These come from “" + esc(t.groups[2].name) + "” and “" + esc(t.groups[3].name) + "”." }
    ];
    // Exercise 2: three gap sentences from each group (items 1, 3, 5 of the group)
    t.ex2ids = [];
    t.items.forEach(function (it) { if (it.k % 2 === 0 && it.k < 6) t.ex2ids.push(it.n); });
    // Exercise 3: edit the paragraph, then find the mistake in each sentence
    t.ex3 = [{ t: "edit", instr: "This paragraph is clear but plain. Tap each weak word or phrase to see the stronger topic language.", s: t.edit, hint: "Look for everyday words that a topic word partner could replace.", why: "Precise word partners like these are what the IELTS band descriptors call “less common items” and “collocation”." }]
      .concat(t.mistakes.map(function (x) { return { t: "fix", instr: "One word is wrong. Tap it.", s: x.s, c: x.c, why: x.why, hint: x.why.split(".")[0] + "." }; }));
  }

  /* ---------- start ---------- */
  Promise.all([H.data, H.topics || "data/topics.json"].map(function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); })).then(function (res) {
    D = res[0]; T = res[1].topics || [];
    T.forEach(function (t, i) { prepTopic(t, i); BY[t.id] = t; });
    D.units.forEach(function (u) { BY[u.id] = u; ORDER.push(u.id); });
    if (SPEECH) try { speechSynthesis.getVoices(); } catch (e) {}
    window.addEventListener("hashchange", route);
    route();
  }).catch(function () {
    app.innerHTML = '<div class="wrap narrow player"><p class="notice">Sorry, the lessons could not be loaded. Please check your connection and reload the page.</p></div>';
  });

  function setNav(r) {
    if (r != null) $$(".appnav a").forEach(function (a) { if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    var n = dueItems().length, c = $("#due-count");
    if (c) { c.textContent = n; c.hidden = !n; }
    var s = savedCount(), sc = $("#saved-count");
    if (sc) { sc.textContent = s; sc.hidden = !s; }
  }

  function route() {
    var h = location.hash || "#/", m, u;
    if ((m = h.match(/^#\/t\/([a-z0-9-]+)\/ex\/([123])$/)) && isTopic(BY[m[1]])) { setNav("topics"); topicExercise(BY[m[1]], +m[2]); }
    else if ((m = h.match(/^#\/t\/([a-z0-9-]+)\/write$/)) && isTopic(BY[m[1]])) { setNav("topics"); writePage(BY[m[1]]); }
    else if ((m = h.match(/^#\/t\/([a-z0-9-]+)\/list$/)) && isTopic(BY[m[1]])) { setNav("topics"); listPage(BY[m[1]]); }
    else if ((m = h.match(/^#\/t\/([a-z0-9-]+)(?:\/w\/(\d+))?$/)) && isTopic(BY[m[1]])) { setNav("topics"); topicPage(BY[m[1]], m[2] == null ? null : +m[2]); return; }
    else if ((m = h.match(/^#\/u\/([a-z0-9-]+)/)) && (u = BY[m[1]]) && !isTopic(u)) {
      setNav(isCollUnit(u) ? "coll" : "essay");
      if ((m = h.match(/\/ex\/([123])$/))) exercisePage(u, +m[1]);
      else if (/\/write$/.test(h) && u.produce) writePage(u);
      else unitPage(u);
    }
    else if ((m = h.match(/^#\/c\/([a-z-]+)(\/practice)?$/)) && CTBY[m[1]]) { setNav("coll"); if (m[2]) collPractice(CTBY[m[1]]); else collPage(CTBY[m[1]]); }
    else if (h === "#/collocations") { setNav("coll"); collHome(); }
    else if (h === "#/find") { setNav("coll"); findPage(); }
    else if (h === "#/topics") { setNav("topics"); topicsPage(); }
    else if (h === "#/essay" || h === "#/quick") { setNav("essay"); essayPage(h === "#/quick" ? "quick" : null); return; }
    else if (h === "#/words") { setNav("words"); wordsPage(); }
    else if (h === "#/review") { setNav("review"); reviewPage(); }
    else if (h === "#/progress") { setNav("words"); progressPage(); }
    else if (h === "#/about") { setNav(""); aboutPage(); }
    else if (h === "#/check") { setNav(""); checkPage(); }
    else { setNav("home"); homePage(); }
    window.scrollTo(0, 0);
  }

  /* =====================================================================
     HOME
     ===================================================================== */
  function scoreHtml(u) {
    var r = S.units[u.id];
    if (isTopic(u)) {
      if (r && r.done) return '<span class="score">✓ Done' + (r.best != null ? " · <b>" + r.best + "%</b>" : "") + "</span>";
      if (r && r.max > 0) return '<span class="score now">' + exDone(r) + " of 3 exercises</span>";
      return "";
    }
    if (r && r.done && r.pre != null && r.best != null) return '<span class="score" title="First test → best check"><span class="sr">Before ' + r.pre + '%, after ' + r.best + '%</span><span aria-hidden="true">' + r.pre + '→<b>' + r.best + '%</b></span></span>';
    if (r && r.max > 0) return '<span class="score now">' + exDone(r) + ' of 3 exercises</span>';
    return "";
  }
  function rowHtml(u) {
    var r = S.units[u.id] || {}, state = r.done ? "done" : (r.max > 0 ? "now" : "");
    return '<li class="lrow ' + state + '">' +
      '<span class="num" aria-hidden="true">' + (r.done ? "✓" : "•") + '</span>' +
      '<span class="lmain"><a class="ltitle" href="#/u/' + u.id + '">' + esc(u.title) + '</a><span class="lcando">' + esc(u.cando) + '</span>' +
      (u.sample ? '<span class="sample">' + u.sample.map(function (x) { return "<span>" + x + "</span>"; }).join("") + "</span>" : "") + '</span>' +
      '<span class="lmeta"><span class="lvl-tag" data-level="' + u.level + '">' + u.level + '</span><span class="mins">' + (u.minutes || 10) + ' min</span>' + scoreHtml(u) + '</span></li>';
  }
  function cardHtml(t) {
    var r = S.units[t.id] || {}, n = t.items.length, sv = t.items.filter(function (it) { return isSaved(t, it.n); }).length;
    return '<li class="tcard' + (r.done ? " done" : r.max > 0 ? " now" : "") + '"><a href="#/t/' + t.id + '">' +
      '<span class="tc-top"><span class="tc-num" aria-hidden="true">' + (r.done ? "✓" : r.max > 0 ? "…" : "") + '</span>' + (t.star ? '<span class="tc-star" title="One of the most common IELTS topics">★ Common</span>' : "") + '</span>' +
      '<span class="tc-title">' + esc(t.title) + '</span><span class="tc-sub">' + esc(t.sub) + '</span>' +
      '<span class="tc-meta"><span>' + n + ' word partners</span>' + (sv ? '<span>' + sv + ' saved</span>' : "") + scoreHtml(t) + '</span></a></li>';
  }
  function searchAll(q) {
    var wt = wordTest(q); q = norm(q); if (q.length < 2 || !wt) return [];
    var out = [];
    CT.forEach(function (c) { if (norm(c.name + " collocation " + c.id.replace("-", " ")).indexOf(q) > -1) out.push({ href: "#/c/" + c.id, t: esc(c.name), d: "Collocation pattern · " + ctItems(c.id).length + " word partners" }); });
    T.forEach(function (t) {
      if (norm(t.title + " " + t.sub).indexOf(q) > -1) out.push({ href: "#/t/" + t.id, t: esc(t.title), d: "Topic · " + esc(t.sub) });
      t.items.forEach(function (it) { if (wt.test(it.w)) out.push({ href: "#/t/" + t.id + "/w/" + it.n, t: esc(it.w), d: esc(it.m) + " · " + esc(t.short) }); });
    });
    D.units.filter(visible).forEach(function (u) {
      var s = [u.title, u.cando, (u.tags || []).join(" "), (u.words || []).map(function (w) { return w.w + " " + w.m; }).join(" ")].join(" ");
      if (norm(strip(s)).indexOf(q) > -1) out.push({ href: "#/u/" + u.id, t: esc(u.title), d: (u.quick ? "Quick fix" : isCollUnit(u) ? "Collocation lesson" : "Essay language") + " · " + esc(u.cando) });
    });
    return out;
  }
  function homePage() {
    var M = D.home || {};
    var html = '<div class="wrap">';
    html += '<section class="hero g-hero v-hero"><p class="eyebrow">' + (M.eyebrow || "Free · IELTS Writing Task 2 and university essays · B1–C1") + '</p><h1>' + (M.title || "Words for the topics you’ll <span class='hl'>write about</span>") + '</h1><p class="lead">' + (M.lead || "") + '</p>' +
      '<label class="search vsearch"><span class="sr">Search topics, collocations and lessons</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" placeholder="' + esc(M.searchHint || "Search, e.g. pollution, tackle, a shortage of") + '" value="' + esc(F.q) + '" autocomplete="off"></label>' +
      '<div id="results" class="sresults" aria-live="polite"></div></section>';

    var all = T.concat(D.units.filter(visible));
    var cont = all.filter(function (u) { var r = S.units[u.id]; return r && r.max > 0 && !r.done; }).sort(function (a, b) { return (S.units[b.id].at || "").localeCompare(S.units[a.id].at || ""); })[0];
    var due = dueItems().length;
    if (cont || due) {
      html += '<div class="nowbar">';
      if (cont) html += '<div class="panel continue"><div class="grow"><p class="small muted">Pick up where you left off</p><p><b>' + esc(cont.title) + '</b> · ' + exDone(S.units[cont.id]) + ' of 3 exercises done</p></div><a class="btn primary" href="#/' + (isTopic(cont) ? "t/" : "u/") + cont.id + '">Continue</a></div>';
      if (due) html += '<div class="panel continue"><div class="grow"><p class="small muted">Spaced review</p><p><b>' + due + ' card' + (due > 1 ? "s" : "") + '</b> ready, about ' + Math.max(1, Math.round(due / 3)) + ' min</p></div><a class="btn" href="#/review">Review now</a></div>';
      html += "</div>";
    }

    var total = T.reduce(function (n, t) { return n + t.items.length; }, 0);
    var essayN = D.units.filter(function (u) { return visible(u) && !u.quick && !isCollUnit(u); }).length;
    var quick = D.units.filter(function (u) { return visible(u) && u.quick; });
    html += '<section class="gsec" aria-labelledby="h-ways"><div class="gsec-head"><h2 id="h-ways">Choose how to study</h2></div><ul class="ways">' +
      '<li><a href="#/topics"><span class="w-k">By topic</span><b>' + T.length + ' IELTS writing topics</b><span>Education, technology, the environment, crime and more. Each topic has about 24 word partners, a model paragraph and exercises.</span><span class="w-go">See the topics →</span></a></li>' +
      '<li><a href="#/collocations"><span class="w-k">By pattern</span><b>Collocations</b><span>All ' + total + ' word partners sorted into ' + CT.length + ' patterns, like verb + noun and adjective + noun, with practice for each.</span><span class="w-go">Study collocations →</span></a></li>' +
      '<li><a href="#/essay"><span class="w-k">For any topic</span><b>Essay language</b><span>' + essayN + ' lessons on words every essay needs: giving reasons, comparing, reporting research and judging evidence.</span><span class="w-go">See the lessons →</span></a></li></ul>' +
      (quick.length ? '<p class="qstrip small"><b>Quick fixes:</b> ' + quick.map(function (u) { return '<a href="#/u/' + u.id + '">' + esc(u.title) + "</a>"; }).join(" · ") + "</p>" : "") + "</section>";

    var common = T.filter(function (t) { return t.star; });
    if (common.length) html += '<section class="gsec" aria-labelledby="h-common"><div class="gsec-head"><h2 id="h-common">Start with the most common topics</h2><p>These ' + common.length + ' topics come up most often in Task 2.</p></div><ul class="tpills">' +
      common.map(function (t) { var r = S.units[t.id] || {}; return '<li><a href="#/t/' + t.id + '"' + (r.done ? ' class="done"' : "") + ">" + (r.done ? '<span aria-hidden="true">✓ </span>' : "") + esc(t.short) + (r.done ? '<span class="sr"> (finished)</span>' : "") + "</a></li>"; }).join("") +
      '<li><a href="#/topics" class="all">All ' + T.length + ' topics →</a></li></ul></section>';

    var sv = savedCount();
    html += '<section class="gsec tools" aria-label="Your tools"><ul class="toollinks">' +
      '<li><a href="#/words"><b>My words' + (sv ? " (" + sv + ")" : "") + '</b><span>The word partners you saved with the star</span></a></li>' +
      '<li><a href="#/review"><b>Review</b><span>Saved words and missed questions come back after 1, 3 and 7 days</span></a></li>' +
      '<li><a href="#/find"><b>Collocation finder</b><span>Search every word partner by pattern, topic and level</span></a></li>' +
      '<li><a href="#/progress"><b>My progress</b><span>What you’ve finished and your scores</span></a></li></ul></section>';
    if (D.related) html += '<section class="related" aria-labelledby="rel-h"><h2 id="rel-h">More free practice</h2><ul>' + D.related.map(function (r) { return '<li><a href="' + r.u + '"><b>' + esc(r.t) + "</b><span>" + esc(r.d) + "</span></a></li>"; }).join("") + "</ul></section>";
    html += "</div>";
    app.innerHTML = html;
    var q = $("#q");
    function show() {
      F.q = q.value; var res = searchAll(F.q), box = $("#results");
      if (norm(F.q).length < 2) { box.innerHTML = ""; return; }
      box.innerHTML = res.length ? '<p class="small muted">' + res.length + " result" + (res.length > 1 ? "s" : "") + (res.length > 12 ? ", showing the first 12" : "") + '</p><ul>' + res.slice(0, 12).map(function (x) { return '<li><a href="' + x.href + '"><b>' + x.t + '</b><span>' + x.d + "</span></a></li>"; }).join("") + "</ul>" + (res.length > 12 ? '<p class="small"><a href="#/find">Search all word partners in the finder</a></p>' : "") : '<p class="small muted">Nothing found. Try another word, for example “crime”, “tackle” or “benefit”.</p>';
    }
    q.addEventListener("input", show); show();
  }

  /* =====================================================================
     TOPIC LESSON
     ===================================================================== */
  var TEX = [
    null,
    { n: 1, name: "Meaning check", about: "Match word partners with their meanings." },
    { n: 2, name: "Word partners", about: "Type the missing word in essay sentences. You get a hint and a second try." },
    { n: 3, name: "Upgrade and correct", about: "Make a plain paragraph stronger, then fix common mistakes. Finishing it finishes the lesson." }
  ];
  function topicItems(t, n) {
    if (n === 1) return t.ex1.map(function (it, i) { return { sec: "ex1", i: i, it: it }; });
    if (n === 2) return t.ex2ids.map(function (k) { return { sec: "gaps", i: k, it: t.gaps[k] }; });
    return t.ex3.map(function (it, i) { return { sec: "ex3", i: i, it: it }; });
  }
  function topicHead(t, sub) {
    return '<p class="crumbs small"><a href="#/topics">Topics</a>' + (sub ? ' · <a href="#/t/' + t.id + '">' + esc(t.title) + "</a>" : "") + '</p>' +
      '<div class="p-head"><span class="lvl-tag range">' + esc(t.range || "B2–C1") + '</span>' + (t.star ? '<span class="trk-tag">★ Common topic</span>' : "") + (t.verified === false ? '<span class="draft" title="Dave has not checked this lesson yet">Draft content</span>' : "") + '<h1>' + esc(sub || t.title) + '</h1></div>';
  }
  /* finder search: every word typed must start a word in the word partner itself (not its meaning or example),
     so "rate" finds "birth rate" but not "accurate", and "impacts" also finds "impact" */
  function wordTest(q) {
    var toks = norm(q).replace(/[^a-z0-9' -]+/g, " ").split(/[\s-]+/).filter(Boolean);
    if (!toks.length) return null;
    var res = toks.map(function (k) {
      var alt = [k];
      if (k.length > 4 && /ies$/.test(k)) alt.push(k.slice(0, -3) + "y");
      else if (k.length > 3 && /[^s]s$/.test(k)) alt.push(k.slice(0, -1));
      return new RegExp("(^|[^a-z0-9'])(" + alt.map(function (a) { return a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")", "i");
    });
    return { test: function (w) { var n = norm(w); return res.every(function (r) { return r.test(n); }); }, res: res };
  }
  function markWord(html, wt) { // highlight the searched words inside an already escaped headword
    if (!wt) return html;
    wt.res.forEach(function (r) { html = html.replace(new RegExp(r.source, "gi"), function (m, a, b) { return a + "<mark>" + b + "</mark>"; }); });
    return html;
  }
  function wordRow(t, it, opt) { // opt (word bank pages): show the topic, and the pattern unless opt.type is false
    var sv = isSaved(t, it.n), c = CTBY[it.c], showType = !opt || opt.type;
    return '<li class="wrow"' + (opt ? "" : ' id="w' + it.n + '"') + ' data-t="' + t.id + '"><div class="wr-top"><span class="wr-w">' + (opt && opt.wt ? markWord(esc(it.w), opt.wt) : esc(it.w)) + '</span><span class="lvl-tag" data-level="' + it.lvl + '">' + it.lvl + '</span>' +
      '<span class="wr-btns">' + (SPEECH ? '<button type="button" class="ibtn" data-say="' + it.n + '" aria-label="Listen: ' + esc(it.w) + '" title="Listen">' + ICON_PLAY + '</button>' : "") +
      '<button type="button" class="ibtn star" data-star="' + it.n + '" aria-pressed="' + sv + '" aria-label="Save ' + esc(it.w) + ' to My words" title="Save to My words">' + ICON_STAR + '</button></span></div>' +
      '<p class="wr-m">' + esc(it.m) + '</p><p class="wr-p"><span class="sr">Pattern: </span>' + esc(it.p) + (showType && c ? ' <a class="ctag" href="#/c/' + c.id + '">' + esc(c.name) + "</a>" : "") + '</p><p class="wr-ex">' + hl(it.ex) + '</p>' +
      (it.watch ? '<p class="wr-watch"><b>Watch out:</b> ' + esc(it.watch) + '</p>' : "") + '</li>';
  }
  function modelHtml(t) {
    return esc(t.model.text).replace(/\[\[(.+?)\|(\d+)\]\]/g, function (_, txt, n) { return '<button type="button" class="chunk" data-n="' + n + '" aria-expanded="false">' + txt + "</button>"; });
  }
  function nextTopic(t) {
    var i = T.indexOf(t);
    return T.slice(i + 1).concat(T.slice(0, i)).filter(function (x) { return !(S.units[x.id] && S.units[x.id].done); })[0] || null;
  }
  function wireWords(t, root) {
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-say]"); if (b) { var it = t.items[+b.dataset.say]; speak(it.w + ". " + plain(it.ex)); return; }
      b = e.target.closest("[data-star]"); if (b) { var on = toggleSave(t, +b.dataset.star); b.setAttribute("aria-pressed", on); var msg = $("#savemsg"); if (msg) msg.textContent = on ? "Saved to My words. It comes back in Review tomorrow." : "Removed from My words."; }
    });
  }
  function topicPage(t, focusN) {
    var r = rec(t.id); r.at = today(); save();
    var exs = [1, 2, 3].map(function (n) {
      var e = TEX[n], c = topicItems(t, n).length, best = r.ex && r.ex[n];
      return '<li class="exrow' + (best != null ? " done" : "") + '"><a href="#/t/' + t.id + '/ex/' + n + '"><span class="num" aria-hidden="true">' + (best != null ? "✓" : n) + '</span><span class="lmain"><b>Exercise ' + n + ": " + e.name + '</b><span class="lcando">' + (n === 1 ? "12 pairs. " : n === 2 ? c + " sentences. " : c + " tasks. ") + e.about + '</span></span>' + (best != null ? '<span class="score">Best <b>' + best + "%</b></span>" : "") + "</a></li>";
    }).join("") +
      '<li class="exrow' + (r.wrote ? " done" : "") + '"><a href="#/t/' + t.id + '/write"><span class="num" aria-hidden="true">' + (r.wrote ? "✓" : "✎") + '</span><span class="lmain"><b>Writing task (optional)</b><span class="lcando">Write one body paragraph for a question from this lesson, check it and compare it with the model.' + (AI_ON ? " You can get AI feedback on your word choice." : "") + '</span></span></a></li>';
    var nx = nextTopic(t), unit = t.unit && BY[t.unit] && visible(BY[t.unit]) ? BY[t.unit] : null;
    var html = '<div class="wrap narrow lesson topic">' + topicHead(t) +
      '<p class="lead-in">' + esc(t.sub) + '. About ' + t.items.length + ' word partners for Task 2 essays on this topic, with a model paragraph.</p>' +
      '<p class="jump small"><button type="button" class="linkish" data-jump="l-words">Word partners</button> · <button type="button" class="linkish" data-jump="l-model">Model paragraph</button> · <button type="button" class="linkish" data-jump="l-ex">Exercises ↓</button> · ' + (t.minutes || 25) + ' minutes with the exercises</p>' +
      '<article class="lesson-body">' +
      '<section class="lsec"><h2>How this topic comes up</h2><ul class="tqs">' + t.questions.map(function (q) { return '<li><span class="qt">' + esc(q.label) + '</span><p>' + esc(q.q) + '</p></li>'; }).join("") + '</ul></section>' +
      '<section class="lsec" id="l-words"><h2>Key language</h2><p class="small muted">Tap ' + (SPEECH ? "the speaker to hear a word partner, and " : "") + 'the star to save it to <a href="#/words">My words</a>. Saved words come back in Review. <span id="savemsg" class="savemsg" aria-live="polite"></span></p>' +
      t.groups.map(function (g, gi) { return '<h3 class="wgroup"><span>' + (gi + 1) + '</span>' + esc(g.name) + '</h3><ul class="wlist">' + g.items.map(function (it) { return wordRow(t, it); }).join("") + "</ul>"; }).join("") + '</section>' +
      '<section class="lsec"><h2>From band 6 to band 7</h2><p class="small muted">The same idea, written with topic language. Examiners call this “less common vocabulary” and “collocation”.</p><ol class="ups">' + t.upgrades.map(function (u) { return '<li><p class="b6"><span>Band 6</span>' + esc(u.b6) + '</p><p class="b7"><span>Band 7</span>' + esc(u.b7) + "</p></li>"; }).join("") + '</ol></section>' +
      '<section class="lsec" id="l-model"><h2>Model paragraph</h2><div class="eprompt"><span class="small muted">Essay question</span><p>' + esc(t.model.q) + '</p></div><div class="essay-x"><p class="ex-title">Body paragraph · tap a highlighted word partner to see its meaning</p><div class="reading model-r">' + modelHtml(t) + '</div><p class="chunk-m" id="chunkm" aria-live="polite"></p></div></section>' +
      '<section class="lsec"><details class="ideas"><summary><b>Ideas bank</b>: arguments for and against</summary><div class="ideas-g"><div><h3>For</h3><ul>' + t.ideas["for"].map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul></div><div><h3>Against</h3><ul>' + t.ideas.against.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul></div></div></details></section>' +
      '<section class="lsec"><h2>Common mistakes</h2><ul class="mlist">' + t.mistakes.map(function (x) { return '<li><p>' + esc(x.s).replace(/\{([^}]+)\}/, "<s>$1</s> <ins>" + esc(x.c) + "</ins>") + '</p><p class="small muted">' + esc(x.why) + "</p></li>"; }).join("") + '</ul></section>' +
      '</article>' +
      '<section class="lsec exsec" id="l-ex" aria-labelledby="h-ex"><h2 id="h-ex">Exercises</h2><p class="small muted">Do them in any order. Sentences you get wrong come back in <a href="#/review">Review</a> after 1, 3 and 7 days.</p><ol class="exlist">' + exs + "</ol></section>" +
      '<div class="actions">' + (nx ? '<a class="btn" href="#/t/' + nx.id + '">Next topic: ' + esc(nx.short || nx.title) + "</a>" : "") + (unit ? '<a class="btn" href="#/u/' + unit.id + '">Essay language: ' + esc(unit.title) + "</a>" : "") + '<a class="btn ghost" href="#/t/' + t.id + '/list">Printable word list</a></div>' +
      '<p class="small" style="margin-top:18px"><a href="#/topics">← All topics</a></p></div>';
    app.innerHTML = html;
    $$("[data-jump]").forEach(function (b) { b.addEventListener("click", function () { var el = document.getElementById(b.dataset.jump); if (el) el.scrollIntoView({ behavior: "smooth" }); }); });
    wireWords(t, $("#l-words"));
    $(".model-r").addEventListener("click", function (e) {
      var b = e.target.closest(".chunk"); if (!b) return;
      var it = t.items[+b.dataset.n], open = b.getAttribute("aria-expanded") === "true";
      $$(".chunk").forEach(function (c) { c.setAttribute("aria-expanded", "false"); });
      $("#chunkm").innerHTML = open ? "" : "<b>" + esc(it.w) + "</b>: " + esc(it.m) + ' <a href="#/t/' + t.id + "/w/" + it.n + '">See it in the list</a>';
      if (!open) b.setAttribute("aria-expanded", "true");
    });
    if (focusN != null && document.getElementById("w" + focusN)) {
      var el = document.getElementById("w" + focusN); el.classList.add("flash"); el.scrollIntoView({ block: "center" }); el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true });
    } else { window.scrollTo(0, 0); focusTitle(); }
  }

  function topicExercise(t, n) {
    var e = TEX[n], r = rec(t.id);
    app.innerHTML = '<div class="wrap narrow player">' + topicHead(t, "Exercise " + n + ": " + e.name) +
      '<p class="small muted">' + esc(t.title) + " · " + e.about + '</p><div id="stage"></div>' +
      '<p class="small" style="margin-top:18px"><a href="#/t/' + t.id + '">← Back to the lesson</a></p></div>';
    var stage = $("#stage");
    function start() {
      runItems(stage, t, topicItems(t, n), n === 1 ? "check" : "practice", function (score, total) {
        var p = pct(score, total);
        r.ex = r.ex || {}; r.ex[n] = Math.max(r.ex[n] == null ? 0 : r.ex[n], p);
        if (n === 2) { if (r.pre == null) r.pre = p; r.best2 = Math.max(r.best2 || 0, p); }
        r.max = Math.max(r.max || 0, Object.keys(r.ex).length); r.at = today();
        var finishedNow = false;
        if (n === 3) { r.best = Math.max(r.best == null ? 0 : r.best, p); finishedNow = !r.done; r.done = true; if (finishedNow && r.pre != null) send("post", t, r.pre, r.best2 || r.pre); }
        save();
        var nextBtn = n < 3 ? '<a class="btn primary" href="#/t/' + t.id + '/ex/' + (n + 1) + '">Next: Exercise ' + (n + 1) + "</a>" : '<a class="btn primary" href="#/t/' + t.id + '/write">Writing task (optional)</a>';
        var msg = p >= 80 ? "Great work." : p >= 50 ? "Good effort. Read the word partners again for the ones you missed." : "These are still new. Read the word partners again, then try once more.";
        var html = '<div class="stage"><p class="small muted">Your score</p><p class="big">' + p + '%</p><p>' + msg + (score < total && n > 1 ? " Sentences you missed are saved for Review." : "") + "</p>";
        if (n === 3 && finishedNow) html += '<p><b>Lesson finished.</b> Save the word partners you want to keep with the star, and they’ll come back in Review.</p>';
        if (n === 3 && API && S.share === null)
          html += '<div class="panel optin" id="optin"><p><b>Help improve this hub?</b> Share your scores anonymously, for example “Education: 50% → 90%”. No name, no email, no tracking. <a href="#/about">What is shared</a></p><div class="row"><button class="btn primary sm" data-share="1" type="button">Yes, share anonymously</button><button class="btn sm" data-share="0" type="button">No thanks</button></div></div>';
        html += '<div class="actions">' + nextBtn + '<a class="btn" href="#/t/' + t.id + '">Back to the lesson</a><button class="btn ghost" type="button" id="again">Do it again</button></div>';
        if (n === 3) { var nx = nextTopic(t); if (nx) html += '<p class="small" style="margin-top:10px">Next topic: <a href="#/t/' + nx.id + '">' + esc(nx.title) + "</a></p>"; html += (window.DNNext ? DNNext.html("vocabhub") : ""); }
        stage.innerHTML = html + "</div>";
        $("#again").addEventListener("click", start);
        $$("[data-share]").forEach(function (b) { b.addEventListener("click", function () {
          S.share = b.dataset.share === "1"; save();
          if (S.share && r.pre != null) send("post", t, r.pre, r.best2 || r.pre);
          $("#optin").innerHTML = "<p>" + (S.share ? "Thank you! Only anonymous scores are shared. You can change this on the About page." : "No problem. Nothing is shared. You can change this on the About page.") + "</p>";
        }); });
        focusTitle();
      }, true);
    }
    start();
    focusTitle();
  }

  /* --- printable word list --- */
  function listPage(t) {
    app.innerHTML = '<div class="wrap narrow wlist-page"><p class="crumbs small"><a href="#/topics">Topics</a> · <a href="#/t/' + t.id + '">' + esc(t.title) + '</a></p>' +
      '<h1>' + esc(t.title) + ': word list</h1><p class="small muted">Vocabulary Hub by Dave Nab · davenab.com/vocabulary-hub</p>' +
      '<div class="actions noprint"><button class="btn primary" type="button" id="pr">Print</button><a class="btn" href="#/t/' + t.id + '">Back to the lesson</a></div>' +
      t.groups.map(function (g) { return '<h2>' + esc(g.name) + '</h2><table class="wtable"><thead><tr><th>Word partner</th><th>Pattern</th><th>Meaning</th><th>Example</th></tr></thead><tbody>' +
        g.items.map(function (it) { return "<tr><td><b>" + esc(it.w) + '</b> <span class="small muted">' + it.lvl + "</span></td><td>" + esc(it.p) + "</td><td>" + esc(it.m) + "</td><td>" + hl(it.ex) + "</td></tr>"; }).join("") + "</tbody></table>"; }).join("") +
      '<h2>Model paragraph</h2><p class="small"><i>' + esc(t.model.q) + '</i></p><p>' + esc(t.model.text).replace(/\[\[(.+?)\|\d+\]\]/g, "<b>$1</b>") + '</p></div>';
    $("#pr").addEventListener("click", function () { window.print(); });
    focusTitle();
  }

  /* =====================================================================
     TOPICS PAGE (#/topics): five themes with filter chips
     ===================================================================== */
  var THEMES = [
    { id: "study-work", name: "Education and work", about: "Schools, universities, jobs and the economy.", ids: ["education", "universities", "work", "business"] },
    { id: "science-tech", name: "Science and technology", about: "Technology, social media, research and the news.", ids: ["technology", "social-media", "science", "media"] },
    { id: "env-health", name: "Environment and health", about: "Climate, animals, health, diet and sport.", ids: ["environment", "animals", "health", "food-sport"] },
    { id: "gov-law", name: "Government, law and cities", about: "Public spending, crime, cities and migration.", ids: ["government", "crime", "cities", "globalisation"] },
    { id: "people", name: "People and society", about: "Family, older people, culture and how we live.", ids: ["family", "ageing", "society", "arts-tourism"] }
  ];
  function themeTopics(th) { return th.ids.map(function (id) { return BY[id]; }).filter(isTopic); }
  function topicsPage() {
    var star = T.filter(function (t) { return t.star; }).length;
    var chips = [["", "All " + T.length], ["star", "★ Most common (" + star + ")"]].concat(THEMES.map(function (th) { return [th.id, th.name]; }));
    app.innerHTML = '<div class="wrap"><p class="crumbs small"><a href="#/">Vocabulary Hub</a></p><p class="eyebrow">Study by topic</p><h1>' + T.length + ' IELTS writing topics</h1>' +
      '<p class="lead-in">' + esc((D.home || {}).topicsAbout || "Each topic lesson gives you about 24 word partners for that topic, a model paragraph and three short exercises.") + '</p>' +
      '<div class="chips" role="group" aria-label="Show topics">' + chips.map(function (c) { return '<button type="button" class="chip" data-th="' + c[0] + '" aria-pressed="' + (F.th === c[0]) + '">' + esc(c[1]) + "</button>"; }).join("") + '</div>' +
      '<div id="tout" aria-live="polite"></div></div>';
    function draw() {
      var html = "";
      if (F.th === "star") html = '<p class="small muted tnote">The topics that come up most often in IELTS Writing Task 2.</p><ul class="tgrid">' + T.filter(function (t) { return t.star; }).map(cardHtml).join("") + "</ul>";
      else {
        var used = {};
        THEMES.filter(function (th) { return !F.th || th.id === F.th; }).forEach(function (th) {
          var ts = themeTopics(th); ts.forEach(function (t) { used[t.id] = 1; });
          html += '<section class="tsec"><h2 class="tgroup">' + esc(th.name) + '</h2><p class="small muted tnote">' + esc(th.about) + '</p><ul class="tgrid">' + ts.map(cardHtml).join("") + "</ul></section>";
        });
        var rest = F.th ? [] : T.filter(function (t) { return !used[t.id]; });
        if (rest.length) html += '<section class="tsec"><h2 class="tgroup">More topics</h2><ul class="tgrid">' + rest.map(cardHtml).join("") + "</ul></section>";
      }
      $("#tout").innerHTML = html;
    }
    $$("[data-th]").forEach(function (b) { b.addEventListener("click", function () {
      F.th = b.dataset.th; $$("[data-th]").forEach(function (x) { x.setAttribute("aria-pressed", x === b); }); draw();
    }); });
    draw(); focusTitle();
  }

  /* =====================================================================
     ESSAY LANGUAGE PAGE (#/essay, #/quick)
     ===================================================================== */
  var COLL_UNITS = ["make-do-take-have", "adverb-adjective"];
  function isCollUnit(u) { return u && COLL_UNITS.indexOf(u.id) > -1; }
  function essayPage(jump) {
    var M = D.home || {};
    var essay = D.units.filter(function (u) { return visible(u) && !u.quick && !isCollUnit(u); }), quick = D.units.filter(function (u) { return visible(u) && u.quick; });
    app.innerHTML = '<div class="wrap"><p class="crumbs small"><a href="#/">Vocabulary Hub</a></p><p class="eyebrow">For any topic</p><h1>Essay language</h1>' +
      '<p class="lead-in">' + esc(M.essayAbout || "Words for the jobs every essay has to do, whatever the topic: giving reasons, describing problems and solutions, comparing, reporting research and judging evidence.") + '</p>' +
      '<section class="gsec first" aria-labelledby="h-essay"><h2 id="h-essay" class="tgroup">Lessons for every essay</h2><div class="trk"><ol class="lrows">' + essay.map(rowHtml).join("") + '</ol></div></section>' +
      (quick.length ? '<section class="gsec" id="quick" aria-labelledby="h-quick"><div class="gsec-head"><h2 id="h-quick">Quick fixes</h2><p>' + esc(M.quickAbout || "Five-minute lessons on words that students often mix up.") + '</p></div><div class="trk"><ol class="lrows">' + quick.map(rowHtml).join("") + '</ol></div></section>' : "") +
      '<p class="small muted" style="margin-top:22px">Looking for <i>make, do, take</i> and <i>have</i>, or adverb + adjective pairs like <i>highly effective</i>? They are in <a href="#/collocations">Collocations</a>.</p></div>';
    wireRows();
    var el = jump && document.getElementById(jump);
    if (el) el.scrollIntoView(); else { window.scrollTo(0, 0); focusTitle(); }
  }
  function wireRows() { $$(".lrow").forEach(function (row) { row.addEventListener("click", function (e) { if (e.target.closest("a")) return; var a = $(".ltitle", row); if (a) a.click(); }); }); }

  /* =====================================================================
     COLLOCATIONS (#/collocations, #/c/<type>, #/c/<type>/practice, #/find)
     Every topic word partner has a type ("c" in topics.json, from _tools/vocab-topics/types.tsv).
     Practice reuses the topics' gap sentences, so missed ones go to Review under the topic's key.
     ===================================================================== */
  var CT = [
    { id: "verb-noun", name: "Verb + noun", what: "A verb and the noun it acts on. Many nouns choose their own verb, and it is often not the verb you would translate from your language.",
      errs: [["do a mistake", "make a mistake"], ["rise awareness", "raise awareness"], ["make research", "do research / carry out research"]],
      tip: "When you learn a noun, learn the verb that goes with it: <i>pose a threat</i>, <i>meet a demand</i>, <i>reach a decision</i>." },
    { id: "adj-noun", name: "Adjective + noun", what: "An adjective that usually goes with a noun. Choosing the expected adjective sounds natural; a near synonym often doesn’t.",
      errs: [["strong rain", "heavy rain"], ["big damage", "serious damage"], ["a big amount of", "a large amount of"]],
      tip: "Before you write <i>big</i>, <i>good</i> or <i>bad</i>, ask which adjective the noun normally takes: <i>a sharp rise</i>, <i>a growing concern</i>, <i>a heavy burden</i>." },
    { id: "noun-noun", name: "Noun + noun", what: "Two nouns together, or a noun + of + noun. In two-noun pairs the first noun works like an adjective, and it is usually singular.",
      errs: [["the pollution of the air", "air pollution"], ["students loans", "student loans"], ["a five-years plan", "a five-year plan"]],
      tip: "Keep the first noun singular: <i>the crime rate</i>, <i>a five-year plan</i>. With <i>of</i>, keep the fixed words: <i>a lack of</i>, <i>the cost of living</i>." },
    { id: "adverb", name: "Adverb + adjective or verb", what: "An adverb that goes with a particular adjective, verb or participle. These pairs make a claim more precise.",
      errs: [["very essential", "absolutely essential (or just essential)"], ["largely accepted", "widely accepted"]],
      tip: "Some adjectives, like <i>essential</i> or <i>impossible</i>, don’t take <i>very</i>. Use <i>absolutely</i>, or no adverb at all. More pairs are in the lesson <a href=\"#/u/adverb-adjective\">Adverb + adjective</a>." },
    { id: "prep", name: "With a preposition", what: "A noun, verb or adjective that always takes a particular preposition or particle. The preposition is part of the word partner.",
      errs: [["an impact to", "an impact on"], ["the reason of", "the reason for"], ["a solution of", "a solution to"]],
      tip: "Learn the preposition with the word, and check it in an example sentence: <i>access to</i>, <i>cope with</i>, <i>a rise in</i>." },
    { id: "phrase", name: "Fixed phrases", what: "Phrases and sentence starters that work as one unit. Learn them whole and don’t change the words.",
      errs: [["On the other side,", "On the other hand,"], ["In my point of view,", "In my view, / From my point of view,"], ["As a conclusion,", "In conclusion,"]],
      tip: "Don’t overuse them. One or two fixed phrases in a paragraph is enough; the topic word partners matter more." }
  ];
  var CTBY = {}; CT.forEach(function (c) { CTBY[c.id] = c; });
  function ctItems(id) { var out = []; T.forEach(function (t) { t.items.forEach(function (it) { if (it.c === id) out.push({ t: t, it: it }); }); }); return out; }
  function ctSample(id, n) { var seen = {}, out = []; ctItems(id).forEach(function (x) { if (out.length < n && !seen[x.t.id]) { seen[x.t.id] = 1; out.push(x.it.w); } }); return out; }
  function ctBest(id) { var r = S.units["coll-" + id]; return r && r.best != null ? r.best : null; }

  function collHome() {
    var total = T.reduce(function (n, t) { return n + t.items.length; }, 0);
    var lessons = COLL_UNITS.map(function (id) { return BY[id]; }).filter(function (u) { return u && visible(u); });
    app.innerHTML = '<div class="wrap"><p class="crumbs small"><a href="#/">Vocabulary Hub</a></p><p class="eyebrow">Study by pattern</p><h1>Collocations: words that go together</h1>' +
      '<p class="lead-in">A collocation is two or more words that people usually use together, like <i>heavy traffic</i>, <i>tackle a problem</i> or <i>have an impact on</i>. You could say <i>big traffic</i>, and people would understand you, but it sounds wrong. All ' + total + ' word partners in this hub are sorted into six patterns, so you can study the pattern as well as the topic.</p>' +
      '<div class="panel why-c"><h2>Why collocations matter in IELTS</h2><p>The IELTS Writing band descriptors name collocation directly under Lexical Resource. For band 7: “An awareness of style and collocation is evident, though inappropriacies occur.” Band 8 allows only “occasional inaccuracies in word choice and collocation.” Natural word partners are one of the clearest differences between a band 6 and a band 7 essay.</p>' +
      '<p class="small muted">Source: <a href="https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-writing-band-descriptors.pdf" rel="noopener">IELTS Writing Task 2 band descriptors</a> (public version, updated May 2023).</p></div>' +
      '<section class="gsec first" aria-labelledby="h-pat"><div class="gsec-head"><h2 id="h-pat">Six patterns</h2><p>Each page explains the pattern, shows the common mistakes, lists every word partner of that type and gives you a 10-question practice.</p></div>' +
      '<ul class="cgrid">' + CT.map(function (c) {
        var n = ctItems(c.id).length, b = ctBest(c.id);
        return '<li><a href="#/c/' + c.id + '"><span class="cg-name">' + esc(c.name) + '</span><span class="cg-ex">' + ctSample(c.id, 3).map(esc).join(", ") + '</span><span class="tc-meta"><span>' + n + ' word partners</span>' + (b != null ? '<span class="score">Best ' + b + "%</span>" : "") + "</span></a></li>";
      }).join("") + '</ul></section>' +
      '<section class="gsec" aria-labelledby="h-find"><div class="panel continue"><div class="grow"><h2 id="h-find" class="h-inline">Collocation finder</h2><p class="small muted">Search all ' + total + ' word partners and filter them by pattern, topic and level.</p></div><a class="btn primary" href="#/find">Open the finder</a></div></section>' +
      (lessons.length ? '<section class="gsec" aria-labelledby="h-cl"><div class="gsec-head"><h2 id="h-cl">Collocation lessons</h2><p>Full lessons with exercises on two sets of collocations that cause many mistakes.</p></div><div class="trk"><ol class="lrows">' + lessons.map(rowHtml).join("") + "</ol></div></section>" : "") +
      '<section class="gsec" aria-labelledby="h-how"><div class="gsec-head"><h2 id="h-how">How to learn collocations</h2></div><ul class="rules tips">' +
        '<li><b>Learn the whole chunk.</b> Write down <i>have a significant impact on</i>, not just <i>impact</i>.</li>' +
        '<li><b>Notice the small words.</b> The preposition and the article are part of the collocation: <i>a rise in</i>, <i>the cost of living</i>.</li>' +
        '<li><b>Check before you use it.</b> Look at the example sentences in a learner’s dictionary, or search the hub. If you can’t find your combination anywhere, choose another.</li>' +
        '<li><b>Use it soon.</b> Save word partners with the star. They come back in <a href="#/review">Review</a>, where you type them from memory.</li></ul>' +
        '<p class="small muted">Going further: the <a href="https://pearsonpte.com/organizations/researchers/academic-collocation-list/" rel="noopener">Academic Collocation List</a> (Pearson) lists 2,469 frequent collocations in academic writing.</p></section></div>';
    wireRows(); focusTitle();
  }

  function collPage(c) {
    var n = ctItems(c.id).length, b = ctBest(c.id);
    app.innerHTML = '<div class="wrap narrow lesson"><p class="crumbs small"><a href="#/collocations">Collocations</a></p>' +
      '<div class="p-head"><span class="trk-tag">Collocation pattern</span><h1>' + esc(c.name) + '</h1></div>' +
      '<p class="lead-in">' + c.what + " Examples from the hub: <i>" + ctSample(c.id, 4).map(esc).join("</i>, <i>") + "</i>.</p>" +
      '<section class="lsec"><h2>Common mistakes</h2><ul class="mlist">' + c.errs.map(function (e) { return "<li><p><s>" + esc(e[0]) + "</s> <ins>" + esc(e[1]) + "</ins></p></li>"; }).join("") + '</ul><p class="small" style="margin-top:10px">' + c.tip + "</p></section>" +
      '<div class="panel continue"><div class="grow"><p><b>Practise this pattern</b></p><p class="small muted">10 essay sentences from different topics. Type the missing word; you get a hint and a second try.' + (b != null ? " Your best: <b>" + b + "%</b>." : "") + '</p></div><a class="btn primary" href="#/c/' + c.id + '/practice">Start practice</a></div>' +
      '<section class="lsec" style="margin-top:22px"><h2>All ' + n + ' word partners</h2><div id="wbank"></div></section>' +
      '<p class="small"><a href="#/collocations">← All six patterns</a></p></div>';
    bankUI($("#wbank"), { type: c.id });
    focusTitle();
  }

  function collPractice(c) {
    var pool = [];
    T.forEach(function (t) { t.items.forEach(function (it) { if (it.c === c.id && t.gaps[it.n]) pool.push({ sec: "gaps", i: it.n, it: t.gaps[it.n], u: t }); }); });
    app.innerHTML = '<div class="wrap narrow player"><p class="crumbs small"><a href="#/collocations">Collocations</a> · <a href="#/c/' + c.id + '">' + esc(c.name) + '</a></p><div class="p-head"><span class="trk-tag">Practice</span><h1>' + esc(c.name) + '</h1></div><p class="lead-in">Type the missing word. Each sentence comes from a different topic lesson.</p><div id="stage"></div></div>';
    var stage = $("#stage");
    function start() {
      runItems(stage, null, shuffle(pool).slice(0, 10), "practice", function (score, total) {
        var p = pct(score, total), r = rec("coll-" + c.id); r.best = Math.max(r.best == null ? 0 : r.best, p); r.at = today(); save();
        var i = CT.indexOf(c), nx = CT[(i + 1) % CT.length];
        stage.innerHTML = '<div class="stage"><p class="small muted">Your score</p><p class="big">' + p + '%</p><p>' + (p >= 80 ? "Great work." : p >= 50 ? "Good effort. Read the word partners again for the ones you missed." : "These are still new. Read the word partners, then try again.") + (score < total ? " Sentences you missed are saved for Review." : "") + '</p>' +
          '<div class="actions"><button class="btn primary" type="button" id="again">Practise again with new sentences</button><a class="btn" href="#/c/' + c.id + '">Back to ' + esc(c.name) + '</a></div><p class="small" style="margin-top:10px">Next pattern: <a href="#/c/' + nx.id + '">' + esc(nx.name) + "</a></p></div>";
        $("#again").addEventListener("click", start); focusTitle();
      }, false);
    }
    start(); focusTitle();
  }

  /* --- word bank: the finder (#/find), My words (#/words) and each pattern page share it --- */
  function bankUI(root, o) { // o: { type: fixed pattern } or { saved: true } or {}
    var B = o.type ? (F.pb = F.pb && F.pb.type === o.type ? F.pb : { type: o.type, q: "", t: "", l: "" }) : o.saved ? (F.wb = F.wb || { q: "", t: "", c: "", l: "" }) : (F.fb = F.fb || { q: "", t: "", c: "", l: "" });
    var topt = T.map(function (t) { return '<option value="' + t.id + '"' + (B.t === t.id ? " selected" : "") + ">" + esc(t.short) + "</option>"; }).join("");
    var copt = CT.map(function (c) { return '<option value="' + c.id + '"' + (B.c === c.id ? " selected" : "") + ">" + esc(c.name) + "</option>"; }).join("");
    var lopt = ["B1", "B2", "C1"].map(function (l) { return '<option value="' + l + '"' + (B.l === l ? " selected" : "") + ">" + l + "</option>"; }).join("");
    root.innerHTML = '<div class="wfilters"><label class="search"><span class="sr">Search word partners</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input data-f="q" type="search" placeholder="Type a word, e.g. crime, rate, problem" value="' + esc(B.q) + '" autocomplete="off"></label>' +
      (o.type ? "" : '<label class="sel"><span class="sr">Pattern</span><select data-f="c"><option value="">All patterns</option>' + copt + "</select></label>") +
      '<label class="sel"><span class="sr">Topic</span><select data-f="t"><option value="">All topics</option>' + topt + '</select></label>' +
      '<label class="sel"><span class="sr">Level</span><select data-f="l"><option value="">All levels</option>' + lopt + '</select></label></div>' +
      '<p class="small muted bn" aria-live="polite"></p><div class="bout"></div>' + (o.saved ? '<div class="actions"><a class="btn bprint" hidden href="#/">Printable list for this topic</a></div>' : "");
    var LIMIT = 150;
    function draw() {
      var wt = wordTest(B.q), list = [];
      T.forEach(function (t) {
        if (B.t && t.id !== B.t) return;
        t.items.forEach(function (it) {
          if (o.type && it.c !== o.type) return;
          if (!o.type && B.c && it.c !== B.c) return;
          if (B.l && it.lvl !== B.l) return;
          if (o.saved && !isSaved(t, it.n)) return;
          if (wt && !wt.test(it.w)) return;
          list.push({ t: t, it: it });
        });
      });
      $(".bn", root).textContent = list.length + " word partner" + (list.length === 1 ? "" : "s") + (o.saved ? " saved" : "") + (list.length > LIMIT ? ", showing the first " + LIMIT + ". Choose a topic or search to see the rest." : "");
      var html = "", cur = null;
      list.slice(0, LIMIT).forEach(function (x) {
        if (x.t !== cur) { if (cur) html += "</ul>"; cur = x.t; html += '<h3 class="bgroup"><a href="#/t/' + x.t.id + '">' + esc(x.t.short) + '</a></h3><ul class="wlist">'; }
        html += wordRow(x.t, x.it, { type: !o.type, wt: wt });
      });
      if (cur) html += "</ul>";
      $(".bout", root).innerHTML = html || '<p class="notice">' + (o.saved ? "No saved words" + (B.q || B.t || B.c || B.l ? " match these filters." : " yet. Tap the star next to any word partner to save it, in a topic lesson, a collocation page or the <a href=\"#/find\">finder</a>.") : (B.q.trim() ? "No word partner contains “" + esc(B.q.trim()) + "”" + (B.t || B.c || B.l ? " with these filters" : "") + ". Try a shorter or related word, for example <i>rate</i> instead of <i>rates</i>." : "Nothing matches. Clear the filters to see more.")) + "</p>";
      var pr = $(".bprint", root); if (pr) { pr.hidden = !B.t; pr.setAttribute("href", "#/t/" + B.t + "/list"); }
    }
    root.addEventListener("input", function (e) { var f = e.target.dataset && e.target.dataset.f; if (f) { B[f] = e.target.value; draw(); } });
    root.addEventListener("change", function (e) { var f = e.target.dataset && e.target.dataset.f; if (f && f !== "q") { B[f] = e.target.value; draw(); } });
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-star],[data-say]"); if (!b) return;
      var t = BY[b.closest(".wrow").dataset.t], n = +(b.dataset.star != null ? b.dataset.star : b.dataset.say);
      if (b.dataset.say != null) { speak(t.items[n].w + ". " + plain(t.items[n].ex)); return; }
      var on = toggleSave(t, n); b.setAttribute("aria-pressed", on); if (o.saved && !on) draw();
    });
    draw();
  }
  function findPage() {
    app.innerHTML = '<div class="wrap narrow words-page"><p class="crumbs small"><a href="#/collocations">Collocations</a></p><h1>Collocation finder</h1>' +
      '<p class="muted">Every word partner in the hub. Filter by pattern, topic and level, or search for a word. Tap the star to save one to <a href="#/words">My words</a>.</p><div id="wbank"></div></div>';
    bankUI($("#wbank"), {}); focusTitle();
  }
  function wordsPage() {
    var n = savedCount();
    app.innerHTML = '<div class="wrap narrow words-page"><p class="eyebrow">Saved on this device</p><h1>My words</h1>' +
      '<p class="muted">The word partners you saved with the star. They come back in <a href="#/review">Review</a> after 1, 3 and 7 days, where you type them from memory. To browse every word partner, use the <a href="#/find">collocation finder</a>.</p>' +
      (n ? '<div id="wbank"></div>' : '<p class="notice">You haven’t saved any words yet. Tap the star next to a word partner in a <a href="#/topics">topic lesson</a>, on a <a href="#/collocations">collocation page</a> or in the <a href="#/find">finder</a>.</p>') +
      '<ul class="toollinks" style="margin-top:22px"><li><a href="#/progress"><b>My progress</b><span>Topics and lessons you’ve finished, and your scores</span></a></li><li><a href="#/review"><b>Review</b><span>Saved words and missed sentences, after 1, 3 and 7 days</span></a></li></ul></div>';
    if (n) bankUI($("#wbank"), { saved: true });
    focusTitle();
  }

  /* =====================================================================
     ESSAY LANGUAGE AND QUICK FIX UNITS (the Grammar Hub's lesson-first layout)
     ===================================================================== */
  var EX = [
    null,
    { n: 1, name: "Quick check", secs: ["pre", "discover"], mode: "check", about: "Short questions on the main words. You see the answer and why after each one." },
    { n: 2, name: "Practice", secs: ["practice"], mode: "practice", about: "Longer tasks with a hint and a second try." },
    { n: 3, name: "Test", secs: ["post"], mode: "check", about: "New questions to check you’ve got it. Finishing the test finishes the lesson." }
  ];
  function exItems(u, e) { var out = []; e.secs.forEach(function (s) { (u[s] || []).forEach(function (it, i) { out.push({ sec: s, i: i, it: it }); }); }); return out; }
  function markTargets(t) { return t.replace(/\[\[(.+?)\]\]/g, "<mark>$1</mark>"); }

  function ruleHtml(u) { // compact help card beside exercises
    if (isTopic(u)) return '<div class="rule"><h3>Word partners in this lesson</h3><ul class="small">' + u.items.map(function (it) { return "<li><b>" + esc(it.w) + "</b>: " + esc(it.m) + "</li>"; }).join("") + "</ul></div>";
    var R = u.rule;
    return '<div class="rule"><h3>' + esc(R.title || "Key points") + '</h3><ul>' + R.points.map(function (p) { return "<li>" + p + "</li>"; }).join("") + "</ul>" +
      (R.watch ? '<p class="small watch"><b>Watch out:</b> ' + R.watch + "</p>" : "") + "</div>";
  }
  function lessonHead(u, sub) {
    var kind = u.quick ? "Quick fix" : isCollUnit(u) ? "Collocation lesson" : "Essay language";
    return '<p class="crumbs small"><a href="#/' + (isCollUnit(u) ? "collocations" : "essay") + '">' + (isCollUnit(u) ? "Collocations" : "Essay language") + '</a>' + (u.quick ? ' · <a href="#/quick">Quick fixes</a>' : "") + (sub ? ' · <a href="#/u/' + u.id + '">' + esc(u.title) + "</a>" : "") + '</p>' +
      '<div class="p-head"><span class="lvl-tag" data-level="' + u.level + '">' + u.level + '</span><span class="trk-tag">' + kind + '</span>' + (u.verified === false ? '<span class="draft" title="Dave has not checked this lesson yet">Draft content</span>' : "") + '<h1>' + (sub ? esc(sub) : esc(u.title)) + '</h1></div>';
  }
  function nextUnit(u) {
    var ids = ORDER.filter(function (id) { return visible(BY[id]) && !!BY[id].quick === !!u.quick; });
    var i = ids.indexOf(u.id);
    return ids.slice(i + 1).concat(ids.slice(0, i)).map(function (id) { return BY[id]; }).filter(function (x) { return x && !(S.units[x.id] && S.units[x.id].done); })[0] || null;
  }
  function unitPage(u) {
    var r = rec(u.id); r.at = today(); save();
    var R = u.rule, keys = (u.discover || []).filter(function (d) { return d.insight; }).map(function (d) { return d.insight; });
    var exs = [1, 2, 3].map(function (n) {
      var e = EX[n], c = exItems(u, e).length, best = r.ex && r.ex[n];
      return '<li class="exrow' + (best != null ? " done" : "") + '"><a href="#/u/' + u.id + '/ex/' + n + '"><span class="num" aria-hidden="true">' + (best != null ? "✓" : n) + '</span><span class="lmain"><b>Exercise ' + n + ": " + e.name + '</b><span class="lcando">' + c + (n === 2 ? " tasks. " : " questions. ") + e.about + '</span></span>' + (best != null ? '<span class="score">Best <b>' + best + "%</b></span>" : "") + "</a></li>";
    }).join("") +
      (u.produce ? '<li class="exrow' + (r.wrote ? " done" : "") + '"><a href="#/u/' + u.id + '/write"><span class="num" aria-hidden="true">' + (r.wrote ? "✓" : "✎") + '</span><span class="lmain"><b>Writing task (optional)</b><span class="lcando">Write a few sentences with the new words, check them with a checklist and compare with an example answer.</span></span></a></li>' : "");
    var next = nextUnit(u);
    var html = '<div class="wrap narrow lesson">' + lessonHead(u) +
      '<p class="lead-in">' + esc(u.cando) + '</p>' +
      '<p class="jump small"><button type="button" class="linkish" data-jump="l-ex">Go to the exercises ↓</button> · ' + (u.minutes || 10) + ' minutes with the exercises</p>' +
      '<article class="lesson-body">' +
      ((u.words || []).length ? '<section class="lsec"><h2>Key words</h2><ul class="wlist plainw">' + u.words.map(function (w) { return '<li class="wrow"><div class="wr-top"><span class="wr-w">' + esc(w.w) + '</span>' + (SPEECH ? '<span class="wr-btns"><button type="button" class="ibtn" data-sayw="' + esc(w.w + ". " + w.ex) + '" aria-label="Listen: ' + esc(w.w) + '" title="Listen">' + ICON_PLAY + '</button></span>' : "") + '</div><p class="wr-m">' + esc(w.m) + '</p><p class="wr-ex">' + esc(w.ex) + '</p></li>'; }).join("") + '</ul></section>' : "") +
      '<section class="lsec"><h2>' + esc(R.title && R.title !== "Your word card" ? R.title : "How to use them") + '</h2><ul class="rules">' + R.points.map(function (p) { return "<li>" + p + "</li>"; }).join("") + '</ul>' +
      ((R.ex || []).length ? '<h3>Examples</h3><ul class="exs">' + R.ex.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul>" : "") + '</section>' +
      (keys.length ? '<section class="lsec"><h2>Key points</h2><ul class="rules">' + keys.map(function (k) { return "<li>" + k + "</li>"; }).join("") + "</ul></section>" : "") +
      (R.watch ? '<section class="lsec mistakes"><h2>Common mistakes</h2><p>' + R.watch + "</p></section>" : "") +
      (u.notice ? '<section class="lsec"><h2>See them in use</h2><div class="essay-x"><p class="ex-title">' + esc(u.notice.title || "From a student essay") + '</p><div class="reading">' + markTargets(u.notice.text) + "</div></div></section>" : "") +
      (u.produce && u.produce.model ? '<section class="lsec"><h2>Example answer</h2><p class="small muted">' + strip(u.produce.task) + '</p><p class="model-p">' + u.produce.model + "</p></section>" : "") +
      '</article>' +
      '<section class="lsec exsec" id="l-ex" aria-labelledby="h-ex"><h2 id="h-ex">Exercises</h2><p class="small muted">Do them in any order. Questions you get wrong come back in <a href="#/review">Review</a> after 1, 3 and 7 days.</p><ol class="exlist">' + exs + "</ol></section>" +
      '<div class="actions">' + (next ? '<a class="btn" href="#/u/' + next.id + '">Next lesson: ' + esc(next.title) + "</a>" : "") + '<button class="btn ghost" type="button" id="print">Print this lesson</button></div>' +
      '<p class="small" style="margin-top:18px"><a href="#/' + (isCollUnit(u) ? "collocations" : "essay") + '">← All ' + (isCollUnit(u) ? "collocations" : "lessons") + '</a></p></div>';
    app.innerHTML = html;
    $$("[data-jump]").forEach(function (b) { b.addEventListener("click", function () { var t = document.getElementById(b.dataset.jump); if (t) t.scrollIntoView({ behavior: "smooth" }); }); });
    $$("[data-sayw]").forEach(function (b) { b.addEventListener("click", function () { speak(b.dataset.sayw); }); });
    $("#print").addEventListener("click", function () { window.print(); });
    focusTitle();
  }

  function exercisePage(u, n) {
    var e = EX[n], r = rec(u.id);
    app.innerHTML = '<div class="wrap narrow player">' + lessonHead(u, "Exercise " + n + ": " + e.name) +
      '<p class="small muted">' + esc(u.title) + " · " + e.about + '</p><div id="stage"></div>' +
      '<p class="small" style="margin-top:18px"><a href="#/u/' + u.id + '">← Back to the lesson</a></p></div>';
    var stage = $("#stage");
    function start() {
      runItems(stage, u, exItems(u, e), e.mode, function (score, total) {
        var p = pct(score, total);
        r.ex = r.ex || {}; r.ex[n] = Math.max(r.ex[n] == null ? 0 : r.ex[n], p);
        r.max = Math.max(r.max || 0, Object.keys(r.ex).length); r.at = today();
        if (n === 1 && r.pre == null) { r.pre = p; send("pre", u, p); }
        var finishedNow = false;
        if (n === 3) {
          if (r.post == null) { r.post = p; send("post", u, r.pre == null ? 0 : r.pre, p); }
          r.best = Math.max(r.best == null ? 0 : r.best, p); finishedNow = !r.done; r.done = true;
        }
        save();
        var nextBtn = n < 3 ? '<a class="btn primary" href="#/u/' + u.id + '/ex/' + (n + 1) + '">Next: Exercise ' + (n + 1) + "</a>" : (u.produce ? '<a class="btn primary" href="#/u/' + u.id + '/write">Writing task (optional)</a>' : "");
        var msg = p >= 80 ? "Great work." : p >= 50 ? "Good effort. Read the lesson again for the parts you missed." : "This one is still tricky. Read the lesson again, then try once more.";
        var html = '<div class="stage"><p class="small muted">Your score</p><p class="big">' + p + '%</p><p>' + msg + (score < total ? " Questions you missed are saved for Review." : "") + "</p>";
        if (n === 3 && r.pre != null) html += compareHtml(r.pre, p, "Test");
        if (n === 3 && finishedNow) html += '<p><b>Lesson finished.</b> Come back in a few days and do the Test again to check you still remember it.</p>';
        if (n === 3 && API && S.share === null)
          html += '<div class="panel optin" id="optin"><p><b>Help improve this hub?</b> Share your before-and-after scores anonymously, for example “reporting verbs: 40% → 80%”. No name, no email, no tracking. <a href="#/about">What is shared</a></p><div class="row"><button class="btn primary sm" data-share="1" type="button">Yes, share anonymously</button><button class="btn sm" data-share="0" type="button">No thanks</button></div></div>';
        html += '<div class="actions">' + nextBtn + '<a class="btn" href="#/u/' + u.id + '">Back to the lesson</a><button class="btn ghost" type="button" id="again">Do it again</button></div>';
        if (n === 3) { var nx = nextUnit(u); if (nx) html += '<p class="small" style="margin-top:10px">Next lesson: <a href="#/u/' + nx.id + '">' + esc(nx.title) + "</a></p>"; html += (window.DNNext ? DNNext.html("vocabhub") : ""); }
        stage.innerHTML = html + "</div>";
        animateBars();
        $("#again").addEventListener("click", start);
        $$("[data-share]").forEach(function (b) { b.addEventListener("click", function () {
          S.share = b.dataset.share === "1"; save();
          if (S.share && r.pre != null && r.post != null) send("post", u, r.pre, r.post);
          $("#optin").innerHTML = "<p>" + (S.share ? "Thank you! Only anonymous scores are shared. You can change this on the About page." : "No problem. Nothing is shared. You can change this on the About page.") + "</p>";
        }); });
        focusTitle();
      }, true);
    }
    start();
    focusTitle();
  }
  function compareHtml(pre, post, label) {
    return '<div class="compare"><div class="cmp"><span>Quick check</span><span class="track"><i data-w="' + pre + '"></i></span><span>' + pre + '%</span></div>' +
      '<div class="cmp after"><span>' + label + '</span><span class="track"><i data-w="' + post + '"></i></span><span>' + post + '%</span></div></div>';
  }
  function animateBars() { setTimeout(function () { $$(".cmp i").forEach(function (i) { i.style.width = i.dataset.w + "%"; }); }, 60); }

  /* --- optional writing task (topics and units) --- */
  function produceOf(u) {
    if (!isTopic(u)) return u.produce;
    var q = u.questions.filter(function (x) { return x.type === "agree"; })[0] || u.questions[0];
    return {
      prompt: esc(q.q),
      task: "Write one body paragraph (80 to 120 words) for this question. Use at least four word partners from this lesson.",
      target: u.items.map(function (it) { return it.w; }).join(", ").slice(0, 190),
      checklist: ["My paragraph starts with a clear topic sentence that answers the question.", "I used at least four word partners from this lesson, with the right partner words (for example <i>" + esc(u.items[2].w) + "</i>).", "I gave a reason or an example for my main point.", "I checked the patterns: prepositions, singular or plural, and word forms."],
      model: esc(u.model.text).replace(/\[\[(.+?)\|\d+\]\]/g, "<b>$1</b>"),
      modelQ: esc(u.model.q)
    };
  }
  function writePage(u) {
    var r = rec(u.id), P = produceOf(u), topic = isTopic(u), base = (topic ? "#/t/" : "#/u/") + u.id;
    app.innerHTML = '<div class="wrap narrow player">' + (topic ? topicHead(u, "Writing task") : lessonHead(u, "Writing task")) + '<div class="stage">' +
      (P.prompt ? '<div class="eprompt"><span class="small muted">Essay question</span><p>' + P.prompt + "</p></div>" : "") +
      '<p class="instr">' + P.task + '</p>' +
      (topic ? '<details class="peek"><summary>Show the word partners</summary>' + ruleHtml(u) + '</details>' : "") +
      '<label class="sr" for="ta">Your writing</label><textarea id="ta" maxlength="1200" placeholder="Write here…">' + esc(r.draft || "") + '</textarea><div class="counter" id="wc"></div>' +
      '<p style="margin:12px 0 4px"><b>Check your own writing first:</b></p><ul class="checklist">' + P.checklist.map(function (c, i) { return '<li><label><input type="checkbox" id="c' + i + '"> <span>' + c + "</span></label></li>"; }).join("") + '</ul>' +
      '<div class="actions">' + (AI_ON ? '<button class="btn primary" type="button" id="ai">Get AI feedback</button>' : "") + '<button class="btn" type="button" id="model">Show an example answer</button></div>' +
      (AI_ON ? '<p class="small muted" style="margin-top:8px">AI feedback. It can be wrong or miss things. Your text is sent to Cloudflare Workers AI to create feedback and is not stored. Don’t include your name or personal details.</p>' : "") +
      '<div id="aiout" class="ai-box" aria-live="polite"></div><div class="model notice" id="mod" hidden><b>Example answer</b>' + (P.modelQ ? '<p class="small muted" style="margin:.3em 0 0">For the question: ' + P.modelQ + "</p>" : "") + '<p style="margin:.4em 0 0">' + P.model + "</p></div>" +
      (topic ? "" : '<details class="peek"><summary>Need help? Show the key points</summary>' + ruleHtml(u) + '</details>') +
      '<div class="actions" style="margin-top:22px;border-top:1px solid var(--border);padding-top:16px"><button class="btn primary" type="button" id="fin">Save and go back to the lesson</button></div></div>' +
      '<p class="small" style="margin-top:18px"><a href="' + base + '">← Back to the lesson</a></p></div>';
    var ta = $("#ta");
    function wc() { $("#wc").textContent = words(ta.value) + " words"; r.draft = ta.value; save(); }
    ta.addEventListener("input", wc); wc();
    $("#model").addEventListener("click", function () { $("#mod").hidden = !$("#mod").hidden; this.textContent = $("#mod").hidden ? "Show an example answer" : "Hide the example answer"; });
    $("#fin").addEventListener("click", function () { r.wrote = r.wrote || words(ta.value) >= 4; save(); location.hash = base; });
    if ($("#ai")) $("#ai").addEventListener("click", function () { aiFeedback(u, P, ta.value, this); });
    focusTitle();
  }
  function aiFeedback(u, P, text, btn) {
    var out = $("#aiout");
    if (words(text) < 4) { out.innerHTML = '<div class="fb hint">Write at least one full sentence first.</div>'; return; }
    btn.disabled = true; btn.textContent = "Thinking…";
    out.innerHTML = '<div class="fb info">Reading your writing…</div>';
    var task = strip((P.prompt ? "Essay question: " + P.prompt + " " : "") + P.task).replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    fetch(API + "/feedback", { method: "POST", headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ hub: H.id, level: u.level, target: P.target, task: task, text: text }) })
      .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) {
          var e = x.j && x.j.error;
          out.innerHTML = '<div class="fb hint">' + (e === "slow-down" ? "Too many requests. Please wait a minute and try again." : e === "daily-limit" ? "AI feedback has reached today’s limit. Please use the checklist and example answer, and try again tomorrow." : e === "too-short" ? "Please write a little more first." : "AI feedback isn’t available right now. Please use the checklist and the example answer.") + "</div>";
          return;
        }
        var j = x.j, cls = j.verdict === "great" ? "ok" : j.verdict === "off_task" ? "no" : "hint";
        var head = { great: "✓ Well done", almost: "Almost there", not_yet: "Not yet: keep going", off_task: "This doesn’t answer the task" }[j.verdict] || "Feedback";
        out.innerHTML = '<div class="fb ' + cls + '"><b>' + head + '</b><p>' + esc(j.summary) + '</p>' +
          (j.points && j.points.length ? '<ul class="ai-points">' + j.points.map(function (p) { return "<li>" + (p.quote ? "<q>" + esc(p.quote) + "</q>" : "") + esc(p.hint) + "</li>"; }).join("") + "</ul>" : "") +
          (j.tip ? '<p><b>Next step:</b> ' + esc(j.tip) + "</p>" : "") + '<p class="small muted">AI feedback can be wrong. If something seems odd, check the word partners in the lesson.</p></div>';
      })
      .catch(function () { out.innerHTML = '<div class="fb hint">AI feedback isn’t available right now. Please use the checklist and the example answer.</div>'; })
      .then(function () { btn.disabled = false; btn.textContent = "Get AI feedback again"; });
  }

  /* =====================================================================
     ITEMS
     mode "test": one try, right/wrong only.  "practice": hint + second try, then answer + why.
     "check": one try, then answer + why.
     ===================================================================== */
  function runItems(stage, u, list, mode, onDone, peek) { // list: [{sec, i, it}]
    var i = 0, score = 0;
    function next() {
      if (i >= list.length) { save(); onDone(score, list.length); return; }
      var ref = list[i], it = ref.it;
      stage.innerHTML = '<div class="stage"><div class="stage-top"><span>' + (ref.sec === "practice" ? "Task" : "Question") + " " + (i + 1) + " of " + list.length + '</span><span class="bar" aria-hidden="true"><i style="width:' + pct(i, list.length) + '%"></i></span></div>' +
        (it.ctx ? '<div class="reading ctx">' + it.ctx + "</div>" : "") +
        '<div id="item"></div><div class="fb" id="fb" aria-live="polite"></div><div class="actions" id="nx" hidden><button class="btn primary" type="button">' + (i + 1 < list.length ? "Next" : "See my score") + "</button></div>" +
        (peek ? '<details class="peek"><summary>Need help? Show the rule</summary>' + ruleHtml(u) + "</details>" : "") + "</div>";
      var box = $("#item");
      RENDER[it.t](box, it, mode, function (s) {
        score += s;
        if (s < 1 && mode !== "test") { addReview(ref.u || u, ref.sec, ref.i); save(); }
        if (ref.sec === "discover" && it.insight && s > 0) { var fb = $("#fb"); fb.innerHTML += '<p><b>Key point:</b> ' + it.insight + "</p>"; }
        i++;
        var nx = $("#nx"); nx.hidden = false; var b = $("button", nx); b.addEventListener("click", next); b.focus({ preventScroll: true });
      });
    }
    next();
  }

  function feedback(ok, mode, it, answerHtml, tries) {
    var fb = $("#fb");
    if (ok) {
      fb.className = "fb ok";
      fb.innerHTML = '<b class="tick">✓ Correct.</b>' + (mode !== "test" && it.why ? " " + it.why : "");
    } else if (mode === "test") {
      fb.className = "fb no"; fb.innerHTML = '<b class="cross">✗ Not this time.</b> You’ll find out why later in this lesson.';
    } else if (mode === "practice" && tries === 1) {
      fb.className = "fb hint"; fb.innerHTML = "<b>Not quite. Try again.</b> " + (it.hint ? "Hint: " + it.hint : "Look again carefully.");
    } else {
      fb.className = "fb no"; fb.innerHTML = '<b class="cross">✗ Not quite.</b> The answer: <b>' + answerHtml + "</b>." + (it.why ? "<p>" + it.why + "</p>" : "");
    }
  }
  function maxTries(mode) { return mode === "practice" ? 2 : 1; }
  function qHtml(q) { return '<p class="q">' + q.replace(/___/g, '<span class="blank" aria-label="blank"></span>') + "</p>"; }
  function editTokens(s) { // "The {datas|data} {shows|show} …" → [{w, bad, c}]
    return (s.match(/[^\s{]*\{[^}]+\}[^\s{]*|\S+/g) || []).map(function (w) {
      var m = w.match(/^([^{]*)\{([^}]+)\}(.*)$/); // punctuation next to the braces stays with the word: "{advices|advice},"
      if (m) { var p = m[2].split("|"), c = p[1] == null ? "" : p[1]; return { w: m[1] + p[0] + m[3], bad: true, c: c ? m[1] + c + m[3] : "" }; }
      return { w: w, bad: false };
    });
  }

  var RENDER = {
    /* multiple choice: {t:"mcq", q, o:[...], a:index, keep, hint, why} */
    mcq: function (box, it, mode, done) {
      var order = shuffle(it.o.map(function (_, k) { return k; })), tries = 0;
      if (it.keep) order = it.o.map(function (_, k) { return k; });
      box.innerHTML = (it.instr ? '<p class="instr">' + it.instr + "</p>" : "") + qHtml(it.q) + '<div class="opts">' + order.map(function (k, n) { return '<button class="opt" type="button" data-k="' + k + '"><span class="k" aria-hidden="true">' + "ABCDEF"[n] + "</span><span>" + it.o[k] + "</span></button>"; }).join("") + "</div>";
      box.addEventListener("click", function (e) {
        var b = e.target.closest(".opt"); if (!b || b.disabled) return;
        tries++;
        var ok = +b.dataset.k === it.a;
        var final = ok || tries >= maxTries(mode);
        if (ok) b.classList.add("right");
        else { b.classList.add(final ? "wrong" : "tried"); b.disabled = true; }
        feedback(ok, mode, it, it.o[it.a], tries);
        if (final) {
          $$(".opt", box).forEach(function (x) { x.disabled = true; if (mode !== "test" && +x.dataset.k === it.a) x.classList.add("right"); });
          done(ok ? (tries === 1 ? 1 : 0.5) : 0);
        }
      });
    },
    /* gap fill: {t:"gap", q:"... ___ ...", a:["answer", "alt"], hint, why} */
    gap: function (box, it, mode, done) {
      var tries = 0, parts = it.q.split("___");
      var w = Math.max.apply(null, it.a.map(function (x) { return x.length; }));
      box.innerHTML = (it.instr ? '<p class="instr">' + it.instr + "</p>" : '<p class="instr">Type the missing word(s).</p>') + '<p class="q">' + parts[0] + '<label class="sr" for="g">Missing word</label><input class="gapin" id="g" autocomplete="off" autocapitalize="off" spellcheck="false" style="--w:' + Math.max(5, w + 2) + 'ch">' + (parts[1] || "") + "</p>" +
        '<div class="actions"><button class="btn primary" type="button" id="chk">Check my answer</button></div>';
      var inp = $("#g", box), btn = $("#chk", box);
      function check() {
        if (!inp.value.trim()) { inp.focus(); return; }
        tries++;
        var ok = it.a.some(function (a) { return norm(a) === norm(inp.value); });
        var final = ok || tries >= maxTries(mode);
        inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
        feedback(ok, mode, it, esc(it.a[0]), tries);
        if (final) { inp.readOnly = true; btn.hidden = true; done(ok ? (tries === 1 ? 1 : 0.5) : 0); }
        else inp.select();
      }
      btn.addEventListener("click", check);
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (!btn.hidden) check(); } });
      setTimeout(function () { inp.focus({ preventScroll: true }); }, 50);
    },
    /* find the error: {t:"fix", s:"The results {was} clear.", c:"were", hint, why} */
    fix: function (box, it, mode, done) {
      var toks = it.s.split(/\s+/).map(function (w) { return { w: w.replace(/[{}]/g, ""), bad: w.indexOf("{") > -1 }; });
      var tries = 0, badTok = toks.filter(function (t) { return t.bad; })[0];
      box.innerHTML = '<p class="instr">' + (it.instr || "One word is wrong. Tap it.") + '</p><p class="tokens q">' + toks.map(function (t, k) { return '<button type="button" class="tok" data-k="' + k + '">' + esc(t.w) + "</button>"; }).join(" ") + "</p>";
      var ans = "<s>" + esc(badTok.w) + "</s> → " + esc(it.c);
      box.addEventListener("click", function (e) {
        var b = e.target.closest(".tok"); if (!b || b.disabled) return;
        tries++;
        var ok = toks[+b.dataset.k].bad, final = ok || tries >= maxTries(mode);
        b.classList.add(ok ? "right" : "wrong"); if (!ok) b.disabled = true;
        feedback(ok, mode, it, ans, tries);
        if (ok && mode !== "test") $("#fb").innerHTML = '<b class="tick">✓ Correct.</b> ' + ans + ". " + (it.why || "");
        if (final) {
          $$(".tok", box).forEach(function (x) { x.disabled = true; if (mode !== "test" && toks[+x.dataset.k].bad) x.classList.add("right"); });
          done(ok ? (tries === 1 ? 1 : 0.5) : 0);
        }
      });
    },
    /* edit a paragraph: {t:"edit", instr, s:"Text with {wrong|right} parts", why}. Tap every mistake. */
    edit: function (box, it, mode, done) {
      var toks = editTokens(it.s), total = toks.filter(function (t) { return t.bad; }).length, found = 0, misses = 0, over = false;
      box.innerHTML = '<p class="instr">' + (it.instr || "This paragraph has " + total + " mistakes. Tap each one.") + '</p>' +
        '<div class="essay-x"><p class="tokens edit-p">' + toks.map(function (t, k) { return '<button type="button" class="tok" data-k="' + k + '">' + esc(t.w) + "</button>"; }).join(" ") + '</p></div>' +
        '<div class="actions"><span class="found-count" aria-live="polite" id="ec">Found 0 of ' + total + '</span><button class="btn sm ghost" type="button" id="egive">Show the rest</button></div>';
      function mark(b, t, given) {
        b.classList.add(given ? "revealed" : "right"); b.disabled = true;
        b.innerHTML = "<s>" + esc(t.w) + "</s> <ins>" + esc(t.c || "(delete)") + "</ins>";
      }
      function finish(gaveUp) {
        over = true; $("#egive", box).hidden = true;
        $$(".tok", box).forEach(function (b) { var t = toks[+b.dataset.k]; if (t.bad && !b.disabled) mark(b, t, true); b.disabled = true; });
        var s = gaveUp ? 0.5 * found / total : (misses === 0 ? 1 : misses <= 2 ? 0.75 : 0.5);
        var fb = $("#fb");
        fb.className = "fb " + (gaveUp ? "info" : "ok");
        fb.innerHTML = (gaveUp ? "You found <b>" + found + " of " + total + "</b>. The others are shown in orange." : '<b class="tick">✓ You found all ' + total + ".</b>" + (misses ? " (" + misses + " wrong tap" + (misses > 1 ? "s" : "") + ")" : " No wrong taps!")) + (it.why ? "<p>" + it.why + "</p>" : "");
        done(s);
      }
      box.addEventListener("click", function (e) {
        var b = e.target.closest(".tok"); if (!b || b.disabled || over) return;
        var t = toks[+b.dataset.k];
        if (t.bad) { mark(b, t); found++; $("#ec", box).textContent = "Found " + found + " of " + total; if (found === total) finish(false); }
        else { misses++; b.classList.add("miss"); setTimeout(function () { b.classList.remove("miss"); }, 700); var fb = $("#fb"); fb.className = "fb hint"; fb.innerHTML = "That part is correct. " + (it.hint ? "Hint: " + it.hint : "Look for the mistakes we practised in this lesson."); }
      });
      $("#egive", box).addEventListener("click", function () { finish(true); });
    },
    /* rewrite a sentence: {t:"transform", instr, src:"Original sentence.", start:"Despite", a:["accepted answers"], hint, why} */
    transform: function (box, it, mode, done) {
      var tries = 0;
      box.innerHTML = '<p class="instr">' + (it.instr || "Rewrite the sentence so it means the same.") + '</p>' +
        '<p class="src">' + it.src + '</p><label class="sr" for="tf">Your sentence</label><textarea id="tf" class="tfin" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false">' + esc(it.start || "") + '</textarea>' +
        '<div class="actions"><button class="btn primary" type="button" id="chk">Check my answer</button></div>';
      var inp = $("#tf", box), btn = $("#chk", box);
      function check() {
        if (norm(inp.value) === norm(it.start || "") || !inp.value.trim()) { inp.focus(); return; }
        tries++;
        var ok = it.a.some(function (a) { return norm(a) === norm(inp.value); });
        var final = ok || tries >= maxTries(mode);
        inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
        feedback(ok, mode, it, esc(it.a[0]), tries);
        if (!ok && final && mode !== "test") $("#fb").innerHTML += '<p class="small muted">Check spelling and punctuation too. If your sentence is different but you think it is also correct, compare it carefully with the answer.</p>';
        if (final) { inp.readOnly = true; btn.hidden = true; done(ok ? (tries === 1 ? 1 : 0.5) : 0); }
      }
      btn.addEventListener("click", check);
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (!btn.hidden) check(); } });
      setTimeout(function () { inp.focus({ preventScroll: true }); var l = inp.value.length; try { inp.setSelectionRange(l, l); } catch (e) {} }, 50);
    },
    /* put words in order: {t:"order", a:"The full correct sentence.", alt:["another correct order"], hint, why} */
    order: function (box, it, mode, done) {
      var words = it.a.split(/\s+/), tries = 0, bank;
      do { bank = shuffle(words.map(function (w, k) { return { w: w, k: k }; })); } while (words.length > 2 && bank.map(function (b) { return b.w; }).join(" ") === it.a);
      var line = [];
      box.innerHTML = '<p class="instr">' + (it.instr || "Put the words in the right order.") + '</p><div class="answer-line" id="line" aria-label="Your sentence"></div><div class="bank" id="bank">' +
        bank.map(function (b, n) { return '<button type="button" class="wchip" data-n="' + n + '">' + esc(b.w) + "</button>"; }).join("") + '</div><div class="actions"><button class="btn primary" type="button" id="chk" disabled>Check my answer</button><button class="btn ghost sm" type="button" id="clr">Clear</button></div>';
      var L = $("#line", box), chk = $("#chk", box), locked = false;
      function draw() {
        L.innerHTML = line.map(function (n, pos) { return '<button type="button" class="wchip" data-pos="' + pos + '">' + esc(bank[n].w) + "</button>"; }).join("");
        $$("#bank .wchip", box).forEach(function (b) { b.disabled = locked || line.indexOf(+b.dataset.n) > -1; });
        chk.disabled = locked || line.length !== bank.length;
      }
      $("#bank", box).addEventListener("click", function (e) { var b = e.target.closest(".wchip"); if (!b || b.disabled || locked) return; line.push(+b.dataset.n); L.className = "answer-line"; draw(); });
      L.addEventListener("click", function (e) { var b = e.target.closest(".wchip"); if (!b || locked) return; line.splice(+b.dataset.pos, 1); L.className = "answer-line"; draw(); });
      $("#clr", box).addEventListener("click", function () { if (locked) return; line = []; L.className = "answer-line"; draw(); });
      chk.addEventListener("click", function () {
        tries++;
        var said = line.map(function (n) { return bank[n].w; }).join(" ");
        var ok = [it.a].concat(it.alt || []).some(function (a) { return norm(a) === norm(said); });
        var final = ok || tries >= maxTries(mode);
        L.className = "answer-line " + (ok ? "right" : "wrong");
        feedback(ok, mode, it, esc(it.a), tries);
        if (final) { locked = true; draw(); $("#clr", box).hidden = true; done(ok ? (tries === 1 ? 1 : 0.5) : 0); }
      });
      draw();
    },
    /* sort into groups: {t:"sort", instr, bins:["A","B"], chips:[["word",0,"note"], ...]} */
    sort: function (box, it, mode, done) {
      var chips = shuffle(it.chips), k = 0, right = 0, placed = it.bins.map(function () { return []; });
      box.innerHTML = '<p class="instr">' + it.instr + '</p><div id="sc"></div><div class="bins" id="bins">' + it.bins.map(function (b, n) { return '<button class="opt" type="button" data-b="' + n + '">' + b + "</button>"; }).join("") + '</div><div class="sorted" id="sorted"></div>';
      function show() {
        $("#sorted", box).innerHTML = it.bins.map(function (b, n) { return "<div><b>" + b + "</b>" + placed[n].map(function (p) { return '<span class="' + (p.x ? "x" : "") + '">' + esc(p.w) + "</span>"; }).join("") + "</div>"; }).join("");
        if (k < chips.length) $("#sc", box).innerHTML = '<div class="sort-card">' + esc(chips[k][0]) + '<small>' + (k + 1) + " of " + chips.length + "</small></div>";
        else { $("#sc", box).innerHTML = ""; $("#bins", box).hidden = true; }
      }
      $("#bins", box).addEventListener("click", function (e) {
        var b = e.target.closest(".opt"); if (!b || k >= chips.length) return;
        var c = chips[k], ok = +b.dataset.b === c[1];
        if (ok) right++;
        placed[c[1]].push({ w: c[0], x: !ok });
        var fb = $("#fb");
        fb.className = "fb " + (ok ? "ok" : "no");
        fb.innerHTML = ok ? '<b class="tick">✓</b> ' + esc(c[0]) + (c[2] ? ": " + c[2] : "") : '<b class="cross">✗</b> <b>' + esc(c[0]) + "</b> goes in <b>" + it.bins[c[1]] + "</b>." + (c[2] ? " " + c[2] : "");
        k++; show();
        if (k >= chips.length) { fb.innerHTML += "<p><b>" + right + " of " + chips.length + "</b> right." + (it.why ? " " + it.why : "") + "</p>"; done(right / chips.length); }
      });
      show();
    },
    /* match pairs: {t:"match", instr, pairs:[["left","right"], ...], why} */
    match: function (box, it, mode, done) {
      var L = it.pairs.map(function (p, k) { return { w: p[0], k: k }; }), R = shuffle(it.pairs.map(function (p, k) { return { w: p[1], k: k }; }));
      var sel = null, made = 0, errs = 0;
      box.innerHTML = '<p class="instr">' + (it.instr || "Match each item on the left with one on the right.") + '</p><div class="match"><div class="col">' + L.map(function (x) { return '<button class="opt" type="button" data-side="L" data-k="' + x.k + '">' + esc(x.w) + "</button>"; }).join("") + '</div><div class="col">' + R.map(function (x) { return '<button class="opt" type="button" data-side="R" data-k="' + x.k + '">' + esc(x.w) + "</button>"; }).join("") + "</div></div>";
      box.addEventListener("click", function (e) {
        var b = e.target.closest(".opt"); if (!b || b.disabled) return;
        if (!sel || sel.dataset.side === b.dataset.side) { if (sel) sel.classList.remove("sel"); sel = b; b.classList.add("sel"); return; }
        var fb = $("#fb");
        if (sel.dataset.k === b.dataset.k) {
          [sel, b].forEach(function (x) { x.classList.remove("sel"); x.classList.add("paired"); x.disabled = true; });
          made++; fb.className = "fb ok"; fb.innerHTML = '<b class="tick">✓</b> ' + esc(it.pairs[+b.dataset.k][0]) + " + " + esc(it.pairs[+b.dataset.k][1]);
        } else {
          errs++; var a = sel; [a, b].forEach(function (x) { x.classList.add("shake"); setTimeout(function () { x.classList.remove("shake"); }, 400); });
          a.classList.remove("sel"); fb.className = "fb hint"; fb.innerHTML = "Those two don’t go together. Try another.";
        }
        sel = null;
        if (made === it.pairs.length) { fb.className = "fb ok"; fb.innerHTML = '<b class="tick">✓ All matched</b>' + (errs ? " with " + errs + " wrong tr" + (errs > 1 ? "ies" : "y") + "." : " with no mistakes!") + (it.why ? "<p>" + it.why + "</p>" : ""); done(Math.max(0, 1 - errs / it.pairs.length)); }
      });
    }
  };

  /* =====================================================================
     REVIEW (spaced: 1, 3, 7 days). Saved words come back as typed recall cards.
     ===================================================================== */
  function reviewPage(all) {
    var keys = all ? Object.keys(S.review).filter(findItem) : dueItems();
    var total = Object.keys(S.review).filter(findItem).length;
    var html = '<div class="wrap narrow player"><p class="eyebrow">Spaced review</p><h1>Review</h1>';
    if (!keys.length) {
      var next = Object.keys(S.review).filter(findItem).map(function (k) { return S.review[k].due; }).sort()[0];
      html += '<div class="stage"><p>' + (total ? "Nothing is due today. You have <b>" + total + "</b> card" + (total > 1 ? "s" : "") + " scheduled; the next ones are due on <b>" + next + "</b>." : "Nothing to review yet. Save word partners with the star, or get a question wrong in a lesson, and they come back here after 1, 3 and 7 days.") + '</p><div class="actions">' + (total ? '<button class="btn" type="button" id="early">Review all ' + total + " now</button>" : "") + '<a class="btn primary" href="#/topics">Go to the topics</a></div></div></div>';
      app.innerHTML = html; if ($("#early")) $("#early").addEventListener("click", function () { reviewPage(true); }); focusTitle(); return;
    }
    keys = shuffle(keys).slice(0, 12);
    html += '<p class="muted">' + keys.length + " card" + (keys.length > 1 ? "s" : "") + " from your saved words and the lessons you’ve studied. Get one right and it comes back later; get it wrong and it comes back tomorrow.</p><div id=\"stage\"></div></div>";
    app.innerHTML = html; focusTitle();
    var stage = $("#stage"), i = 0, right = 0;
    (function next() {
      if (i >= keys.length) {
        save(); setNav("review");
        stage.innerHTML = '<div class="stage"><p class="small muted">Review finished</p><p class="big">' + right + " / " + keys.length + '</p><p>Nice work. Short, regular reviews like this help you remember words for longer.</p><div class="actions"><a class="btn primary" href="#/topics">Back to the topics</a><a class="btn" href="#/words">My words</a></div></div>';
        return;
      }
      var k = keys[i], f = findItem(k);
      stage.innerHTML = '<div class="stage"><div class="stage-top"><span>' + esc(isTopic(f.unit) ? f.unit.short : f.unit.title) + (S.saved[k] ? " · ★ saved word" : "") + " · " + (i + 1) + " of " + keys.length + '</span><span class="bar" aria-hidden="true"><i style="width:' + pct(i, keys.length) + '%"></i></span></div>' + (f.item.ctx ? '<div class="reading ctx">' + f.item.ctx + "</div>" : "") + '<div id="item"></div><div class="fb" id="fb" aria-live="polite"></div><div class="actions" id="nx" hidden><button class="btn primary" type="button">Next</button></div></div>';
      RENDER[f.item.t]($("#item"), f.item, "check", function (s) {
        var r = S.review[k];
        if (s >= 1) { right++; r.box++; if (r.box >= REVIEW_GAPS.length) { if (S.saved[k]) r.due = today(30); else delete S.review[k]; } else r.due = today(REVIEW_GAPS[r.box]); }
        else { r.box = 0; r.due = today(1); }
        save(); i++;
        var nx = $("#nx"); nx.hidden = false; var b = $("button", nx); b.addEventListener("click", next); b.focus({ preventScroll: true });
      });
    })();
  }

  /* =====================================================================
     PROGRESS
     ===================================================================== */
  function progressPage() {
    var units = D.units.filter(visible);
    var tDone = T.filter(function (t) { return S.units[t.id] && S.units[t.id].done; }).length;
    var uDone = units.filter(function (u) { return S.units[u.id] && S.units[u.id].done; }).length;
    var html = '<div class="wrap narrow player"><p class="eyebrow">Saved on this device</p><h1>My progress</h1>' +
      '<div class="statgrid"><div><b>' + tDone + " / " + T.length + '</b><span>topics finished</span></div><div><b>' + uDone + " / " + units.length + '</b><span>essay language lessons</span></div><div><b>' + savedCount() + '</b><span>saved words</span></div><div><b>' + Object.keys(S.review).filter(findItem).length + '</b><span>cards in review</span></div></div>' +
      '<div class="pbar"><span>Topics</span><span class="track"><i style="width:' + pct(tDone, T.length) + '%"></i></span><span>' + tDone + " / " + T.length + "</span></div>" +
      '<div class="panel tbl-wrap"><table class="prog"><thead><tr><th>Topic</th><th>Exercises</th><th>Word partners</th><th>Final exercise</th><th></th></tr></thead><tbody>' +
      T.map(function (t) { var r = S.units[t.id] || {}; return "<tr><td>" + esc(t.title) + "</td><td>" + exDone(r) + " of 3</td><td>" + (r.ex && r.ex[2] != null ? r.ex[2] + "%" : "–") + "</td><td>" + (r.best != null ? "<b>" + r.best + "%</b>" : "–") + '</td><td><a href="#/t/' + t.id + '">' + (r.done ? "Review" : r.max ? "Continue" : "Open") + "</a></td></tr>"; }).join("") +
      '</tbody></table></div>' +
      '<div class="panel tbl-wrap" style="margin-top:16px"><table class="prog"><thead><tr><th>Essay language and quick fixes</th><th>Level</th><th>Quick check</th><th>Best test</th><th></th></tr></thead><tbody>' +
      units.map(function (u) { var r = S.units[u.id] || {}; return "<tr><td>" + esc(u.title) + '</td><td><span class="lvl-tag" data-level="' + u.level + '">' + u.level + "</span></td><td>" + (r.pre != null ? r.pre + "%" : "–") + "</td><td>" + (r.best != null ? "<b>" + r.best + "%</b>" : "–") + '</td><td><a href="#/u/' + u.id + '">' + (r.done ? "Review" : r.max ? "Continue" : "Open") + "</a></td></tr>"; }).join("") +
      '</tbody></table></div><div class="actions"><button class="btn" type="button" id="copy">Copy summary</button><button class="btn" type="button" id="pr">Print</button><button class="btn ghost" type="button" id="clear">Clear my data</button></div><p class="small muted" id="msg" aria-live="polite"></p></div>';
    app.innerHTML = html; focusTitle();
    $("#copy").addEventListener("click", function () {
      var lines = T.concat(units).filter(function (u) { var r = S.units[u.id]; return r && r.max; }).map(function (u) { var r = S.units[u.id]; return "- " + u.title + ": " + exDone(r) + " of 3 exercises" + (r.best != null ? ", final " + r.best + "%" : ""); });
      var t = H.name + " – my progress (" + today() + ")\n" + lines.join("\n") + "\nSaved words: " + savedCount();
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { $("#msg").textContent = "Copied."; }, function () { $("#msg").textContent = "Couldn’t copy. Please select the table and copy it yourself."; });
    });
    $("#pr").addEventListener("click", function () { window.print(); });
    $("#clear").addEventListener("click", function () { if (confirm("Delete all your progress and saved words in the " + H.name + " on this device? This can’t be undone.")) { var share = S.share; S = blank(); S.share = share; save(); try { localStorage.removeItem(OLD_KEY); } catch (e) {} progressPage(); setNav("progress"); } });
  }

  /* =====================================================================
     ABOUT + TEACHER CHECK PAGE
     ===================================================================== */
  function aboutPage() {
    var html = '<div class="wrap narrow player"><p class="eyebrow">About</p><h1>About the ' + esc(H.name) + '</h1>' +
      '<h2>Words for the topics you write about</h2><p>Good essay vocabulary isn’t long, rare words. It is the right word partners for the topic: <i>tackle a problem</i>, <i>place too much emphasis on</i>, <i>a shortage of qualified teachers</i>. The IELTS Writing band descriptors reward exactly this under Lexical Resource: “less common items” and “collocation”, used accurately. So each lesson teaches about 24 word partners for one common IELTS Writing Task 2 topic, with the grammar pattern that goes with each one.</p>' +
      '<h2>How a topic lesson works</h2><p>Each topic page starts with <b>the language</b>: three Task 2 questions on the topic, the word partners in four groups (describing the issue, problems and effects, solutions and arguments, judging and giving an opinion), band 6 sentences rewritten at band 7, a model body paragraph, an ideas bank and common mistakes. You can just read it. Underneath are <b>three optional exercises</b>: <b>Meaning check</b> (match words and meanings), <b>Word partners</b> (type the missing word in essay sentences, with a hint and a second try) and <b>Upgrade and correct</b> (make a plain paragraph stronger, then fix common mistakes). The <b>writing task</b> asks for one body paragraph, with a checklist, the model and optional AI feedback.</p>' +
      '<h2>Collocations</h2><p>Every word partner in the topic lessons also belongs to one of six collocation patterns: verb + noun, adjective + noun, noun + noun, adverb + adjective or verb, word + preposition, and fixed phrases. The <a href="#/collocations">Collocations</a> section explains each pattern and its common mistakes, lists every word partner of that type and gives you a 10-sentence practice drawn from the topics. The <a href="#/find">collocation finder</a> searches all of them by pattern, topic and level.</p>' +
      '<p>Tap the star on any word partner to save it to <b>My words</b>. Saved words, and sentences you get wrong, come back in <b>Review</b> after 1, 3 and 7 days. In Review you type the word from memory, because recalling a word fixes it in memory better than recognising it.</p>' +
      '<h2>Why these topics?</h2><p>The 20 topics follow the themes of the Task 2 questions in the official Cambridge IELTS books and the topics candidates report most often: education, technology, the environment and health come up most, followed by work, government, crime and family. The <b>Essay language</b> lessons cover the words every essay needs whatever the topic, and the <b>Quick fixes</b> cover words students often mix up. <a href="#/check">Sources and answers for teachers</a>.</p>' +
      '<h2>Your privacy</h2><ul><li>No sign-in. Your progress and saved words are kept only in this browser, on this device (localStorage, key <code>' + KEY + '</code>).</li><li>The listen button uses your device’s own voice. Nothing is sent anywhere.</li><li>You can delete everything any time on <a href="#/progress">My progress</a> (“Clear my data”).</li>' +
      (API ? '<li><b>Anonymous score sharing</b> is ' + (S.share ? "on" : "off") + '. If it’s on, the only things sent are: the hub, the lesson, its level, your scores, and the month (added by the server). No name, email, device ID or IP address is stored, and nothing you write is ever shared.</li>' +
        (AI_ON ? '<li><b>AI feedback</b> only runs when you press “Get AI feedback”. Your text is sent to Cloudflare Workers AI to create the feedback, then forgotten: it is not stored or logged.</li>' : "") : '<li>Nothing is sent anywhere: score sharing and AI feedback are switched off.</li>') + "</ul>" +
      (API ? '<label class="toggle"><input type="checkbox" id="share"' + (S.share ? " checked" : "") + '> Share my scores anonymously to help improve the hub</label>' : "") +
      '<h2 style="margin-top:1.2em">Content</h2><p>All sentences, questions and paragraphs were written for this hub. Found a mistake? Email <a href="mailto:dave.naserbakht@gmail.com">dave.naserbakht@gmail.com</a>.</p>' +
      '<p class="small muted">Teachers: <a href="#/check">see every question with its answer</a>.</p></div>';
    app.innerHTML = html; focusTitle();
    var sh = $("#share"); if (sh) sh.addEventListener("change", function () { S.share = sh.checked; save(); });
  }
  function itemAnswer(it) {
    switch (it.t) {
      case "mcq": return it.o[it.a];
      case "gap": return it.a.map(esc).join(" / ");
      case "fix": return "<s>" + esc((it.s.match(/\{(.+?)\}/) || [])[1]) + "</s> → " + esc(it.c);
      case "order": return esc(it.a);
      case "transform": return it.a.map(esc).join(" / ");
      case "edit": return editTokens(it.s).filter(function (t) { return t.bad; }).map(function (t) { return "<s>" + esc(t.w) + "</s> → " + esc(t.c || "(delete)"); }).join("; ");
      case "sort": return it.bins.map(function (b, n) { return b + ": " + it.chips.filter(function (c) { return c[1] === n; }).map(function (c) { return esc(c[0]); }).join(", "); }).join(" | ");
      case "match": return it.pairs.map(function (p) { return esc(p[0]) + " + " + esc(p[1]); }).join("; ");
    }
    return "";
  }
  function itemQ(it) {
    if (it.t === "edit") return esc(it.s).replace(/\{([^|}]*)\|?[^}]*\}/g, "<u>$1</u>");
    if (it.t === "transform") return esc(strip(it.src)) + (it.start ? " (start: " + esc(it.start) + ")" : "");
    if (it.t === "match") return esc(it.instr || "Match");
    return (it.q || it.s || it.instr || it.a || "").replace(/[{}]/g, "");
  }
  function checkPage() {
    var html = '<div class="wrap narrow player"><p class="eyebrow">For teachers</p><h1>All questions and answers</h1><p class="muted">Use this page to check the content. Students don’t see it in the menu.</p>';
    if (D.sources) html += '<section class="panel" style="margin:16px 0"><h2>Research behind the topic list</h2><ul class="small">' + D.sources.map(function (s) { return "<li>" + s + "</li>"; }).join("") + "</ul></section>";
    T.forEach(function (t) {
      html += '<section class="panel" style="margin:16px 0"><h2>Topic ' + t.num + ": " + esc(t.title) + (t.star ? " ★" : "") + '</h2><ol class="small">' + t.questions.map(function (q) { return "<li><b>" + esc(q.label) + ":</b> " + esc(q.q) + "</li>"; }).join("") + "</ol>";
      t.groups.forEach(function (g) { html += "<h3>" + esc(g.name) + '</h3><ol class="small">' + g.items.map(function (it) { return "<li><b>" + esc(it.w) + "</b> (" + it.lvl + ") · " + esc(it.p) + " · " + esc(it.m) + "<br>" + hl(it.ex) + " <b>→ gap: " + esc(t.gaps[it.n].a.join(" / ")) + "</b>" + (it.watch ? '<br><span class="muted">' + esc(it.watch) + "</span>" : "") + "</li>"; }).join("") + "</ol>"; });
      html += "<h3>Upgrades</h3><ol class=\"small\">" + t.upgrades.map(function (u) { return "<li>" + esc(u.b6) + " → <b>" + esc(u.b7) + "</b></li>"; }).join("") + "</ol>";
      html += '<h3>Model paragraph</h3><p class="small"><i>' + esc(t.model.q) + "</i><br>" + esc(t.model.text).replace(/\[\[(.+?)\|(\d+)\]\]/g, function (_, a, n) { return "<mark>" + a + "</mark><sup>" + (+n + 1) + "</sup>"; }) + "</p>";
      html += "<h3>Exercise 1: Meaning check</h3><ol class=\"small\">" + t.ex1.map(function (it) { return "<li>" + itemAnswer(it) + "</li>"; }).join("") + "</ol>";
      html += "<h3>Exercise 2: Word partners</h3><ol class=\"small\">" + t.ex2ids.map(function (k) { var it = t.gaps[k]; return "<li>" + it.q + " <b>→ " + itemAnswer(it) + "</b></li>"; }).join("") + "</ol>";
      html += "<h3>Exercise 3: Upgrade and correct</h3><ol class=\"small\">" + t.ex3.map(function (it) { return "<li>[" + it.t + "] " + itemQ(it) + " <b>→ " + itemAnswer(it) + "</b>" + (it.why ? '<br><span class="muted">' + it.why + "</span>" : "") + "</li>"; }).join("") + "</ol></section>";
    });
    D.units.forEach(function (u) {
      html += '<section class="panel" style="margin:16px 0"><h2>' + esc(u.title) + ' <span class="lvl-tag" data-level="' + u.level + '">' + u.level + '</span>' + (u.archived ? ' <span class="draft">Archived (not listed)</span>' : "") + '</h2>';
      ["pre", "discover", "practice", "post"].forEach(function (sec) {
        html += "<h3>" + { pre: "Exercise 1: Quick check", discover: "Exercise 1: Quick check (continued)", practice: "Exercise 2: Practice", post: "Exercise 3: Test" }[sec] + '</h3><ol class="small">' + u[sec].map(function (it) { return "<li>[" + it.t + "] " + itemQ(it) + " <b>→ " + itemAnswer(it) + "</b>" + (it.why ? '<br><span class="muted">' + it.why + "</span>" : "") + "</li>"; }).join("") + "</ol>";
      });
      html += '<h3>See them in use</h3><p class="small">' + u.notice.text.replace(/\[\[(.+?)\]\]/g, "<mark>$1</mark>") + "</p>" + ruleHtml(u) + '<h3>Write</h3><p class="small">' + u.produce.task + "<br><i>" + u.produce.model + "</i></p></section>";
    });
    app.innerHTML = html + "</div>"; focusTitle();
  }
})();

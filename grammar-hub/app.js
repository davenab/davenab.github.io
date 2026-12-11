/* Grammar Hub (grammar-hub/app.js): grammar for better essays, B1–C1.
   Forked from the shared hub engine (assets/hub/hub.js) in Dec 2026 so the Grammar Hub can have its own
   essay-focused flow. The Vocabulary Hub still uses assets/hub/hub.js.

   Every lesson: 0 Try it (test, no help) → 1 Learn (notice in an essay → work out the rule → rule card +
   "In your essay") → 2 Practise (hints, second tries, paragraph editing, rewriting) → 3 Check (test with
   explanations; this finishes the lesson) → 4 Write (optional: sentences for a real essay question,
   checklist, model, optional AI feedback) → 5 Finished.
   Home: level paths (B1/B2/C1), "Fix a problem in my writing", lessons by essay skill, quick fixes.
   Pages: #/  #/u/<id>/<step>  #/review  #/progress  #/about  #/check (teachers)
   Storage: localStorage "dnhub-grammar-v2" (copied once from "dnhub-grammar-v1"). Optional anonymous
   score sharing and AI feedback go to the davenab-api Worker only if apiBase is set in config.js. */
(function () {
  "use strict";
  var H = window.HUB || { id: "grammar", name: "Grammar Hub", data: "data/units.json" };
  var CFG = window.DN_HUB_CONFIG || {};
  var API = String(CFG.apiBase || "").replace(/\/+$/, "");
  var AI_ON = !!(API && CFG.aiFeedback);
  var KEY = "dnhub-grammar-v2", OLD_KEY = "dnhub-grammar-v1";
  var app = document.getElementById("app");
  var D = null, BY = {}, ORDER = [];
  var F = { q: "", path: null };
  var STEPS = ["Try it", "Learn", "Practise", "Check", "Write"];
  var REVIEW_GAPS = [1, 3, 7]; // days

  /* ---------- storage ---------- */
  function blank() { return { v: 2, units: {}, review: {}, share: null, path: null }; }
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.v === 2) return s; } catch (e) {}
    var n = blank();
    try { // carry over scores and review items from the first version of the hub
      var o = JSON.parse(localStorage.getItem(OLD_KEY) || "null");
      if (o && o.v === 1) {
        n.share = o.share == null ? null : o.share;
        Object.keys(o.units || {}).forEach(function (id) {
          var r = o.units[id];
          n.units[id] = { pre: r.pre, post: r.post, best: r.best, step: 0, max: r.done ? 4 : 0, done: !!r.done, at: r.at };
        });
        n.review = o.review || {};
      }
    } catch (e) {}
    return n;
  }
  var S = load();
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
  function levelName(l) { return (D.levels[l] && D.levels[l].name) || l; }
  function track(u) { return (D.tracks || []).filter(function (t) { return t.id === u.track; })[0]; }
  function visible(u) { return !u.archived; }
  function focusTitle() { var h = $("h1", app) || $("h2", app); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } }
  function dueItems() { var t = today(); return Object.keys(S.review).filter(function (k) { return S.review[k].due <= t && findItem(k); }); }
  function findItem(key) { var p = key.split("|"); var u = BY[p[0]]; return u && u[p[1]] && u[p[1]][+p[2]] && REVIEWABLE[u[p[1]][+p[2]].t] ? { unit: u, item: u[p[1]][+p[2]] } : null; }
  var REVIEWABLE = { mcq: 1, gap: 1, fix: 1, order: 1, transform: 1 };
  function addReview(u, section, i) {
    var it = u[section][i]; if (!REVIEWABLE[it.t]) return;
    S.review[u.id + "|" + section + "|" + i] = { box: 0, due: today(1) };
  }
  function send(kind, u, pre, post) {
    if (!API || S.share !== true) return;
    try {
      fetch(API + "/e", { method: "POST", headers: { "Content-Type": "text/plain" }, keepalive: true,
        body: JSON.stringify({ v: 1, hub: H.id, unit: u.id, level: u.level, kind: kind, pre: pre, post: post }) }).catch(function () {});
    } catch (e) {}
  }
  function pathOf(id) { var ps = D.paths || {}; for (var l in ps) if (ps[l].ids.indexOf(id) > -1) return l; return null; }
  function nextInPath(u) {
    var l = S.path && D.paths[S.path] && D.paths[S.path].ids.indexOf(u.id) > -1 ? S.path : pathOf(u.id);
    var ids = l ? D.paths[l].ids : ORDER.filter(function (id) { return visible(BY[id]); });
    var i = ids.indexOf(u.id);
    return ids.slice(i + 1).concat(ids.slice(0, i)).map(function (id) { return BY[id]; }).filter(function (x) { return x && !(S.units[x.id] && S.units[x.id].done); })[0] || null;
  }

  /* ---------- theme ---------- */
  var themeBtn = $("#theme");
  if (themeBtn) themeBtn.addEventListener("click", function () {
    var root = document.documentElement;
    var dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", root.dataset.theme); } catch (e) {}
  });

  /* ---------- start ---------- */
  fetch(H.data).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    D = d;
    D.units.forEach(function (u) { BY[u.id] = u; ORDER.push(u.id); });
    F.path = S.path || "B1";
    window.addEventListener("hashchange", route);
    route();
  }).catch(function () {
    app.innerHTML = '<div class="wrap narrow player"><p class="notice">Sorry, the lessons could not be loaded. Please check your connection and reload the page.</p></div>';
  });

  function setNav(r) {
    $$(".appnav a").forEach(function (a) { if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    var n = dueItems().length, c = $("#due-count");
    if (c) { c.textContent = n; c.hidden = !n; }
  }

  function route() {
    var h = location.hash || "#/", m;
    if ((m = h.match(/^#\/u\/([a-z0-9-]+)(?:\/(\d))?$/)) && BY[m[1]]) { setNav("home"); unitPage(BY[m[1]], m[2]); }
    else if (h === "#/review") { setNav("review"); reviewPage(); }
    else if (h === "#/progress") { setNav("progress"); progressPage(); }
    else if (h === "#/about") { setNav("about"); aboutPage(); }
    else if (h === "#/check") { setNav(""); checkPage(); }
    else { setNav("home"); homePage(); if ((m = h.match(/^#\/(skills|fix|paths|quick)$/))) { var t = document.getElementById(m[1]); if (t) { t.scrollIntoView(); return; } } }
    window.scrollTo(0, 0);
  }

  /* =====================================================================
     HOME
     ===================================================================== */
  function scoreHtml(u) {
    var r = S.units[u.id];
    if (r && r.done && r.pre != null && r.best != null) return '<span class="score" title="First test → best check"><span class="sr">Before ' + r.pre + '%, after ' + r.best + '%</span><span aria-hidden="true">' + r.pre + '→<b>' + r.best + '%</b></span></span>';
    if (r && r.max > 0) return '<span class="score now">' + STEPS[Math.min(r.step, 4)] + '</span>';
    return "";
  }
  function rowHtml(u, n) {
    var r = S.units[u.id] || {}, state = r.done ? "done" : (r.max > 0 ? "now" : "");
    var t = track(u);
    var s = [u.title, u.cando, (u.tags || []).join(" "), (u.sample || []).join(" "), t ? t.name : ""].join(" ");
    return '<li class="lrow ' + state + '" data-s="' + esc(norm(strip(s))) + '">' +
      '<span class="num" aria-hidden="true">' + (r.done ? "✓" : (n || "•")) + '</span>' +
      '<span class="lmain"><a class="ltitle" href="#/u/' + u.id + '">' + esc(u.title) + '</a><span class="lcando">' + esc(u.cando) + '</span>' +
      (u.sample ? '<span class="sample">' + u.sample.map(function (x) { return "<span>" + x + "</span>"; }).join("") + "</span>" : "") + '</span>' +
      '<span class="lmeta"><span class="lvl-tag" data-level="' + u.level + '">' + u.level + '</span><span class="mins">' + (u.minutes || 10) + ' min</span>' + scoreHtml(u) + '</span></li>';
  }
  function pathProgress(l) {
    var ids = D.paths[l].ids, done = ids.filter(function (id) { return S.units[id] && S.units[id].done; }).length;
    return { done: done, total: ids.length };
  }
  function homePage() {
    var html = '<div class="wrap">';
    html += '<section class="hero g-hero"><p class="eyebrow">' + D.hero.eyebrow + '</p><h1>' + D.hero.title + '</h1><p class="lead">' + D.hero.lead + '</p>' +
      '<p class="hero-links"><a class="btn primary" href="#/paths">Start my level path</a><a class="btn" href="#/fix">Fix a problem in my writing</a></p>' +
      '<p class="small muted">Not sure of your level? <a href="../level-check/">Take the free level check</a> (B1–C1). Every lesson: Try it → Learn → Practise → Check → Write, about 10 minutes.</p></section>';

    var cont = ORDER.filter(function (id) { var r = S.units[id]; return visible(BY[id]) && r && r.max > 0 && !r.done; }).sort(function (a, b) { return (S.units[b].at || "").localeCompare(S.units[a].at || ""); })[0];
    var due = dueItems().length;
    if (cont || due) {
      html += '<div class="nowbar">';
      if (cont) html += '<div class="panel continue"><div class="grow"><p class="small muted">Pick up where you left off</p><p><b>' + esc(BY[cont].title) + '</b> · ' + STEPS[Math.min(S.units[cont].step, 4)] + '</p></div><a class="btn primary" href="#/u/' + cont + '">Continue</a></div>';
      if (due) html += '<div class="panel continue"><div class="grow"><p class="small muted">Spaced review</p><p><b>' + due + ' question' + (due > 1 ? "s" : "") + '</b> ready, about ' + Math.max(1, Math.round(due / 3)) + ' min</p></div><a class="btn" href="#/review">Review now</a></div>';
      html += "</div>";
    }

    /* paths */
    var lv = Object.keys(D.paths);
    html += '<section class="gsec" id="paths" aria-labelledby="h-paths"><div class="gsec-head"><h2 id="h-paths">Your level path</h2><p>Lessons in a sensible order for your level. Each one ends with sentences for a real essay question.</p></div>' +
      '<div class="ptabs" role="tablist" aria-label="Choose your level">' + lv.map(function (l) {
        var p = pathProgress(l);
        return '<button class="ptab" role="tab" type="button" id="tab-' + l + '" aria-controls="pp-' + l + '" aria-selected="' + (F.path === l) + '" data-level="' + l + '" data-path="' + l + '"><span class="pt-l">' + l + '</span><span class="pt-n">' + esc(levelName(l)) + '</span><span class="pt-p">' + p.done + "/" + p.total + ' done</span></button>';
      }).join("") + '</div>';
    lv.forEach(function (l) {
      var P = D.paths[l];
      html += '<div class="ppanel" role="tabpanel" id="pp-' + l + '" aria-labelledby="tab-' + l + '"' + (F.path === l ? "" : " hidden") + '><p class="pgoal"><b>' + esc(P.goal) + '</b> ' + esc(P.about) + '</p><ol class="lrows path">' +
        P.ids.filter(function (id) { return BY[id]; }).map(function (id, i) { return rowHtml(BY[id], i + 1); }).join("") + "</ol></div>";
    });
    html += "</section>";

    /* fix a problem */
    html += '<section class="gsec" id="fix" aria-labelledby="h-fix"><div class="gsec-head"><h2 id="h-fix">Fix a problem in my writing</h2><p>Choose what your teacher writes on your essays, or search for any grammar point.</p></div>' +
      '<div class="probs">' + (D.problems || []).filter(function (p) { return BY[p.u]; }).map(function (p) { return '<a class="prob" href="#/u/' + p.u + '"><b>' + esc(p.t) + '</b><span>' + esc(BY[p.u].title) + "</span></a>"; }).join("") + '</div>' +
      '<label class="search"><span class="sr">Search lessons</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" placeholder="' + esc(D.searchHint || "Search") + '" value="' + esc(F.q) + '" autocomplete="off"></label></section>';

    /* by essay skill */
    html += '<section class="gsec" id="skills" aria-labelledby="h-skills"><div class="gsec-head"><h2 id="h-skills">All lessons by essay skill</h2></div><div class="tracks">';
    (D.tracks || []).forEach(function (t) {
      var us = D.units.filter(function (u) { return u.track === t.id && visible(u); });
      if (!us.length) return;
      html += '<section class="trk" data-trk="' + t.id + '" aria-labelledby="t-' + t.id + '"><div class="trk-head"><h3 id="t-' + t.id + '">' + esc(t.name) + '</h3><p>' + esc(t.about) + '</p></div><ol class="lrows">' +
        us.map(function (u) { return rowHtml(u); }).join("") + "</ol></section>";
    });
    html += '</div><p class="empty" id="empty" hidden>No lessons match your search. Try another word, for example “because” or “the”.</p></section>';

    html += '<details class="cefr"><summary>What do B1, B2 and C1 mean?</summary><p class="muted small">CEFR levels describe what you can do in a language. Most university courses ask for about B2; IELTS 6.5 is roughly B2/C1. The levels are a guide: choose by what your writing needs.</p><div class="cefr-grid">' +
      lv.map(function (l) { return '<div data-level="' + l + '"><b>' + l + " · " + esc(levelName(l)) + "</b><br><span class=\"small\">" + esc(D.levels[l].about) + "</span></div>"; }).join("") + "</div></details>";
    if (D.related) html += '<section class="related" aria-labelledby="rel-h"><h2 id="rel-h">More free practice</h2><ul>' + D.related.map(function (r) { return '<li><a href="' + r.u + '"><b>' + esc(r.t) + "</b><span>" + esc(r.d) + "</span></a></li>"; }).join("") + "</ul></section>";
    html += "</div>";
    app.innerHTML = html;

    $$(".ptab").forEach(function (b) {
      b.addEventListener("click", function () { selectPath(b.dataset.path); });
      b.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        var i = lv.indexOf(b.dataset.path) + (e.key === "ArrowRight" ? 1 : -1);
        var l = lv[(i + lv.length) % lv.length]; selectPath(l); $("#tab-" + l).focus();
      });
    });
    $$(".lrow").forEach(function (row) { row.addEventListener("click", function (e) { if (e.target.closest("a")) return; var a = $(".ltitle", row); if (a) a.click(); }); });
    $("#q").addEventListener("input", function (e) { F.q = e.target.value; applyFilter(); });
    applyFilter();
  }
  function selectPath(l) {
    F.path = l; S.path = l; save();
    $$(".ptab").forEach(function (t) { t.setAttribute("aria-selected", t.dataset.path === l); t.tabIndex = t.dataset.path === l ? 0 : -1; });
    $$(".ppanel").forEach(function (p) { p.hidden = p.id !== "pp-" + l; });
  }
  function applyFilter() {
    var q = norm(F.q), any = false;
    $$(".trk").forEach(function (sec) {
      var vis = 0;
      $$(".lrow", sec).forEach(function (c) { var ok = !q || c.dataset.s.indexOf(q) > -1; c.hidden = !ok; if (ok) vis++; });
      sec.hidden = !vis; if (vis) any = true;
    });
    $("#empty").hidden = any;
    if (q && F.q.length > 2) { var s = $("#skills"); if (s && s.getBoundingClientRect().top > window.innerHeight) { /* keep the student where they type */ } }
  }

  /* =====================================================================
     LESSON PLAYER
     ===================================================================== */
  function unitPage(u, stepStr) {
    var r = rec(u.id);
    var step = stepStr != null ? Math.min(+stepStr, 5) : (r.done ? 0 : r.step || 0);
    if (step > r.max + 1 && !r.done) step = r.max; // no skipping far ahead on a first run
    r.step = Math.min(step, 4); r.max = Math.max(r.max, Math.min(step, 4)); r.at = today(); save();
    var t = track(u);
    var html = '<div class="wrap narrow player"><div class="p-head"><span class="lvl-tag" data-level="' + u.level + '">' + u.level + '</span>' + (t ? '<span class="trk-tag">' + esc(t.name) + '</span>' : "") + (u.verified === false ? '<span class="draft" title="Dave has not checked this lesson yet">Draft content</span>' : "") + '<h1>' + esc(u.title) + '</h1></div>' +
      '<ol class="stepper" aria-label="Lesson steps">' + STEPS.map(function (s, i) {
        var cls = i < step || (step === 5) ? "done" : (i === step ? "now" : "");
        var can = i <= r.max || r.done;
        var label = '<span>' + s + (i === 4 ? '<span class="opt-l"> (optional)</span>' : "") + "</span>";
        return '<li class="' + cls + '"' + (i === step ? ' aria-current="step"' : "") + '>' + (can && i !== step ? '<a href="#/u/' + u.id + "/" + i + '">' + label + "</a>" : label) + "</li>";
      }).join("") + '</ol><div id="stage"></div><p class="small" style="margin-top:18px"><a href="#/">← All lessons</a></p></div>';
    app.innerHTML = html;
    var stage = $("#stage");
    [stepTry, stepLearn, stepPractise, stepCheck, stepWrite, stepFinish][step](u, stage, r);
    focusTitle();
  }
  function go(u, step) { location.hash = "#/u/" + u.id + "/" + step; }

  /* --- 0 Try it --- */
  function stepTry(u, stage, r) {
    runItems(stage, u, "pre", "test", function (score) {
      var p = pct(score, u.pre.length);
      if (r.pre == null) { r.pre = p; send("pre", u, p); }
      r.lastPre = p; save();
      var msg = p === 100 ? "Excellent: you already know this well. You can go straight to the Check, or work through the lesson anyway." :
        p >= 60 ? "Good start. Some parts are still tricky. Next, see how this grammar works in a real essay." :
        "That’s fine: now you know what to focus on. Next, see how this grammar works in a real essay.";
      stage.innerHTML = '<div class="stage"><p class="small muted">Your first score</p><p class="big">' + p + '%</p><p>' + msg + '</p><div class="actions"><button class="btn primary" type="button" id="n">Next: Learn</button>' + (p === 100 ? '<button class="btn" type="button" id="skip">Go to the Check</button>' : "") + "</div></div>";
      $("#n").addEventListener("click", function () { go(u, 1); });
      if ($("#skip")) $("#skip").addEventListener("click", function () { r.max = Math.max(r.max, 3); save(); go(u, 3); });
      $("#n").focus();
    }, false, '<p class="lead-in">First, see what you already know: ' + u.pre.length + ' quick questions, no help yet. Mistakes are useful: they show what to focus on.</p>');
  }

  /* --- 1 Learn: notice → work it out → rule card --- */
  function stepLearn(u, stage) {
    var n = u.notice;
    var parts = [], re = /\[\[(.+?)\]\]/g, last = 0, m, total = 0;
    while ((m = re.exec(n.text))) { pushWords(parts, n.text.slice(last, m.index)); parts.push({ w: m[1], t: true }); total++; last = re.lastIndex; }
    pushWords(parts, n.text.slice(last));
    var found = 0;
    stage.innerHTML = '<div class="stage"><p class="sub-step">1 of 3 · Notice</p><p class="instr">' + n.instr + '</p>' +
      '<div class="essay-x"><p class="ex-title">' + esc(n.title || "From a student essay") + '</p><div class="reading tokens" id="toks">' + parts.map(function (p, i) { return p.sp ? p.sp : '<button type="button" class="tok" data-i="' + i + '">' + esc(p.w) + "</button>"; }).join("") + '</div></div>' +
      '<div class="actions"><span class="found-count" aria-live="polite" id="fc">Found 0 of ' + total + '</span><button class="btn sm ghost" type="button" id="reveal">Show me the rest</button></div><div class="fb" id="fb" aria-live="polite"></div><div class="actions" id="next" hidden><button class="btn primary" type="button">Next: Work out the rule</button></div></div>';
    function done(all) {
      $$(".tok").forEach(function (b) { b.disabled = true; });
      $("#reveal").hidden = true;
      $("#fb").className = "fb " + (all ? "ok" : "info");
      $("#fb").innerHTML = (all ? '<b class="tick">✓</b> You found them all. ' : "Here they are, outlined. ") + (n.after || "What do the outlined words have in common? You’ll work it out next.");
      $("#next").hidden = false; $("#next button").focus();
    }
    $("#toks").addEventListener("click", function (e) {
      var b = e.target.closest(".tok"); if (!b || b.disabled) return;
      var p = parts[+b.dataset.i];
      if (p.t) { b.classList.add("found"); b.disabled = true; found++; $("#fc").textContent = "Found " + found + " of " + total; if (found === total) done(true); }
      else { b.classList.add("miss"); setTimeout(function () { b.classList.remove("miss"); }, 700); }
    });
    $("#reveal").addEventListener("click", function () { $$(".tok").forEach(function (b) { var p = parts[+b.dataset.i]; if (p.t && !b.classList.contains("found")) b.classList.add("found", "revealed"); }); done(false); });
    $("#next button").addEventListener("click", function () {
      runItems(stage, u, "discover", "practice", function () {
        stage.innerHTML = '<div class="stage"><p class="sub-step">3 of 3 · The rule</p><h2>Here’s what you worked out</h2>' + ruleHtml(u, true) + '<div class="actions"><button class="btn primary" type="button" id="n">Next: Practise</button></div></div>';
        $("#n").addEventListener("click", function () { go(u, 2); }); $("#n").focus();
      }, false, '<p class="sub-step">2 of 3 · Work it out</p>');
      focusTitle();
    });
  }
  function pushWords(parts, s) {
    s.split(/(\s+)/).forEach(function (w) {
      if (!w) return;
      if (/^\s+$/.test(w)) parts.push({ sp: " " });
      else if (!/[A-Za-z0-9]/.test(w)) parts.push({ sp: esc(w) }); // punctuation on its own is not tappable
      else parts.push({ w: w });
    });
  }
  function ruleHtml(u, withEssay) {
    var R = u.rule, E = u.essay;
    return '<div class="rule"><h3>' + esc(R.title || "What you worked out") + '</h3><ul>' + R.points.map(function (p) { return "<li>" + p + "</li>"; }).join("") + "</ul>" +
      (R.ex || []).map(function (x) { return '<p class="ex">' + x + "</p>"; }).join("") +
      (R.watch ? '<p class="small watch"><b>Watch out:</b> ' + R.watch + "</p>" : "") + "</div>" +
      (withEssay && E ? '<div class="in-essay"><h3>In your essay</h3><p>' + E.where + '</p>' + (E.ex ? '<p class="ex">' + E.ex + "</p>" : "") + (E.band ? '<p class="small muted">' + E.band + "</p>" : "") + "</div>" : "");
  }

  /* --- 2 Practise --- */
  function stepPractise(u, stage) {
    runItems(stage, u, "practice", "practice", function (score) {
      var p = pct(score, u.practice.length);
      stage.innerHTML = '<div class="stage"><p class="small muted">Practice score</p><p class="big">' + p + '%</p><p>' + (p >= 80 ? "Great work. Ready for the Check?" : "Good effort. Questions you missed are saved for spaced review. Ready for the Check?") + '</p><div class="actions"><button class="btn primary" type="button" id="n">Next: Check</button><button class="btn" type="button" id="again">Practise once more</button></div></div>';
      $("#n").addEventListener("click", function () { go(u, 3); }); $("#again").addEventListener("click", function () { stepPractise(u, stage); }); $("#n").focus();
    }, true, '<p class="lead-in">' + u.practice.length + ' tasks, some with whole sentences and paragraphs. Get one wrong and you’ll get a hint and a second try.</p>');
  }

  /* --- 3 Check (finishes the lesson) --- */
  function stepCheck(u, stage, r) {
    runItems(stage, u, "post", "check", function (score) {
      var p = pct(score, u.post.length);
      var pre = r.pre == null ? (r.lastPre == null ? 0 : r.lastPre) : r.pre;
      if (r.post == null) { r.post = p; send("post", u, pre, p); }
      r.best = Math.max(r.best == null ? 0 : r.best, p); r.done = true; r.max = Math.max(r.max, 4); save();
      var gain = p - pre;
      stage.innerHTML = '<div class="stage"><h2>Your progress</h2>' + compareHtml(pre, p, "Check") +
        '<p>' + (gain > 0 ? "You improved by <b>" + gain + " points</b>. Well done!" : p === 100 ? "A perfect score. Excellent!" : gain === 0 ? "Same score as before. Look at the rule card again, then practise once more." : "This one is still tricky. Look at the rule card and practise once more: new grammar takes time.") + '</p>' +
        '<p>Last step: use this grammar in a few sentences for a real essay question. It’s optional, but it’s where the grammar becomes yours.</p>' +
        '<div class="actions"><button class="btn primary" type="button" id="n">Next: Write</button><button class="btn" type="button" id="skipw">Finish without writing</button>' + (p < 80 ? '<button class="btn ghost" type="button" id="back">Practise again</button>' : "") + "</div></div>";
      animateBars();
      $("#n").addEventListener("click", function () { go(u, 4); });
      $("#skipw").addEventListener("click", function () { go(u, 5); });
      if ($("#back")) $("#back").addEventListener("click", function () { go(u, 2); });
      $("#n").focus();
    }, false, '<p class="lead-in">' + u.post.length + ' new questions, like the first ones. This time you’ll see an explanation after each one.</p>');
  }
  function compareHtml(pre, post, label) {
    return '<div class="compare"><div class="cmp"><span>Try it</span><span class="track"><i data-w="' + pre + '"></i></span><span>' + pre + '%</span></div>' +
      '<div class="cmp after"><span>' + label + '</span><span class="track"><i data-w="' + post + '"></i></span><span>' + post + '%</span></div></div>';
  }
  function animateBars() { setTimeout(function () { $$(".cmp i").forEach(function (i) { i.style.width = i.dataset.w + "%"; }); }, 60); }

  /* --- 4 Write --- */
  function stepWrite(u, stage, r) {
    var P = u.produce;
    stage.innerHTML = '<div class="stage"><h2>Write: use it in an essay</h2>' +
      (P.prompt ? '<div class="eprompt"><span class="small muted">Essay question</span><p>' + P.prompt + "</p></div>" : "") +
      '<p class="instr">' + P.task + '</p>' +
      '<label class="sr" for="ta">Your writing</label><textarea id="ta" maxlength="1200" placeholder="Write here…">' + esc(r.draft || "") + '</textarea><div class="counter" id="wc"></div>' +
      '<p style="margin:12px 0 4px"><b>Check your own writing first:</b></p><ul class="checklist">' + P.checklist.map(function (c, i) { return '<li><label><input type="checkbox" id="c' + i + '"> <span>' + c + "</span></label></li>"; }).join("") + '</ul>' +
      '<div class="actions">' + (AI_ON ? '<button class="btn primary" type="button" id="ai">Get AI feedback</button>' : "") + '<button class="btn" type="button" id="model">Show an example answer</button></div>' +
      (AI_ON ? '<p class="small muted" style="margin-top:8px">AI feedback. It can be wrong or miss things. Your text is sent to Cloudflare Workers AI to create feedback and is not stored. Don’t include your name or personal details.</p>' : "") +
      '<div id="aiout" class="ai-box" aria-live="polite"></div><div class="model notice" id="mod" hidden><b>Example answer</b><p style="margin:.4em 0 0">' + P.model + "</p></div>" +
      '<details class="peek"><summary>Need the rule? Show my rule card</summary>' + ruleHtml(u) + '</details>' +
      '<div class="actions" style="margin-top:22px;border-top:1px solid var(--border);padding-top:16px"><button class="btn primary" type="button" id="fin">Finish the lesson</button></div></div>';
    var ta = $("#ta");
    function wc() { $("#wc").textContent = words(ta.value) + " words"; r.draft = ta.value; save(); }
    ta.addEventListener("input", wc); wc();
    $("#model").addEventListener("click", function () { $("#mod").hidden = !$("#mod").hidden; this.textContent = $("#mod").hidden ? "Show an example answer" : "Hide the example answer"; });
    $("#fin").addEventListener("click", function () { r.done = true; r.wrote = words(ta.value) >= 4; save(); go(u, 5); });
    if ($("#ai")) $("#ai").addEventListener("click", function () { aiFeedback(u, ta.value, this); });
  }
  function aiFeedback(u, text, btn) {
    var out = $("#aiout");
    if (words(text) < 4) { out.innerHTML = '<div class="fb hint">Write at least one full sentence first.</div>'; return; }
    btn.disabled = true; btn.textContent = "Thinking…";
    out.innerHTML = '<div class="fb info">Reading your writing…</div>';
    var task = strip((u.produce.prompt ? "Essay question: " + u.produce.prompt + " " : "") + u.produce.task);
    fetch(API + "/feedback", { method: "POST", headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ hub: H.id, level: u.level, target: u.produce.target, task: task, text: text }) })
      .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) {
          var e = x.j && x.j.error;
          out.innerHTML = '<div class="fb hint">' + (e === "slow-down" ? "Too many requests. Please wait a minute and try again." : e === "daily-limit" ? "AI feedback has reached today’s limit. Please use the checklist and example answer, and try again tomorrow." : "AI feedback isn’t available right now. Please use the checklist and the example answer.") + "</div>";
          return;
        }
        var j = x.j, cls = j.verdict === "great" ? "ok" : j.verdict === "off_task" ? "no" : "hint";
        var head = { great: "✓ Well done", almost: "Almost there", not_yet: "Not yet: keep going", off_task: "This doesn’t answer the task" }[j.verdict] || "Feedback";
        out.innerHTML = '<div class="fb ' + cls + '"><b>' + head + '</b><p>' + esc(j.summary) + '</p>' +
          (j.points && j.points.length ? '<ul class="ai-points">' + j.points.map(function (p) { return "<li>" + (p.quote ? "<q>" + esc(p.quote) + "</q>" : "") + esc(p.hint) + "</li>"; }).join("") + "</ul>" : "") +
          (j.tip ? '<p><b>Next step:</b> ' + esc(j.tip) + "</p>" : "") + '<p class="small muted">AI feedback can be wrong. If something seems odd, check the rule card.</p></div>';
      })
      .catch(function () { out.innerHTML = '<div class="fb hint">AI feedback isn’t available right now. Please use the checklist and the example answer.</div>'; })
      .then(function () { btn.disabled = false; btn.textContent = "Get AI feedback again"; });
  }

  /* --- 5 Finished --- */
  function stepFinish(u, stage, r) {
    var next = nextInPath(u);
    var due = Object.keys(S.review).filter(findItem).length;
    var html = '<div class="stage"><h2>Lesson finished: <em>well done!</em></h2>' + compareHtml(r.pre || 0, r.best || 0, "Best check") +
      '<details class="peek" open><summary>Your rule card</summary>' + ruleHtml(u, true) + '</details>' +
      '<p style="margin-top:14px">' + (due ? "Questions you found hard are saved. They come back in <b>Review</b> after 1, 3 and 7 days, which helps you remember them for longer." : "Come back in a few days and do the Check again to make sure you still remember it.") + "</p>";
    if (API && S.share === null)
      html += '<div class="panel optin" id="optin"><p><b>Help improve this hub?</b> Share your before-and-after scores anonymously, for example “passive voice: 40% → 80%”. No name, no email, no tracking. <a href="#/about">What is shared</a></p><div class="row"><button class="btn primary sm" data-share="1" type="button">Yes, share anonymously</button><button class="btn sm" data-share="0" type="button">No thanks</button></div></div>';
    html += '<div class="actions">' + (next ? '<a class="btn primary" href="#/u/' + next.id + '">Next lesson: ' + esc(next.title) + '</a>' : "") + '<a class="btn" href="#/">All lessons</a><button class="btn ghost" type="button" id="print">Print my rule card</button></div>' +
      (window.DNNext ? DNNext.html("grammarhub") : "") + "</div>";
    stage.innerHTML = html;
    animateBars();
    $("#print").addEventListener("click", function () { window.print(); });
    $$("[data-share]").forEach(function (b) { b.addEventListener("click", function () {
      S.share = b.dataset.share === "1"; save();
      if (S.share && r.pre != null && r.post != null) send("post", u, r.pre, r.post);
      $("#optin").innerHTML = '<p>' + (S.share ? "Thank you! Only anonymous scores are shared. You can change this on the About page." : "No problem. Nothing is shared. You can change this on the About page.") + "</p>";
    }); });
  }

  /* =====================================================================
     ITEMS
     mode "test": one try, right/wrong only.  "practice": hint + second try, then answer + why.
     "check": one try, then answer + why.
     ===================================================================== */
  function runItems(stage, u, section, mode, onDone, peek, lead) {
    var items = u[section], i = 0, score = 0;
    function next() {
      if (i >= items.length) { save(); onDone(score); return; }
      var it = items[i];
      stage.innerHTML = '<div class="stage">' + (i === 0 && lead ? lead : "") + '<div class="stage-top"><span>' + (section === "discover" ? "Question" : "Task") + " " + (i + 1) + " of " + items.length + '</span><span class="bar" aria-hidden="true"><i style="width:' + pct(i, items.length) + '%"></i></span></div>' +
        (it.ctx ? '<div class="reading ctx">' + it.ctx + "</div>" : "") +
        '<div id="item"></div><div class="fb" id="fb" aria-live="polite"></div><div class="actions" id="nx" hidden><button class="btn primary" type="button">' + (i + 1 < items.length ? "Next" : "Finish") + "</button></div>" +
        (peek ? '<details class="peek"><summary>Need the rule? Show my rule card</summary>' + ruleHtml(u) + "</details>" : "") + "</div>";
      var box = $("#item");
      RENDER[it.t](box, it, mode, function (s) {
        score += s;
        if (s < 1 && mode !== "test") { addReview(u, section, i); save(); }
        if (section === "discover" && it.insight && s > 0) { var fb = $("#fb"); fb.innerHTML += '<p><b>Key point:</b> ' + it.insight + "</p>"; }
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
     REVIEW (spaced: 1, 3, 7 days)
     ===================================================================== */
  function reviewPage(all) {
    var keys = all ? Object.keys(S.review).filter(findItem) : dueItems();
    var total = Object.keys(S.review).filter(findItem).length;
    var html = '<div class="wrap narrow player"><p class="eyebrow">Spaced review</p><h1>Review</h1>';
    if (!keys.length) {
      var next = Object.keys(S.review).filter(findItem).map(function (k) { return S.review[k].due; }).sort()[0];
      html += '<div class="stage"><p>' + (total ? "Nothing is due today. You have <b>" + total + "</b> question" + (total > 1 ? "s" : "") + " scheduled; the next ones are due on <b>" + next + "</b>." : "Nothing to review yet. When you get a question wrong in a lesson, it’s saved here and comes back after 1, 3 and 7 days.") + '</p><div class="actions">' + (total ? '<button class="btn" type="button" id="early">Review all ' + total + " now</button>" : "") + '<a class="btn primary" href="#/">Go to the lessons</a></div></div></div>';
      app.innerHTML = html; if ($("#early")) $("#early").addEventListener("click", function () { reviewPage(true); }); focusTitle(); return;
    }
    keys = shuffle(keys).slice(0, 10);
    html += '<p class="muted">' + keys.length + " question" + (keys.length > 1 ? "s" : "") + " from lessons you’ve studied. Get one right and it comes back later; get it wrong and it comes back tomorrow.</p><div id=\"stage\"></div></div>";
    app.innerHTML = html; focusTitle();
    var stage = $("#stage"), i = 0, right = 0;
    (function next() {
      if (i >= keys.length) {
        save(); setNav("review");
        stage.innerHTML = '<div class="stage"><p class="small muted">Review finished</p><p class="big">' + right + " / " + keys.length + '</p><p>Nice work. Short, regular reviews like this help you remember for longer.</p><div class="actions"><a class="btn primary" href="#/">Back to the lessons</a></div></div>';
        return;
      }
      var k = keys[i], f = findItem(k);
      stage.innerHTML = '<div class="stage"><div class="stage-top"><span>' + esc(f.unit.title) + " · " + (i + 1) + " of " + keys.length + '</span><span class="bar" aria-hidden="true"><i style="width:' + pct(i, keys.length) + '%"></i></span></div>' + (f.item.ctx ? '<div class="reading ctx">' + f.item.ctx + "</div>" : "") + '<div id="item"></div><div class="fb" id="fb" aria-live="polite"></div><div class="actions" id="nx" hidden><button class="btn primary" type="button">Next</button></div></div>';
      RENDER[f.item.t]($("#item"), f.item, "check", function (s) {
        var r = S.review[k];
        if (s >= 1) { right++; r.box++; if (r.box >= REVIEW_GAPS.length) delete S.review[k]; else r.due = today(REVIEW_GAPS[r.box]); }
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
    var list = D.units.filter(visible);
    var done = list.filter(function (u) { var r = S.units[u.id]; return r && r.done; });
    var withScores = done.filter(function (u) { return S.units[u.id].pre != null && S.units[u.id].best != null; });
    var avg = function (f) { return withScores.length ? Math.round(withScores.reduce(function (a, u) { return a + f(S.units[u.id]); }, 0) / withScores.length) : 0; };
    var html = '<div class="wrap narrow player"><p class="eyebrow">Saved on this device</p><h1>My progress</h1>' +
      '<div class="statgrid"><div><b>' + done.length + " / " + list.length + '</b><span>lessons finished</span></div><div><b>' + (withScores.length ? avg(function (r) { return r.pre; }) + "%" : "–") + '</b><span>average Try it</span></div><div><b>' + (withScores.length ? avg(function (r) { return r.best; }) + "%" : "–") + '</b><span>average best Check</span></div><div><b>' + Object.keys(S.review).filter(findItem).length + '</b><span>questions in review</span></div></div>' +
      Object.keys(D.paths).map(function (l) { var p = pathProgress(l); return '<div class="pbar" data-level="' + l + '"><span>' + l + " path</span><span class=\"track\"><i style=\"width:" + pct(p.done, p.total) + '%"></i></span><span>' + p.done + " / " + p.total + "</span></div>"; }).join("") +
      '<div class="panel tbl-wrap"><table class="prog"><thead><tr><th>Lesson</th><th>Level</th><th>Try it</th><th>Best Check</th><th></th></tr></thead><tbody>' +
      list.map(function (u) { var r = S.units[u.id] || {}; return "<tr><td>" + esc(u.title) + '</td><td><span class="lvl-tag" data-level="' + u.level + '">' + u.level + "</span></td><td>" + (r.pre != null ? r.pre + "%" : "–") + "</td><td>" + (r.best != null ? "<b>" + r.best + "%</b>" : "–") + '</td><td><a href="#/u/' + u.id + '">' + (r.done ? "Again" : r.max ? "Continue" : "Start") + "</a></td></tr>"; }).join("") +
      '</tbody></table></div><div class="actions"><button class="btn" type="button" id="copy">Copy summary</button><button class="btn" type="button" id="pr">Print</button><button class="btn ghost" type="button" id="clear">Clear my data</button></div><p class="small muted" id="msg" aria-live="polite"></p></div>';
    app.innerHTML = html; focusTitle();
    $("#copy").addEventListener("click", function () {
      var t = H.name + " – my progress (" + today() + ")\n" + list.filter(function (u) { return S.units[u.id] && S.units[u.id].pre != null; }).map(function (u) { var r = S.units[u.id]; return "- " + u.title + " (" + u.level + "): " + r.pre + "% → " + (r.best != null ? r.best + "%" : "not finished"); }).join("\n");
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { $("#msg").textContent = "Copied."; }, function () { $("#msg").textContent = "Couldn’t copy. Please select the table and copy it yourself."; });
    });
    $("#pr").addEventListener("click", function () { window.print(); });
    $("#clear").addEventListener("click", function () { if (confirm("Delete all your progress in the " + H.name + " on this device? This can’t be undone.")) { var share = S.share; S = blank(); S.share = share; save(); try { localStorage.removeItem(OLD_KEY); } catch (e) {} progressPage(); setNav("progress"); } });
  }

  /* =====================================================================
     ABOUT + TEACHER CHECK PAGE
     ===================================================================== */
  function aboutPage() {
    var html = '<div class="wrap narrow player"><p class="eyebrow">About</p><h1>About the ' + esc(H.name) + '</h1>' +
      '<h2>Grammar for essays</h2><p>The lessons focus on the grammar that matters most in academic essays and IELTS Writing Task 2: the mistakes teachers and examiners see most often (sentence boundaries, agreement, nouns and articles, word forms), the structures that give your writing range (relative, participle and conditional clauses), the grammar of linking ideas, and the features of an academic voice (passive, hedging, nominalisation, reporting sources).</p>' +
      '<h2>How a lesson works</h2><p><b>Try it:</b> a few questions first, so you see what you already know. <b>Learn:</b> notice the grammar in a short essay, answer guiding questions to work out the rule yourself, and see where it fits in an essay. <b>Practise:</b> tasks with hints, including editing a paragraph and rewriting sentences. <b>Check:</b> new questions with explanations, and your before-and-after scores. <b>Write:</b> a few sentences for a real essay question, with a checklist, an example answer and optional AI feedback.</p>' +
      '<p>Questions you get wrong come back in <b>Review</b> after 1, 3 and 7 days (spaced repetition), which helps you remember them for longer.</p>' +
      '<h2>Why these lessons?</h2><p>The lesson list draws on studies of the errors in university students’ essays (nouns, articles, verbs, word forms and prepositions are the most frequent), on what the IELTS Writing band descriptors reward under grammatical range and accuracy (a mix of simple and complex sentences, used flexibly and accurately), and on corpus research showing that academic writing gets much of its complexity from noun phrases. Levels follow the CEFR as a guide. <a href="#/check">Sources and answers for teachers</a>.</p>' +
      '<h2>Your privacy</h2><ul><li>No sign-in. Your progress is saved only in this browser, on this device (localStorage, key <code>' + KEY + '</code>).</li><li>You can delete it any time on <a href="#/progress">My progress</a> (“Clear my data”).</li>' +
      (API ? '<li><b>Anonymous score sharing</b> is ' + (S.share ? "on" : "off") + '. If it’s on, the only things sent are: the hub, the lesson, its level, your Try it and Check scores, and the month (added by the server). No name, email, device ID or IP address is stored, and nothing you write is ever shared.</li>' +
        (AI_ON ? '<li><b>AI feedback</b> only runs when you press “Get AI feedback”. Your text is sent to Cloudflare Workers AI to create the feedback, then forgotten: it is not stored or logged.</li>' : "") : '<li>Nothing is sent anywhere: score sharing and AI feedback are switched off.</li>') + "</ul>" +
      (API ? '<label class="toggle"><input type="checkbox" id="share"' + (S.share ? " checked" : "") + '> Share my scores anonymously to help improve the hub</label>' : "") +
      '<h2 style="margin-top:1.2em">Content</h2><p>All texts and questions were written for this hub. Lessons marked “Draft content” have not been checked by Dave yet. Found a mistake? Email <a href="mailto:dave.naserbakht@gmail.com">dave.naserbakht@gmail.com</a>.</p>' +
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
    if (it.t === "edit") return it.s.replace(/\{([^|}]*)\|?[^}]*\}/g, "<u>$1</u>");
    if (it.t === "transform") return esc(strip(it.src)) + (it.start ? " (start: " + esc(it.start) + ")" : "");
    return (it.q || it.s || it.instr || it.a || "").replace(/[{}]/g, "");
  }
  function checkPage() {
    var html = '<div class="wrap narrow player"><p class="eyebrow">For teachers</p><h1>All questions and answers</h1><p class="muted">Use this page to check the content. Students don’t see it in the menu.</p>';
    if (D.sources) html += '<section class="panel" style="margin:16px 0"><h2>Research behind the lesson list</h2><ul class="small">' + D.sources.map(function (s) { return "<li>" + s + "</li>"; }).join("") + "</ul></section>";
    D.units.forEach(function (u) {
      html += '<section class="panel" style="margin:16px 0"><h2>' + esc(u.title) + ' <span class="lvl-tag" data-level="' + u.level + '">' + u.level + '</span>' + (u.archived ? ' <span class="draft">Archived (not listed)</span>' : "") + '</h2>';
      ["pre", "discover", "practice", "post"].forEach(function (sec) {
        html += "<h3>" + { pre: "Try it", discover: "Learn: work it out", practice: "Practise", post: "Check" }[sec] + '</h3><ol class="small">' + u[sec].map(function (it) { return "<li>[" + it.t + "] " + itemQ(it) + " <b>→ " + itemAnswer(it) + "</b>" + (it.why ? '<br><span class="muted">' + it.why + "</span>" : "") + "</li>"; }).join("") + "</ol>";
      });
      html += '<h3>Learn: notice</h3><p class="small">' + u.notice.text.replace(/\[\[(.+?)\]\]/g, "<mark>$1</mark>") + "</p>" + ruleHtml(u, true) + '<h3>Write</h3><p class="small">' + (u.produce.prompt ? "<b>" + u.produce.prompt + "</b><br>" : "") + u.produce.task + "<br><i>" + u.produce.model + "</i></p></section>";
    });
    app.innerHTML = html + "</div>"; focusTitle();
  }
})();

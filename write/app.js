/* Dave's writing app for the davenab.com blog. Drafts stay on this device. Publishing saves one Markdown file
   to the website's GitHub repository; .github/workflows/publish-post.yml then builds the page.
   The GitHub key is only ever sent to api.github.com, and is stored encrypted with Dave's passcode. */
(function () {
  "use strict";
  var REPO = "davenab/davenab.github.io", API = "https://api.github.com/repos/" + REPO, DIR = "_tools/blog/posts/";
  var GH = "https://github.com/" + REPO, SITE = "https://davenab.com/blog/";
  var KEY_URL = "https://github.com/settings/personal-access-tokens/new?name=davenab.com%20writing%20app&description=Publishes%20blog%20posts%20from%20davenab.com%2Fwrite&target_name=davenab&expires_in=365&contents=write";
  var $ = function (id) { return document.getElementById(id); }, esc = MD.esc, attr = MD.attr;
  var token = null, saveT, prevT, watching = 0;

  /* ---------- storage ---------- */
  var canSave = true;
  function read(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function store(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  var S = read("dn-write-v1", { cur: null, drafts: {} });
  function sydney() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  function blank() { return { id: "d" + Date.now().toString(36), title: "", desc: "", cat: "", pillar: "", tags: "", body: "", slug: "", own: true, aihelp: false, ai: false, updated: Date.now() }; }
  var d = S.drafts[S.cur] || blank();
  function hasText(x) { return !!(x.title.trim() || x.body.trim() || x.desc.trim()); }
  function save() {
    d.updated = Date.now();
    // Another tab may have saved other drafts: keep them.
    S.drafts = read("dn-write-v1", S).drafts;
    if (hasText(d)) S.drafts[d.id] = d; else delete S.drafts[d.id];
    S.cur = d.id;
    canSave = store("dn-write-v1", S);
    $("saved").textContent = !canSave ? "Not saved: this browser blocks storage" : hasText(d) ? "Saved" : "";
  }
  function dropDraft(id) { S.drafts = read("dn-write-v1", S).drafts; delete S.drafts[id]; if (S.cur === id) S.cur = null; store("dn-write-v1", S); }

  /* ---------- editor ---------- */
  function grow(t) { var y = scrollY; t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; if (scrollY !== y) scrollTo(0, y); }
  function autoSlug(t) {
    var s = MD.one(t) ? MD.slugify(MD.one(t).normalize("NFD").replace(/[\u0300-\u036f’']/g, "")) : "";
    if (s === "section") return "";
    while (s.length > 60 && s.includes("-")) s = s.slice(0, s.lastIndexOf("-"));
    return s.slice(0, 60);
  }
  function fill() {
    ["title", "body", "desc", "tags", "slug"].forEach(function (k) { $(k).value = d[k] || ""; });
    document.querySelectorAll('input[name=cat],input[name=pillar]').forEach(function (r) { r.checked = d[r.name] === r.value; });
    $("aihelp").checked = d.aihelp;
    $("aihelp-row").hidden = !d.own;
    $("slug").readOnly = !!d.path;
    $("editing").hidden = !d.path;
    if (d.path) $("editing").textContent = "You’re editing a post that is already on the blog. Readers see the old version until you publish.";
    $("publish").textContent = d.path ? "Publish changes" : "Publish";
    grow($("title")); grow($("body")); preview(); count();
  }
  function changed() {
    d.title = $("title").value.replace(/\n/g, " "); d.body = $("body").value; d.desc = $("desc").value; d.tags = $("tags").value; d.aihelp = $("aihelp").checked;
    ["cat", "pillar"].forEach(function (n) { var r = document.querySelector("input[name=" + n + "]:checked"); d[n] = r ? r.value : ""; });
    if (!d.path && !d.slugSet) $("slug").value = d.slug = autoSlug(d.title);
    $("saved").textContent = "";
    clearTimeout(saveT); saveT = setTimeout(save, 500);
    clearTimeout(prevT); prevT = setTimeout(function () { preview(); count(); }, 150);
  }
  function fmtDate(iso) { return new Date(iso + "T12:00:00Z").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); }
  function tidy(b) { return MD.parseFile(MD.buildFile({ title: "x", desc: "x", date: "x", cat: "", pillar: "", body: b })).body; }
  function preview() {
    if (!hasText(d)) { $("preview").innerHTML = '<p class="w-empty">Your post appears here as readers will see it.</p>'; return; }
    var body = tidy(d.body), n = MD.countWords(body), t = d.cat === "For Teachers";
    $("preview").innerHTML = '<div class="post-meta">' + (d.cat ? '<span class="tag ' + (t ? "slides" : "listen") + '">' + d.cat + "</span>" : "") +
      (d.pillar ? "<span>" + MD.PILLARS[d.pillar] + "</span>" : "") + "<span>" + fmtDate(d.date || sydney()) + "</span><span>" + Math.max(1, Math.round(n / 200)) + " min read</span></div>" +
      "<h1>" + esc(MD.one(d.title) || "Untitled") + "</h1>" + (MD.one(d.desc) ? '<p class="lead">' + esc(MD.one(d.desc)) + "</p>" : "") +
      '<article class="post-body">' + MD.render(body) + "</article>";
  }
  function count() {
    var n = MD.countWords(d.body), p = MD.check(d).length;
    $("count").innerHTML = n + (n === 1 ? " word" : " words") + (!hasText(d) ? "" : p ? " · <b>" + p + (p === 1 ? " thing" : " things") + " to finish</b>" : " · Ready to publish");
    var k = Array.from(MD.one(d.desc)).length, r = (d.own ? MD.OWN : MD.AGENT).desc;
    $("desc-n").textContent = k ? k + " of " + r[0] + " to " + r[1] + " characters." : "Aim for " + r[0] + " to " + r[1] + " characters.";
  }
  $("preview").addEventListener("click", function (e) {
    var c = e.target.closest(".pcopy"), a = e.target.closest("a");
    if (c && navigator.clipboard) navigator.clipboard.writeText(c.closest(".pcode").querySelector("code").textContent).then(function () { c.textContent = "Copied"; });
    if (!a) return;
    e.preventDefault(); window.open(a.href, "_blank", "noopener");
  });

  function insert(text, from, to, selFrom, selTo) {
    var b = $("body"); b.focus(); b.setSelectionRange(from, to);
    var ok = false; try { ok = document.execCommand("insertText", false, text); } catch (e) {} // keeps Undo working
    if (!ok) b.setRangeText(text, from, to, "end");
    if (selFrom != null) b.setSelectionRange(selFrom, selTo);
    grow(b); changed();
  }
  function wrap(mark, sample) {
    var b = $("body"), s = b.selectionStart, e = b.selectionEnd, v = b.value;
    while (s < e && /\s/.test(v[s])) s++;
    while (e > s && /\s/.test(v[e - 1])) e--;
    var t = v.slice(s, e), m = mark.length;
    if (t && v.slice(s - m, s) === mark && v.slice(e, e + m) === mark && !(m === 1 && v[s - 2] === "*")) return insert(t, s - m, e + m, s - m, e - m);
    t = t || sample;
    insert(mark + t + mark, s, e, s + m, s + m + t.length);
  }
  function lines(fn) {
    var b = $("body"), v = b.value, s = v.lastIndexOf("\n", b.selectionStart - 1) + 1, e = v.indexOf("\n", b.selectionEnd);
    if (e < 0) e = v.length;
    var out = fn(v.slice(s, e).split("\n")).join("\n");
    var pre = s > 1 && v[s - 2] !== "\n" && !/^(- |\d+\. |> )/.test(v.slice(v.lastIndexOf("\n", s - 2) + 1, s)) ? "\n" : "";
    insert(pre + out, s, e, s + pre.length + out.length, s + pre.length + out.length);
  }
  var bare = function (l) { return l.replace(/^(#{1,6}\s+|[-*]\s+|\d+[.)]\s+|>\s?)/, ""); };
  function toggle(re, make) {
    return function (ls) { var full = ls.filter(function (l) { return l.trim(); }), on = full.length && full.every(function (l) { return re.test(l); }), i = 0; return ls.map(function (l) { return ls.length > 1 && !l.trim() ? l : on ? bare(l) : make(bare(l), ++i); }); };
  }
  var MDS = {
    h2: function () { lines(toggle(/^## /, function (l) { return "## " + l; })); },
    bold: function () { wrap("**", "bold text"); },
    italic: function () { wrap("*", "italic text"); },
    ul: function () { lines(toggle(/^- /, function (l) { return "- " + l; })); },
    ol: function () { lines(toggle(/^\d+\. /, function (l, i) { return i + ". " + l; })); },
    quote: function () { lines(toggle(/^> /, function (l) { return "> " + l; })); },
    prompt: function () {
      var b = $("body"), s = b.selectionStart, e = b.selectionEnd, t = b.value.slice(s, e).trim() || "Write the prompt for readers to copy here.";
      var pre = (s && b.value[s - 1] !== "\n" ? "\n\n" : s > 1 && b.value[s - 2] !== "\n" ? "\n" : "") + "```prompt\n";
      insert(pre + t + "\n```\n\n", s, e, s + pre.length, s + pre.length + t.length);
    },
    link: function () {
      var b = $("body"), s = b.selectionStart, e = b.selectionEnd, t = b.value.slice(s, e).replace(/\s+/g, " ").trim();
      dialog("Add a link", '<form class="w-form" id="lf"><div class="w-field"><label for="lt">Text to show</label><input id="lt" required value="' + attr(t) + '"></div>' +
        '<div class="w-field"><label for="lu">Link to</label><p class="w-hint">Paste an address, or type a page on your site, such as /ai-prompts/</p><input id="lu" required autocapitalize="none" spellcheck="false" placeholder="https://"></div>' +
        '<div class="w-row"><button class="btn primary sm">Add link</button><button type="button" class="btn sm" data-close>Cancel</button></div></form>');
      $(t ? "lu" : "lt").focus();
      $("lf").onsubmit = function (ev) {
        ev.preventDefault();
        var txt = MD.one($("lt").value).replace(/[\[\]]/g, ""), u = url($("lu").value);
        closeDlg(); insert("[" + txt + "](" + u + ")", s, e);
      };
    }
  };
  function url(u) {
    u = u.trim().replace(/^https?:\/\/(www\.)?davenab\.com(?=\/|$)/i, "") || "/";
    if (/^[^\s@\/:]+@[^\s@\/]+\.\w+$/.test(u)) u = "mailto:" + u;
    else if (/^http:\/\//i.test(u)) u = "https" + u.slice(4);
    else if (!/^(https:\/\/|mailto:|\/)/i.test(u)) u = "https://" + u;
    if (/^\/[^?#.]*[^\/?#.]$/.test(u)) u += "/";
    return u.replace(/\s/g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
  }
  document.querySelector(".w-tools").addEventListener("mousedown", function (e) { if (e.target.closest("button")) e.preventDefault(); }); // keep the text selected
  document.querySelector(".w-tools").addEventListener("click", function (e) { var b = e.target.closest("[data-md]"); if (b) MDS[b.dataset.md](); });
  $("body").addEventListener("keydown", function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
      var k = { b: "bold", i: "italic", k: "link" }[e.key.toLowerCase()];
      if (k) { e.preventDefault(); MDS[k](); }
    } else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { // continue a list
      var b = $("body"), s = b.selectionStart, v = b.value, st = v.lastIndexOf("\n", s - 1) + 1, m = /^(\s*)(- |> |(\d+)\. )(.*)$/.exec(v.slice(st, s));
      if (!m || s !== b.selectionEnd) return;
      e.preventDefault();
      if (!m[4].trim()) insert("\n", st, s); else insert("\n" + m[1] + (m[3] ? +m[3] + 1 + ". " : m[2]), s, s);
    }
  });

  /* Paste from Word, Google Docs or a web page: keep headings, lists, bold, italics, links and tables. */
  function fromHtml(html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("style,script,meta,title,xml").forEach(function (n) { n.remove(); });
    function mark(t, m) { var x = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); return x[2] ? x[1] + m + x[2] + m + x[3] : t; }
    function inl(n, b, i) {
      if (n.nodeType === 3) return n.data.replace(/[\s\u00a0]+/g, " ");
      if (n.nodeType !== 1) return "";
      if (/mso-list:\s*ignore/i.test(n.getAttribute("style") || "")) return "";
      // The page's security policy hides n.style, so read the attribute itself.
      var css = n.getAttribute("style") || "", prop = function (p) { return (new RegExp("(?:^|;)\\s*" + p + "\\s*:\\s*([a-z0-9]+)", "i").exec(css) || ["", ""])[1]; };
      var tag = n.tagName, st = { fontWeight: prop("font-weight"), fontStyle: prop("font-style") };
      if (tag === "BR") return "\n";
      if (tag === "IMG") return "";
      var bold = !b && (/^(STRONG|B)$/.test(tag) ? !/^(normal|[1-4]00)$/.test(st.fontWeight) : /^(bold|[6-9]00)$/.test(st.fontWeight));
      var ital = !i && (/^(EM|I)$/.test(tag) || st.fontStyle === "italic");
      var t = Array.from(n.childNodes).map(function (c) { return inl(c, b || bold, i || ital); }).join("");
      if (tag === "A") {
        var h = n.getAttribute("href") || "", g = /^https:\/\/www\.google\.com\/url\?.*?q=([^&]+)/.exec(h);
        if (g) h = decodeURIComponent(g[1]);
        if (/^(https?:|mailto:)/i.test(h) && t.trim()) t = mark(t, "\u0001").replace(/\u0001([\s\S]*?)\u0001/, function (_, x) { return "[" + x.replace(/[\[\]]/g, "") + "](" + url(h) + ")"; });
      }
      if (ital) t = mark(t, "*");
      if (bold) t = mark(t, "**");
      return t;
    }
    var BLOCK = /^(P|DIV|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE|SECTION|ARTICLE|HR|LI|MAIN|HEADER|FOOTER)$/;
    function clean(t) { return t.replace(/\*\*(\s*)\*\*/g, "$1").replace(/ *\n */g, "\n").trim(); }
    function li(list, ind) {
      var n = +(list.getAttribute("start") || 1), out = [];
      Array.from(list.children).forEach(function (c) {
        if (/^(UL|OL)$/.test(c.tagName)) { out.push(li(c, ind + "  ")); return; }
        if (c.tagName !== "LI") return;
        var txt = "", sub = [];
        Array.from(c.childNodes).forEach(function (k) { if (k.nodeType === 1 && /^(UL|OL)$/.test(k.tagName)) sub.push(li(k, ind + "  ")); else txt += inl(k) + (k.nodeType === 1 && BLOCK.test(k.tagName) ? " " : ""); });
        out.push(ind + (list.tagName === "OL" ? n++ + ". " : "- ") + clean(txt).replace(/\n/g, " "));
        out = out.concat(sub);
      });
      return out.join("\n");
    }
    function blocks(n) {
      var out = [], run = "";
      var flush = function () { var t = clean(run); if (t) out.push(t); run = ""; };
      Array.from(n.childNodes).forEach(function (c) {
        var T = c.nodeType === 1 ? c.tagName : "";
        if (!BLOCK.test(T) && !(T && c.querySelector("p,div,h1,h2,h3,h4,ul,ol,table"))) { run += inl(c); return; }
        flush();
        var h = /^H([1-6])$/.exec(T), t;
        if (h) { t = clean(inl(c)).replace(/\*\*/g, "").replace(/\n/g, " "); if (t) out.push("#".repeat(Math.min(4, Math.max(2, +h[1]))) + " " + t); }
        else if (T === "UL" || T === "OL") out.push(li(c, ""));
        else if (T === "HR") out.push("---");
        else if (T === "PRE") out.push("```\n" + c.textContent.trim() + "\n```");
        else if (T === "BLOCKQUOTE") out.push(blocks(c).join("\n\n").split("\n").map(function (l) { return ("> " + l).trim(); }).join("\n"));
        else if (T === "TABLE") {
          var rows = Array.from(c.rows).map(function (r) { return "| " + Array.from(r.cells).map(function (x) { return clean(inl(x)).replace(/\n/g, " ").replace(/\|/g, "/"); }).join(" | ") + " |"; });
          if (rows.length) { rows.splice(1, 0, "|" + " --- |".repeat(c.rows[0].cells.length)); out.push(rows.join("\n")); }
        } else if (/mso-list/i.test(c.getAttribute("style") || "")) { // Word writes list items as paragraphs
          var ig = Array.from(c.querySelectorAll("span")).find(function (s) { return /mso-list:\s*ignore/i.test(s.getAttribute("style") || ""); });
          var item = (ig && /^\s*\d/.test(ig.textContent) ? ig.textContent.replace(/\D/g, "") + ". " : "- ") + clean(inl(c));
          var prev = out[out.length - 1];
          if (prev && /^(- |\d+\. )/.test(prev)) out[out.length - 1] = prev + "\n" + item; else out.push(item);
        } else out = out.concat(blocks(c));
      });
      flush();
      return out;
    }
    return blocks(doc.body).join("\n\n");
  }
  $("body").addEventListener("paste", function (e) {
    var html = e.clipboardData && e.clipboardData.getData("text/html");
    if (!html || !/<(p|h[1-6]|li|table|a|b|strong|em|i|blockquote)[\s>]/i.test(html)) return;
    var md = ""; try { md = fromHtml(html); } catch (x) {}
    if (!md) return;
    e.preventDefault();
    insert(md, this.selectionStart, this.selectionEnd);
  });
  window.DNWrite = { fromHtml: fromHtml }; // for tests

  ["title", "body", "desc", "tags"].forEach(function (k) { $(k).addEventListener("input", function () { if (k === "title" || k === "body") grow(this); changed(); }); });
  $("title").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("body").focus(); } });
  $("slug").addEventListener("input", function () { d.slug = this.value; d.slugSet = !!this.value; changed(); });
  $("slug").addEventListener("blur", function () { if (d.path) return; this.value = d.slug = this.value.trim() ? autoSlug(this.value) : autoSlug(d.title); changed(); });
  document.querySelectorAll("fieldset input,#aihelp").forEach(function (r) { r.addEventListener("change", changed); });
  addEventListener("resize", function () { grow($("title")); grow($("body")); });
  addEventListener("pagehide", function () { if (hasText(d)) save(); });

  /* ---------- views and dialog ---------- */
  function view(v) {
    if (v !== "write") { clearTimeout(saveT); if (hasText(d) || S.drafts[d.id]) save(); $("saved").textContent = ""; }
    ["write", "posts", "setup"].forEach(function (x) { $("v-" + x).hidden = x !== v; });
    document.querySelectorAll("[data-view]").forEach(function (b) { b.dataset.view === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
    scrollTo(0, 0);
    if (v === "write") fill(); if (v === "posts") posts(); if (v === "setup") setup();
  }
  function tab(t) {
    $("cols").dataset.tab = t;
    document.querySelectorAll("[data-tab][aria-pressed]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tab === t)); });
    if (t === "edit") { grow($("title")); grow($("body")); }
  }
  document.querySelectorAll("[data-view]").forEach(function (b) { b.onclick = function () { view(b.dataset.view); }; });
  document.querySelectorAll(".w-tabs button").forEach(function (b) { b.onclick = function () { tab(b.dataset.tab); }; });
  function dialog(title, html) {
    $("dlg-in").innerHTML = '<h2 id="dlg-t">' + title + "</h2>" + html;
    if (!$("dlg").open) $("dlg").showModal();
  }
  function closeDlg() { if ($("dlg").open) $("dlg").close(); }
  $("dlg").addEventListener("close", function () { watching++; });
  $("dlg").addEventListener("click", function (e) { if (e.target.closest("[data-close]")) closeDlg(); });

  /* ---------- GitHub ---------- */
  function b64(bytes) { var s = ""; for (var i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s.replace(/\s/g, "")), function (c) { return c.charCodeAt(0); }); }
  function gh(method, path, body, key) {
    var h = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
    if (key !== false && (key || token)) h.Authorization = "Bearer " + (key || token);
    return fetch(API + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: "no-store" }).then(function (r) {
      if (r.ok) return r.status === 204 ? null : r.json();
      var e = new Error("GitHub answered " + r.status); e.status = r.status; throw e;
    }, function () { var e = new Error("offline"); e.status = 0; throw e; });
  }
  function why(e) {
    if (e.status === 0) return "Couldn’t reach GitHub. Check your internet connection and try again. Your draft is safe.";
    if (e.status === 401) return "GitHub no longer accepts your publishing key. It has probably expired. Make a new one in Setup. Your draft is safe.";
    if (e.status === 403 || e.status === 404) return "Your key isn’t allowed to change the website, or GitHub is busy. Check that the key covers davenab.github.io with Contents set to “Read and write”. Your draft is safe.";
    if (e.status === 409 || e.status === 422) return "This post changed on the website after you opened it, or the address was just used. Go to Posts, open it again and copy your changes across. Your draft is safe.";
    return "Something went wrong (" + (e.message || "unknown") + "). Your draft is safe. Try again in a minute.";
  }
  function derive(pass, salt) {
    return crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]).then(function (k) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: 600000 }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function lock(tok, pass) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return derive(pass, salt).then(function (k) { return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, new TextEncoder().encode(tok)); })
      .then(function (c) { return store("dn-write-key", { s: b64(salt), i: b64(iv), c: b64(new Uint8Array(c)), made: sydney() }); });
  }
  function unlock(pass) {
    var x = read("dn-write-key", null);
    return derive(pass, unb64(x.s)).then(function (k) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(x.i) }, k, unb64(x.c)); })
      .then(function (b) { token = new TextDecoder().decode(b); });
  }
  var PASS = '<div class="w-field"><label for="pass">Passcode</label><input id="pass" type="password" autocomplete="current-password" required></div>';
  function needPass() { return !token && !!read("dn-write-key", null); }
  function unlockThen(msg) { // resolves true when the key is ready
    if (!needPass()) return Promise.resolve(!!token);
    return unlock($("pass").value).then(function () { return true; }, function () { msg.className = "w-msg bad"; msg.textContent = "That passcode didn’t work. Try again."; $("pass").select(); return false; });
  }

  /* ---------- publish ---------- */
  var LABELS = { title: "title", body: "body", cat: "cat", pillar: "pillar", desc: "desc", slug: "slug" };
  function showProblems(list) {
    dialog("Before you publish", "<ul>" + list.map(function (p, i) { return '<li><button type="button" data-p="' + i + '">' + esc(p.m) + "</button></li>"; }).join("") + '</ul><div class="w-row"><button type="button" class="btn sm" data-close>Keep writing</button></div>');
    document.querySelectorAll("[data-p]").forEach(function (b) {
      b.onclick = function () { var el = $(LABELS[list[+b.dataset.p].f]); closeDlg(); tab("edit"); (el.tagName === "FIELDSET" ? el.querySelector("input") : el).focus(); el.scrollIntoView({ block: "center" }); };
    });
  }
  function list() { return fetch("/blog/posts.json?" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : []; }, function () { return []; }); }
  function remoteProblems() { // the same address or title twice, and links to pages that don't exist, would stop the build
    var inside = Array.from(new Set(MD.links(tidy(d.body)).filter(function (u) { return u[0] === "/"; }).map(function (u) { return u.split(/[?#]/)[0]; })));
    return Promise.all([list()].concat(inside.map(function (u) { return fetch(u, { method: "HEAD", cache: "no-store" }).then(function (r) { return r.status === 404 ? u : null; }, function () { return null; }); }))).then(function (r) {
      var out = [];
      r[0].forEach(function (p) {
        if (d.path && d.path === DIR + p.file) return;
        if (p.slug === d.slug) out.push({ f: "slug", m: "Another post already uses this web address. Change it a little." });
        if (p.title.toLowerCase() === MD.one(d.title).toLowerCase()) out.push({ f: "title", m: "Another post already has this title." });
      });
      r.slice(1).forEach(function (u) { if (u) out.push({ f: "body", m: "There is no page at " + u + " on your site. Fix or remove that link." }); });
      return out;
    });
  }
  function start() {
    clearTimeout(saveT); save(); count();
    var p = MD.check(d);
    if (p.length) return showProblems(p);
    $("publish").disabled = true;
    remoteProblems().then(function (q) { $("publish").disabled = false; q.length ? showProblems(q) : confirmPublish(); });
  }
  function confirmPublish() {
    var has = token || read("dn-write-key", null);
    var sum = "<p><strong>" + esc(MD.one(d.title)) + '</strong></p><p class="w-empty">' + (d.path ? "The new version replaces the one at" : "This goes live for everyone at") + " davenab.com/blog/" + esc(d.slug) + "/</p>";
    if (has) {
      dialog(d.path ? "Publish your changes?" : "Publish this post?", sum + '<form id="pf">' + (needPass() ? PASS : "") + '<p class="w-msg" id="pm" role="alert"></p><div class="w-row"><button class="btn primary sm" id="go">' + (d.path ? "Publish changes" : "Publish now") + '</button><button type="button" class="btn sm" data-close>Not yet</button></div></form>');
      if (needPass()) $("pass").focus();
      $("pf").onsubmit = function (e) {
        e.preventDefault(); var go = $("go"), msg = $("pm"); go.disabled = true; msg.className = "w-msg"; msg.textContent = "Publishing…";
        unlockThen(msg).then(function (ok) { if (!ok) { go.disabled = false; return; } return send(); }).catch(function (x) { go.disabled = false; msg.className = "w-msg bad"; msg.textContent = why(x); });
      };
    } else {
      dialog("How do you want to publish?", sum + "<p>Set up one-tap publishing once (about 3 minutes), or publish this one through the GitHub website.</p>" +
        '<div class="w-row"><button type="button" class="btn primary sm" id="gs">Set up one-tap publishing</button><button type="button" class="btn sm" id="gw">Use the GitHub website</button><button type="button" class="btn sm" data-close>Not yet</button></div>');
      $("gs").onclick = function () { closeDlg(); view("setup"); };
      $("gw").onclick = viaWebsite;
    }
  }
  function target() { if (!d.path) d.date = sydney(); return d.path || DIR + d.date + "-" + d.slug + ".md"; }
  function message() { return "post(dave): " + (d.path ? "update " : "publish ") + d.slug; }
  function viaWebsite() {
    var path = target(), file = MD.buildFile(d), name = path.slice(DIR.length);
    var u = d.path ? GH + "/edit/main/" + path : GH + "/new/main/" + DIR.slice(0, -1) + "?filename=" + encodeURIComponent(name) + "&message=" + encodeURIComponent(message());
    var short = !d.path && u.length + encodeURIComponent(file).length < 7000;
    if (short) u += "&value=" + encodeURIComponent(file);
    var steps = short ? "<li>GitHub opens with your post filled in.</li>" : "<li>Your post is copied. GitHub opens with a text box: " + (d.path ? "select everything in it and paste over it." : "paste your post into it.") + "</li>";
    dialog("Publish through GitHub", '<ul>' + steps + "<li>Press the green “Commit changes” button, then “Commit changes” again.</li><li>The post is live a few minutes later.</li></ul><p class=\"w-msg\" id=\"pm\"></p>" +
      '<div class="w-row"><a class="btn primary sm" id="og" target="_blank" rel="noopener" href="' + attr(u) + '">Open GitHub</a><button type="button" class="btn sm" id="done" hidden>I’ve committed it</button><button type="button" class="btn sm" data-close>Cancel</button></div>');
    $("og").onclick = function () {
      $("done").hidden = false;
      if (!short) navigator.clipboard.writeText(file).then(function () { $("pm").textContent = "Copied."; }, function () { download(name, file); $("pm").textContent = "Your browser blocked copying, so the post was downloaded. Open that file and copy its text."; });
    };
    $("done").onclick = function () { gitSha(file).then(function (sha) { watch({ slug: d.slug, sha: sha, id: d.id, title: MD.one(d.title) }); }); };
  }
  function gitSha(text) { // the same id GitHub gives the file
    var b = new TextEncoder().encode(text), h = new TextEncoder().encode("blob " + b.length + "\0"), a = new Uint8Array(h.length + b.length);
    a.set(h); a.set(b, h.length);
    return crypto.subtle.digest("SHA-1", a).then(function (x) { return Array.from(new Uint8Array(x)).map(function (n) { return n.toString(16).padStart(2, "0"); }).join(""); });
  }
  function download(name, text) { var a = document.createElement("a"); a.href = "data:text/markdown;charset=utf-8," + encodeURIComponent(text); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  function send() {
    var path = target(), body = { message: message(), content: b64(new TextEncoder().encode(MD.buildFile(d))), branch: "main" };
    var was = { path: d.path || null, sha: d.sha || null };
    if (d.path) body.sha = d.sha;
    return gh("PUT", "/contents/" + path, body).then(function (r) {
      d.path = path; d.sha = r.content.sha; save(); fill(); // publishing again now updates this post instead of making a second one
      watch({ slug: d.slug, sha: r.content.sha, commit: r.commit.sha, id: d.id, title: MD.one(d.title), was: was });
    });
  }
  /* Only say "live" when the public page really shows this version. */
  function watch(w) {
    var url = SITE + w.slug + "/", me, t0 = Date.now(), n = 0;
    dialog(w.gone ? "Taking it down…" : "Publishing…", "<p>" + (w.gone ? "The post is being removed." : "Your post is saved on the website and the page is being built.") + ' This usually takes 2 to 5 minutes. You can close this.</p><p class="w-msg" id="wm" role="status">Checking…</p><div class="w-row"><button type="button" class="btn sm" data-close>Close</button></div>');
    me = ++watching;
    function finish(title, html) { if (me === watching) dialog(title, html); }
    (function poll() {
      if (me !== watching) return;
      n++;
      var run = w.commit && n % 4 === 0 ? gh("GET", "/actions/runs?head_sha=" + w.commit + "&event=push&per_page=10", null, false).then(function (r) { return (r.workflow_runs || []).some(function (x) { return x.name === "Publish post" && x.status === "completed" && x.conclusion !== "success" && x.conclusion !== "cancelled"; }); }, function () { return false; }) : Promise.resolve(false);
      Promise.all([run, fetch("/blog/" + w.slug + "/?v=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : r.status === 404 ? 404 : ""; }, function () { return ""; })]).then(function (r) {
        if (me !== watching) return;
        var live = w.gone ? r[1] === 404 : typeof r[1] === "string" && r[1].includes('name="post-version" content="' + w.sha + '"');
        if (live) {
          if (w.id) { dropDraft(w.id); if (d.id === w.id) { d = blank(); fill(); $("saved").textContent = ""; } }
          if (!$("v-posts").hidden) posts();
          return finish(w.gone ? "It’s down" : "It’s live", w.gone ? '<p>The post is no longer on your blog.</p><div class="w-row"><button type="button" class="btn primary sm" data-close>Done</button></div>'
            : "<p><strong>" + esc(w.title) + '</strong> is on your blog.</p><div class="w-row"><a class="btn primary sm" target="_blank" rel="noopener" href="' + url + '">View post</a><button type="button" class="btn sm" data-close>Done</button></div>');
        }
        if (r[0]) {
          // The workflow put the website back as it was, so the draft goes back too.
          if (w.was && d.id === w.id) { d.path = w.was.path; d.sha = w.was.sha; save(); fill(); }
          return finish("The website couldn’t build it", "<p>" + (w.gone ? "The post is still online. Another post may link to it." : "Nothing changed on your blog, and your draft is safe here.") + '</p><div class="w-row"><a class="btn primary sm" target="_blank" rel="noopener" href="' + GH + '/actions/workflows/publish-post.yml">See what went wrong</a><button type="button" class="btn sm" data-close>Close</button></div>');
        }
        var min = Math.floor((Date.now() - t0) / 60000);
        if (min >= 12) return finish("Still not live", '<p>It’s taking longer than usual. Look at your blog in a while; your draft stays here until then.</p><div class="w-row"><a class="btn primary sm" target="_blank" rel="noopener" href="' + GH + '/actions">See progress on GitHub</a><button type="button" class="btn sm" data-close>Close</button></div>');
        $("wm").textContent = min ? "Not live yet. " + min + (min === 1 ? " minute" : " minutes") + " so far." : "Not live yet. Checking every 12 seconds.";
        setTimeout(poll, 12000);
      });
    })();
  }
  $("publish").onclick = start;
  $("count").onclick = function () { var p = MD.check(d); if (hasText(d) && p.length) showProblems(p); };

  /* ---------- posts ---------- */
  function newPost() { clearTimeout(saveT); if (hasText(d)) save(); d = blank(); S.cur = null; store("dn-write-v1", S); tab("edit"); view("write"); $("title").focus(); }
  $("new").onclick = newPost;
  function row(title, sub, acts) { return "<li><div><strong>" + esc(title) + "</strong><small>" + sub + '</small></div><span class="w-act">' + acts + "</span></li>"; }
  function posts() {
    S = read("dn-write-v1", S);
    var ds = Object.values(S.drafts).sort(function (a, b) { return b.updated - a.updated; });
    $("drafts").innerHTML = ds.map(function (x) {
      return row(MD.one(x.title) || "Untitled", (x.path ? "Changes to a published post · " : "") + MD.countWords(x.body) + " words · " + new Date(x.updated).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
        '<button type="button" data-open="' + x.id + '">Open</button><button type="button" class="danger" data-del="' + x.id + '">Delete</button>');
    }).join("") || '<li class="w-empty">No drafts. Press New post to start one.</li>';
    list().then(function (ps) {
      $("live").innerHTML = ps.map(function (p, i) {
        return row(p.title, fmtDate(p.date) + " · " + p.category + " · " + (p.own ? "Yours" : "Automatic"), '<a href="/blog/' + p.slug + '/" target="_blank" rel="noopener">View</a><button type="button" data-edit="' + i + '">Edit</button>');
      }).join("") || '<li class="w-empty">Couldn’t load the list. Check your connection and open this page again.</li>';
      $("live").onclick = function (e) {
        var b = e.target.closest("[data-edit]"); if (b) edit(ps[+b.dataset.edit]);
      };
    });
  }
  $("drafts").onclick = function (e) {
    var o = e.target.closest("[data-open]"), x = e.target.closest("[data-del]");
    if (o) { d = S.drafts[o.dataset.open]; S.cur = d.id; tab("edit"); view("write"); }
    if (x) {
      var dr = S.drafts[x.dataset.del];
      dialog("Delete this draft?", "<p><strong>" + esc(MD.one(dr.title) || "Untitled") + "</strong></p><p>" + (dr.path ? "Your unpublished changes are deleted. The post on your blog stays as it is." : "It exists only on this device, so you can’t get it back.") + '</p><div class="w-row"><button type="button" class="btn sm danger" id="yes">Delete draft</button><button type="button" class="btn sm" data-close>Keep it</button></div>');
      $("yes").onclick = function () { dropDraft(dr.id); if (d.id === dr.id) d = blank(); closeDlg(); posts(); };
    }
  };
  function edit(p) {
    var path = DIR + p.file, open = Object.values(S.drafts).find(function (x) { return x.path === path; });
    dialog(esc(p.title), '<p class="w-msg" id="em" role="alert"></p><div class="w-row"><button type="button" class="btn primary sm" id="ed">' + (open ? "Continue editing" : "Edit post") + '</button><button type="button" class="btn sm danger" id="td">Take it down</button><button type="button" class="btn sm" data-close>Cancel</button></div>');
    $("ed").onclick = function () {
      if (open) { closeDlg(); d = open; S.cur = d.id; tab("edit"); view("write"); return; }
      $("em").textContent = "Opening…"; this.disabled = true; var btn = this;
      gh("GET", "/contents/" + path + "?ref=main").then(function (r) {
        var x = MD.parseFile(new TextDecoder().decode(unb64(r.content)));
        d = Object.assign(blank(), x, { path: path, sha: r.sha, slug: p.slug });
        closeDlg(); tab("edit"); view("write");
      }).catch(function (e) { btn.disabled = false; $("em").className = "w-msg bad"; $("em").textContent = e.status === 0 ? "Couldn’t reach GitHub. Check your connection and try again." : "Couldn’t open this post right now. Try again in a few minutes."; });
    };
    $("td").onclick = function () { takeDown(p, path); };
  }
  function takeDown(p, path) {
    if (!token && !read("dn-write-key", null)) { dialog("Set up publishing first", '<p>You need one-tap publishing to take a post down from here.</p><div class="w-row"><button type="button" class="btn primary sm" id="gs">Go to Setup</button><button type="button" class="btn sm" data-close>Cancel</button></div>'); $("gs").onclick = function () { closeDlg(); view("setup"); }; return; }
    dialog("Take this post down?", "<p><strong>" + esc(p.title) + "</strong></p><p>Its page is removed from your blog, and links to it stop working. The text stays in the website’s history on GitHub.</p><form id=\"tf\">" + (needPass() ? PASS : "") + '<p class="w-msg" id="pm" role="alert"></p><div class="w-row"><button class="btn sm danger" id="go">Take it down</button><button type="button" class="btn sm" data-close>Keep it</button></div></form>');
    $("tf").onsubmit = function (e) {
      e.preventDefault(); var go = $("go"), msg = $("pm"); go.disabled = true;
      unlockThen(msg).then(function (ok) {
        if (!ok) { go.disabled = false; return; }
        return gh("GET", "/contents/" + path + "?ref=main").then(function (r) { return gh("DELETE", "/contents/" + path, { message: "post(dave): take down " + p.slug, sha: r.sha, branch: "main" }); })
          .then(function (r) { watch({ gone: true, slug: p.slug, commit: r.commit.sha }); });
      }).catch(function (x) { go.disabled = false; msg.className = "w-msg bad"; msg.textContent = why(x).replace(" Your draft is safe.", ""); });
    };
  }

  /* ---------- setup ---------- */
  function setup() {
    var k = read("dn-write-key", null), el = $("setup");
    if (k) {
      el.innerHTML = '<p class="w-msg good">One-tap publishing is on for this device.</p><p>Your key was added on ' + fmtDate(k.made) + '. GitHub keys last up to a year; when yours expires, make a new one here.</p><div class="w-row"><button type="button" class="btn sm" id="rm">Remove the key from this device</button></div>';
      $("rm").onclick = function () { store("dn-write-key", null); token = null; setup(); };
      return;
    }
    el.innerHTML = "<p>You can write without any setup. To publish with one tap, give this app a key that can update your website. Do this once on each device.</p><ol>" +
      '<li><a class="link" target="_blank" rel="noopener" href="' + attr(KEY_URL) + '">Open GitHub’s key page</a>. Most of it is filled in.</li>' +
      "<li>Under “Repository access”, choose “Only select repositories” and pick <strong>davenab.github.io</strong>.</li>" +
      "<li>Under “Permissions”, check that <strong>Contents</strong> is there and set to “Read and write”.</li>" +
      "<li>Press “Generate token”, copy the key and paste it below.</li></ol>" +
      '<form class="w-form" id="sf"><div class="w-field"><label for="tok">Key from GitHub</label><input id="tok" type="password" autocomplete="off" required placeholder="github_pat_…"></div>' +
      '<div class="w-field"><label for="np">Choose a passcode</label><p class="w-hint" id="nph">At least 8 characters. You type it when you publish. It locks the key on this device, and nobody can recover it for you.</p><input id="np" type="password" autocomplete="new-password" minlength="8" required aria-describedby="nph"></div>' +
      '<p class="w-msg" id="sm" role="alert"></p><div><button class="btn primary sm" id="sb">Turn on publishing</button></div></form>';
    $("sf").onsubmit = function (e) {
      e.preventDefault(); var t = $("tok").value.trim(), m = $("sm"), b = $("sb"), bad = function (s) { b.disabled = false; m.className = "w-msg bad"; m.textContent = s; };
      m.className = "w-msg"; m.textContent = "Checking the key…"; b.disabled = true;
      // Saving a loose blob proves the key can write, without changing the website.
      gh("POST", "/git/blobs", { content: "writing app key check", encoding: "utf-8" }, t).then(function () {
        return lock(t, $("np").value).then(function (ok) { if (!ok) return bad("This browser blocks storage, so the key can’t be kept. Try another browser."); token = t; setup(); });
      }).catch(function (x) {
        bad(x.status === 401 ? "GitHub doesn’t recognise that key. Copy it again and paste the whole thing." : x.status === 403 || x.status === 404 ? "The key works, but it can’t change the website. On GitHub, check steps 2 and 3." : x.status === 0 ? "Couldn’t reach GitHub. Check your connection and try again." : "Couldn’t check the key. Try again in a minute.");
      });
    };
  }

  fill();
  if (hasText(d)) $("saved").textContent = "Saved";
})();

/* Dave's writing app for the davenab.com blog. Drafts stay on this device. Publishing saves one Markdown file
   to the website's GitHub repository; .github/workflows/publish-post.yml then builds the page.
   The GitHub key is only ever sent to api.github.com and the Claude key to api.anthropic.com (claude.js).
   Both are stored encrypted with one passcode. New pictures wait in IndexedDB until the post is published. */
(function () {
  "use strict";
  var REPO = "davenab/davenab.github.io", API = "https://api.github.com/repos/" + REPO, DIR = "_tools/blog/posts/";
  var GH = "https://github.com/" + REPO, SITE = "https://davenab.com/blog/";
  var KEY_URL = "https://github.com/settings/personal-access-tokens/new?name=davenab.com%20writing%20app&description=Publishes%20blog%20posts%20from%20davenab.com%2Fwrite&target_name=davenab&expires_in=365&contents=write";
  var PHOTO_API = "https://api.davenab.com/photo", DEVICES = "_tools/write-devices/";
  var AI_KEY_URL = "https://platform.claude.com/settings/keys", IMG_DIR = "/assets/img/blog/";
  var $ = function (id) { return document.getElementById(id); }, esc = MD.esc, attr = MD.attr;
  var marks = null, job = null, shown = { body: "", at: [] }; // shown: the text and block positions of the last preview
  var token = null, aiKey = null, saveT, prevT, watching = 0;

  /* ---------- storage ---------- */
  var canSave = true;
  function read(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function store(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  var S = read("dn-write-v1", { cur: null, drafts: {} });
  function sydney() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  function blank() { return { id: "d" + Date.now().toString(36), title: "", desc: "", cat: "", pillar: "", tags: "", body: "", slug: "", own: true, aihelp: false, ai: false, chat: [], updated: Date.now() }; }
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
  function dropDraft(id) {
    S.drafts = read("dn-write-v1", S).drafts;
    var gone = S.drafts[id]; delete S.drafts[id];
    if (gone) { // forget its waiting pictures, unless another draft uses them
      var used = JSON.stringify(S.drafts) + (d.id === id ? "" : d.body);
      MD.images(gone.body).forEach(function (x) { if (!used.includes(x.src)) picDrop(x.src); });
    }
    if (S.cur === id) S.cur = null; store("dn-write-v1", S); }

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
    selText = "";
    grow($("title")); grow($("body")); preview(); count(); aiShow();
  }
  function changed() {
    if (!$("ai-out").querySelector(".w-busy")) $("ask-go").textContent = $("title").value.trim() || $("body").value.trim() ? "Change post" : "Write draft";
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
      '<article class="post-body">' + MD.render(body, {}, shown.at = []).replace(/<img src="([^"]+)"/g, function (m, s) { return '<img data-src="' + s + '" src="' + (pics[s] || s) + '"'; }) + "</article>";
    shown.body = body; picTools();
    if (marks && marks.id === d.id) parts().forEach(function (x) { if (!marks.old.has(partKey(x))) x.classList.add("w-new"); });
  }
  // Paragraphs, headings and single list items: what the change marks compare.
  function blocks() { return Array.from($("preview").querySelector(".post-body").children); }
  function parts() { return Array.from($("preview").querySelectorAll(".post-body>:not(ul,ol),.post-body>ul>li,.post-body>ol>li")); }
  function partKey(x) { var im = x.querySelector("img"); return x.tagName + (im ? im.src + im.alt + (x.querySelector("figcaption") || im).textContent : x.textContent); }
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
    pic: function () { picAt = $("body").selectionStart; $("file").value = ""; $("file").click(); },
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
    var f = e.clipboardData && Array.from(e.clipboardData.files).find(function (x) { return /^image\//.test(x.type); });
    if (f && !e.clipboardData.getData("text/plain")) { e.preventDefault(); picAt = this.selectionStart; return addPic(f); }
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

  /* ---------- pictures ---------- */
  var prompts = {}; // address -> prompt, for generated photos not on the website yet
  var pics = {}, picAt = 0, db = null; // pics: address -> preview link, for pictures not on the website yet
  function idb(mode, fn) {
    db = db || new Promise(function (ok, no) { var r = indexedDB.open("dn-write", 1); r.onupgradeneeded = function () { r.result.createObjectStore("img"); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; });
    return db.then(function (x) { return new Promise(function (ok, no) { var t = x.transaction("img", mode), q = fn(t.objectStore("img")); t.oncomplete = function () { ok(q.result); }; t.onerror = t.onabort = function () { no(t.error); }; }); });
  }
  // Stored as bytes: some versions of Safari can't keep Blobs.
  function picGet(src) { return idb("readonly", function (s) { return s.get(src); }).then(function (x) { return x && new Blob([x.b], { type: x.t }); }); }
  function picDrop(src) { if (pics[src]) { URL.revokeObjectURL(pics[src]); delete pics[src]; } idb("readwrite", function (s) { return s.delete(src); }).catch(function () {}); }
  function picLoad() {
    var used = JSON.stringify(read("dn-write-v1", S)); // includes the versions that Undo can bring back
    return idb("readonly", function (s) { return s.getAllKeys(); }).then(function (ks) {
      ks = ks.filter(function (k) { if (used.includes(k)) return true; picDrop(k); return false; });
      return Promise.all(ks.map(function (k) { return idb("readonly", function (s) { return s.get(k); }).then(function (x) { if (!x) return; if (x.prompt) prompts[k] = x.prompt; if (!pics[k]) pics[k] = URL.createObjectURL(new Blob([x.b], { type: x.t })); }); }));
    }).then(preview, function () {});
  }
  /* Keeps a finished picture on this device until the post is published. Gives its address on the website. */
  function storePic(p, alt, svg, prompt) {
    return p.blob.arrayBuffer().then(function (buf) {
      return crypto.subtle.digest("SHA-256", buf).then(function (h) {
        var id = Array.from(new Uint8Array(h)).slice(0, 4).map(function (n) { return n.toString(16).padStart(2, "0"); }).join("");
        var src = IMG_DIR + (autoSlug(alt) || "picture").slice(0, 50).replace(/-+$/, "") + "-" + id + "-" + p.w + "x" + p.h + (p.blob.type === "image/webp" ? ".webp" : ".jpg");
        return idb("readwrite", function (s) { return s.put({ b: buf, t: p.blob.type, svg: svg || "", prompt: prompt || "" }, src); }).then(function () { if (prompt) prompts[src] = prompt; pics[src] = pics[src] || URL.createObjectURL(p.blob); return src; });
      });
    });
  }
  function encode(c) { // WebP, or JPEG where the browser can't write WebP (Safari)
    var out = function (type, q) { return new Promise(function (ok) { c.toBlob(ok, type, q); }); };
    return out("image/webp", .84).then(function (b) {
      if (b && b.type === "image/webp") return b;
      var g = c.getContext("2d");
      g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); // JPEG has no transparency
      return out("image/jpeg", .85);
    }).then(function (b) { return { blob: b, w: c.width, h: c.height }; });
  }
  /* Claude's drawing -> canvas. Only plain shapes and text survive: no scripts, styles or outside files. */
  function drawSvg(text, w, h) {
    var svg = new DOMParser().parseFromString(text.trim(), "image/svg+xml"), root = svg.documentElement;
    if (root.nodeName !== "svg" || svg.querySelector("parsererror")) return Promise.reject(new Error("The SVG is not valid XML. Check that every tag is closed and that & is written as &amp;."));
    svg.querySelectorAll("script,style,foreignObject,image,a,animate,animateTransform,animateMotion,set,iframe").forEach(function (n) { n.remove(); });
    [root].concat(Array.from(root.querySelectorAll("*"))).forEach(function (n) {
      (n.getAttribute("style") || "").split(";").forEach(function (r) { var i = r.indexOf(":"); if (i > 0) n.setAttribute(r.slice(0, i).trim(), r.slice(i + 1).trim()); });
      Array.from(n.attributes).forEach(function (a) { if (a.name === "style" || /^on/i.test(a.name) || (/href$/i.test(a.name) && a.value[0] !== "#") || /url\(\s*['"]?(?!#)/i.test(a.value)) n.removeAttribute(a.name); });
    });
    if (!root.getAttribute("viewBox")) root.setAttribute("viewBox", "0 0 1200 675");
    root.setAttribute("width", w); root.setAttribute("height", h);
    var link = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
    return new Promise(function (ok, no) {
      var im = new Image();
      im.onload = function () { var c = document.createElement("canvas"); c.width = w; c.height = h; var g = c.getContext("2d"); g.fillStyle = "#FAF8F4"; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h); URL.revokeObjectURL(link); ok(c); };
      im.onerror = function () { URL.revokeObjectURL(link); no(new Error("The browser could not draw this SVG. Simplify it.")); };
      im.src = link;
    });
  }
  function shrink(file) { // at most 1600 px wide. Redrawing also removes the location and camera details phones save in photos.
    return createImageBitmap(file).then(function (bm) {
      var k = Math.min(1, 1600 / bm.width, 2000 / bm.height), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
      c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
      return encode(c);
    });
  }
  function addPic(file) {
    dialog("Add a picture", '<p class="w-msg" id="im">Preparing the picture…</p>');
    shrink(file).then(function (p) {
      var link = URL.createObjectURL(p.blob);
      dialog("Add a picture", '<img class="w-pic" alt="" src="' + link + '"><form class="w-form" id="if"><div class="w-field"><label for="ia">What does it show?</label><p class="w-hint" id="ih">For readers who can’t see it, and for Google. For example: Students comparing two essay plans on a whiteboard.</p><input id="ia" required maxlength="200" aria-describedby="ih"></div>' +
        '<div class="w-field"><label for="ic">Caption <small>(optional, shown under the picture)</small></label><input id="ic" maxlength="250"></div><p class="w-msg" id="im" role="alert"></p><div class="w-row"><button class="btn primary sm">Add picture</button><button type="button" class="btn sm" data-close>Cancel</button></div></form>');
      $("ia").focus();
      $("if").onsubmit = function (e) {
        e.preventDefault();
        var alt = MD.one($("ia").value).replace(/[\[\]]/g, ""), cap = MD.one($("ic").value).replace(/"([^"]*)"/g, "“$1”").replace(/"/g, "”");
        if (!alt) return $("ia").focus();
        storePic(p, alt).then(function (src) {
              var b = $("body"), v = b.value, at = v.indexOf("\n", Math.min(picAt, v.length)); if (at < 0) at = v.length;
              var before = v.slice(0, at).replace(/\s+$/, ""), after = v.slice(at).replace(/^\s+/, "");
              closeDlg(); tab("edit");
              insert((before ? "\n\n" : "") + "![" + alt + "](" + src + (cap ? ' "' + cap + '"' : "") + ")\n" + (after ? "\n" : ""), before.length, v.length - after.length);
        }).catch(function () { $("im").className = "w-msg bad"; $("im").textContent = "This browser couldn’t store the picture. Free some space or try another browser."; });
      };
    }, function () { dialog("That file didn’t open", '<p>Use a photo or a JPG, PNG or WebP picture.</p><div class="w-row"><button type="button" class="btn sm" data-close>Close</button></div>'); });
  }
  $("file").onchange = function () { if (this.files[0]) addPic(this.files[0]); };
  $("body").addEventListener("dragover", function (e) { if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault(); });
  $("body").addEventListener("drop", function (e) { var f = Array.from(e.dataTransfer.files).find(function (x) { return /^image\//.test(x.type); }); if (f) { e.preventDefault(); picAt = this.selectionStart; addPic(f); } });

  /* Moving a picture in the preview: drag it (on a phone, by its handle), or use the up and down buttons. */
  function picTools() {
    if (job && job.id === d.id) return;
    var bs = blocks();
    bs.forEach(function (f, i) {
      if (f.tagName !== "FIGURE") return;
      var bar = document.createElement("div"), name = f.querySelector("img").alt;
      bar.className = "w-move";
      bar.innerHTML = '<button type="button" data-by="-1">↑</button><span class="w-grip">Drag to move</span><button type="button" data-by="1">↓</button>';
      bar.children[0].setAttribute("aria-label", "Move picture up: " + name); bar.children[2].setAttribute("aria-label", "Move picture down: " + name);
      bar.children[0].disabled = i === 0; bar.children[2].disabled = i === bs.length - 1;
      var src = f.querySelector("img").dataset.src;
      if (prompts[src] && !job) { var nv = document.createElement("button"); nv.type = "button"; nv.className = "w-new-v"; nv.dataset.again = src; nv.textContent = "New version"; bar.appendChild(nv); }
      f.classList.add("w-fig"); f.querySelector("img").draggable = false;
      f.insertBefore(bar, f.firstChild);
    });
  }
  function movePic(from, to, by) { // block numbers; `to` is the block it should come before
    if (to === from || to === from + 1 || shown.body !== tidy(d.body) || (job && job.id === d.id)) return;
    var line = to < shown.at.length ? shown.at[to] : shown.body.split("\n").length;
    $("body").value = MD.moveLine(shown.body, shown.at[from], line);
    changed(); clearTimeout(prevT); preview(); count(); grow($("body"));
    var f = blocks()[to > from ? to - 1 : to], b = by && f.querySelector('[data-by="' + by + '"]');
    f.classList.add("w-moved");
    if (b) { (b.disabled ? f.querySelector("[data-by]:not([disabled])") : b).focus({ preventScroll: true }); f.scrollIntoView({ block: "center" }); }
  }
  $("preview").addEventListener("click", function (e) {
    var ag = e.target.closest("[data-again]"); if (ag) return photoAgain(ag.dataset.again);
    var b = e.target.closest("[data-by]"); if (!b) return;
    var i = blocks().indexOf(b.closest("figure")), by = +b.dataset.by;
    movePic(i, by < 0 ? i - 1 : i + 2, by);
  });
  $("preview").addEventListener("pointerdown", function (e) {
    var f = e.target.closest(".w-fig"), grip = e.target.closest(".w-grip");
    if (!f || e.button || e.target.closest("button") || (!grip && (e.pointerType !== "mouse" || e.target.tagName !== "IMG"))) return;
    e.preventDefault();
    var bs = blocks(), from = bs.indexOf(f), to = null, y = e.clientY, y0 = y, on = false, raf, line = document.createElement("div"), pid = e.pointerId;
    line.className = "w-drop";
    f.setPointerCapture(pid);
    function aim() { // the gap nearest to the pointer
      var best = 1e9;
      bs.forEach(function (b, i) {
        var r = b.getBoundingClientRect();
        [[r.top, i], [r.bottom, i + 1]].forEach(function (g) { var d1 = Math.abs(g[0] - y); if (d1 < best) { best = d1; to = g[1]; } });
      });
      if (to === from || to === from + 1) { to = null; line.remove(); return; }
      var P = $("preview"), top = P.getBoundingClientRect().top, a = to ? bs[to - 1].getBoundingClientRect().bottom : bs[0].getBoundingClientRect().top - 16, z = to < bs.length ? bs[to].getBoundingClientRect().top : a + 16;
      line.style.top = (a + z) / 2 - top + "px"; P.appendChild(line);
    }
    function tick() { // scroll when the pointer is near the top or bottom
      var hi = 130, lo = innerHeight - 130, v = y < hi ? y - hi : y > lo ? y - lo : 0;
      if (v) scrollBy({ top: v / 6, behavior: "instant" });
      aim(); raf = requestAnimationFrame(tick);
    }
    function move(ev) {
      if (ev.pointerId !== pid) return;
      y = ev.clientY;
      if (!on && Math.abs(y - y0) > 5) { on = true; f.classList.add("w-drag"); document.body.classList.add("w-dragging"); tick(); }
    }
    function end(ev) {
      if (ev.type !== "keydown" && ev.pointerId !== pid) return;
      if (ev.type === "keydown" && ev.key !== "Escape") return;
      cancelAnimationFrame(raf); line.remove(); f.classList.remove("w-drag"); document.body.classList.remove("w-dragging");
      f.removeEventListener("pointermove", move); f.removeEventListener("pointerup", end); f.removeEventListener("pointercancel", end); removeEventListener("keydown", end);
      if (on && to != null && ev.type === "pointerup") movePic(from, to);
    }
    f.addEventListener("pointermove", move); f.addEventListener("pointerup", end); f.addEventListener("pointercancel", end); addEventListener("keydown", end);
  });

  /* ---------- Claude ---------- */
  var selText = "";
  var FIELDS = ["title", "desc", "cat", "pillar", "tags", "body", "slug", "aihelp"];
  function snap(x) { var o = {}; FIELDS.forEach(function (k) { o[k] = x[k]; }); return o; }
  function money(c) { return c < 0.01 ? "less than US$0.01" : "about US$" + c.toFixed(2); }
  function showSel() { $("sel").hidden = !selText; $("sel").firstChild.textContent = selText ? "Only this part: “" + MD.one(selText).slice(0, 90) + "”" : ""; }
  document.addEventListener("selectionchange", function () {
    var b = $("body"); if (document.activeElement !== b || job) return;
    selText = b.value.slice(b.selectionStart, b.selectionEnd).trim(); if (selText.length < 3) selText = ""; showSel();
  });
  $("sel-x").onclick = function () { selText = ""; showSel(); $("ask").focus(); };
  function aiShow(err) {
    var busy = job && job.id === d.id, has = hasText(d), last = (d.chat || [])[(d.chat || []).length - 1], out = $("ai-out");
    $("ask-l").textContent = has ? "Ask Claude for a change" : "Ask Claude to write it";
    $("ask").placeholder = has ? "For example: make the opening shorter, or add an example for B1 students" : "What is the post about, and who is it for? Add your own points, and ask for a picture if you want one.";
    $("ask-go").textContent = has ? "Change post" : "Write draft";
    $("ask-pics").hidden = !d.body.trim() || !!busy; $("ask-ph-w").hidden = !photosOn; $("ask-pic").disabled = $("ask-photo").disabled = !!job;
    $("ask-go").hidden = !!busy; $("ask-stop").hidden = !busy; $("ask-go").disabled = !!job;
    ["title", "body", "desc", "tags"].forEach(function (k) { $(k).readOnly = !!busy; });
    showSel();
    if (busy) { out.innerHTML = '<div class="w-note w-busy"><p id="ai-st"></p></div>'; aiTick(); }
    else if (err) out.innerHTML = '<div class="w-note bad"><p>' + esc(err) + "</p></div>";
    else if (last) {
      out.innerHTML = '<div class="w-note"><p class="w-asked">You: ' + esc(last.q) + "</p><p>" + esc(last.a) + '</p><div class="w-acts">' + (last.undo ? '<button type="button" id="ai-undo">Undo</button>' : "") + (marks && marks.id === d.id ? (document.querySelector(".w-new") ? '<button type="button" id="ai-see">See the change</button>' : "") + '<button type="button" id="ai-clear">Hide marks</button>' : "") + "<small>" + (last.cost ? "Cost " + money(last.cost) : "Free") + "</small></div></div>";
      if ($("ai-undo")) $("ai-undo").onclick = function () { undo(last); };
      if ($("ai-see")) $("ai-see").onclick = function () { tab("preview"); document.querySelector(".w-new").scrollIntoView({ block: "center" }); };
      if ($("ai-clear")) $("ai-clear").onclick = function () { marks = null; preview(); aiShow(); };
    } else out.innerHTML = "";
    grow($("ask"));
  }
  function aiTick() { if (job && $("ai-st")) $("ai-st").textContent = job.status + "… " + Math.round((Date.now() - job.t0) / 1000) + " s"; }
  setInterval(aiTick, 1000);
  function undo(last) {
    var go = function () { Object.assign(d, last.undo); d.chat.pop(); marks = null; closeDlg(); fill(); save(); };
    if (d.body === last.after) return go();
    dialog("Undo Claude’s change?", '<p>You’ve edited the post since then. Undoing also removes those edits.</p><div class="w-row"><button type="button" class="btn sm danger" id="yes">Undo everything</button><button type="button" class="btn sm" data-close>Keep the post</button></div>');
    $("yes").onclick = go;
  }
  function aiContext() {
    return Promise.all([list(), fetch("/blog/pages.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })]).then(function (r) {
      return { posts: r[0], today: sydney(), pages: r[1], photos: photosOn, prompts: MD.images(tidy(d.body)).filter(function (x) { return prompts[x.src]; }).map(function (x) { return x.src + ": " + prompts[x.src]; }) };
    });
  }
  function aiWhy(e) {
    if (e.name === "AbortError") return "Stopped. Nothing in the post changed.";
    if (e.type === "photo") return {
      setup: "Photos need one-tap publishing first. Turn it on in Setup, then ask again.",
      device: "The photo service didn’t recognise this device. Ask again and I’ll register it.",
      "daily-limit": "Today’s free photos are used up. They start again at 11 am Sydney time (10 am in winter). Illustrations still work.",
      "slow-down": "That was a lot of photos in a minute. Wait a minute and try again.",
      refused: "The image generator refused that description. Try a different scene."
    }[e.code] || "The photo service is busy right now. Try again in a minute.";
    if (e.status === 401) return "Anthropic doesn’t accept your Claude key any more. Add a new one in Setup.";
    if (e.status === 403) return "Your Claude key isn’t allowed to do this. Make a new key in the Claude Console and add it in Setup.";
    if (e.status === 400 && /credit|billing/i.test(e.message)) return "Your Claude API account is out of credit. Add credit in the Claude Console under Billing, then try again.";
    if (e.status === 429) return "You’ve reached a usage limit on your Claude API account. Wait a few minutes and try again.";
    if (e.status === 529 || e.status >= 500) return "Claude is busy right now. Try again in a minute.";
    if (e.type === "refusal") return "Claude declined this request. Try asking in a different way.";
    if (e.type === "long") return "The answer was too long to finish. Ask for a shorter post, or one section at a time.";
    if (e.type === "art") return "The picture didn’t work this time. Nothing in the post changed. Try again, or describe a simpler picture.";
    if (e.type === "loop") return "Claude couldn’t make that change cleanly. Try describing the part you mean, or select it first.";
    if (!e.status) return "The connection to Claude dropped. Nothing in the post changed. Try again.";
    return "Claude couldn’t do that (" + e.message + "). Nothing in the post changed.";
  }
  /* Photos: FLUX on Dave's own Cloudflare account, through the /photo route of api.davenab.com. Free, 20 a day. */
  var photosOn = false;
  fetch(PHOTO_API, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (x) { photosOn = !!x.on; if (photosOn && !job) aiShow(); }).catch(function () {});
  function hex(buf) { return Array.from(new Uint8Array(buf)).map(function (n) { return n.toString(16).padStart(2, "0"); }).join(""); }
  function pfail(code) { var e = new Error(code); e.type = "photo"; e.code = code; return e; }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  /* The first photo on a device: a random key stays here, and its fingerprint goes into the website's files with the
     GitHub key. That is how the photo service knows the request comes from Dave. */
  function device() {
    var x = read("dn-write-device", null);
    if (x) return Promise.resolve(x);
    if (!token) return Promise.reject(pfail("setup"));
    var key = hex(crypto.getRandomValues(new Uint8Array(32)));
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)).then(function (h) {
      var put = function () { return gh("PUT", "/contents/" + DEVICES + hex(h) + ".txt", { message: "Let a device of Dave's make photos in /write/", content: btoa("Added " + sydney() + ". Delete this file to stop this device making photos.\n"), branch: "main" }); };
      return put().catch(function (e) { if (e.status !== 409) throw e; return wait(1500).then(put); });
    }).then(function () { x = { key: key, fresh: Date.now() }; store("dn-write-device", x); return x; }, function (e) { throw pfail(e.status === 401 || e.status === 403 || e.status === 404 ? "setup" : "busy"); });
  }
  function makePhoto(prompt, stop) {
    var tries = 0, slow = setTimeout(function () { if (job) job.stop.abort(); }, 120000);
    if (job) { job.status = "Making the photo"; aiTick(); }
    return device().then(function (dev) {
      function ask() {
        return fetch(PHOTO_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: dev.key, prompt: prompt, seed: Math.floor(Math.random() * 1e9) }), signal: stop }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            if (r.ok && j.image) return j.image;
            if (r.status === 401 && Date.now() - dev.fresh < 600000 && ++tries < 5) return wait(4000).then(function () { if (stop.aborted) throw new DOMException("", "AbortError"); return ask(); }); // GitHub needs a moment to show a new file
            if (r.status === 401) store("dn-write-device", null);
            throw pfail(j.error || "busy");
          });
        }, function (e) { throw e.name === "AbortError" ? e : pfail("busy"); });
      }
      return ask();
    }).then(function (b) { return createImageBitmap(new Blob([unb64(b)])); }).then(function (bm) {
      var c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height; c.getContext("2d").drawImage(bm, 0, 0);
      return encode(c);
    }).finally(function () { clearTimeout(slow); });
  }
  function photoAgain(src) {
    if (job || !prompts[src]) return;
    var id = d.id, was = d, before = snap(d), im = MD.images(tidy(d.body)).find(function (x) { return x.src === src; });
    if (!im) return;
    job = { id: id, t0: Date.now(), status: "Making the photo", stop: new AbortController() };
    aiShow(); preview();
    makePhoto(prompts[src], job.stop.signal).then(function (p) { return storePic(p, im.alt, "", prompts[src]); }).then(function (n) {
      job = null;
      if (d !== was) return aiShow(); // Dave opened another post meanwhile
      d.body = DNClaude.place(d.body, "![" + im.alt + "](" + n + (im.cap ? ' "' + im.cap + '"' : "") + ")", "", src);
      d.chat = (d.chat || []).concat([{ q: "New version of the photo", a: "Here’s another version. Undo brings the last one back.", cost: 0, undo: before, after: d.body }]).slice(-12);
      marks = null; save(); fill();
    }).catch(function (e) { job = null; aiShow(d.id === id ? aiWhy(e) : null); preview(); });
  }

  /* Draws the picture and puts it in the new text. If the drawing fails, the text changes are still kept. */
  function withPicture(r, post) {
    var p = r.picture, body = r.fields.body == null ? post.body : r.fields.body, stop = job.stop.signal;
    var alt = MD.one(p.alt).replace(/[\[\]]/g, "").slice(0, 200), cap = MD.one(p.caption || "").replace(/"([^"]*)"/g, "“$1”").replace(/"/g, "”");
    if (p.kind === "photo" && photosOn) return makePhoto(p.brief, stop).then(function (x) { return storePic(x, alt, "", p.brief); }).then(function (src) {
      r.fields.body = DNClaude.place(body, "![" + alt + "](" + src + (cap ? ' "' + cap + '"' : "") + ")", p.after, p.replaces);
      return r;
    }).catch(function (e) {
      if (e.name === "AbortError" || !Object.keys(r.fields).length) throw e;
      r.note += " The photo didn’t work, so I added only the text. " + aiWhy(e).replace(" Nothing in the post changed.", "");
      return r;
    });
    return (p.replaces ? idb("readonly", function (s) { return s.get(p.replaces); }).catch(function () {}) : Promise.resolve()).then(function (old) {
      return DNClaude.draw({ key: aiKey, picture: p, old: old && old.svg, signal: stop, post: { title: r.fields.title || post.title, body: body }, onStatus: function (s) { if (job) { job.status = s; aiTick(); } },
        render: function (svg) { return drawSvg(svg, 1200, 675).then(function (c) { return c.toDataURL("image/png").split(",")[1]; }); } });
    }).then(function (a) {
      r.cost += a.cost;
      return drawSvg(a.svg, 1600, 900).then(encode).then(function (x) { return storePic(x, alt, a.svg); }).then(function (src) {
        r.fields.body = DNClaude.place(body, "![" + alt + "](" + src + (cap ? ' "' + cap + '"' : "") + ")", p.after, p.replaces);
        return r;
      });
    }).catch(function (e) {
      r.cost += e.cost || 0;
      if (e.name === "AbortError" || !Object.keys(r.fields).length) throw e;
      r.note += " The picture didn’t work this time, so I added only the text. Ask for the picture again.";
      return r;
    });
  }
  function askClaude() {
    var ask = $("ask").value.trim(), id = d.id;
    if (!ask) return $("ask").focus();
    if (job) return;
    if (!aiKey) {
      if (!read("dn-write-ai", null)) {
        dialog("Connect Claude first", '<p>The box needs a Claude API key. You add it once on this device, and your request stays here.</p><div class="w-row"><button type="button" class="btn primary sm" id="gs">Go to Setup</button><button type="button" class="btn sm" data-close>Not yet</button></div>');
        $("gs").onclick = function () { closeDlg(); view("setup"); $("s-ai").scrollIntoView(); };
        return;
      }
      dialog("Enter your passcode", '<form id="uf">' + PASS + '<p class="w-msg" id="pm" role="alert"></p><div class="w-row"><button class="btn primary sm" id="go">Continue</button><button type="button" class="btn sm" data-close>Cancel</button></div></form>');
      $("pass").focus();
      $("uf").onsubmit = function (e) { e.preventDefault(); $("go").disabled = true; unlock($("pass").value).then(function () { closeDlg(); askClaude(); }, function () { $("go").disabled = false; $("pm").className = "w-msg bad"; $("pm").textContent = "That passcode didn’t work. Try again."; $("pass").select(); }); };
      return;
    }
    clearTimeout(saveT); save();
    var before = snap(d), had = hasText(d), sel = selText && d.body.includes(selText) ? selText : "", blocks;
    preview(); blocks = new Set(parts().map(partKey));
    var copy = JSON.parse(JSON.stringify(d));
    job = { id: id, t0: Date.now(), status: "Thinking", stop: new AbortController() };
    aiShow();
    aiContext().then(function (ctx) {
      return DNClaude.run({ key: aiKey, draft: copy, ask: ask, selection: sel, web: $("web").checked, context: ctx, signal: job.stop.signal, onStatus: function (s) { if (job) { job.status = s; aiTick(); } } });
    }).then(function (r) { return r.picture ? withPicture(r, copy) : r; }).then(function (r) {
      job = null;
      if (d.id !== id && !read("dn-write-v1", S).drafts[id] && had) return; // deleted meanwhile
      var t = d.id === id ? d : read("dn-write-v1", S).drafts[id] || Object.assign(copy, {});
      var entry = { q: ask, a: r.note + (r.webOff ? " (Web search is switched off in your Claude Console, so I wrote this without it.)" : ""), cost: r.cost };
      t.chat = t.chat || [];
      if (r.kind !== "reply") {
        t.chat.forEach(function (c, i) { if (i < t.chat.length - 3) { delete c.undo; delete c.after; } });
        Object.assign(t, r.fields); if (t.own) t.aihelp = true;
        if (!t.path && !t.slugSet) t.slug = autoSlug(t.title);
        entry.undo = before; entry.after = t.body;
        marks = r.kind === "edit" && had ? { id: id, old: blocks } : null;
      }
      t.chat.push(entry); t.chat = t.chat.slice(-12);
      if (t === d) {
        $("ask").value = ""; save(); fill();
        if (r.kind !== "reply") tab("preview");
      } else { S.drafts = read("dn-write-v1", S).drafts; t.updated = Date.now(); S.drafts[id] = t; store("dn-write-v1", S); aiShow(); }
    }).catch(function (e) { var mine = d.id === id; job = null; aiShow(mine ? aiWhy(e) : null); });
  }
  $("ai").onsubmit = function (e) { e.preventDefault(); askClaude(); };
  $("ask").addEventListener("input", function () { grow(this); });
  $("ask").addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); askClaude(); } });
  $("ask-pic").onclick = function () { $("ask").value = "Draw an illustration that fits this post, and put it in the best place."; grow($("ask")); askClaude(); };
  $("ask-photo").onclick = function () { $("ask").value = "Make a photo that fits this post, and put it in the best place."; grow($("ask")); askClaude(); };
  $("ask-stop").onclick = function () { if (job) job.stop.abort(); };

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
  function lock(name, tok, pass) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return derive(pass, salt).then(function (k) { return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, new TextEncoder().encode(tok)); })
      .then(function (c) { return store(name, { s: b64(salt), i: b64(iv), c: b64(new Uint8Array(c)), made: sydney() }); });
  }
  function open1(name, pass) {
    var x = read(name, null);
    if (!x) return Promise.resolve(null);
    return derive(pass, unb64(x.s)).then(function (k) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(x.i) }, k, unb64(x.c)); })
      .then(function (b) { return new TextDecoder().decode(b); });
  }
  function unlock(pass) { return Promise.all([open1("dn-write-key", pass), open1("dn-write-ai", pass)]).then(function (r) { token = r[0]; aiKey = r[1]; }); }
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
    MD.images(tidy(d.body)).forEach(function (x) { if (!pics[x.src]) inside.push(x.src); });
    return Promise.all([list()].concat(inside.map(function (u) { return fetch(u, { method: "HEAD", cache: "no-store" }).then(function (r) { return r.status === 404 ? u : null; }, function () { return null; }); }))).then(function (r) {
      var out = [];
      r[0].forEach(function (p) {
        if (d.path && d.path === DIR + p.file) return;
        if (p.slug === d.slug) out.push({ f: "slug", m: "Another post already uses this web address. Change it a little." });
        if (p.title.toLowerCase() === MD.one(d.title).toLowerCase()) out.push({ f: "title", m: "Another post already has this title." });
      });
      r.slice(1).forEach(function (u) { if (u) out.push({ f: "body", m: u.startsWith(IMG_DIR) ? "A picture is missing: " + u.slice(IMG_DIR.length) + ". Remove its line and add the picture again." : "There is no page at " + u + " on your site. Fix or remove that link." }); });
      return out;
    });
  }
  function start() {
    if (job && job.id === d.id) return;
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
  /* Pictures go first, one file each. Their names contain a fingerprint, so a file that is already there is the same picture. */
  function sendPics() {
    return MD.images(tidy(d.body)).map(function (x) { return x.src; }).filter(function (s, i, a) { return pics[s] && a.indexOf(s) === i; }).reduce(function (p, src, i, a) {
      return p.then(function () { return picGet(src); }).then(function (blob) {
        if (!blob) return;
        if ($("pm")) $("pm").textContent = "Uploading picture " + (i + 1) + " of " + a.length + "…";
        return blob.arrayBuffer().then(function (buf) {
          return gh("PUT", "/contents" + src, { message: "post(dave): add picture " + src.slice(IMG_DIR.length), content: b64(new Uint8Array(buf)), branch: "main" })
            .catch(function (e) { if (e.status !== 422) throw e; return gh("GET", "/contents" + src + "?ref=main"); });
        });
      });
    }, Promise.resolve()).then(function () { if ($("pm")) $("pm").textContent = "Publishing…"; });
  }
  function viaWebsite() {
    if (MD.images(tidy(d.body)).some(function (x) { return pics[x.src]; })) {
      dialog("Pictures need one-tap publishing", '<p>This post has new pictures, and GitHub’s website can’t add them for you. Set up one-tap publishing to upload them with the post.</p><div class="w-row"><button type="button" class="btn primary sm" id="gs">Set up one-tap publishing</button><button type="button" class="btn sm" data-close>Not yet</button></div>');
      $("gs").onclick = function () { closeDlg(); view("setup"); };
      return;
    }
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
    return sendPics().then(function () { return gh("PUT", "/contents/" + path, body); }).then(function (r) {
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
  function passField(id, other) { // one passcode for both keys
    var has = read(other, null);
    return '<div class="w-field"><label for="' + id + '">' + (has ? "Your passcode" : "Choose a passcode") + '</label><p class="w-hint" id="' + id + 'h">' + (has ? "The same one you chose before." : "At least 8 characters. It locks your keys on this device, and nobody can recover it for you.") + '</p><input id="' + id + '" type="password" autocomplete="' + (has ? "current" : "new") + '-password" minlength="8" required aria-describedby="' + id + 'h"></div>';
  }
  function setup() {
    var g = read("dn-write-key", null), a = read("dn-write-ai", null);
    $("setup").innerHTML = "<p>You can write without any setup. Each part below is done once on each device.</p>" +
      '<section><h2>One-tap publishing</h2>' + (g
        ? '<p class="w-msg good">On for this device.</p><p>Key added on ' + fmtDate(g.made) + '. GitHub keys last up to a year; when yours expires, remove it and add a new one.</p><div class="w-row"><button type="button" class="btn sm" id="rm-g">Remove this key</button></div>'
        : "<p>Gives this app permission to update your website, so Publish works straight away. Posts with pictures need it.</p><ol>" +
          '<li><a class="link" target="_blank" rel="noopener" href="' + attr(KEY_URL) + '">Open GitHub’s key page</a>. Most of it is filled in.</li>' +
          "<li>Under “Repository access”, choose “Only select repositories” and pick <strong>davenab.github.io</strong>.</li>" +
          "<li>Under “Permissions”, check that <strong>Contents</strong> is there and set to “Read and write”.</li>" +
          "<li>Press “Generate token”, copy the key and paste it below.</li></ol>" +
          '<form class="w-form" id="sf"><div class="w-field"><label for="tok">Key from GitHub</label><input id="tok" type="password" autocomplete="off" required placeholder="github_pat_…"></div>' + passField("np", "dn-write-ai") +
          '<p class="w-msg" id="sm" role="alert"></p><div><button class="btn primary sm" id="sb">Turn on publishing</button></div></form>') + "</section>" +
      '<section id="s-ai"><h2>Claude</h2>' + (a
        ? '<p class="w-msg good">Connected on this device.</p><p>Key added on ' + fmtDate(a.made) + '. The app shows what each request cost.</p><div class="w-row"><button type="button" class="btn sm" id="rm-a">Remove this key</button></div>'
        : "<p>Lets you ask Claude to write and change posts here. It uses the Claude API, which you pay for by use. This is separate from a Claude subscription.</p><ol>" +
          '<li><a class="link" target="_blank" rel="noopener" href="' + AI_KEY_URL + '">Open the Claude Console</a> and sign in.</li>' +
          "<li>Under Billing, check that you have credit. Set a monthly spending limit there too.</li>" +
          "<li>Under API keys, create a key called “Blog writing”, copy it and paste it below.</li></ol>" +
          '<form class="w-form" id="af"><div class="w-field"><label for="ak">Claude API key</label><input id="ak" type="password" autocomplete="off" required placeholder="sk-ant-…"></div>' + passField("ap", "dn-write-key") +
          '<p class="w-msg" id="am" role="alert"></p><div><button class="btn primary sm" id="ab">Connect Claude</button></div></form>') + "</section>";
    if (g) $("rm-g").onclick = function () { store("dn-write-key", null); token = null; setup(); };
    if (a) $("rm-a").onclick = function () { store("dn-write-ai", null); aiKey = null; setup(); };
    // Checking the key costs nothing: a loose blob shows the GitHub key can write without changing the website.
    if (!g) keyForm("sf", "tok", "np", "sm", "sb", "dn-write-key", "dn-write-ai", function (t) { return gh("POST", "/git/blobs", { content: "writing app key check", encoding: "utf-8" }, t); },
      { 401: "GitHub doesn’t recognise that key. Copy it again and paste the whole thing.", 403: "The key works, but it can’t change the website. On GitHub, check steps 2 and 3.", 404: "The key works, but it can’t change the website. On GitHub, check steps 2 and 3." });
    if (!a) keyForm("af", "ak", "ap", "am", "ab", "dn-write-ai", "dn-write-key", DNClaude.check,
      { 401: "Anthropic doesn’t recognise that key. Copy it again and paste the whole thing.", 403: "That key isn’t allowed to use Claude here. Create a new one in the Console.", 404: "That key can’t use the model this app needs. Create the key in your default workspace." });
  }
  function keyForm(form, key, pass, msg, btn, name, other, test, errs) {
    $(form).onsubmit = function (e) {
      e.preventDefault();
      var t = $(key).value.trim(), p = $(pass).value, m = $(msg), b = $(btn), bad = function (s) { b.disabled = false; m.className = "w-msg bad"; m.textContent = s; };
      m.className = "w-msg"; m.textContent = "Checking the key…"; b.disabled = true;
      open1(other, p).then(function () {
        return test(t).then(function () {
          return lock(name, t, p).then(function (ok) { if (!ok) return bad("This browser blocks storage, so the key can’t be kept. Try another browser."); return unlock(p).then(setup); });
        }).catch(function (x) { bad(errs[x.status] || (!x.status ? "Couldn’t connect. Check your internet connection and try again." : "Couldn’t check the key. Try again in a minute.")); });
      }, function () { bad("That isn’t the passcode you chose before."); $(pass).select(); });
    };
  }

  addEventListener("beforeunload", function (e) { if (job) e.preventDefault(); });
  picLoad();
  fill();
  if (hasText(d)) $("saved").textContent = "Saved";
})();

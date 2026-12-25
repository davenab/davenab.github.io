/* Markdown for the writing app: the same renderer and rules as _tools/blog.py, so the preview matches the
   published page. If you change one, change the other. No page code in here (it is also tested with Node). */
(function (root) {
  "use strict";
  if (typeof document !== "undefined") { try { var t = localStorage.getItem("theme"); if (t) document.documentElement.dataset.theme = t; } catch (e) {} }

  var PILLARS = { "ielts": "IELTS", "general-english": "General English", "eap": "Academic English", "academic-literacy": "Academic literacy" };
  var OWN = { title: [10, 90], desc: [50, 165], words: [100, 5000] };
  var AGENT = { title: [25, 70], desc: [90, 165], words: [700, 2200] };
  var BANNED = ["in today's rapidly", "in today’s rapidly", "rapidly evolving", "artificial intelligence is transforming", "delve", "game-changer",
    "game changer", "unlock the power", "ever-evolving", "in conclusion,", "it's important to note", "it’s important to note"];

  function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function attr(s) { return esc(s).replace(/"/g, "&quot;").replace(/'/g, "&#x27;"); }
  function slugify(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section"; }
  var IMG = /^!\[([^\]]*)\]\((\/assets\/img\/blog\/[a-z0-9-]+\.(?:webp|jpg))(?:\s+"([^"]*)")?\)\s*$/;
  function noImages(md) { return md.split("\n").map(function (l) { return IMG.test(l) ? "" : l; }).join("\n"); }
  function images(md) { return noCode(md).split("\n").map(function (l) { return IMG.exec(l); }).filter(Boolean).map(function (m) { return { alt: m[1], src: m[2], cap: m[3] || "" }; }); }
  function noCode(md) { return md.replace(/```[\s\S]*?```/g, " "); }
  function countWords(md) {
    var t = noCode(noImages(md)).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
    return (t.match(/[A-Za-z0-9’'-]+/g) || []).length;
  }
  function links(md) {
    var t = noCode(noImages(md)).replace(/`[^`]*`/g, " "), out = [], re = /\[[^\]]+\]\(([^)\s]+)\)/g, m;
    while ((m = re.exec(t))) out.push(m[1]);
    return out;
  }

  function inline(text) {
    var codes = [];
    var t = esc(text.replace(/`([^`]+)`/g, function (_, c) { codes.push(esc(c)); return "\u0000" + (codes.length - 1) + "\u0000"; }));
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, label, u) {
      var url = u.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      if (url[0] === "/") return '<a href="' + attr(url) + '">' + label + "</a>";
      if (/^(https:\/\/|mailto:)/.test(url)) return '<a href="' + attr(url) + '"' + (/^https/.test(url) ? ' target="_blank" rel="noopener"' : "") + ">" + label + "</a>";
      return label;
    });
    t = t.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    t = t.replace(/(?<![\p{L}\p{N}_*])\*(?!\s)(.+?)(?<!\s)\*(?![\p{L}\p{N}_*])/gu, "<em>$1</em>");
    t = t.replace(/(?<![\p{L}\p{N}_])_(?!\s)(.+?)(?<!\s)_(?![\p{L}\p{N}_])/gu, "<em>$1</em>");
    return t.replace(/\u0000(\d+)\u0000/g, function (_, i) { return "<code>" + codes[+i] + "</code>"; });
  }

  var LI = /^(\s*)([-*]|\d+[.)])\s+(.*)$/, HR = /^(-{3,}|\*{3,})\s*$/, TSEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  function cells(ln) {
    ln = ln.trim();
    if (ln[0] === "|") ln = ln.slice(1);
    if (ln.slice(-1) === "|") ln = ln.slice(0, -1);
    return ln.split("|").map(function (c) { return c.trim(); });
  }
  function starts(L, i) {
    var ln = L[i];
    return ln.startsWith("```") || /^#{1,6}\s/.test(ln) || ln[0] === ">" || LI.test(ln) || HR.test(ln) || IMG.test(ln) || (ln.includes("|") && i + 1 < L.length && TSEP.test(L[i + 1]));
  }
  function kind(m) { return /\d/.test(m[0]) ? "ol" : "ul"; }

  /* `at` (optional) collects the first line of each block, so the app knows where a block sits in the text. */
  function render(md, ids, at) {
    ids = ids || {};
    var L = md.split("\n"), out = [], i = 0, m, j;
    while (i < L.length) {
      var ln = L[i];
      if (!ln.trim()) { i++; continue; }
      if (at) at[out.length] = i;
      if ((m = /^```\s*(\w*)\s*$/.exec(ln))) {
        j = i + 1;
        while (j < L.length && !/^```\s*$/.test(L[j])) j++;
        var code = esc(L.slice(i + 1, j).join("\n"));
        out.push(m[1] === "prompt"
          ? '<div class="pcode"><div class="pcode-bar"><span>Copy-and-paste prompt</span><button type="button" class="pcopy">Copy</button></div><pre><code>' + code + "</code></pre></div>"
          : "<pre><code>" + code + "</code></pre>");
        i = j + 1; continue;
      }
      if ((m = /^(#{2,4})\s+(.*?)\s*#*\s*$/.exec(ln))) {
        var base = slugify(m[2].replace(/[`*_\[\]()]/g, ""));
        ids[base] = (ids[base] || 0) + 1;
        out.push("<h" + m[1].length + ' id="' + (ids[base] === 1 ? base : base + "-" + ids[base]) + '">' + inline(m[2]) + "</h" + m[1].length + ">");
        i++; continue;
      }
      if (HR.test(ln)) { out.push("<hr>"); i++; continue; }
      if ((m = IMG.exec(ln))) {
        var wh = /-(\d+)x(\d+)\.\w+$/.exec(m[2]);
        out.push('<figure><img src="' + attr(m[2]) + '" alt="' + attr(m[1]) + '"' + (wh ? ' width="' + wh[1] + '" height="' + wh[2] + '"' : "") + ' loading="lazy">' + (m[3] ? "<figcaption>" + inline(m[3]) + "</figcaption>" : "") + "</figure>");
        i++; continue;
      }
      if (ln[0] === ">") {
        var inner = [];
        for (j = i; j < L.length && L[j][0] === ">"; j++) inner.push(L[j].replace(/^>\s?/, ""));
        out.push("<blockquote>" + render(inner.join("\n"), ids) + "</blockquote>");
        i = j; continue;
      }
      if (ln.includes("|") && i + 1 < L.length && TSEP.test(L[i + 1])) {
        var rows = [];
        for (j = i + 2; j < L.length && L[j].includes("|") && L[j].trim(); j++) rows.push(cells(L[j]));
        out.push('<div class="tbl"><table><thead><tr>' + cells(ln).map(function (c) { return "<th>" + inline(c) + "</th>"; }).join("") + "</tr></thead><tbody>" +
          rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + inline(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>");
        i = j; continue;
      }
      var first = LI.exec(ln);
      if (first) {
        var block = [];
        j = i;
        while (j < L.length) {
          if (!L[j].trim()) {
            var k = j + 1;
            while (k < L.length && !L[k].trim()) k++;
            if (k < L.length && (LI.test(L[k]) || L[k].startsWith("  "))) { j = k; continue; }
            break;
          }
          var lm = LI.exec(L[j]);
          if (lm && lm[1].length <= first[1].length && kind(lm[2]) !== kind(first[2])) break;
          if (lm || L[j][0] === " ") { block.push(L[j]); j++; } else break;
        }
        out.push(list(block)); i = j; continue;
      }
      var para = [];
      for (j = i; j < L.length && L[j].trim() && (j === i || !starts(L, j)); j++) para.push(L[j].trim());
      out.push("<p>" + inline(para.join(" ")) + "</p>");
      i = j;
    }
    return out.join("\n");
  }
  function list(block) {
    var f = LI.exec(block[0]), base = f[1].length, tag = kind(f[2]), items = [];
    block.forEach(function (ln) {
      var m = LI.exec(ln);
      if (m && m[1].length <= base) items.push({ text: [m[3]], sub: [] });
      else if (items.length) {
        var last = items[items.length - 1];
        if (m || last.sub.length) last.sub.push(ln); else last.text.push(ln.trim());
      }
    });
    return "<" + tag + ">" + items.map(function (it) {
      var sub = it.sub.length ? render(it.sub.map(function (s) { return s.startsWith(" ".repeat(base + 2)) ? s.slice(base + 2) : s.trimStart(); }).join("\n")) : "";
      return "<li>" + inline(it.text.join(" ")) + sub + "</li>";
    }).join("") + "</" + tag + ">";
  }

  /* Moves the one-line block (a picture) that starts at line `from` so that it comes before line `to`. */
  function moveLine(md, from, to) {
    var L = md.split("\n"), line = L[from], drop = from > 0 && !L[from - 1].trim() && from + 1 < L.length && !L[from + 1].trim() ? 2 : 1;
    var a = L.slice(0, Math.min(from, to)), b = L.slice(Math.max(from + drop, to));
    if (to > from) a = a.concat(L.slice(from + drop, to)); else b = L.slice(to, from).concat(L.slice(from + drop));
    a = a.join("\n").replace(/\s+$/, ""); b = b.join("\n").replace(/^\n+/, "");
    return ((a ? a + "\n\n" : "") + line + (b ? "\n\n" + b : "")).replace(/^\n+|\n+$/g, "");
  }

  /* ---------- the post file ---------- */
  function one(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function field(s) { s = one(s); return s.length > 1 && s[0] === s.slice(-1) && /["']/.test(s[0]) ? '"' + s + '"' : s; }
  function tidyBody(b) {
    b = String(b || "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "");
    var code = false; // the page title is the only level 1 heading
    return b.split("\n").map(function (l) { if (l.startsWith("```")) code = !code; return !code && /^# /.test(l) ? "#" + l : l; }).join("\n");
  }
  function buildFile(d) {
    var h = ["---", "title: " + field(d.title), "description: " + field(d.desc), "date: " + d.date, "category: " + d.cat, "pillar: " + d.pillar, "ai: " + (d.ai ? "true" : "false")];
    if (one(d.tags)) h.push("tags: " + field(d.tags));
    if (d.own) h.push("source: dave", "aihelp: " + (d.aihelp ? "true" : "false"));
    return h.join("\n") + "\n---\n\n" + tidyBody(d.body) + "\n";
  }
  function parseFile(raw) {
    var m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw.replace(/\r\n/g, "\n")), h = {};
    if (!m) throw new Error("This post has no header.");
    m[1].split("\n").forEach(function (l) {
      var i = l.indexOf(":"); if (i < 0) return;
      var v = l.slice(i + 1).trim();
      if (v.length > 1 && v[0] === v.slice(-1) && /["']/.test(v[0])) v = v.slice(1, -1);
      h[l.slice(0, i).trim().toLowerCase()] = v;
    });
    return { title: h.title || "", desc: h.description || "", date: h.date || "", cat: h.category || "", pillar: h.pillar || "", ai: h.ai === "true", tags: h.tags || "",
      own: (h.source || "").toLowerCase() === "dave", aihelp: h.aihelp === "true", body: m[2].replace(/^\n+|\n+$/g, "") };
  }

  /* Returns [{f: field to jump to, m: message}]. Same limits as _validate() in blog.py. */
  function check(d) {
    var R = d.own ? OWN : AGENT, out = [], add = function (f, m) { out.push({ f: f, m: m }); };
    var title = one(d.title), desc = one(d.desc), body = tidyBody(d.body), n = countWords(body), u = links(body);
    var range = function (f, name, len, r, unit) {
      if (!len) add(f, "Add " + name + ".");
      else if (len < r[0]) add(f, "Make " + name.replace(/^a /, "the ") + " longer: " + len + " of at least " + r[0] + " " + unit + ".");
      else if (len > r[1]) add(f, "Shorten " + name.replace(/^a /, "the ") + " by " + (len - r[1]) + " " + unit + ".");
    };
    range("title", "a title", Array.from(title).length, R.title, "characters");
    range("body", d.own ? "some text" : "a body", n, R.words, "words");
    if (d.cat !== "For Teachers" && d.cat !== "For Students") add("cat", "Choose who the post is for.");
    if (!PILLARS[d.pillar]) add("pillar", "Choose a topic.");
    range("desc", "a summary", Array.from(desc).length, R.desc, "characters");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.slug || "")) add("slug", "Add a web address using lowercase letters, numbers and hyphens.");
    if (noCode(noImages(body)).includes("![")) add("body", "A picture needs a line of its own, and must be added with the Picture button.");
    if (images(body).some(function (x) { return !x.alt.trim(); })) add("body", "Describe every picture: write a few words between ![ and ].");
    var todo = /\[Dave:[^\]]*\]?/i.exec(noCode(title + "\n" + desc + "\n" + body));
    if (todo) add("body", "Replace Claude’s note to you with your own words: " + todo[0].slice(0, 90));
    if ((body.match(/^```/gm) || []).length % 2) add("body", "A prompt box is not closed. End it with a line that has only ```.");
    u.forEach(function (x) { if (!/^(https:\/\/|mailto:|\/)/.test(x)) add("body", "The link “" + x + "” should start with https:// (or / for a page on your site)."); });
    if (!d.own) {
      var low = (title + " " + desc + " " + body).toLowerCase();
      BANNED.forEach(function (b) { if (low.includes(b)) add("body", "Automatic posts can’t use the phrase “" + b + "”."); });
      if (/—/.test(title + desc + body)) add("body", "Automatic posts can’t use long dashes (—).");
      if (/<[a-zA-Z/!]/.test(noCode(body))) add("body", "Automatic posts can’t include HTML.");
      if (u.filter(function (x) { return x[0] === "/"; }).length < 2) add("body", "Automatic posts need at least 2 links to pages on your site.");
      if (!u.some(function (x) { return x.startsWith("https://"); })) add("body", "Automatic posts need at least 1 link to an outside source.");
      if (!/^## /m.test(body)) add("body", "Automatic posts need at least one heading.");
    }
    return out;
  }

  root.MD = { render: render, check: check, buildFile: buildFile, parseFile: parseFile, countWords: countWords, links: links, images: images, moveLine: moveLine, slugify: slugify, one: one, esc: esc, attr: attr, PILLARS: PILLARS, OWN: OWN, AGENT: AGENT };
})(typeof window !== "undefined" ? window : globalThis);

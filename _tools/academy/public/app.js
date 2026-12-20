/* DaveNab Academy student portal. Plain JavaScript, no framework. All data comes from /api/*;
   every permission is checked on the server, the UI only mirrors it. */
(() => {
"use strict";
const $ = (s, r = document) => r.querySelector(s);
let main = $("#main");
const nav = $("#sidenav");
const state = { user: null, env: null };

// ---------- safe HTML templating: every ${value} is escaped unless wrapped in raw() ----------
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = (s) => new Raw(s);
const val = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join("") : v === false || v == null ? "" : esc(v));
const html = (strs, ...vals) => raw(strs.reduce((o, s, i) => o + s + (i < vals.length ? val(vals[i]) : ""), ""));

// ---------- API ----------
async function api(path, opts = {}) {
  const init = { method: opts.method || "GET", credentials: "same-origin", headers: { "X-DNA": "1" } };
  if (opts.body !== undefined) {
    if (opts.body instanceof FormData) init.body = opts.body;
    else { init.body = JSON.stringify(opts.body); init.headers["Content-Type"] = "application/json"; }
  }
  if (opts.beacon && navigator.sendBeacon) { /* keepalive fetch keeps the custom header, sendBeacon can't */ init.keepalive = true; }
  const res = await fetch(path, init);
  const data = res.headers.get("Content-Type")?.includes("json") ? await res.json() : {};
  if (!res.ok) { const e = new Error(data.message || friendly(data.error) || "Something went wrong."); e.status = res.status; e.code = data.error; e.data = data; throw e; }
  return data;
}
const friendly = (code) => ({ auth_required: "Please sign in.", forbidden: "You don't have permission for that.", not_found: "We couldn't find that.",
  locked: "This lesson is part of a premium course.", rate_limited: "Too many attempts. Please wait a few minutes.", csrf: "Please reload the page and try again." }[code]);

function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3200); }
const fmtTime = (s) => { s = Math.round(s || 0); const m = Math.floor(s / 60), x = s % 60; return `${m}:${String(x).padStart(2, "0")}`; };
const fmtDur = (s) => { s = Math.round(s || 0); if (s < 60) return `${s} sec`; const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "");
const money = (cents, cur) => (cents == null ? "" : new Intl.NumberFormat("en-AU", { style: "currency", currency: (cur || "aud").toUpperCase() }).format(cents / 100));
const isAdmin = () => state.user?.roles?.some((r) => ["admin", "editor"].includes(r));
const qs = () => new URLSearchParams(location.hash.split("?")[1] || "");
const bar = (p) => html`<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="Course completion"><span style="width:${Math.max(0, Math.min(100, p))}%"></span></div>`;

// Small, safe Markdown: headings, paragraphs, lists, bold, italics, links (https only).
function md(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>');
  return raw(String(text || "").split(/\n\s*\n/).map((b) => {
    if (/^#{1,3} /.test(b)) { const n = b.match(/^#+/)[0].length + 1; return `<h${n}>${inline(b.replace(/^#+ /, ""))}</h${n}>`; }
    if (/^- /m.test(b) && b.split("\n").every((l) => /^- /.test(l))) return `<ul>${b.split("\n").map((l) => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`;
    return `<p>${inline(b).replace(/\n/g, "<br>")}</p>`;
  }).join(""));
}

// ---------- icons (one consistent 24px stroke set) ----------
const ICONS = {
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V7M17 16v-8"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4.5l3 2"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  cards: '<rect x="3" y="7" width="13" height="13" rx="2"/><path d="M7 4h11a2 2 0 0 1 2 2v11"/><path d="M7.5 13.5h4"/>',
  note: '<path d="M5 4h10l4 4v12H5z"/><path d="M15 4v4h4M8.5 12.5h7M8.5 16h5"/>',
  bookmark: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 17h6M12 10v7"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.3 2.4c-.6.3-.9.8-.9 1.5v.4M12 17h.01"/>',
  logout: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  down: '<path d="m6 9 6 6 6-6"/>', left: '<path d="m15 6-6 6 6 6"/>', right: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  focus: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>',
  captions: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M10 10.5a2 2 0 1 0 0 3M16.5 10.5a2 2 0 1 0 0 3"/>',
  expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>', pen: '<path d="m14.5 5.5 4 4L9 19H5v-4z"/><path d="m13 7 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  flag: '<path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>', shield: '<path d="M12 3.5 19 6v6c0 4.4-3 7.4-7 8.5-4-1.1-7-4.1-7-8.5V6z"/>',
  sparkle: '<path d="M12 3.5 13.8 10 20.5 12l-6.7 2L12 20.5 10.2 14 3.5 12l6.7-2z"/>', mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m4 7 8 6 8-6"/>',
  collapse: '<path d="m14 7-5 5 5 5"/><path d="M4 4.5v15"/>', video: '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="m16 10.5 5-3v9l-5-3"/>',
};
const icon = (n, cls = "") => raw(`<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`);
const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "there";
const plural = (n, w, p = w + "s") => `${n} ${n === 1 ? w : p}`;
const mins = (m) => (!m ? "" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);
const isProd = () => state.env === "production";

// ---------- course cover design system ----------
// One editorial cover per skill: warm paper, the skill colour, a quiet motif and the skill name.
// These are development placeholders until real course artwork (cover_url) is supplied.
const SKILLS = {
  reading: { label: "Reading", c: "#2e7d5b", bg: "#e6efe8" }, writing: { label: "Writing", c: "#7b4aa3", bg: "#efe7f4" },
  listening: { label: "Listening", c: "#2f6fb0", bg: "#e6edf6" }, speaking: { label: "Speaking", c: "#b4553a", bg: "#f6e6df" },
  general: { label: "General English", c: "#3d6b6b", bg: "#e3eeec" }, academic: { label: "Academic English", c: "#1f3a5f", bg: "#e6ebf2" },
  grammar: { label: "Grammar", c: "#8a5a2b", bg: "#f3e9dc" }, vocabulary: { label: "Vocabulary", c: "#8a6800", bg: "#f6eed5" },
};
function skillOf(c) {
  const t = `${c.slug || ""} ${c.title || ""} ${c.category || ""}`.toLowerCase();
  const key = ["reading", "writing", "listening", "speaking", "grammar"].find((k) => t.includes(k)) || (t.includes("vocab") ? "vocabulary" : t.includes("academic") || t.includes("eap") ? "academic" : "general");
  const ielts = /ielts/.test(t) && ["reading", "writing", "listening", "speaking"].includes(key);
  return { key, label: (ielts ? "IELTS " : "") + SKILLS[key].label };
}
function motif(key, c) {
  const L = (x, y, w, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="7" rx="3.5" fill="${c}" opacity="${o}"/>`;
  switch (key) {
    case "reading": return `<rect x="196" y="58" width="150" height="180" rx="10" fill="#fff" opacity=".9"/><rect x="216" y="92" width="96" height="11" fill="#FFFF00"/>${[80, 96, 112, 128, 144, 160, 176, 192, 208].map((y, i) => L(216, y, [110, 96, 104, 86, 110, 70, 102, 90, 60][i], i === 1 ? 0.9 : 0.35)).join("")}`;
    case "writing": return `${[90, 120, 150, 180, 210].map((y) => `<line x1="190" y1="${y}" x2="350" y2="${y}" stroke="${c}" stroke-width="2" opacity=".25"/>`).join("")}<path d="M206 196c30-40 58 14 86-28s40-8 52-30" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/><path d="m330 70 22 22-60 60-28 6 6-28z" fill="${c}" opacity=".85"/>`;
    case "listening": return [40, 66, 92, 118].map((r, i) => `<path d="M222 ${150 - r}A${r} ${r} 0 0 1 222 ${150 + r}" fill="none" stroke="${c}" stroke-width="5" opacity="${1 - i * 0.2}" stroke-linecap="round"/>`).join("") + `<circle cx="222" cy="150" r="14" fill="${c}"/>`;
    case "speaking": return `<rect x="190" y="70" width="128" height="86" rx="20" fill="${c}" opacity=".9"/><path d="M214 156l-6 26 30-26z" fill="${c}" opacity=".9"/><rect x="250" y="130" width="112" height="74" rx="20" fill="#fff" stroke="${c}" stroke-width="4"/><path d="M336 204l8 22-28-22z" fill="#fff" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>${[214, 232, 250].map((x) => `<circle cx="${x + 20}" cy="113" r="5" fill="#fff"/>`).join("")}`;
    case "grammar": return `<text x="196" y="186" font-family="Georgia,serif" font-size="120" fill="${c}" opacity=".9">{ }</text><circle cx="276" cy="94" r="8" fill="${c}"/><path d="M276 102v26M276 128l-30 22M276 128l30 22" stroke="${c}" stroke-width="4" fill="none"/>`;
    case "vocabulary": return `<rect x="206" y="64" width="120" height="150" rx="12" fill="#fff" stroke="${c}" stroke-width="3" transform="rotate(-8 266 139)"/><rect x="226" y="80" width="120" height="150" rx="12" fill="#fff" stroke="${c}" stroke-width="3"/><text x="248" y="168" font-family="Georgia,serif" font-size="58" fill="${c}">Aa</text><rect x="246" y="184" width="64" height="7" rx="3.5" fill="#FFFF00"/>`;
    case "academic": return `<path d="M190 96 270 62l80 34-80 34z" fill="${c}"/><path d="M216 112v40c30 20 78 20 108 0v-40" fill="none" stroke="${c}" stroke-width="5"/><line x1="342" y1="100" x2="342" y2="150" stroke="${c}" stroke-width="4"/>${[180, 196, 212].map((y, i) => L(206, y + 10, [128, 104, 116][i], 0.3)).join("")}`;
    default: return `<circle cx="268" cy="146" r="78" fill="none" stroke="${c}" stroke-width="4"/><ellipse cx="268" cy="146" rx="34" ry="78" fill="none" stroke="${c}" stroke-width="3" opacity=".6"/><path d="M192 146h152M200 108h136M200 184h136" stroke="${c}" stroke-width="3" opacity=".6"/>`;
  }
}
function coverSvg(key, label, title) {
  const s = SKILLS[key] || SKILLS.general;
  return `<svg viewBox="0 0 400 225" role="img" aria-label="${esc(label)} course cover" preserveAspectRatio="xMidYMid slice"><rect width="400" height="225" fill="${s.bg}"/><rect x="0" y="0" width="160" height="225" fill="${s.c}" opacity=".06"/>
    <circle cx="380" cy="10" r="90" fill="${s.c}" opacity=".05"/>${motif(key, s.c)}<text x="24" y="44" font-family="system-ui,sans-serif" font-size="12" font-weight="700" letter-spacing="2" fill="${s.c}">DAVENAB ACADEMY</text>
    <text x="24" y="188" font-family="Georgia,serif" font-style="italic" font-size="26" fill="#1b2330">${esc(label.replace(/^IELTS /, ""))}</text><text x="24" y="208" font-family="system-ui,sans-serif" font-size="11" font-weight="600" fill="#1b2330" opacity=".6">${esc(/^IELTS/.test(label) ? "IELTS preparation" : "Course")}</text></svg>`;
}
function coverEl(c, { tag = true } = {}) {
  const sk = skillOf(c);
  if (c.cover_url && /^(https:\/\/|\/)/.test(c.cover_url)) return html`<figure class="cover"><img src="${c.cover_url}" alt="" loading="lazy"></figure>`;
  return html`<figure class="cover">${raw(coverSvg(sk.key, sk.label, c.title))}${tag && !isProd() ? html`<span class="cover-tag">Placeholder cover</span>` : ""}</figure>`;
}
// Circular progress (accessible: role=img with the value in words).
function ring(pct, { size = 150, stroke = 12, label = "completed", sub = "" } = {}) {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct || 0));
  return html`<div class="ring" role="img" aria-label="${p}% ${label}${sub ? `, ${sub}` : ""}" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
    <circle class="ring-fill" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - p / 100)).toFixed(1)}"/></svg>
    <div class="ring-label" aria-hidden="true"><strong>${p}%</strong><span>${label}</span></div></div>`;
}
const seg = (frac, n = 12) => html`<span class="seg" aria-hidden="true">${Array.from({ length: n }, (_, i) => html`<i class="${i < Math.round(Math.max(0, Math.min(1, frac)) * n) ? "on" : ""}"></i>`)}</span>`;
const empty = (ic, title, text, action = "") => html`<div class="empty">${icon(ic)}<strong>${title}</strong>${text ? html`<p>${text}</p>` : ""}${action}</div>`;
const stateDot = (st, locked) => locked ? html`<span class="state lock" title="Locked">${icon("lock")}<span class="sr">Locked</span></span>`
  : st === "completed" ? html`<span class="state done">${icon("check")}<span class="sr">Completed</span></span>` : st ? html`<span class="state part"><span class="sr">In progress</span></span>` : html`<span class="state"><span class="sr">Not started</span></span>`;
function accessBadge(c) {
  if (c.access === "full" && c.is_free) return html`<span class="badge badge-ok">Free</span>`;
  if (c.access === "full") return html`<span class="badge badge-ok">${icon("check", "ico-sm")} Full access</span>`;
  if (c.is_free) return html`<span class="badge badge-ok">Free with an account</span>`;
  if (c.preview_count || c.access === "preview") return html`<span class="badge badge-warn">Free preview</span>`;
  return html`<span class="badge">Premium</span>`;
}
function courseTarget(c) { return c.last_lesson ? `#/learn/${c.slug}/${c.last_lesson.slug}` : c.next ? `#/learn/${c.slug}/${c.next.slug}` : `#/course/${c.slug}`; }
function courseCard(c) {
  const p = c.progress || { percent: 0, completed: 0, total: c.lesson_count || 0 };
  const sk = skillOf(c);
  const started = p.completed > 0 || c.last_lesson;
  const label = started ? "Continue" : c.access === "full" ? "Start course" : "View course";
  return html`<article class="course-card">${coverEl(c)}<div class="body"><div class="meta"><span class="skill">${sk.label}</span>${p.est_minutes ? html`<span class="dot"></span><span>${mins(p.est_minutes)}</span>` : ""}<span class="dot"></span><span>${plural(p.total || c.lesson_count || 0, "lesson")}</span></div>
    <h3><a href="#/course/${c.slug}">${c.title}</a></h3>${c.subtitle ? html`<p class="small muted clamp" style="margin:0">${c.subtitle}</p>` : ""}
    ${state.user && p.total ? html`<div style="margin-top:6px">${bar(p.percent)}<p class="xs muted" style="margin:6px 0 0">${p.completed} of ${p.total} lessons · ${p.percent}%</p></div>` : ""}
    <div class="card-foot">${accessBadge(c)}<a class="btn btn-small ${started ? "btn-primary" : ""}" href="${courseTarget(c)}">${label}</a></div></div></article>`;
}

// Announcements: real notices only (empty in production until the owner adds some).
const ANNOUNCEMENTS = () => (isProd() ? [] : [{ title: "You're using a test version", body: "This is a development or staging copy with sample courses. Nothing you do here affects real accounts." }]);
// The teacher introduction on course pages. The owner can edit this text.
const INSTRUCTOR = { name: "Dave Nab", role: "Academic English teacher and speaking examiner",
  bio: "Dave has taught English to adults for more than fifteen years, including IELTS preparation and academic English. He has worked as a head teacher, an academic coordinator and an item writer, so his lessons focus on what examiners and universities actually look for." };

// ---------- navigation ----------
const NAV = [
  ["Learning", [["#/", "Overview", "home"], ["#/courses", "My courses", "book"], ["#/catalogue", "Explore courses", "compass"], ["#/progress", "My progress", "chart"], ["#/planner", "My IELTS Roadmap", "calendar"]]],
  ["Practice and revision", [["#/practice", "Practice history", "history"], ["#/mistakes", "Mistake review", "target", "mistakes"], ["#/vocab", "Vocabulary Studio", "cards", "vocab"]]],
  ["My library", [["#/notes", "Notes", "note"], ["#/bookmarks", "Bookmarks", "bookmark"], ["#/resources", "Resources", "file"]]],
  ["Account", [["#/account", "Profile and settings", "user"], ["#/billing", "Subscription", "card"], ["#/help", "Help and support", "help"]]],
];
const ADMIN_NAV = ["Admin", [["#/admin", "Admin overview", "shield"], ["#/admin/students", "Students", "user"], ["#/admin/courses", "Courses", "book"], ["#/admin/import", "Content import", "file"], ["#/admin/reports", "Lesson reports", "flag"], ["#/admin/log", "Audit log", "history"]]];
const GUEST_NAV = [["", [["#/catalogue", "Explore courses", "compass"], ["#/login", "Sign in", "user"], ["#/register", "Create account", "plus"], ["#/help", "Help and support", "help"]]]];
const BOTTOM = [["#/", "Overview", "home"], ["#/courses", "Courses", "book"], ["#/mistakes", "Review", "target"], ["#/vocab", "Words", "cards"]];
const navCounts = {};
const curHash = () => "#" + (location.hash.slice(1).split("?")[0] || "/");
const isActive = (href) => { const cur = curHash(); return href === cur || (href !== "#/" && href !== "#/admin" && cur.startsWith(href + "/")) || (href === "#/catalogue" && cur.startsWith("#/course/")); };
function renderNav() {
  const groups = state.user ? [...NAV, ...(isAdmin() ? [ADMIN_NAV] : [])] : GUEST_NAV;
  const link = ([h, t, ic, count]) => html`<li><a class="nav-link" href="${h}" data-tip="${t}" ${isActive(h) ? raw('aria-current="page"') : ""}>${icon(ic)}<span class="nav-label">${t}</span>${count && navCounts[count] ? html`<span class="nav-count" aria-label="${navCounts[count]} ${count === "vocab" ? "cards due" : "to review"}">${navCounts[count]}</span>` : ""}</a></li>`;
  nav.innerHTML = val(html`<a class="brand" href="${state.user ? "#/" : "#/catalogue"}" aria-label="DaveNab Academy home"><img src="/logo.svg" alt="" width="34" height="34"><span>DaveNab <b>Academy</b></span></a>
    ${groups.map(([g, items]) => html`${g ? html`<div class="nav-group">${g}</div>` : ""}<ul>${items.map(link)}</ul>`)}
    <div class="nav-foot">${state.user ? html`${state.planLabel ? html`<a class="plan-chip" href="#/billing"><small>Your plan</small><strong>${state.planLabel}</strong></a>` : ""}
      <ul><li><a class="nav-link" href="#/logout" data-tip="Sign out">${icon("logout")}<span class="nav-label">Sign out</span></a></li></ul>
      <p class="who">Signed in as ${state.user.name}</p>` : ""}
      <button class="nav-link collapse-btn" id="collapseBtn" data-tip="Expand menu" aria-pressed="${$("#app").classList.contains("nav-collapsed")}">${icon("collapse")}<span class="nav-label">Collapse menu</span></button></div>`);
  $("#collapseBtn").addEventListener("click", () => { const on = $("#app").classList.toggle("nav-collapsed"); try { localStorage.setItem("dna_nav", on ? "c" : ""); } catch {} renderNav(); });
  const bn = $("#bottomnav");
  bn.hidden = !state.user;
  if (state.user) bn.innerHTML = val(html`${BOTTOM.map(([h, t, ic]) => html`<a href="${h}" ${isActive(h) ? raw('aria-current="page"') : ""}>${icon(ic)}<span>${t}</span></a>`)}<button type="button" id="moreBtn" aria-controls="sidenav" aria-expanded="false">${icon("more")}<span>More</span></button>`);
  $("#moreBtn")?.addEventListener("click", () => openDrawer(true));
  $("#topSearch").hidden = !state.user;
  const av = $("#avatar"); av.hidden = !state.user; if (state.user) { av.textContent = initials(state.user.name); av.title = state.user.name; }
}
function openDrawer(open) {
  nav.classList.toggle("open", open); $("#scrim").classList.toggle("open", open);
  $("#menuBtn").setAttribute("aria-expanded", open); $("#moreBtn")?.setAttribute("aria-expanded", open);
  if (open) nav.querySelector("a")?.focus();
}
try { if (localStorage.getItem("dna_nav") === "c") $("#app").classList.add("nav-collapsed"); } catch {}
$("#menuBtn").addEventListener("click", () => openDrawer(!nav.classList.contains("open")));
$("#scrim").addEventListener("click", () => openDrawer(false));
nav.addEventListener("click", (e) => { if (e.target.closest("a")) openDrawer(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("open")) { openDrawer(false); $("#menuBtn").focus(); } });
$("#topSearch").addEventListener("submit", (e) => { e.preventDefault(); const q = $("#tsq").value.trim(); if (q) location.hash = `#/search?q=${encodeURIComponent(q)}`; });
window.addEventListener("scroll", () => $("#topbar").classList.toggle("scrolled", window.scrollY > 4), { passive: true });

function view(title, content) {
  document.title = `${title} · DaveNab Academy`;
  main.innerHTML = val(content);
  main.firstElementChild?.classList.add("fade-in");
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
const pageHead = (title, sub = "", actions = "") => html`<div class="page-head"><div><h1>${title}</h1>${sub ? html`<p class="muted">${sub}</p>` : ""}</div>${actions ? html`<div class="row">${actions}</div>` : ""}</div>`;
const errorBox = (e) => html`<div class="error" role="alert">${e.message}</div>`;
function setBusy(form, busy) { form.querySelectorAll("button, input, select, textarea").forEach((x) => (x.disabled = busy)); }

// Generic form submit with error display.
function bindForm(sel, handler) {
  const form = typeof sel === "string" ? $(sel) : sel;
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const out = form.querySelector(".form-msg");
    if (out) out.innerHTML = "";
    const data = Object.fromEntries(new FormData(form));
    form.querySelectorAll("input[type=checkbox]").forEach((c) => { if (c.name && !c.dataset.multi) data[c.name] = c.checked; });
    setBusy(form, true);
    try { await handler(data, form); }
    catch (err) { if (out) { out.innerHTML = val(errorBox(err)); out.querySelector("[role=alert]")?.focus?.(); } else toast(err.message); }
    finally { if (document.body.contains(form)) setBusy(form, false); }
  });
}
// Accessible confirm dialog (native <dialog>), falling back to window.confirm where <dialog> isn't supported.
function confirmBox(title, text, okLabel = "Confirm", danger = false) {
  const d = document.createElement("dialog");
  if (typeof d.showModal !== "function") return Promise.resolve(window.confirm(`${title}\n\n${text}`));
  d.className = "modal";
  d.innerHTML = val(html`<form method="dialog" class="modal-body"><h2 style="font-size:1.15rem">${title}</h2><p class="muted">${text}</p>
    <div class="modal-actions"><button value="cancel">Cancel</button><button value="ok" class="${danger ? "btn-danger" : "btn-primary"}">${okLabel}</button></div></form>`);
  document.body.append(d); d.showModal();
  return new Promise((ok) => d.addEventListener("close", () => { ok(d.returnValue === "ok"); d.remove(); }, { once: true }));
}
// Learning preferences: applied on this device; saved to the account when signed in.
function applyPrefs(p = {}) {
  const root = document.documentElement;
  if (p.reading_size) root.dataset.size = p.reading_size;
  root.dataset.motion = p.reduce_motion ? "reduce" : "";
  try { if (p.playback_rate) localStorage.setItem("dna_rate", String(p.playback_rate)); if (p.reading_size) localStorage.setItem("dna_size", p.reading_size); } catch {}
}
async function savePrefs(patch) {
  state.prefs = { ...(state.prefs || {}), ...patch }; applyPrefs(state.prefs);
  if (state.user) { try { const r = await api("/api/study/prefs", { method: "PUT", body: patch }); state.prefs = r.prefs; } catch {} }
}
try { const s = localStorage.getItem("dna_size"); if (s) document.documentElement.dataset.size = s; } catch {}

// ---------- auth pages ----------
async function pageLogin() {
  let demo = [];
  try { demo = (await api("/api/auth/demo")).demo; } catch {}
  view("Sign in", html`<div class="form stack"><h1>Sign in</h1>
    <form id="f" novalidate><label for="em">Email</label><input id="em" name="email" type="email" autocomplete="email" required>
    <label for="pw">Password</label><input id="pw" name="password" type="password" autocomplete="current-password" required>
    <div class="form-msg"></div><p style="margin-top:16px"><button class="btn-primary">Sign in</button></p></form>
    <p><a href="#/forgot">Forgot your password?</a> · <a href="#/register">Create an account</a></p>
    <p id="resend" hidden><button class="link" data-act="resend">Send a new confirmation link</button></p>
    ${demo.length ? html`<div class="card"><h2>Demo accounts (development and staging only)</h2><p class="small muted">These accounts hold sample data only and can't be used in production.</p>
      <div class="row">${demo.map((d) => html`<button class="btn-small" data-act="demo" data-email="${d.email}">${d.name}</button>`)}</div></div>` : ""}</div>`);
  bindForm("#f", async (d) => {
    let r;
    try { r = await api("/api/auth/login", { method: "POST", body: d }); }
    catch (e) { if (e.code === "unverified") { $("#resend").hidden = false; $("#resend").dataset.email = d.email; } throw e; }
    if (r.two_factor) return pageSecondStep(r.challenge);
    await afterLogin();
  });
  main.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    if (b.dataset.act === "demo") { await api("/api/auth/demo", { method: "POST", body: { email: b.dataset.email } }); await afterLogin(); }
    if (b.dataset.act === "resend") { await api("/api/auth/resend-verification", { method: "POST", body: { email: $("#resend").dataset.email } }); toast("If needed, a new link is on its way."); }
  }, { once: false });
}
function pageSecondStep(challenge) {
  view("Two-step sign-in", html`<div class="form stack"><h1>Enter your sign-in code</h1>
    <p>Open your authenticator app and type the 6-digit code for DaveNab Academy.</p>
    <form id="tf" novalidate><label for="tc">6-digit code</label><input id="tc" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="7" required>
    <details><summary>Lost your phone? Use a recovery code</summary><label for="rc">Recovery code</label><input id="rc" name="recovery_code" autocomplete="off" maxlength="20"></details>
    <div class="form-msg"></div><p style="margin-top:16px"><button class="btn-primary">Continue</button></p></form>
    <p class="small muted">The code changes every 30 seconds. After 5 wrong tries, sign in again with your password.</p></div>`);
  $("#tc")?.focus();
  bindForm("#tf", async (d) => { await api("/api/auth/2fa", { method: "POST", body: { challenge, code: d.code, recovery_code: d.recovery_code } }); await afterLogin(); });
}

// Cloudflare Turnstile bot check, shown only when the server has a site key (TURNSTILE_SITE_KEY + TURNSTILE_SECRET).
let tsLoad;
async function turnstileInto(form) {
  const key = state.config?.turnstile_site_key; if (!key || !form) return;
  const box = document.createElement("div"); box.className = "ts-box"; form.querySelector(".form-msg")?.before(box);
  tsLoad = tsLoad || new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; sc.onload = ok; sc.onerror = no; document.head.append(sc); });
  try { await tsLoad; window.turnstile.render(box, { sitekey: key, callback: (t) => { form.dataset.ts = t; }, "expired-callback": () => { form.dataset.ts = ""; } }); } catch { /* the server will say if the check is missing */ }
}
const withTs = (form, d) => ({ ...d, turnstile: form.dataset.ts || "" });

async function afterLogin() {
  await loadMe();
  let next = null; try { next = sessionStorage.getItem("dna_next"); sessionStorage.removeItem("dna_next"); } catch {}
  // Go back to the page the student asked for (internal hash routes only); onboarding stays optional.
  const safeNext = next && /^#\/[\w\-/%.?=&]*$/.test(next) && !/^#\/(login|logout|register|forgot|reset)/.test(next) ? next : null;
  location.hash = state.user?.staff_needs_two_factor ? "#/account" : safeNext || (state.user && !state.user.onboarding?.completed_at && !isAdmin() ? "#/welcome" : "#/");
}

function pageRegister() {
  view("Create account", html`<div class="form"><h1>Create your account</h1>
    <form id="f" novalidate><label for="nm">Your name</label><input id="nm" name="name" autocomplete="name" required maxlength="80">
    <label for="em">Email</label><input id="em" name="email" type="email" autocomplete="email" required>
    <label for="pw">Password <span class="hint">(at least 10 characters)</span></label><input id="pw" name="password" type="password" autocomplete="new-password" minlength="10" required>
    <label class="check"><input type="checkbox" name="accept_terms" required> <span>I agree to the <a href="#/help">terms of use and privacy policy</a> (drafts, still to be reviewed).</span></label>
    <label class="check"><input type="checkbox" name="marketing_emails"> <span>Email me about new courses (optional).</span></label>
    <div class="form-msg"></div><p style="margin-top:16px"><button class="btn-primary">Create account</button></p></form>
    <p>Already have an account? <a href="#/login">Sign in</a></p></div>`);
  turnstileInto($("#f"));
  bindForm("#f", async (d, f) => {
    const r = await api("/api/auth/register", { method: "POST", body: withTs(f, d) });
    view("Check your email", html`<div class="form"><h1>Check your email</h1><p>${r.message}</p><p class="muted">The link works for 24 hours. Then come back and <a href="#/login">sign in</a>.</p></div>`);
  });
}
async function pageToken(kind) {
  const token = qs().get("token");
  const ep = { verify: "/api/auth/verify", "confirm-email": "/api/auth/confirm-email" }[kind];
  try { await api(ep, { method: "POST", body: { token } });
    if (kind === "confirm-email") { state.user = null; renderNav(); }
    view("Done", html`<div class="form"><h1>${kind === "verify" ? "Email confirmed" : "Email changed"}</h1><p>${kind === "verify" ? "You can now" : "For your security we've signed you out on every device. Please"} <a href="#/login">sign in</a>${kind === "verify" ? "" : " with your new email"}.</p></div>`); }
  catch (e) { view("Link problem", html`<div class="form"><h1>That link didn't work</h1>${errorBox(e)}<p><a href="#/login">Go to sign in</a></p></div>`); }
}
function pageForgot() {
  view("Forgot password", html`<div class="form"><h1>Reset your password</h1><form id="f" novalidate><label for="em">Email</label><input id="em" name="email" type="email" autocomplete="email" required>
    <div class="form-msg"></div><p style="margin-top:16px"><button class="btn-primary">Send reset link</button></p></form></div>`);
  turnstileInto($("#f"));
  bindForm("#f", async (d, f) => { const r = await api("/api/auth/forgot", { method: "POST", body: withTs(f, d) }); view("Check your email", html`<div class="form"><h1>Check your email</h1><p>${r.message}</p></div>`); });
}
function pageReset() {
  view("New password", html`<div class="form"><h1>Choose a new password</h1><form id="f" novalidate><label for="pw">New password <span class="hint">(at least 10 characters)</span></label>
    <input id="pw" name="password" type="password" autocomplete="new-password" required minlength="10"><div class="form-msg"></div><p style="margin-top:16px"><button class="btn-primary">Save password</button></p></form></div>`);
  bindForm("#f", async (d) => { await api("/api/auth/reset", { method: "POST", body: { token: qs().get("token"), password: d.password } });
    view("Password saved", html`<div class="form"><h1>Password saved</h1><p>You've been signed out on every device. <a href="#/login">Sign in</a> with your new password.</p></div>`); });
}

// ---------- onboarding ----------
// ---------- dashboard ----------
// Weekly study tasks: deterministic rules on the student's real activity (no AI, no invented numbers).
function weeklyTasks(d, h) {
  const t = [], c = d.continue;
  if (c) t.push({ label: "Continue your current lesson", why: c.last_lesson.title, href: `#/learn/${c.slug}/${c.last_lesson.slug}`, done: c.last_lesson.status === "completed" });
  else if (d.courses[0]?.next) t.push({ label: "Start your first lesson", why: d.courses[0].next.title, href: `#/learn/${d.courses[0].slug}/${d.courses[0].next.slug}`, done: false });
  const target = Math.max(1, h.plan?.this_week?.lessons || 2);
  t.push({ label: `Finish ${plural(target, "lesson")} this week`, why: h.roadmap?.active ? "From your roadmap" : "A starting goal until you confirm a plan", href: "#/planner", frac: h.week.lessons_completed / target, val: `${Math.min(h.week.lessons_completed, target)} of ${target}`, done: h.week.lessons_completed >= target });
  if (h.mistakes_open) t.push({ label: "Review your incorrect answers", why: `${plural(h.mistakes_open, "question")} to look at again`, href: "#/mistakes", done: false });
  else if (d.stats.quiz_attempts) t.push({ label: "Review your incorrect answers", why: "Nothing to review right now", href: "#/mistakes", done: true });
  else t.push({ label: "Try a practice activity", why: "Check your answers to see what to review", href: c ? `#/learn/${c.slug}/${(c.next || c.last_lesson).slug}` : "#/catalogue", done: false });
  const v = h.vocab_studio || { total: h.vocab.total, due_now: 0, reviews_today: 0 };
  if (v.total < 3) t.push({ label: "Save 3 useful words or phrases", why: "Select words in a reading passage and choose Save word", href: "#/vocab", frac: v.total / 3, val: `${v.total} of 3`, done: false });
  else t.push({ label: "Review your vocabulary cards", why: v.due_now ? `${plural(v.due_now, "card")} due now` : v.reviews_today ? `${plural(v.reviews_today, "card")} reviewed today` : "Nothing due right now", href: v.due_now ? "#/vocab/review" : "#/vocab", done: !v.due_now });
  const m = Math.round(h.week.engaged_sec / 60), tm = h.week.target_minutes;
  t.push({ label: "Reach your weekly study time", why: "Recorded while a lesson is playing or in use", href: "#/planner", frac: m / tm, val: `${m} of ${tm} min`, done: m >= tm });
  return t;
}
async function pageDashboard() {
  const [d, h] = await Promise.all([api("/api/dashboard"), api("/api/home").catch(() => null)]);
  const H = h || { week: { engaged_sec: 0, lessons_completed: 0, target_minutes: 150 }, vocab: { total: 0, to_review: 0 }, mistakes_open: 0, plan: null, recent_notes: [], recent_bookmarks: [] };
  navCounts.mistakes = H.mistakes_open || 0; navCounts.vocab = H.vocab_studio?.due_now || 0; renderNav();
  const R = H.roadmap, V = H.vocab_studio;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const c = d.continue, ob = d.onboarding || {};
  const tot = d.courses.reduce((a, x) => ({ done: a.done + (x.progress?.completed || 0), all: a.all + (x.progress?.total || 0) }), { done: 0, all: 0 });
  const pct = tot.all ? Math.round((tot.done / tot.all) * 100) : 0;
  const examDays = R ? R.exam_days_left : H.plan?.exam_days_left;
  const lead = c ? `You're ${c.progress.percent}% of the way through ${c.title}. Pick up where you left off.` : d.courses.length ? "Your courses are ready when you are." : "Start with a free preview lesson to see how the academy works.";
  const days = Array.from({ length: 7 }, (_, i) => { const dt = new Date(Date.now() - (6 - i) * 86400000); const k = dt.toISOString().slice(0, 10); return { k, label: dt.toLocaleDateString("en-AU", { weekday: "short" }), row: d.week.find((w) => w.day === k), today: i === 6 }; });
  const maxSec = Math.max(60, ...days.map((x) => x.row?.sec || 0));
  const tasks = weeklyTasks(d, H);
  const ann = ANNOUNCEMENTS();
  const nextUp = c?.next && c.next.slug !== c.last_lesson.slug ? { ...c.next, course: c } : null;
  const week = H.plan?.this_week;
  view("Overview", html`<div>
    <div class="welcome"><span class="avatar avatar-lg" aria-hidden="true">${initials(state.user.name)}</span><div><h1>${greet}, <span class="serif">${firstName(state.user.name)}</span></h1><p>${lead}</p></div></div>
    ${R && !R.profile_completed ? html`<div class="alert" style="margin-bottom:16px"><p><strong>Get a study plan made for you.</strong> Tell us your goal, your exam date and your study time, and we'll recommend a plan you can confirm or change. <a href="#/profile">Set up my learning profile</a></p></div>`
      : !R && !ob.completed_at ? html`<div class="alert" style="margin-bottom:16px"><p><strong>Tell us your goal.</strong> <a href="#/welcome">Answer the questions</a></p></div>` : ""}
    <div class="dash">
      <section class="card span-2" aria-labelledby="cl">${c ? html`<div class="continue">${coverEl(c)}
        <div><span class="eyebrow">Continue learning</span><h2 id="cl">${c.title}</h2>
          <p class="muted" style="margin-bottom:12px">${H.outline?.module_title ? html`${H.outline.module_title} · ` : ""}<strong style="color:var(--text)">${c.last_lesson.title}</strong>${c.last_lesson.position_sec > 5 ? html` · from ${fmtTime(c.last_lesson.position_sec)}` : ""}</p>
          ${bar(c.progress.percent)}<p class="small muted" style="margin:8px 0 14px">${c.progress.completed} of ${c.progress.total} lessons complete · ${c.progress.percent}%${H.outline?.remaining_minutes ? ` · about ${mins(H.outline.remaining_minutes)} left${H.outline.minutes_known ? "" : " (some lessons have no time yet)"}` : ""}</p>
          <div class="row"><a class="btn btn-primary" href="#/learn/${c.slug}/${c.last_lesson.slug}">${icon("play")} Resume lesson</a>${nextUp ? html`<a class="btn" href="#/learn/${c.slug}/${nextUp.slug}">Next: ${nextUp.title}</a>` : ""}</div></div></div>`
      : html`<div class="spread"><div><span class="eyebrow">Start learning</span><h2 id="cl">Find your first course</h2><p class="muted">Free preview lessons are open to every account.</p></div><a class="btn btn-primary" href="#/catalogue">${icon("compass")} Explore courses</a></div>`}</section>

      <section class="card" aria-labelledby="lp"><div class="card-head"><h2 id="lp">Learning progress</h2><a class="small" href="#/progress">Details</a></div>
        <div class="progress-card"><dl class="kv">
          <dt>Courses</dt><dd>${d.courses.length}</dd>
          <dt>Lessons completed</dt><dd>${tot.done} / ${tot.all}</dd>
          <dt>Practice accuracy</dt><dd>${d.stats.practice_percent == null ? "No practice yet" : d.stats.practice_percent + "%"}</dd>
          <dt>Practice activities</dt><dd>${d.stats.quiz_attempts}</dd>
          <dt>Study time this week</dt><dd>${fmtDur(H.week.engaged_sec)}</dd></dl>
          ${ring(pct, { size: 144, label: "of lessons done" })}</div>
        <h3 class="small muted" style="margin:16px 0 0;font-weight:600">Last 7 days</h3>
        ${d.week.length ? html`<div class="week" role="img" aria-label="Recorded study time: ${days.map((x) => `${x.label} ${fmtDur(x.row?.sec || 0)}`).join(", ")}">${days.map((x) => html`<div class="${x.today ? "today" : ""}"><i style="height:${Math.round(((x.row?.sec || 0) / maxSec) * 80)}%"></i>${x.label}</div>`)}</div>`
          : html`<p class="small muted" style="margin:8px 0 0">No study time recorded in the last 7 days yet. Time is recorded while a lesson video or audio plays.</p>`}</section>

      <section class="card" aria-labelledby="wt"><div class="card-head"><h2 id="wt">Weekly tasks</h2><span class="small muted">${tasks.filter((x) => x.done).length} of ${tasks.length} done</span></div>
        <ul class="tasks">${tasks.map((x) => html`<li class="task ${x.done ? "done" : ""}"><span class="tick">${x.done ? icon("check", "ico-sm") : ""}<span class="sr">${x.done ? "Done" : "To do"}</span></span>
          <span><a href="${x.href}">${x.label}</a><span class="why">${x.why}</span></span>${x.frac != null ? html`<span class="row" style="gap:8px"><span class="xs muted">${x.val}</span>${seg(x.frac, 10)}</span>` : html`<span></span>`}</li>`)}</ul></section>

      <section class="span-2" aria-labelledby="mc"><div class="section-title"><h2 id="mc">My courses</h2>${d.courses.length > 1 ? html`<a class="small" href="#/courses">See all ${d.courses.length}</a>` : html`<a class="small" href="#/catalogue">Explore courses</a>`}</div>
        ${d.courses.length ? html`<div class="grid">${d.courses.slice(0, 3).map((x) => courseCard(x))}</div>` : empty("book", "No courses yet", "Courses you open or join will appear here.", html`<a class="btn btn-primary" href="#/catalogue">Explore courses</a>`)}</section>

      <section class="card" aria-labelledby="ug"><div class="card-head"><h2 id="ug">My IELTS Roadmap</h2><a class="small" href="#/planner">${R?.active ? "Open roadmap" : R?.draft ? "Review your plan" : "Make a plan"}</a></div>
        ${examDays != null && examDays >= 0 || R?.target_overall ? html`<p class="small" style="margin-bottom:10px">${examDays != null && examDays >= 0 ? html`<span class="badge badge-ink">${icon("calendar", "ico-sm")} Exam in ${plural(examDays, "day")}</span> ` : ""}${R?.target_overall ? html`<span class="badge badge-line">Target band ${R.target_overall}</span>` : ""}</p>` : ""}
        ${R?.active ? html`${R.suggestion?.reason === "missed" ? html`<div class="alert" style="margin-bottom:10px"><p class="small">You missed ${plural(R.suggestion.count, "planned lesson")}. <a href="#/planner">Reschedule</a></p></div>` : ""}
          <p class="small muted" style="margin:0 0 6px">${R.today ? "Today" : R.next ? `Next study day: ${dayName(R.next.date)}` : "Plan complete"} · ${R.lessons_done} of ${plural(R.lessons_total, "lesson")} done</p>
          ${(R.today || R.next) ? html`<ul class="tasks">${(R.today || R.next).tasks.map((x) => taskLine(x, R.today ? V : null))}</ul>` : html`<p class="small"><a href="#/planner">Make a new plan</a></p>`}`
          : html`<p class="muted small">${R?.draft ? "Your recommended plan is ready. It starts only when you confirm it." : "We'll recommend a plan from your goal, your study time and the lessons you can open. Nothing is scheduled until you confirm it."}</p>
          <p><a class="btn btn-small ${R?.draft ? "btn-primary" : ""}" href="#/planner${R?.draft ? "" : "?make=1"}">${R?.draft ? "Review my plan" : "Recommend a plan"}</a></p>`}</section>

      <section class="card" aria-labelledby="vsd"><div class="card-head"><h2 id="vsd">Vocabulary Studio</h2><a class="small" href="#/vocab">All words</a></div>
        ${V?.total ? html`<div class="vs-stats compact">${[["Saved", V.total], ["Due now", V.due_now], ["Mastered", V.mastered]].map(([k, n]) => html`<div><div class="stat">${n}</div><div class="xs muted">${k}</div></div>`)}</div>
          <p class="row" style="margin-top:12px">${V.due_now ? html`<a class="btn btn-primary btn-small" href="#/vocab/review">${icon("cards", "ico-sm")} Start review</a>` : html`<span class="small muted">Nothing due right now.</span> <a class="btn btn-small" href="#/vocab/practice?mode=${V.total >= 4 ? "mcq" : "context"}">Practise</a>`}</p>`
          : html`<p class="muted small">Select a word in any reading passage and choose Save word. It's saved with its sentence and comes back as a flashcard.</p>`}</section>

      <section class="card" aria-labelledby="rn"><div class="card-head"><h2 id="rn">Recent notes and bookmarks</h2><a class="small" href="#/notes">All notes</a></div>
        ${H.recent_notes.length || H.recent_bookmarks.length ? html`<ul class="mini-list">${H.recent_notes.map((n) => html`<li><span>${icon("note", "ico-sm")}</span><span style="flex:1"><a class="small strong" href="#/learn/${n.course_slug}/${n.lesson_slug}">${n.lesson_title}</a><span class="small muted clamp">${n.body}</span></span></li>`)}
          ${H.recent_bookmarks.map((b) => html`<li><span>${icon("bookmark", "ico-sm")}</span><span style="flex:1"><a class="small strong" href="#/learn/${b.course_slug}/${b.lesson_slug}">${b.lesson_title}</a><span class="small muted">${b.label || (b.video_ts >= 0 ? `Moment at ${fmtTime(b.video_ts)}` : "Lesson bookmark")}</span></span></li>`)}</ul>`
          : html`<p class="muted small">Notes and bookmarks you add in lessons will appear here.</p>`}</section>

      ${ann.length ? html`<section class="card span-2" aria-labelledby="an"><h2 id="an">Announcements</h2>${ann.map((a) => html`<div class="alert alert-info"><p><strong>${a.title}.</strong> ${a.body}</p></div>`)}</section>` : ""}
    </div></div>`);
}

async function pageMyCourses() {
  const d = await api("/api/dashboard");
  view("My courses", html`<div>${pageHead("My courses", d.courses.length ? `${plural(d.courses.length, "course")} you've opened or have access to.` : "")}
    ${d.courses.length ? html`<div class="grid">${d.courses.map((c) => courseCard(c))}</div>` : empty("book", "No courses yet", "Open a course from the catalogue and it will appear here.", html`<a class="btn btn-primary" href="#/catalogue">Explore courses</a>`)}</div>`);
}

async function pageCatalogue() {
  const d = await api("/api/catalogue");
  const p = qs(), q = (p.get("q") || "").toLowerCase(), cat = p.get("skill") || "", acc = p.get("access") || "";
  const skills = [...new Map(d.courses.map((c) => { const s = skillOf(c); return [s.key, s.label]; })).entries()];
  const shown = d.courses.filter((c) => (!cat || skillOf(c).key === cat) && (!q || `${c.title} ${c.subtitle} ${c.description}`.toLowerCase().includes(q))
    && (!acc || (acc === "free" ? c.is_free || c.preview_count : c.access === "full")));
  const link = (k, v) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); const s = n.toString(); return `#/catalogue${s ? "?" + s : ""}`; };
  view("Explore courses", html`<div>${pageHead("Explore courses", "Structured courses with video lessons, guided practice and feedback on every answer.")}
    <div class="filters"><form class="search" id="cs" role="search">${icon("search")}<label class="sr" for="csq">Search courses</label><input id="csq" name="q" type="search" placeholder="Search courses" value="${p.get("q") || ""}"></form>
      ${skills.length > 1 ? html`<div class="chips" aria-label="Filter by skill"><a class="chip" href="${link("skill", "")}" aria-pressed="${!cat}">All</a>${skills.map(([k, l]) => html`<a class="chip" href="${link("skill", k)}" aria-pressed="${cat === k}">${l}</a>`)}</div>` : ""}
      ${state.user ? html`<label class="sr" for="cacc">Access</label><select id="cacc" style="width:auto;border-radius:999px"><option value="">All courses</option><option value="free" ${acc === "free" ? raw("selected") : ""}>Free or free preview</option><option value="mine" ${acc === "mine" ? raw("selected") : ""}>Courses I can open fully</option></select>` : ""}</div>
    ${shown.length ? html`<div class="grid">${shown.map((c) => courseCard({ ...c, progress: c.progress ? { ...c.progress } : { percent: 0, completed: 0, total: c.lesson_count, est_minutes: 0 } }))}</div>`
      : d.courses.length ? empty("search", "No courses match", "Try another word or remove a filter.", html`<a class="btn" href="#/catalogue">Show all courses</a>`)
      : empty("compass", "New courses are on the way", "Courses appear here as soon as they're published.")}
    <p class="small muted" style="margin-top:20px">Only published courses are listed. Courses still in preparation are not shown or sold.</p></div>`);
  $("#cs").addEventListener("submit", (e) => { e.preventDefault(); location.hash = link("q", $("#csq").value.trim()); });
  $("#cacc")?.addEventListener("change", (e) => (location.hash = link("access", e.target.value)));
}

// "What you'll learn" comes from a list under a heading with "learn" in the course description (no manifest change needed).
function splitOutcomes(desc) {
  const blocks = String(desc || "").split(/\n\s*\n/);
  const i = blocks.findIndex((b) => /^#{1,3} .*learn/i.test(b.trim()));
  if (i < 0) return { rest: desc, outcomes: [] };
  let list = blocks[i].split("\n").slice(1).filter((l) => /^- /.test(l));
  let j = i + 1;
  if (!list.length && blocks[j] && blocks[j].split("\n").every((l) => /^- /.test(l))) { list = blocks[j].split("\n"); j++; }
  return { rest: [...blocks.slice(0, i), ...blocks.slice(j)].join("\n\n"), outcomes: list.map((l) => l.replace(/^- /, "")) };
}
async function pageCourse(slug) {
  const d = await api(`/api/courses/${encodeURIComponent(slug)}`);
  const c = d.course, sk = skillOf(c);
  const all = d.modules.flatMap((m) => m.lessons);
  const totalMin = all.reduce((t, l) => t + (l.est_minutes || 0), 0);
  const previews = all.filter((l) => l.is_preview && !l.locked);
  const { rest, outcomes } = splitOutcomes(c.description);
  const curIdx = d.modules.findIndex((m) => m.lessons.some((l) => l.slug === d.next?.slug));
  const cta = d.next ? html`<a class="btn btn-primary" href="#/learn/${c.slug}/${d.next.slug}">${icon("play")} ${d.progress?.completed ? "Continue" : "Start"}: ${d.next.title}</a>`
    : !state.user ? html`<a class="btn btn-primary" href="#/register">Create a free account</a>` : d.progress?.total && d.progress.completed === d.progress.total ? html`<span class="badge badge-ok">${icon("check", "ico-sm")} Course completed</span>` : "";
  view(c.title, html`<div class="stack">
    <p class="crumb"><a href="#/catalogue">Explore courses</a>${icon("right", "ico-sm")}<span>${c.title}</span></p>
    <div class="course-hero"><div>
      <span class="eyebrow">${sk.label}</span><h1>${c.title} ${c.is_demo ? html`<span class="badge">Sample material</span>` : ""}</h1>${c.subtitle ? html`<p class="lede">${c.subtitle}</p>` : ""}
      <div class="facts"><div class="fact"><strong>${d.modules.length}</strong><span>${d.modules.length === 1 ? "module" : "modules"}</span></div><div class="fact"><strong>${all.length}</strong><span>lessons</span></div>
        ${totalMin ? html`<div class="fact"><strong>${mins(totalMin)}</strong><span>estimated time</span></div>` : ""}${c.level ? html`<div class="fact"><strong>${c.level}</strong><span>level</span></div>` : ""}
        ${previews.length ? html`<div class="fact"><strong>${previews.length}</strong><span>free ${previews.length === 1 ? "preview" : "previews"}</span></div>` : ""}</div>
      <div class="row">${cta}${previews.length && !d.progress?.completed ? html`<a class="btn" href="#/learn/${c.slug}/${previews[0].slug}">${icon("video")} Watch a free preview</a>` : ""}</div>
      ${c.access === "preview" ? html`<p class="small muted" style="margin-top:12px">${state.user ? html`Free preview lessons are open to you. The full course needs a subscription. <a href="#/billing">See your subscription</a>` : html`<a href="#/register">Create a free account</a> to open the preview lessons and save your progress.`}</p>` : ""}
    </div>
    <aside class="card" style="padding:12px">${coverEl(c)}${d.progress ? html`<div style="padding:12px 6px 4px">${bar(d.progress.percent)}<p class="small muted" style="margin:8px 0 0">${d.progress.completed} of ${d.progress.total} lessons complete · ${d.progress.percent}%</p></div>` : ""}
      <div style="padding:10px 6px 2px">${accessBadge({ ...c, preview_count: previews.length })}</div></aside></div>

    ${outcomes.length ? html`<section class="card"><h2>What you'll learn</h2><ul class="outcomes">${outcomes.map((o) => html`<li>${icon("check")}<span>${raw(val(md(o)).replace(/^<p>|<\/p>$/g, ""))}</span></li>`)}</ul></section>` : ""}
    ${rest ? html`<section class="card"><h2>About this course</h2><div class="prose">${md(rest)}</div></section>` : ""}
    <section class="card"><div class="card-head"><h2>Curriculum</h2><span class="small muted">${plural(all.length, "lesson")}${totalMin ? ` · ${mins(totalMin)}` : ""}</span></div>
      <div class="curriculum">${d.modules.map((m, i) => { const done = m.lessons.filter((l) => l.progress === "completed").length; return html`<details ${i === Math.max(0, curIdx) ? raw("open") : ""}>
        <summary><span><span class="small muted" style="display:block;font-weight:600">Module ${i + 1}${m.status !== "published" ? html` · <span class="badge badge-warn">${m.status}</span>` : ""}</span>${m.title}</span><span class="row" style="gap:10px"><span class="xs muted">${state.user ? `${done}/${m.lessons.length}` : plural(m.lessons.length, "lesson")}</span>${icon("down", "chev")}</span></summary>
        ${m.summary ? html`<p class="small muted" style="margin:0 4px 8px">${m.summary}</p>` : ""}
        <ul class="lesson-list">${m.lessons.map((l) => html`<li><span class="lrow">${stateDot(l.progress, l.locked)}${l.locked ? html`<span class="muted">${l.title}</span>` : html`<a href="#/learn/${c.slug}/${l.slug}">${l.title}</a>`}
          ${l.is_preview ? html`<span class="badge badge-ok">Free preview</span>` : ""}${l.status !== "published" ? html`<span class="badge badge-warn">${l.status}</span>` : ""}</span><span class="xs muted">${l.est_minutes ? mins(l.est_minutes) : ""}</span></li>`)}</ul></details>`; })}</div></section>

    <section class="card"><h2>Your teacher</h2><div class="instructor"><span class="avatar avatar-lg" aria-hidden="true">DN</span><div><strong>${INSTRUCTOR.name}</strong><p class="small muted" style="margin:0 0 6px">${INSTRUCTOR.role}</p><p style="margin:0">${INSTRUCTOR.bio}</p></div></div></section></div>`);
}

// ---------- lesson player ----------
let playerCleanup = [];
function cleanupPlayer() { playerCleanup.forEach((f) => { try { f(); } catch {} }); playerCleanup = []; document.body.classList.remove("focus-mode"); }
const ROLE_LABEL = { intro: "Introduction", main: "Main lesson", outro: "Summary" };
const mediaSrc = (s) => (s && !/^https?:/.test(s) ? `/api/media/${encodeURIComponent(s)}` : s);
const speedSelect = (id, label) => html`<label class="small">Speed <select data-speed="${id}" aria-label="${label}">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => html`<option value="${s}" ${s === 1 ? raw("selected") : ""}>${s}×</option>`)}</select></label>`;
function mediaTools(a, signedIn, hasCaptions) {
  return html`<div class="media-tools">${speedSelect(a.id, a.type === "slides" ? "Narration speed" : "Playback speed")}
    ${hasCaptions ? html`<button class="btn-small" data-act="cc" data-id="${a.id}" aria-pressed="true">${icon("captions", "ico-sm")} Captions</button>` : ""}
    <button class="btn-small" data-act="fs" data-id="${a.id}">${icon("expand", "ico-sm")} Full screen</button>
    ${signedIn ? html`<button class="btn-small" data-act="bm-time" data-id="${a.id}">${icon("bookmark", "ico-sm")} Bookmark this moment</button><button class="btn-small" data-act="note-time" data-id="${a.id}">${icon("note", "ico-sm")} Note at this time</button>` : ""}</div>`;
}
function mediaHtml(a, signedIn, hidden) {
  const D = a.data;
  const head = html`<div class="stage-head"><div>${D.role ? html`<div class="role">${ROLE_LABEL[D.role] || D.role}</div>` : ""}<h2>${a.title || ""}</h2></div></div>`;
  const track = D.captions ? html`<track kind="captions" srclang="en" label="English" src="${mediaSrc(D.captions)}" default>` : "";
  if (a.type === "video" || a.type === "audio") {
    const tag = a.type;
    return html`<section class="activity" data-part="${a.id}" data-type="${a.type}" ${hidden ? raw("hidden") : ""}>${head}
      <${raw(tag)} controls preload="metadata" playsinline data-media="${a.id}" src="${D.media ? mediaSrc(D.media) : D.src}" ${D.poster ? raw(`poster="${esc(D.poster)}"`) : ""}>${track}Your browser can't play this file.</${raw(tag)}>
      ${mediaTools(a, signedIn, !!D.captions)}</section>`;
  }
  // slides (with optional narration that moves the slides along)
  const slides = D.slides || [];
  return html`<section class="activity" data-part="${a.id}" data-type="slides" ${hidden ? raw("hidden") : ""}>${head}<div class="slides" data-slides="${a.id}" data-i="0" data-times="${JSON.stringify(slides.map((x) => (Number.isFinite(x.start) ? x.start : null)))}">
    ${slides.map((s, i) => html`<figure ${i ? raw("hidden") : ""} data-slide="${i}"><img src="${mediaSrc(s.image)}" alt="${s.alt || `Slide ${i + 1}`}">${s.caption ? html`<figcaption class="small muted">${s.caption}</figcaption>` : ""}</figure>`)}
    <div class="row" style="justify-content:center;margin-top:10px"><button class="btn-small" data-act="slide" data-dir="-1" data-id="${a.id}">${icon("left", "ico-sm")} Previous slide</button><span class="small" data-slide-count="${a.id}" aria-live="polite">1 / ${slides.length}</span><button class="btn-small" data-act="slide" data-dir="1" data-id="${a.id}">Next slide ${icon("right", "ico-sm")}</button></div>
    ${D.narration ? html`<audio controls preload="metadata" data-media="${a.id}" data-slide-sync="${a.id}" src="${mediaSrc(D.narration)}">${track}</audio>${mediaTools(a, signedIn, !!D.captions)}` : html`<div class="media-tools"><button class="btn-small" data-act="fs" data-id="${a.id}">${icon("expand", "ico-sm")} Full screen</button></div>`}</div></section>`;
}
function otherActHtml(a, d) {
  const D = a.data, head = html`<h2>${a.title || ""}</h2>`;
  if (a.type === "text") return html`<section class="activity prose">${head}${md(D.body)}</section>`;
  if (a.type === "image") return html`<section class="activity">${head}<img src="${D.src}" alt="${D.alt || ""}" style="border-radius:12px"></section>`;
  if (a.type === "external") return html`<section class="activity">${head}<p>${D.description || ""}</p>${/^https:\/\//.test(D.url || "") ? html`<a class="btn" href="${D.url}" target="_blank" rel="noopener noreferrer">${icon("ext", "ico-sm")} Open ${D.label || "link"} (new tab)</a>` : ""}</section>`;
  if (a.type === "pdf") return html`<section class="activity">${head}<p>${D.description || ""}</p>${D.resource_id ? html`<a class="btn" href="/api/resources/${D.resource_id}/download">${icon("file", "ico-sm")} Download PDF</a>` : ""}</section>`;
  if (a.type === "reading") return readingHtml(a, d);
  if (a.type === "questions") return html`<section class="activity" data-type="questions">${head}${D.instructions ? html`<p class="muted">${D.instructions}</p>` : ""}${questionsHtml(a, d)}</section>`;
  return html`<section class="activity"><p class="muted">This activity type (${a.type}) isn't supported yet.</p></section>`;
}

async function pageLesson(courseSlug, lessonSlug) {
  let d, outline = null;
  try {
    [d, outline] = await Promise.all([api(`/api/lessons/${encodeURIComponent(courseSlug)}/${encodeURIComponent(lessonSlug)}`), api(`/api/courses/${encodeURIComponent(courseSlug)}`).catch(() => null)]);
  } catch (e) {
    if (e.code === "locked") return view("Locked", html`<div class="form card stack"><span class="eyebrow">Premium lesson</span><h1>This lesson is locked</h1><p>${e.message}</p><div class="row">${state.user ? html`<a class="btn btn-primary" href="#/billing">See subscription options</a>` : html`<a class="btn btn-primary" href="#/login">Sign in</a>`}<a class="btn" href="#/course/${courseSlug}">Back to the course</a></div></div>`);
    throw e;
  }
  const L = d.lesson, signedIn = !!state.user;
  const parts = d.activities.filter((a) => ["video", "audio", "slides"].includes(a.type));
  const readings = d.activities.filter((a) => a.type === "reading");
  const practice = d.activities.filter((a) => a.type === "questions");
  const takeaways = d.activities.filter((a) => a.type === "text");
  const extra = d.activities.filter((a) => ["image"].includes(a.type));
  const files = d.activities.filter((a) => ["pdf", "external"].includes(a.type));
  const transcripts = parts.filter((a) => a.data.transcript);
  const done = new Set(d.done_activities || []);
  const resumeIdx = Math.max(0, parts.findIndex((a) => a.id === d.progress?.media_activity_id));
  const mod = outline?.modules.find((m) => m.lessons.some((l) => l.slug === L.slug));
  const noMain = !parts.length && !readings.length;
  const tabs = [
    ["overview", "Overview", true],
    ["practice", "Practice", practice.length, practice.length],
    ["takeaways", "Key takeaways", takeaways.length],
    ["transcript", "Transcript", transcripts.length],
    ["resources", "Resources", d.resources.length || files.length, d.resources.length + files.length],
    ["notes", "My notes", signedIn, (d.notes || []).length],
  ].filter((t) => t[2]);
  const firstTab = noMain && practice.length ? "practice" : noMain && takeaways.length ? "takeaways" : "overview";
  const isDone = d.progress?.status === "completed";
  view(L.title, html`<div class="player-shell" id="pshell">
    ${outline ? html`<aside class="curr card" aria-label="Course curriculum"><div class="spread" style="padding:0 0 0 8px"><h2>Curriculum</h2><button class="icon-btn btn-ghost btn-small" data-act="curr" data-tip="Hide curriculum" aria-label="Hide curriculum">${icon("collapse", "ico-sm")}</button></div>
      ${outline.modules.map((m, i) => html`<details ${m === mod ? raw("open") : ""}><summary><span>${m.title}</span>${icon("down", "ico-sm chev")}</summary><ul>${m.lessons.map((l) => l.locked
        ? html`<li><span>${stateDot(null, true)}${l.title}${l.est_minutes ? html`<span class="mins">${mins(l.est_minutes)}</span>` : ""}</span></li>`
        : html`<li><a href="#/learn/${outline.course.slug}/${l.slug}" ${l.slug === L.slug ? raw('aria-current="page"') : ""}>${stateDot(l.slug === L.slug && isDone ? "completed" : l.progress, false)}<span>${l.title}</span>${l.est_minutes ? html`<span class="mins">${mins(l.est_minutes)}</span>` : ""}</a></li>`)}</ul></details>`)}</aside>` : ""}
    <div class="lesson-main">
      <p class="crumb"><a href="#/course/${d.course.slug}">${d.course.title}</a>${mod ? html`${icon("right", "ico-sm")}<span>${mod.title}</span>` : ""}</p>
      <div class="lesson-top"><div><h1>${L.title}</h1><div class="meta">${L.est_minutes ? html`<span>${icon("clock", "ico-sm")} About ${mins(L.est_minutes)}</span>` : ""}${L.is_preview ? html`<span class="badge badge-ok">Free preview</span>` : ""}
        ${isDone ? html`<span class="badge badge-ok">${icon("check", "ico-sm")} Completed</span>` : ""}${L.status !== "published" ? html`<span class="badge badge-warn">${L.status}</span>` : ""}</div></div>
        <div class="lesson-tools">${outline ? html`<button class="btn-small" data-act="curr" id="currBtn" aria-pressed="true">${icon("panel", "ico-sm")} Curriculum</button>` : ""}<button class="btn-small" data-act="focus" id="focusBtn" aria-pressed="false">${icon("focus", "ico-sm")} Focus mode</button></div></div>
      ${!signedIn ? html`<div class="alert" style="margin-bottom:16px"><p><a href="#/register">Create a free account</a> to save your progress, notes and answers.</p></div>` : ""}
      ${parts.length ? html`<section class="stage" aria-label="Lesson video and slides">${parts.length > 1 ? html`<div class="parts" role="group" aria-label="Parts of this lesson">${parts.map((a, i) => html`<button class="part-btn ${done.has(a.id) ? "done" : ""}" data-act="part" data-i="${i}" aria-pressed="${i === resumeIdx}"><span class="num">${done.has(a.id) ? icon("check", "ico-sm") : i + 1}</span><span><small>Part ${i + 1} of ${parts.length}</small>${ROLE_LABEL[a.data.role] || a.title || "Part " + (i + 1)}</span></button>`)}</div>` : ""}
        ${parts.map((a, i) => mediaHtml(a, signedIn, i !== resumeIdx))}</section>` : ""}
      ${readings.map((a) => otherActHtml(a, d))}
      ${noMain ? takeaways.map((a) => otherActHtml(a, d)) : ""}
      <nav class="lesson-nav" aria-label="Lesson navigation">${d.prev ? html`<a class="btn" href="#/learn/${d.course.slug}/${d.prev.slug}">${icon("left", "ico-sm")}<span>${d.prev.title}</span></a>` : html`<span></span>`}
        <span class="done-slot">${signedIn ? (isDone ? html`<span class="badge badge-ok">${icon("check", "ico-sm")} Lesson completed</span>` : html`<button class="btn-primary" data-act="complete">${icon("check", "ico-sm")} Mark lesson complete</button>`) : ""}</span>
        ${d.next ? html`<a class="btn" href="#/learn/${d.course.slug}/${d.next.slug}"><span>${d.next.locked ? "Locked: " : ""}${d.next.title}</span>${icon(d.next.locked ? "lock" : "right", "ico-sm")}</a>` : html`<span></span>`}</nav>
      <div class="tabs" role="tablist" aria-label="Lesson sections">${tabs.map(([k, t, , n]) => html`<button role="tab" id="tab-${k}" aria-controls="panel-${k}" aria-selected="${k === firstTab}" tabindex="${k === firstTab ? 0 : -1}" data-tab="${k}">${t}${n ? html`<span class="tab-count">${n}</span>` : ""}</button>`)}</div>
      <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" ${firstTab !== "overview" ? raw("hidden") : ""}>
        ${L.summary ? html`<p class="lede" style="font-size:1.05rem">${L.summary}</p>` : ""}
        <h3 class="small muted" style="margin-top:14px">In this lesson</h3><ul class="mini-list">${d.activities.map((a) => html`<li><span>${a.title || a.type}${a.required ? html` <span class="badge badge-line">Required</span>` : ""}</span><span class="xs muted">${done.has(a.id) ? "Done" : ""}</span></li>`)}</ul>
        ${extra.map((a) => otherActHtml(a, d))}
        ${signedIn ? html`<p class="small" style="margin-top:16px"><a href="#/help?course=${encodeURIComponent(d.course.slug)}&lesson=${encodeURIComponent(L.slug)}#report">${icon("flag", "ico-sm")} Report a problem with this lesson</a></p>` : ""}</div>
      ${practice.length ? html`<div id="panel-practice" role="tabpanel" aria-labelledby="tab-practice" ${firstTab !== "practice" ? raw("hidden") : ""}>${practice.map((a) => otherActHtml(a, d))}</div>` : ""}
      ${takeaways.length ? html`<div id="panel-takeaways" role="tabpanel" aria-labelledby="tab-takeaways" ${firstTab !== "takeaways" ? raw("hidden") : ""}>${noMain ? html`<p class="muted small">The lesson text is shown above.</p>` : takeaways.map((a) => otherActHtml(a, d))}</div>` : ""}
      ${transcripts.length ? html`<div id="panel-transcript" role="tabpanel" aria-labelledby="tab-transcript" hidden>${transcripts.map((a) => html`<section class="activity prose"><h3>${ROLE_LABEL[a.data.role] || a.title}</h3>${md(a.data.transcript)}</section>`)}</div>` : ""}
      ${d.resources.length || files.length ? html`<div id="panel-resources" role="tabpanel" aria-labelledby="tab-resources" hidden>${d.resources.length ? html`<ul class="lesson-list card" style="padding:4px 8px">${d.resources.map((r) => html`<li><span class="lrow">${icon("file")}<span><strong>${r.title}</strong>${r.description ? html`<br><span class="small muted">${r.description}</span>` : ""}</span></span><a class="btn-small btn" href="/api/resources/${r.id}/download">Download</a></li>`)}</ul>` : ""}${files.map((a) => otherActHtml(a, d))}</div>` : ""}
      ${signedIn ? html`<div id="panel-notes" role="tabpanel" aria-labelledby="tab-notes" hidden><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">
        <div class="card"><h3>Notes</h3><form id="noteForm"><label for="nb" class="sr">New note</label><textarea id="nb" name="body" placeholder="Write a private note…" maxlength="5000" required></textarea>
          <input type="hidden" name="video_ts"><p class="small muted" id="noteTs"></p><button class="btn-small btn-primary">Save note</button></form><div id="noteList"></div></div>
        <div class="stack"><div class="card"><div class="card-head"><h3>Bookmarks</h3><button class="btn-small" data-act="bm-lesson">${icon("bookmark", "ico-sm")} Bookmark lesson</button></div><div id="bmList"></div></div>
          <div class="card"><h3>Save a word or phrase</h3><form id="vocabForm"><label for="vt">Word or phrase</label><input id="vt" name="term" required maxlength="120"><label for="vm">Meaning <span class="hint">(optional)</span></label><input id="vm" name="meaning" maxlength="500">
            <div class="form-msg"></div><p style="margin-top:12px"><button class="btn-small btn-primary">Save to my vocabulary</button></p></form></div></div></div></div>` : ""}
    </div></div>`);
  wireLesson(d, done, parts);
}

function wireLesson(d, done, parts) {
  const L = d.lesson, signedIn = !!state.user;
  let notes = d.notes || [], bms = d.bookmarks || [], hls = d.highlights || [];
  const renderNotes = () => { const el = $("#noteList"); if (!el) return; el.innerHTML = val(notes.length ? notes.map((n) => html`<div class="note"><p style="white-space:pre-wrap">${n.body}</p><div class="row small muted">${n.video_ts != null ? html`<button class="link" data-act="seek" data-ts="${n.video_ts}" data-id="${n.activity_id || ""}">at ${fmtTime(n.video_ts)}</button>` : ""}${fmtDate(n.updated_at)}
    <button class="link" data-act="note-edit" data-id="${n.id}">Edit</button><button class="link" data-act="note-del" data-id="${n.id}">Delete</button></div></div>`) : html`<p class="muted small" style="margin-top:10px">Your notes are private to you.</p>`); };
  const renderBms = () => { const el = $("#bmList"); if (!el) return; el.innerHTML = val(bms.length ? html`<ul class="mini-list">${bms.map((b) => html`<li><span class="small">${b.label || (b.video_ts >= 0 ? `Moment at ${fmtTime(b.video_ts)}` : "This lesson")}</span><span class="row" style="gap:6px">${b.video_ts >= 0 ? html`<button class="btn-small" data-act="seek" data-ts="${b.video_ts}" data-id="${b.activity_id}">Go</button>` : ""}<button class="btn-small" data-act="bm-del" data-id="${b.id}" aria-label="Remove bookmark">Remove</button></span></li>`)}</ul>` : html`<p class="muted small">No bookmarks yet.</p>`); };
  const reloadSide = async () => { const r = await api(`/api/lessons/${d.course.slug}/${L.slug}`); notes = r.notes; bms = r.bookmarks; renderNotes(); renderBms(); };
  renderNotes(); renderBms();

  // Parts (introduction, main lesson, summary) behave like one lesson: one shown at a time, the next starts when one ends.
  const partEls = [...main.querySelectorAll("[data-part]")];
  const showPart = (i, { focus } = {}) => {
    if (!partEls[i]) return;
    partEls.forEach((el, k) => { el.hidden = k !== i; if (k !== i) el.querySelector("[data-media]")?.pause(); });
    main.querySelectorAll("[data-act=part]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.i) === i)));
    if (focus) partEls[i].querySelector("[data-media], img")?.focus?.();
  };
  const curPart = () => partEls.findIndex((el) => !el.hidden);
  const markPartDone = (id) => { const b = main.querySelector(`[data-act=part][data-i="${parts.findIndex((p) => p.id === id)}"]`); if (b) { b.classList.add("done"); b.querySelector(".num").innerHTML = val(icon("check", "ico-sm")); } };

  // media: resume, speed, heartbeats (one write about every 20 s while playing, plus on pause/leave)
  let lastMedia = null;
  main.querySelectorAll("[data-media]").forEach((m) => {
    const actId = m.dataset.media;
    if (d.progress?.media_activity_id === actId && d.progress.position_sec > 5) m.addEventListener("loadedmetadata", () => { if (m.duration && d.progress.position_sec < m.duration - 3) m.currentTime = d.progress.position_sec; }, { once: true });
    let engaged = 0, lastTick = null, timer = null;
    const flush = (beacon) => { if (!signedIn) return; const sec = Math.round(engaged); engaged = 0;
      api(`/api/lessons/${L.id}/progress`, { method: "POST", body: { activity_id: actId, position_sec: m.currentTime, engaged_sec: sec }, beacon }).catch(() => {}); };
    const tick = () => { const t = performance.now(); if (lastTick) engaged += Math.min((t - lastTick) / 1000, 30); lastTick = t; };
    m.addEventListener("play", () => { lastMedia = m; lastTick = performance.now(); clearInterval(timer); timer = setInterval(() => { tick(); flush(); }, 20000); });
    m.addEventListener("pause", () => { tick(); lastTick = null; clearInterval(timer); flush(); });
    m.addEventListener("ended", () => { markPartDone(actId); if (signedIn) api(`/api/activities/${actId}/done`, { method: "POST" }).catch(() => {}); });
    const leave = () => { if (!m.paused) { tick(); flush(true); } };
    document.addEventListener("visibilitychange", leave); playerCleanup.push(() => { document.removeEventListener("visibilitychange", leave); clearInterval(timer); leave(); });
    // captions follow the learner's preference
    if (state.prefs?.captions_default === false && m.textTracks?.[0]) m.textTracks[0].mode = "hidden";
  });
  // One speed for the whole lesson (intro, main, outro), remembered on this device and in the account.
  const savedRate = Number(localStorage.getItem("dna_rate")) || 1;
  const setRate = (r) => { main.querySelectorAll("[data-media]").forEach((m) => { m.playbackRate = r; m.defaultPlaybackRate = r; }); main.querySelectorAll("[data-speed]").forEach((x) => (x.value = String(r))); };
  setRate(savedRate);
  main.querySelectorAll("[data-speed]").forEach((s) => s.addEventListener("change", () => { const r = Number(s.value); localStorage.setItem("dna_rate", String(r)); setRate(r); if (signedIn) savePrefs({ playback_rate: r }); }));
  // Slides follow the narration when the package gives each slide a start time (slides/timing.txt).
  main.querySelectorAll("[data-slide-sync]").forEach((au) => {
    const box = main.querySelector(`[data-slides="${au.dataset.slideSync}"]`); if (!box) return;
    const times = JSON.parse(box.dataset.times || "[]"); if (!times.some((t) => t != null)) return;
    au.addEventListener("timeupdate", () => { let i = 0; times.forEach((t, k) => { if (t != null && au.currentTime >= t) i = k; });
      if (String(i) === box.dataset.i) return; box.dataset.i = i; box.querySelectorAll("figure").forEach((f, k) => (f.hidden = k !== i));
      const c = main.querySelector(`[data-slide-count="${au.dataset.slideSync}"]`); if (c) c.textContent = `${i + 1} / ${times.length}`; });
  });
  // When one part ends, show the next part and start it, so the three recordings play as one lesson.
  partEls.forEach((el, i) => el.querySelector("[data-media]")?.addEventListener("ended", () => { const nx = partEls[i + 1]; if (!nx) return;
    showPart(i + 1); nx.closest(".stage")?.scrollIntoView?.({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion ? "auto" : "smooth", block: "start" });
    nx.querySelector("[data-media]")?.play().catch(() => {}); }));
  const currentMedia = (id) => (id && main.querySelector(`[data-media="${id}"]`)) || lastMedia || partEls[Math.max(0, curPart())]?.querySelector("[data-media]") || main.querySelector("[data-media]");

  wireReading(d, hls);
  wireQuestions(d);

  // Tabs: arrow keys move between tabs (WAI-ARIA tabs pattern).
  const tabBtns = [...main.querySelectorAll("[data-tab]")];
  const selectTab = (b, focus) => { tabBtns.forEach((t) => { const on = t === b; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; const p = $("#panel-" + t.dataset.tab); if (p) p.hidden = !on; }); if (focus) b.focus(); };
  tabBtns.forEach((b, i) => b.addEventListener("keydown", (e) => { const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (n) { e.preventDefault(); selectTab(tabBtns[(i + n + tabBtns.length) % tabBtns.length], true); } }));
  const setFocus = (on) => { document.body.classList.toggle("focus-mode", on); $("#focusBtn")?.setAttribute("aria-pressed", on); const fb = $("#focusBtn"); if (fb) fb.lastChild.textContent = on ? " Exit focus mode" : " Focus mode"; };
  const keys = (e) => {
    if (e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (e.key === "Escape" && document.body.classList.contains("focus-mode")) setFocus(false);
    if (e.key === "]" && partEls.length > 1) showPart(Math.min(partEls.length - 1, curPart() + 1), { focus: true });
    if (e.key === "[" && partEls.length > 1) showPart(Math.max(0, curPart() - 1), { focus: true });
  };
  document.addEventListener("keydown", keys); playerCleanup.push(() => document.removeEventListener("keydown", keys));

  main.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act],[data-tab]"); if (!b || !main.contains(b)) return;
    try {
      if (b.dataset.tab) return selectTab(b);
      const act = b.dataset.act;
      if (act === "part") showPart(Number(b.dataset.i), { focus: false });
      if (act === "curr") { const sh = $("#pshell"); const closed = sh.classList.toggle("curr-closed"); $("#currBtn")?.setAttribute("aria-pressed", String(!closed)); }
      if (act === "focus") setFocus(!document.body.classList.contains("focus-mode"));
      if (act === "cc") { const m = main.querySelector(`[data-media="${b.dataset.id}"]`); const tr = m?.textTracks?.[0]; if (tr) { const on = tr.mode !== "showing"; tr.mode = on ? "showing" : "hidden"; b.setAttribute("aria-pressed", on); if (signedIn) savePrefs({ captions_default: on }); } }
      if (act === "fs") { const el = main.querySelector(`[data-part="${b.dataset.id}"] video`) || main.querySelector(`[data-part="${b.dataset.id}"] .slides`); (el?.requestFullscreen || el?.webkitRequestFullscreen)?.call(el); }
      if (act === "slide") { const box = main.querySelector(`[data-slides="${b.dataset.id}"]`); const figs = box.querySelectorAll("figure"); let i = Number(box.dataset.i) + Number(b.dataset.dir); i = Math.max(0, Math.min(figs.length - 1, i)); box.dataset.i = i; figs.forEach((f, k) => (f.hidden = k !== i)); main.querySelector(`[data-slide-count="${b.dataset.id}"]`).textContent = `${i + 1} / ${figs.length}`; }
      if (act === "seek") { const m = currentMedia(b.dataset.id); if (m) { const pi = partEls.findIndex((el) => el.contains(m)); if (pi >= 0) showPart(pi); m.currentTime = Number(b.dataset.ts); m.scrollIntoView?.({ block: "center" }); m.focus(); } }
      if (act === "complete") { await api(`/api/lessons/${L.id}/complete`, { method: "POST" }); toast("Lesson completed. Well done!"); b.outerHTML = val(html`<span class="badge badge-ok">${icon("check", "ico-sm")} Lesson completed</span>`); }
      if (act === "bm-lesson") { await api("/api/bookmarks", { method: "POST", body: { lesson_id: L.id } }); toast("Lesson bookmarked"); await reloadSide(); }
      if (act === "bm-time") { const m = currentMedia(b.dataset.id); await api("/api/bookmarks", { method: "POST", body: { lesson_id: L.id, activity_id: b.dataset.id, video_ts: m.currentTime } }); toast(`Bookmarked ${fmtTime(m.currentTime)}`); await reloadSide(); }
      if (act === "bm-del") { await api(`/api/bookmarks/${b.dataset.id}`, { method: "DELETE" }); await reloadSide(); }
      if (act === "note-time") { const m = currentMedia(b.dataset.id); const f = $("#noteForm"); f.video_ts.value = m.currentTime; $("#noteTs").textContent = `This note will be linked to ${fmtTime(m.currentTime)}.`; selectTab($("#tab-notes")); f.body.focus(); }
      if (act === "note-del") { if (!(await confirmBox("Delete this note?", "This can't be undone.", "Delete note", true))) return; await api(`/api/notes/${b.dataset.id}`, { method: "DELETE" }); await reloadSide(); }
      if (act === "note-edit") { const n = notes.find((x) => x.id === b.dataset.id); const body = prompt("Edit note", n.body); if (body && body.trim()) { await api(`/api/notes/${n.id}`, { method: "PATCH", body: { body } }); await reloadSide(); } }
    } catch (err) { toast(err.message); }
  });
  $("#noteForm")?.addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target;
    try { await api("/api/notes", { method: "POST", body: { lesson_id: L.id, body: f.body.value, video_ts: f.video_ts.value === "" ? null : Number(f.video_ts.value) } });
      f.reset(); f.video_ts.value = ""; $("#noteTs").textContent = ""; await reloadSide(); toast("Note saved"); } catch (err) { toast(err.message); }
  });
  bindForm("#vocabForm", async (v, f) => { const r = await saveWord({ ...v, lesson_id: L.id }); if (!r) return; f.reset(); toast("Saved to Vocabulary Studio"); });
}

// ---------- questions ----------
const qResult = (x) => html`<div class="q-result ${x.correct ? "q-ok" : "q-bad"}" role="note"><strong>${x.correct ? "Correct." : "Not quite."}</strong> ${!x.correct && x.answer ? html`Answer: <strong>${x.answer}</strong>. ` : ""}${x.detail ? Object.values(x.detail).filter((v) => !v.correct).map((v) => `Correct match: ${v.answer}. `).join("") : ""}${x.explanation}</div>`;
function questionsHtml(a, d) {
  const saved = d.saved_answers?.[a.id] || {}, last = d.last_attempts?.[a.id];
  const res = last?.results ? Object.fromEntries(last.results.map((r) => [r.id, r])) : {};
  const qs = a.data.questions || [];
  if (!qs.length) return "";
  const signedIn = !!state.user;
  const one = (q, n) => {
    const name = `${a.id}__${q.id}`, r = res[q.id], num = q.number || n;
    const opts = q.options || [];
    let field;
    if (q.type === "matching") field = html`${(q.items || []).map((it) => html`<div class="match-row"><label for="${name}__${it.id}" style="margin:0;font-weight:450;font-size:1rem">${it.text}</label>
      <select id="${name}__${it.id}" data-q="${q.id}" data-item="${it.id}"><option value="">Choose…</option>${opts.map((o) => html`<option ${saved[q.id]?.[it.id] === o ? raw("selected") : ""}>${o}</option>`)}</select></div>`)}`;
    else if (q.type === "gap" || q.type === "short") field = html`<input data-q="${q.id}" id="${name}" value="${saved[q.id] || ""}" autocomplete="off" aria-label="Answer for question ${num}">${q.max_words ? html`<p class="hint" style="margin:6px 0 0">No more than ${q.max_words} word${q.max_words > 1 ? "s" : ""}.</p>` : ""}`;
    else field = html`${opts.map((o) => html`<label class="opt"><input type="radio" name="${name}" value="${o}" data-q="${q.id}" ${saved[q.id] === o ? raw("checked") : ""}> ${o}</label>`)}`;
    return html`<fieldset data-qbox="${q.id}" id="q-${a.id}-${q.id}"><legend><span class="qnum">${num}</span><span>${q.prompt}</span></legend>${field}${r ? qResult(r) : ""}</fieldset>`;
  };
  return html`<form data-quiz="${a.id}" novalidate>${qs.map((q, i) => one(q, i + 1))}
    <div class="quiz-foot">${signedIn ? html`<button class="btn-primary">Check my answers</button>` : html`<a class="btn" href="#/login">Sign in to check your answers</a>`}
      <span class="save-state" data-save="${a.id}" aria-live="polite">${signedIn && Object.keys(saved).length ? "Answers saved" : ""}</span>
      <span class="small muted" data-quiz-msg="${a.id}" aria-live="polite" tabindex="-1">${last ? `Last score: ${last.score} / ${last.max}${last.stale ? " (on an earlier version of this activity)" : ""}` : ""}</span></div></form>`;
}
function collectAnswers(form) {
  const ans = {};
  form.querySelectorAll("[data-q]").forEach((x) => {
    const q = x.dataset.q;
    if (x.dataset.item) { ans[q] = ans[q] || {}; if (x.value) ans[q][x.dataset.item] = x.value; }
    else if (x.type === "radio") { if (x.checked) ans[q] = x.value; }
    else if (x.value.trim()) ans[q] = x.value;
  });
  return ans;
}
// Question navigator: answered, right and wrong states (right/wrong only after the server has marked them).
function updateQnav(form, results) {
  const nav = main.querySelector(`[data-qnav="${form.dataset.quiz}"]`); if (!nav) return;
  const ans = collectAnswers(form); let n = 0;
  nav.querySelectorAll("a").forEach((a) => {
    const id = a.dataset.q, given = ans[id];
    const answered = given && (typeof given === "string" || Object.keys(given).length);
    if (answered) n++;
    if (results) { const r = results.find((x) => x.id === id); a.className = r ? (r.correct ? "right" : "wrong") : ""; a.title = r ? (r.correct ? "Correct" : "Not quite") : ""; }
    else if (!a.classList.contains("right") && !a.classList.contains("wrong")) a.className = answered ? "answered" : "";
  });
  const c = main.querySelector(`[data-qcount="${form.dataset.quiz}"]`); if (c) c.textContent = `${n} of ${nav.querySelectorAll("a").length} answered`;
}
function wireQuestions(d) {
  main.querySelectorAll("[data-quiz]").forEach((form) => {
    const id = form.dataset.quiz, saveEl = form.querySelector(`[data-save="${CSS.escape(id)}"]`);
    const last = d.last_attempts?.[id];
    updateQnav(form, last?.results);
    let t;
    form.addEventListener("input", () => {
      main.querySelector(`[data-qnav="${id}"]`)?.querySelectorAll("a").forEach((a) => a.classList.remove("right", "wrong"));
      updateQnav(form);
      if (!state.user) return; clearTimeout(t);
      if (saveEl) { saveEl.className = "save-state"; saveEl.textContent = "Saving…"; }
      t = setTimeout(() => api(`/api/activities/${id}/answers`, { method: "PUT", body: { answers: collectAnswers(form) } })
        .then(() => { if (saveEl) { saveEl.className = "save-state saved"; saveEl.textContent = "Answers saved"; } })
        .catch(() => { if (saveEl) saveEl.textContent = "Not saved. Check your connection."; }), 1000);
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); clearTimeout(t);
      try {
        const r = await api(`/api/activities/${id}/attempts`, { method: "POST", body: { answers: collectAnswers(form) } });
        r.results.forEach((x) => { const box = form.querySelector(`[data-qbox="${CSS.escape(x.id)}"]`); box.querySelector(".q-result")?.remove(); box.insertAdjacentHTML("beforeend", val(qResult(x))); });
        updateQnav(form, r.results);
        const msg = form.querySelector(`[data-quiz-msg="${CSS.escape(id)}"]`); msg.textContent = `You scored ${r.score} out of ${r.max}.${r.score < r.max ? " Wrong answers are saved in Mistake review." : ""}`; msg.focus?.();
        toast(`You scored ${r.score} out of ${r.max}`);
      } catch (err) { toast(err.message); }
    });
  });
}

// ---------- reading environment (split screen, highlights) ----------
function paragraphs(text) {
  const out = []; const re = /\n\s*\n/g; let last = 0, m;
  while ((m = re.exec(text))) { out.push([last, m.index]); last = m.index + m[0].length; }
  out.push([last, text.length]);
  return out.filter(([s, e]) => e > s);
}
function passageHtml(a, hls) {
  const text = a.data.passage || "";
  const mine = hls.filter((h) => h.activity_id === a.id && h.passage_hash === a.data.passage_hash);
  return raw(paragraphs(text).map(([s, e]) => {
    const cuts = new Set([s, e]);
    mine.forEach((h) => { if (h.end_offset > s && h.start_offset < e) { cuts.add(Math.max(s, h.start_offset)); cuts.add(Math.min(e, h.end_offset)); } });
    const pts = [...cuts].sort((x, y) => x - y);
    let inner = "";
    for (let i = 0; i < pts.length - 1; i++) {
      const [x, y] = [pts[i], pts[i + 1]];
      const cover = mine.filter((h) => h.start_offset <= x && h.end_offset >= y);
      const seg = esc(text.slice(x, y));
      inner += cover.length ? `<mark class="hl" data-hl="${esc(cover.map((h) => h.id).join(","))}" tabindex="0" title="Highlighted. Press to remove." aria-label="Highlighted text: ${seg.slice(0, 60)}. Press Enter to remove.">${seg}</mark>` : seg;
    }
    return `<p data-start="${s}">${inner}</p>`;
  }).join(""));
}
function readingHtml(a, d) {
  const D = a.data, hls = d.highlights || [];
  const stale = hls.filter((h) => h.activity_id === a.id && h.passage_hash !== D.passage_hash);
  const qs = D.questions || [];
  const size = document.documentElement.dataset.size || "m";
  return html`<section class="activity" data-type="reading" data-reading="${a.id}">
    <div class="reading-wrap" data-rwrap="${a.id}">
      <div class="reading-bar"><strong class="small grow">${a.title || "Reading"}</strong>
        <span class="size-ctl" role="group" aria-label="Reading text size"><button type="button" data-size="-1" aria-label="Smaller text">A−</button><button type="button" data-size="1" aria-label="Larger text">A+</button></span>
        ${state.user ? html`<button type="button" class="btn-small" data-hl-add="${a.id}">${icon("pen", "ico-sm")} Highlight</button>` : ""}
        <button type="button" class="btn-small" data-rfocus="${a.id}" aria-pressed="false">${icon("focus", "ico-sm")} <span>Focus</span></button><span class="sr" aria-live="polite" data-size-say></span></div>
      ${D.instructions ? html`<p class="small muted" style="margin:0;padding:10px 16px;border-bottom:1px solid var(--border)">${D.instructions}</p>` : ""}
      <div class="reading-tabs" role="tablist" aria-label="Passage or questions"><button role="tab" aria-selected="true" data-rtab="passage">Passage</button><button role="tab" aria-selected="false" data-rtab="questions">${qs.length ? `Questions (${qs.length})` : "Notes"}</button></div>
      <div class="reading" style="--split:52%">
        <div class="pane passage" data-pane="passage" aria-label="Reading passage" tabindex="0">
          ${state.user ? html`<p class="xs muted" style="margin:0 0 10px">Select words to highlight them in yellow. Select a highlight to remove it.</p>` : ""}
          ${D.passage_title ? html`<h3>${D.passage_title}</h3>` : ""}<div data-passage="${a.id}">${passageHtml(a, hls)}</div>
          ${stale.length ? html`<p class="small muted">${stale.length} highlight(s) were made on an earlier version of this passage and are no longer shown.</p>` : ""}</div>
        <button class="splitter" role="separator" aria-orientation="vertical" aria-label="Resize passage and questions" aria-valuemin="25" aria-valuemax="75" aria-valuenow="52" data-split="${a.id}"></button>
        <div class="pane" data-pane="questions">${qs.length ? html`<div class="qnav"><div class="spread"><strong class="small">Questions</strong><span class="xs muted" data-qcount="${a.id}"></span></div>
          <div class="qnav-list" data-qnav="${a.id}" aria-label="Go to question">${qs.map((q, i) => html`<a href="#q-${a.id}-${q.id}" data-q="${q.id}" data-jump="q-${a.id}-${q.id}">${q.number || i + 1}</a>`)}</div></div>${questionsHtml(a, d)}`
          : html`<div class="prose">${md(D.teaching || "")}</div>`}</div>
      </div></div></section>`;
}
function offsetIn(pEl, node, off) {
  const w = document.createTreeWalker(pEl, NodeFilter.SHOW_TEXT);
  let total = 0, n;
  while ((n = w.nextNode())) { if (n === node) return total + off; total += n.length; }
  if (node.nodeType === 1) { let t = 0; for (let i = 0; i < off && i < node.childNodes.length; i++) t += node.childNodes[i].textContent.length; return t; }
  return total;
}
const SIZES = ["s", "m", "l", "xl"];
function wireReading(d, hls) {
  main.querySelectorAll("[data-reading]").forEach((sec) => {
    const aid = sec.dataset.reading, a = d.activities.find((x) => x.id === aid), grid = sec.querySelector(".reading"), wrap = sec.querySelector(".reading-wrap");
    const narrow = () => window.matchMedia("(max-width:820px)").matches;
    // phone tabs: answers stay in the page when switching, so nothing is lost
    sec.querySelectorAll("[data-rtab]").forEach((t) => t.addEventListener("click", () => {
      sec.querySelectorAll("[data-rtab]").forEach((x) => x.setAttribute("aria-selected", x === t));
      sec.querySelectorAll("[data-pane]").forEach((p) => (p.hidden = narrow() && p.dataset.pane !== t.dataset.rtab));
    }));
    if (narrow()) sec.querySelector('[data-pane="questions"]').hidden = true;
    const onResize = () => { if (!narrow()) sec.querySelectorAll("[data-pane]").forEach((p) => (p.hidden = false)); };
    window.addEventListener("resize", onResize); playerCleanup.push(() => window.removeEventListener("resize", onResize));
    // question navigator: jump inside the questions pane
    sec.querySelectorAll("[data-jump]").forEach((j) => j.addEventListener("click", (e) => { e.preventDefault(); const el = document.getElementById(j.dataset.jump); el?.scrollIntoView?.({ block: "start" }); el?.querySelector("input, select")?.focus({ preventScroll: true }); }));
    // resizable split: pointer and keyboard
    const sp = sec.querySelector("[data-split]");
    const set = (pct) => { pct = Math.max(25, Math.min(75, Math.round(pct))); grid.style.setProperty("--split", pct + "%"); sp.setAttribute("aria-valuenow", pct); };
    sp.addEventListener("keydown", (e) => { const v = Number(sp.getAttribute("aria-valuenow")); if (e.key === "ArrowLeft") { set(v - 5); e.preventDefault(); } if (e.key === "ArrowRight") { set(v + 5); e.preventDefault(); } if (e.key === "Home") { set(25); e.preventDefault(); } if (e.key === "End") { set(75); e.preventDefault(); } });
    sp.addEventListener("pointerdown", (e) => { sp.setPointerCapture(e.pointerId); const move = (ev) => { const r = grid.getBoundingClientRect(); set(((ev.clientX - r.left) / r.width) * 100); };
      sp.addEventListener("pointermove", move); sp.addEventListener("pointerup", () => sp.removeEventListener("pointermove", move), { once: true }); });
    // text size
    sec.querySelectorAll("[data-size]").forEach((b) => b.addEventListener("click", () => {
      const cur = SIZES.indexOf(document.documentElement.dataset.size || "m"); const nx = SIZES[Math.max(0, Math.min(SIZES.length - 1, cur + Number(b.dataset.size)))];
      document.documentElement.dataset.size = nx; try { localStorage.setItem("dna_size", nx); } catch {}
      sec.querySelector("[data-size-say]").textContent = `Text size ${["small", "medium", "large", "extra large"][SIZES.indexOf(nx)]}`;
      if (state.user) savePrefs({ reading_size: nx });
    }));
    // focus: the reading set fills the screen
    const fb = sec.querySelector("[data-rfocus]");
    const setF = (on) => { wrap.classList.toggle("reading-focus", on); fb.setAttribute("aria-pressed", on); fb.querySelector("span").textContent = on ? "Exit focus" : "Focus"; document.body.style.overflow = on ? "hidden" : ""; };
    fb.addEventListener("click", () => setF(!wrap.classList.contains("reading-focus")));
    const esck = (e) => { if (e.key === "Escape" && wrap.classList.contains("reading-focus")) setF(false); };
    document.addEventListener("keydown", esck); playerCleanup.push(() => { document.removeEventListener("keydown", esck); document.body.style.overflow = ""; });
    // highlights
    const box = sec.querySelector(`[data-passage="${aid}"]`);
    const rerender = () => { box.innerHTML = val(passageHtml(a, hls)); };
    const selRange = () => {
      const sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed) return null;
      const r = sel.getRangeAt(0);
      const pS = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest("[data-start]");
      const pE = (r.endContainer.nodeType === 1 ? r.endContainer : r.endContainer.parentElement).closest("[data-start]");
      if (!pS || !pE || !box.contains(pS) || !box.contains(pE)) return null;
      const start = Number(pS.dataset.start) + offsetIn(pS, r.startContainer, r.startOffset), end = Number(pE.dataset.start) + offsetIn(pE, r.endContainer, r.endOffset);
      return end > start ? { start, end, text: sel.toString(), rect: r.getBoundingClientRect() } : null;
    };
    const addHl = async (rg) => {
      rg = rg || selRange();
      if (!rg) return toast("Select some words in the passage first.");
      try { const res = await api("/api/highlights", { method: "POST", body: { activity_id: aid, start: rg.start, end: rg.end } });
        hls.push({ id: res.id, activity_id: aid, passage_hash: res.passage_hash, start_offset: rg.start, end_offset: rg.end, quote: res.quote }); window.getSelection().removeAllRanges(); rerender(); toast("Highlighted"); }
      catch (err) { toast(err.message); }
    };
    sec.querySelector("[data-hl-add]")?.addEventListener("click", () => addHl());
    // A small bar appears next to the selection: Highlight or Save word.
    let pop = null;
    const closePop = () => { pop?.remove(); pop = null; };
    const showPop = () => {
      closePop(); if (!state.user) return;
      const rg = selRange(); if (!rg) return;
      const wr = wrap.getBoundingClientRect();
      pop = document.createElement("div"); pop.className = "hl-pop";
      pop.innerHTML = val(html`<button type="button" data-p="hl">${icon("pen", "ico-sm")} Highlight</button>${rg.text.trim().split(/\s+/).length <= 6 ? html`<button type="button" data-p="word">${icon("cards", "ico-sm")} Save word</button>` : ""}`);
      pop.style.left = Math.max(8, Math.min(wr.width - 220, rg.rect.left - wr.left)) + "px"; pop.style.top = Math.max(8, rg.rect.bottom - wr.top + 8) + "px";
      wrap.append(pop);
      pop.addEventListener("mousedown", (e) => e.preventDefault());
      pop.addEventListener("click", async (e) => { const b = e.target.closest("[data-p]"); if (!b) return;
        if (b.dataset.p === "hl") await addHl(rg);
        else { try { const r = await saveWord({ activity_id: aid, start: rg.start, end: rg.end }); if (r) toast(r.needs_definition ? `Saved "${r.term}" to Vocabulary Studio. Add a definition there to use it in flashcards.` : `Saved "${r.term}" with its sentence`); window.getSelection().removeAllRanges(); } catch (err) { toast(err.message); } }
        closePop(); });
    };
    box.addEventListener("mouseup", () => setTimeout(showPop, 10));
    box.addEventListener("touchend", () => setTimeout(showPop, 250));
    document.addEventListener("selectionchange", () => { if (pop && window.getSelection().isCollapsed) closePop(); });
    const removeHl = async (m) => { const ids = m.dataset.hl.split(","); if (!(await confirmBox("Remove this highlight?", `"${m.textContent.slice(0, 80)}"`, "Remove highlight"))) return;
      for (const id of ids) { await api(`/api/highlights/${id}`, { method: "DELETE" }); const i = hls.findIndex((h) => h.id === id); if (i >= 0) hls.splice(i, 1); } rerender(); toast("Highlight removed"); };
    box.addEventListener("click", (e) => { const m = e.target.closest("mark.hl"); if (m && window.getSelection().isCollapsed) removeHl(m).catch((err) => toast(err.message)); });
    box.addEventListener("keydown", (e) => { const m = e.target.closest("mark.hl"); if (m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); removeHl(m).catch((err) => toast(err.message)); } });
  });
}

// ---------- library: notes, bookmarks, resources ----------
async function pageNotes() {
  const p = qs();
  const d = await api(`/api/notes?${new URLSearchParams({ ...(p.get("course") ? { course: p.get("course") } : {}), ...(p.get("q") ? { q: p.get("q") } : {}) })}`);
  const courses = [...new Map(d.notes.map((n) => [n.course_slug, n.course_title])).entries()];
  view("My notes", html`<div>${pageHead("Notes", "Private notes from your lessons. Only you can see them.")}
    <form id="nf" class="filters" role="search"><div class="search">${icon("search")}<label class="sr" for="nq">Search notes</label><input id="nq" name="q" type="search" placeholder="Search notes" value="${p.get("q") || ""}"></div>
      ${courses.length > 1 ? html`<label class="sr" for="nc">Course</label><select id="nc" name="course" style="width:auto;border-radius:999px"><option value="">All courses</option>${courses.map(([s, t]) => html`<option value="${s}" ${p.get("course") === s ? raw("selected") : ""}>${t}</option>`)}</select>` : ""}<button class="btn-small">Search</button></form>
    <div class="grid">${d.notes.length ? d.notes.map((n) => html`<article class="card"><p class="small" style="margin-bottom:8px"><a class="strong" href="#/learn/${n.course_slug}/${n.lesson_slug}">${n.lesson_title}</a><br><span class="muted">${n.course_title}${n.video_ts != null ? ` · at ${fmtTime(n.video_ts)}` : ""}</span></p><p style="white-space:pre-wrap">${n.body}</p><p class="xs muted" style="margin:0">${fmtDate(n.updated_at)}</p></article>`)
      : html`<div style="grid-column:1/-1">${empty("note", p.get("q") ? "No notes match" : "No notes yet", "Add notes from the My notes tab in any lesson. They can link to a moment in the video.")}</div>`}</div></div>`);
  $("#nf").addEventListener("submit", (e) => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/notes?${new URLSearchParams([...f].filter(([, v]) => v))}`; });
}
async function pageBookmarks() {
  const d = await api("/api/bookmarks");
  view("Bookmarks", html`<div>${pageHead("Bookmarks", "Lessons and moments you've saved to come back to.")}
    ${d.bookmarks.length ? html`<ul class="lesson-list card" style="padding:4px 8px">${d.bookmarks.map((b) => html`<li><span class="lrow">${icon("bookmark")}<span><a class="strong" href="#/learn/${b.course_slug}/${b.lesson_slug}">${b.lesson_title}</a><br><span class="small muted">${b.course_title}${b.video_ts >= 0 ? ` · moment at ${fmtTime(b.video_ts)}` : ""}</span></span></span>
      <button class="btn-small" data-del="${b.id}">Remove</button></li>`)}</ul>` : empty("bookmark", "No bookmarks yet", "Use Bookmark this moment under a lesson video, or Bookmark lesson in the My notes tab.")}</div>`);
  main.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => { await api(`/api/bookmarks/${b.dataset.del}`, { method: "DELETE" }); pageBookmarks(); }));
}
async function pageResources() {
  const d = await api("/api/resources");
  view("Resources", html`<div>${pageHead("Resources", "Worksheets and study guides from your courses.")}
    ${d.resources.length ? html`<ul class="lesson-list card" style="padding:4px 8px">${d.resources.map((r) => html`<li><span class="lrow">${icon("file")}<span><strong>${r.title}</strong><br><span class="small muted">${r.course_title || "General"}${r.lesson_title ? ` · ${r.lesson_title}` : ""} · ${r.access === "free" ? "Free" : r.access === "registered" ? "Free with an account" : "Included with the course"}</span></span></span>
      ${r.can_download ? html`<a class="btn btn-small" href="/api/resources/${r.id}/download">Download</a>` : html`<span class="badge">${icon("lock", "ico-sm")} ${state.user ? "Course access needed" : "Sign in"}</span>`}</li>`)}</ul>` : empty("file", "No resources yet", "Downloads from your courses will appear here.")}
    <p class="small muted" style="margin-top:14px">Some PDFs are personalised with your account details when you download them.</p></div>`);
}

// ---------- progress & practice ----------
async function pageProgress() {
  const d = await api("/api/progress");
  view("My progress", html`<div>${pageHead("My progress", "Lessons completed and time recorded in each course.", html`<a class="btn btn-small" href="#/practice">${icon("history", "ico-sm")} Practice history</a>`)}
    ${d.courses.length ? html`<div class="stack">${d.courses.map((c) => html`<section class="card"><div class="progress-card" style="margin-bottom:12px"><div><span class="eyebrow">${skillOf(c).label}</span><h2 style="margin:0 0 4px">${c.title}</h2>
      <p class="small muted" style="margin:0">${c.progress.completed} of ${c.progress.total} lessons · ${fmtDur(c.progress.engaged_sec)} recorded</p></div>${ring(c.progress.percent, { size: 104, stroke: 10, label: "done" })}</div>
      <details class="faq"><summary>Lesson by lesson ${icon("down", "chev")}</summary><div class="table-wrap"><table><thead><tr><th scope="col">Lesson</th><th scope="col">Status</th><th scope="col">Recorded time</th></tr></thead><tbody>${c.lessons.map((l) => html`<tr><td><span class="lrow">${stateDot(l.status, false)}<a href="#/learn/${c.slug}/${l.slug}">${l.title}</a></span></td><td>${l.status === "completed" ? "Completed" : l.status ? "In progress" : "Not started"}</td><td>${l.engaged_sec ? fmtDur(l.engaged_sec) : "–"}</td></tr>`)}</tbody></table></div></details></section>`)}</div>`
      : empty("chart", "Nothing to show yet", "Open a lesson to start tracking your progress.", html`<a class="btn btn-primary" href="#/catalogue">Explore courses</a>`)}
    <p class="small muted" style="margin-top:16px">Recorded time counts minutes with a lesson video or audio playing. It is not a full measure of study time.</p></div>`);
}
const LEVEL_TEXT = { strong: "Strong", developing: "Developing", focus: "Needs more practice", insufficient: "Not enough practice yet" };
async function pagePractice() {
  const [p, g] = await Promise.all([api("/api/practice"), api("/api/progress")]);
  const tried = p.performance.filter((x) => x.answers);
  view("Practice history", html`<div>${pageHead("Practice history", "How you're doing with each IELTS question type, from the practice you've submitted.", html`<a class="btn btn-small" href="#/mistakes">${icon("target", "ico-sm")} Mistake review</a>`)}
    <section class="card" aria-labelledby="qt"><div class="card-head"><h2 id="qt">Question types</h2><span class="small muted">Based on your latest attempt at each activity</span></div>
      ${tried.length ? html`<div class="perf">${p.performance.map((x) => html`<div class="perf-row"><div class="spread"><strong>${x.label}</strong><span class="perf-score lvl-${x.level}">${x.answers ? `${x.got} / ${x.answers}` : "Not tried"}</span></div>
        <div class="bar ${x.level === "strong" ? "bar-ok" : x.level === "developing" ? "bar-warn" : x.level === "focus" ? "bar-bad" : "bar-none"}" role="img" aria-label="${x.label}: ${x.answers ? `${x.percent}% correct from ${x.answers} answers` : "not tried yet"}"><span style="width:${x.percent || 0}%"></span></div>
        <div class="spread xs muted" style="margin:6px 0 0"><span>${x.answers ? `${x.percent}% correct · ${plural(x.answers, "answer")} marked` : "No answers yet"}</span><span>${LEVEL_TEXT[x.level]}</span></div>
        ${x.lessons.length && x.level !== "strong" ? html`<p class="xs" style="margin:6px 0 0">Practise again: ${x.lessons.map((l, i) => html`${i ? ", " : ""}<a href="#/learn/${l.path}">${l.title}</a>`)}</p>` : ""}</div>`)}</div>
        <p class="small muted" style="margin-top:12px">"Not enough practice yet" means fewer than ${p.min_answers} answers have been marked, so it's too early to judge. These figures come from practice activities only. They are not IELTS band scores.</p>`
      : empty("history", "No practice submitted yet", "When you check your answers in a lesson, your results by question type will appear here.")}</section>
    <section class="card" style="margin-top:16px"><h2>Recent practice</h2>${g.attempts.length ? html`<div class="table-wrap"><table><thead><tr><th scope="col">Activity</th><th scope="col">Score</th><th scope="col">Date</th></tr></thead><tbody>${g.attempts.map((a) => html`<tr><td><a href="#/learn/${a.course_slug}/${a.lesson_slug}">${a.lesson_title}</a><br><span class="small muted">${a.activity_title}</span></td><td>${a.score} / ${a.max_score}</td><td>${fmtDate(a.submitted_at)}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">No practice submitted yet.</p>`}</section></div>`);
}
async function pageMistakes() {
  const d = await api("/api/practice");
  const p = qs(), f = { course: p.get("course") || "", module: p.get("module") || "", type: p.get("type") || "", status: p.get("status") || "open" };
  navCounts.mistakes = d.mistakes.filter((m) => m.status !== "mastered").length; renderNav();
  const courses = [...new Map(d.mistakes.map((m) => [m.course.slug, m.course.title])).entries()];
  const modules = [...new Map(d.mistakes.filter((m) => !f.course || m.course.slug === f.course).map((m) => [m.module.id, m.module.title])).entries()];
  const types = [...new Set(d.mistakes.map((m) => m.category))];
  const list = d.mistakes.filter((m) => (!f.course || m.course.slug === f.course) && (!f.module || m.module.id === f.module) && (!f.type || m.category === f.type)
    && (f.status === "all" || (f.status === "mastered" ? m.status === "mastered" : m.status !== "mastered")));
  const sel = (name, label, opts, cur) => html`<label class="sr" for="mf-${name}">${label}</label><select id="mf-${name}" data-f="${name}" style="width:auto;border-radius:999px"><option value="">${label}</option>${opts.map(([v, t]) => html`<option value="${v}" ${cur === v ? raw("selected") : ""}>${t}</option>`)}</select>`;
  const ansRow = (text, cls, tag) => html`<div class="ans ${cls}"><span>${text || html`<em class="muted">No answer</em>`}</span>${tag ? html`<small>${tag}</small>` : ""}</div>`;
  const card = (m) => html`<article class="card" data-key="${m.key}"><div class="spread" style="margin-bottom:6px"><span class="meta"><span class="skill">${d.categories[m.category]}</span><span class="dot"></span><span>${m.course.title}</span></span>
      <span class="badge ${m.status === "mastered" ? "badge-ok" : m.status === "reviewed" ? "badge-ink" : "badge-warn"}">${{ open: "To review", reviewed: "Reviewed", mastered: "Mastered" }[m.status]}</span></div>
    <h3 style="display:flex;gap:10px;font-size:1.02rem"><span class="qnum">${m.number}</span><span>${m.prompt}</span></h3>
    <div class="review">${m.items ? m.items.map((it) => html`<div><p class="small strong" style="margin:4px 0">${it.text}</p>${it.correct ? ansRow(it.answer, "right", "Your answer · correct") : html`${ansRow(it.given, "wrong", "Your answer")}${ansRow(it.answer, "right", "Correct answer")}`}</div>`)
      : m.options ? m.options.map((o) => o === m.answer ? ansRow(o, "right", m.given === o ? "Your answer · correct" : "Correct answer") : o === m.given ? ansRow(o, "wrong", "Your answer") : ansRow(o, "", ""))
      : html`${ansRow(m.given, "wrong", "Your answer")}${ansRow(m.answer, "right", "Correct answer")}`}</div>
    ${m.explanation ? html`<div class="explain"><strong>Why:</strong> ${m.explanation}</div>` : ""}
    <div class="spread" style="margin-top:12px"><span class="small muted">From <a href="#/learn/${m.course.slug}/${m.lesson.slug}">${m.lesson.title}</a> · ${fmtDate(m.submitted_at)}</span>
      <span class="row"><a class="btn btn-small" href="#/learn/${m.course.slug}/${m.lesson.slug}">${icon("history", "ico-sm")} Try again</a>
      ${m.status !== "reviewed" && m.status !== "mastered" ? html`<button class="btn-small" data-mark="reviewed" data-a="${m.activity_id}" data-q="${m.question_id}">Mark as reviewed</button>` : ""}
      ${m.status !== "mastered" ? html`<button class="btn-small btn-primary" data-mark="mastered" data-a="${m.activity_id}" data-q="${m.question_id}">${icon("check", "ico-sm")} I've got it</button>` : html`<button class="btn-small" data-mark="open" data-a="${m.activity_id}" data-q="${m.question_id}">Review again</button>`}</span></div></article>`;
  view("Mistake review", html`<div>${pageHead("Mistake review", "Questions you answered incorrectly in your latest attempt, with the correct answer and why.")}
    ${d.mistakes.length ? html`<div class="filters"><div class="chips" aria-label="Show">${[["open", "To review"], ["mastered", "Mastered"], ["all", "All"]].map(([v, t]) => html`<button class="chip" data-status="${v}" aria-pressed="${f.status === v}">${t}</button>`)}</div>
      ${courses.length > 1 ? sel("course", "All courses", courses, f.course) : ""}${modules.length > 1 ? sel("module", "All modules", modules, f.module) : ""}${types.length > 1 ? sel("type", "All question types", types.map((t) => [t, d.categories[t]]), f.type) : ""}</div>
      ${list.length ? html`<div class="stack">${list.map(card)}</div>` : empty("check", f.status === "open" ? "Nothing to review here" : "No questions match", f.status === "open" ? "Every mistake that matches these filters is marked as mastered." : "Try another filter.")}`
    : empty("target", d.attempts ? "No mistakes to review" : "No practice submitted yet", d.attempts ? "You answered every question correctly in your latest attempts. Well done." : "When you check your answers in a lesson, any questions you get wrong will appear here with the correct answer and an explanation.")}
    ${d.skipped ? html`<p class="small muted" style="margin-top:14px">${plural(d.skipped, "older attempt")} on activities that have changed since, or that you can no longer open, ${d.skipped === 1 ? "is" : "are"} not shown.</p>` : ""}</div>`);
  const go = (k, v) => { const n = new URLSearchParams({ ...f, [k]: v }); if (k === "course") n.delete("module"); [...n.keys()].forEach((x) => !n.get(x) && n.delete(x)); location.hash = `#/mistakes?${n}`; };
  main.querySelectorAll("[data-f]").forEach((s) => s.addEventListener("change", () => go(s.dataset.f, s.value)));
  main.querySelectorAll("[data-status]").forEach((b) => b.addEventListener("click", () => go("status", b.dataset.status)));
  main.querySelectorAll("[data-mark]").forEach((b) => b.addEventListener("click", async () => {
    try { await api("/api/mistakes/status", { method: "POST", body: { activity_id: b.dataset.a, question_id: b.dataset.q, status: b.dataset.mark } });
      toast(b.dataset.mark === "mastered" ? "Marked as mastered" : b.dataset.mark === "reviewed" ? "Marked as reviewed" : "Back in your review list"); pageMistakes(); } catch (err) { toast(err.message); }
  }));
}

// ---------- study planner ----------
const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]];
// ---------- learning profile and onboarding ----------
const localDay = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const BANDS = [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9];
const SKILL4 = [["listening", "Listening"], ["reading", "Reading"], ["writing", "Writing"], ["speaking", "Speaking"]];
const WEAK = [["tfng", "True / False / Not Given"], ["ynng", "Yes / No / Not Given"], ["matching-headings", "Matching headings"], ["matching-information", "Matching information"],
  ["mcq", "Multiple choice"], ["sentence", "Sentence completion"], ["summary", "Summary completion"], ["short", "Short answers"], ["timing", "Finishing on time"], ["vocabulary", "Vocabulary"], ["spelling", "Spelling"], ["grammar", "Grammar"]];
const TASK_TEXT = { lesson: "Guided lesson", vocab: "Vocabulary review", mistakes: "Mistake review", practice: "Targeted practice", revision: "Revision" };
const bandSel = (name, value, label, unknown) => html`<div><label for="b-${name}">${label}</label><select id="b-${name}" name="${name}"><option value="">${unknown ? "I don't know" : "Not set"}</option>${unknown ? html`<option value="unknown" ${value === "unknown" ? raw("selected") : ""}>I don't know yet</option>` : ""}${BANDS.map((b) => html`<option value="${b}" ${value === b ? raw("selected") : ""}>${b}</option>`)}</select></div>`;
async function pageWelcome(edit = false) {
  const d = await api("/api/profile");
  const p = d.profile;
  let step = 0;
  const steps = [
    ["Your exam", () => html`<fieldset><legend>Which IELTS test are you taking?</legend>${[["academic", "IELTS Academic"], ["general", "IELTS General Training"], ["", "I'm not sure yet"]].map(([v, l]) => html`<label class="opt"><input type="radio" name="module" value="${v}" ${(p.module || "") === v ? raw("checked") : ""}> ${l}</label>`)}</fieldset>
      ${d.scope.reading_only ? html`<p class="small muted">The academy has Reading courses for now, so your first plan will be a Reading plan.</p>` : ""}`],
    ["Where you are now", () => html`<div class="field-row">${bandSel("current_overall", p.current_overall, "Current overall band", true)}<div><label for="ss">These scores are</label><select id="ss" name="score_source">${[["unknown", "Not sure"], ["test", "From a real IELTS test"], ["self", "My own estimate"]].map(([v, l]) => html`<option value="${v}" ${p.score_source === v ? raw("selected") : ""}>${l}</option>`)}</select></div></div>
      <p class="small muted" style="margin:10px 0 4px">Skill bands (optional)</p><div class="field-row four">${SKILL4.map(([k, l]) => bandSel("cs_" + k, p.current_skills[k], l))}</div>
      <div class="alert alert-info" style="margin-top:14px"><p class="small">Not sure of your level? That's fine. A diagnostic test isn't available in the academy yet, so we won't guess a band for you. Your plan will use your target, your time and your real progress.</p></div>`],
    ["Your goal", () => html`<div class="field-row">${bandSel("target_overall", p.target_overall, "Target overall band")}<div><label for="ed">Exam date <span class="hint">(optional)</span></label><input id="ed" type="date" name="exam_date" value="${p.exam_date || ""}" min="${localDay()}"></div></div>
      <p class="small muted" style="margin:10px 0 4px">Target skill bands (optional)</p><div class="field-row four">${SKILL4.map(([k, l]) => bandSel("ts_" + k, p.target_skills[k], l))}</div>`],
    ["Your study time", () => html`<label for="mpd">Time you can study on a study day</label><select id="mpd" name="minutes_per_day">${[15, 20, 30, 45, 60, 90, 120].map((m) => html`<option value="${m}" ${p.minutes_per_day === m ? raw("selected") : ""}>${mins(m)}</option>`)}</select>
      <fieldset style="border:0;padding:0;margin:14px 0 0;background:none"><legend class="small" style="font-size:.875rem">Study days</legend><div class="daypick">${DAYS.map(([k, l]) => html`<label><input type="checkbox" name="days" value="${k}" data-multi="1" ${p.days.includes(k) ? raw("checked") : ""}><span>${l}</span></label>`)}</div></fieldset>
      <label for="pt">Preferred study time <span class="hint">(optional)</span></label><select id="pt" name="preferred_time"><option value="">No preference</option>${[["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"]].map(([v, l]) => html`<option value="${v}" ${p.preferred_time === v ? raw("selected") : ""}>${l}</option>`)}</select>`],
    ["What to focus on", () => html`<fieldset><legend>Skills that matter most to you</legend><div class="chip-checks">${SKILL4.map(([k, l]) => html`<label class="opt"><input type="checkbox" name="priority_skills" value="${k}" data-multi="1" ${p.priority_skills.includes(k) ? raw("checked") : ""}> ${l}</label>`)}</div></fieldset>
      <fieldset><legend>Things you find hard <span class="hint">(optional)</span></legend><div class="chip-checks">${WEAK.map(([k, l]) => html`<label class="opt"><input type="checkbox" name="weaknesses" value="${k}" data-multi="1" ${p.weaknesses.includes(k) ? raw("checked") : ""}> ${l}</label>`)}</div></fieldset>`],
  ];
  const collect = (f) => {
    const fd = new FormData(f), o = {};
    for (const k of ["module", "current_overall", "score_source", "target_overall", "exam_date", "minutes_per_day", "preferred_time"]) if (fd.has(k)) o[k] = fd.get(k) || null;
    if (f.querySelector("[name=days]")) o.days = fd.getAll("days");
    if (f.querySelector("[name=priority_skills]")) { o.priority_skills = fd.getAll("priority_skills"); o.weaknesses = fd.getAll("weaknesses"); }
    if (f.querySelector("[name=cs_reading]")) o.current_skills = Object.fromEntries(SKILL4.map(([k]) => [k, fd.get("cs_" + k) || null]));
    if (f.querySelector("[name=ts_reading]")) o.target_skills = Object.fromEntries(SKILL4.map(([k]) => [k, fd.get("ts_" + k) || null]));
    if (o.minutes_per_day) o.minutes_per_day = Number(o.minutes_per_day);
    return o;
  };
  const draw = () => {
    view(edit ? "Learning profile" : "Welcome", html`<div class="form stack wizard" style="max-width:680px">
      <div><span class="eyebrow">${edit ? "Learning profile" : `Welcome, ${firstName(state.user.name)}`}</span><h1>${steps[step][0]}</h1>
      <p class="muted">${edit ? "Change anything here. If it affects your study plan, we'll ask before changing your schedule." : "A few questions so we can recommend a study plan. Every question is optional, and you can finish later."}</p></div>
      <ol class="steps" aria-label="Steps">${steps.map(([t], i) => html`<li class="${i === step ? "on" : i < step ? "done" : ""}" ${i === step ? raw('aria-current="step"') : ""}><span>${i + 1}</span><em>${t}</em></li>`)}</ol>
      <form id="wz">${steps[step][1]()}<div class="form-msg"></div>
        <div class="spread" style="margin-top:18px"><div class="row">${step ? html`<button type="button" data-act="back">Back</button>` : ""}${!edit ? html`<button type="button" class="btn-ghost" data-act="skip">Finish later</button>` : html`<a class="btn btn-ghost" href="#/planner">Cancel</a>`}</div>
        <button class="btn-primary">${step < steps.length - 1 ? "Next" : edit ? "Save profile" : "Save and see my plan"}</button></div></form></div>`);
    const f = $("#wz");
    const keep = () => Object.assign(p, collect(f), { current_skills: { ...p.current_skills, ...(collect(f).current_skills || {}) } });
    f.querySelector("[data-act=back]")?.addEventListener("click", () => { keep(); step--; draw(); });
    f.querySelector("[data-act=skip]")?.addEventListener("click", async () => { await api("/api/profile", { method: "PUT", body: { skip: true } }); await loadMe(); location.hash = "#/"; });
    bindForm(f, async () => {
      keep();
      if (step < steps.length - 1) { step++; return draw(); }
      const r = await api("/api/profile", { method: "PUT", body: { profile: p, complete: true } });
      await loadMe();
      toast("Learning profile saved");
      location.hash = edit && !r.plan_update_suggested ? "#/planner" : "#/planner?make=1";
    });
    f.querySelector("input, select")?.focus({ preventScroll: true });
  };
  draw();
}

// ---------- My IELTS Roadmap ----------
const dayName = (iso, long) => new Date(iso + "T00:00:00").toLocaleDateString("en-AU", long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" });
function taskLine(t, vocab) {
  const st = t.status ? html`<span class="tick">${t.status === "done" ? icon("check", "ico-sm") : ""}<span class="sr">${{ done: "Done", missed: "Missed", today: "To do today", upcoming: "Coming up" }[t.status]}</span></span>` : html`<span class="tick kind-${t.kind}"></span>`;
  let label, why, href;
  if (t.kind === "lesson") { label = t.title; why = `${t.course_title}${t.module_title ? " · " + t.module_title : ""}`; href = `#/learn/${t.course_slug}/${t.slug}`; }
  else if (t.kind === "vocab") { label = "Review vocabulary"; why = vocab && t.status && t.status !== "done" ? (vocab.due_now ? `${plural(vocab.due_now, "card")} due now` : "No cards due. Practise in context or add new words.") : `Up to ${plural(t.cards, "card")}${t.new_cards ? `, including ${t.new_cards} new` : ""}`; href = vocab && !vocab.due_now && t.status !== "done" ? "#/vocab/practice?mode=context" : "#/vocab/review"; }
  else if (t.kind === "mistakes") { label = "Review your incorrect answers"; why = `About ${plural(t.count, "question")}`; href = "#/mistakes"; }
  else if (t.kind === "practice") { label = `Practise ${t.label}`; why = `Redo ${t.lesson.title}`; href = `#/learn/${t.lesson.path}`; }
  else { label = "Revision"; why = t.label; href = "#/mistakes?status=all"; }
  return html`<li class="task ${t.status === "done" ? "done" : ""} ${t.status === "missed" ? "missed" : ""}">${st}<span><a href="${href}">${label}</a><span class="why">${TASK_TEXT[t.kind]} · ${why}</span></span><span class="xs muted">${mins(t.minutes)}</span></li>`;
}
function workloadBars(w) {
  const kinds = ["lesson", "practice", "mistakes", "vocab", "revision"];
  return html`<div class="wl" role="img" aria-label="${kinds.filter((k) => w.by_kind[k]).map((k) => `${TASK_TEXT[k]} ${mins(w.by_kind[k])}`).join(", ")}">${kinds.filter((k) => w.by_kind[k]).map((k) => html`<i class="kind-${k}" style="flex:${w.by_kind[k]}" title="${TASK_TEXT[k]} ${mins(w.by_kind[k])}"></i>`)}</div>`;
}
const legend = html`<p class="wl-legend xs muted">${["lesson", "practice", "mistakes", "vocab", "revision"].map((k) => html`<span><i class="kind-${k}"></i>${TASK_TEXT[k]}</span>`)}</p>`;
function planPreview(plan, overrides) {
  const pr = plan.profile;
  const lessonsN = plan.days.flatMap((d) => d.tasks).filter((t) => t.kind === "lesson").length;
  return html`<section class="card"><div class="card-head"><div><span class="eyebrow">Recommended plan · not active yet</span><h2>${plan.title}</h2></div></div>
    ${plan.warnings.map((w) => html`<div class="alert" style="margin-bottom:10px"><p class="small">${w.text}</p></div>`)}
    <div class="facts">${[["Each study day", mins(pr.minutes_per_day)], ["Study days", `${pr.days.length} a week`], ["Lessons planned", String(lessonsN)],
      ["Finish lessons by", plan.finish_date ? fmtDate(plan.finish_date) : plan.unscheduled ? "After your exam" : "–"], ...(plan.exam_days_left > 0 ? [["Exam in", plural(plan.exam_days_left, "day")]] : [])]
      .map(([k, v]) => html`<div class="fact"><strong>${v}</strong><span>${k}</span></div>`)}</div>
    <h3 style="margin:18px 0 8px">Weekly workload</h3>${legend}
    <div class="stack" style="gap:8px">${plan.weeks.slice(0, 6).map((w) => html`<div class="wl-row"><span class="small">${new Date(w.start + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span>${workloadBars(w)}<span class="xs muted">${mins(w.minutes)}</span></div>`)}
      ${plan.weeks.length > 6 ? html`<p class="xs muted">and ${plural(plan.weeks.length - 6, "more week")}.</p>` : ""}</div>
    <h3 style="margin:18px 0 8px">First study days</h3>
    <div class="stack" style="gap:10px">${plan.days.slice(0, 4).map((d) => html`<div><p class="small strong" style="margin:0 0 4px">${dayName(d.date, true)} · ${mins(d.minutes)}</p><ul class="tasks">${d.tasks.map((t) => taskLine(t))}</ul></div>`)}</div>
    ${plan.recommendations.length ? html`<h3 style="margin:18px 0 8px">Notes on this plan</h3><ul class="small" style="margin:0;padding-left:18px">${plan.recommendations.map((r) => html`<li>${r.text}</li>`)}</ul>` : ""}
    <p class="xs muted" style="margin-top:14px">The plan is a guide built from lesson times and your own activity. It can't promise a particular IELTS band.</p>
    <div class="row" style="margin-top:16px"><button class="btn-primary" data-rm="confirm">${icon("check")} Confirm this plan</button><button data-rm="edit" aria-expanded="false" aria-controls="rmEdit">Edit</button><button data-rm="regen">Make it again</button><button class="btn-ghost" data-rm="reject">Reject</button></div>
    <form id="rmEdit" class="sub-card" hidden><h3>Change this plan</h3><div class="field-row">
      <div><label for="e-mpd">Each study day</label><select id="e-mpd" name="minutes_per_day">${[15, 20, 30, 45, 60, 90, 120].map((m) => html`<option value="${m}" ${pr.minutes_per_day === m ? raw("selected") : ""}>${mins(m)}</option>`)}</select></div>
      <div><label for="e-ed">Exam date</label><input id="e-ed" type="date" name="exam_date" value="${pr.exam_date || ""}"></div></div>
      <fieldset style="border:0;padding:0;margin:12px 0 0;background:none"><legend class="small" style="font-size:.875rem">Study days</legend><div class="daypick">${DAYS.map(([k, l]) => html`<label><input type="checkbox" name="days" value="${k}" data-multi="1" ${pr.days.includes(k) ? raw("checked") : ""}><span>${l}</span></label>`)}</div></fieldset>
      <div class="field-row"><div><label for="e-vs">Time for vocabulary</label><select id="e-vs" name="vocab_share">${[0.1, 0.15, 0.2, 0.25, 0.3].map((v) => html`<option value="${v}" ${pr.vocab_share === v ? raw("selected") : ""}>${Math.round(v * 100)}% of each day</option>`)}</select></div>
      <div><label for="e-nc">New cards a day</label><select id="e-nc" name="new_cards_per_day">${[0, 5, 10, 15, 20].map((v) => html`<option value="${v}" ${pr.new_cards_per_day === v ? raw("selected") : ""}>${v}</option>`)}</select></div></div>
      <div class="form-msg"></div><p class="row" style="margin-top:12px"><button class="btn-primary">Update preview</button></p>
      <p class="xs muted">These changes are saved to your learning profile when you confirm the plan.</p></form></section>`;
}
async function pagePlanner() {
  const p = qs();
  let d = await api(`/api/roadmap?today=${localDay()}`);
  if (p.get("make") && !d.draft) { await api(`/api/roadmap/draft?today=${localDay()}`, { method: "POST", body: { reason: d.active ? "profile_change" : "new" } }); history.replaceState(null, "", "#/planner"); d = await api(`/api/roadmap?today=${localDay()}`); }
  const pr = d.profile, t = d.tracking;
  const vocab = (await api("/api/home").catch(() => null))?.vocab_studio;
  const examLeft = pr.exam_date ? Math.ceil((Date.parse(pr.exam_date) - Date.parse(d.day)) / 86400000) : null;
  const suggestion = d.suggestion && !d.draft ? { missed: [`You missed ${plural(d.suggestion.count, "planned lesson")}.`, "Reschedule what's left", "missed"],
    profile_change: ["Your learning profile changed since you confirmed this plan.", "See an updated plan", "profile_change"], finished: ["You've reached the end of this plan.", "Make a new plan", "regenerate"] }[d.suggestion.reason] : null;
  const side = html`<aside class="stack">
    <section class="card">${examLeft != null && examLeft >= 0 ? html`<div style="text-align:center;margin-bottom:12px"><div class="stat" style="font-size:2.4rem">${examLeft}</div><div class="small muted">${examLeft === 1 ? "day" : "days"} until your exam</div></div>` : ""}
      <dl class="kv"><dt>Test</dt><dd>${pr.module === "general" ? "General Training" : pr.module === "academic" ? "Academic" : "Not set"}</dd>
        <dt>Current level</dt><dd>${pr.current_overall === "unknown" || pr.current_overall == null ? "Not known yet" : `${pr.current_overall}${pr.score_source === "test" ? " (real test)" : pr.score_source === "self" ? " (your estimate)" : ""}`}</dd>
        <dt>Target</dt><dd>${pr.target_overall ? `Band ${pr.target_overall}` : "Not set"}</dd><dt>Study time</dt><dd>${mins(pr.minutes_per_day)} × ${pr.days.length} days</dd></dl>
      <p style="margin-top:12px"><a class="btn btn-small" href="#/profile">${icon("pen", "ico-sm")} Edit learning profile</a></p></section>
    ${d.history.length ? html`<section class="card"><h2>Plan history</h2><ul class="mini-list">${d.history.slice(0, 6).map((h) => html`<li><span class="small">${h.title || "Study plan"}<br><span class="xs muted">${{ active: "Active", superseded: "Replaced", rejected: "Rejected" }[h.status] || h.status} · ${fmtDate(h.decided_at || h.created_at)}</span></span></li>`)}</ul></section>` : ""}
  </aside>`;
  let body;
  if (d.draft) body = planPreview(d.draft.plan);
  else if (d.active) {
    const upcoming = t.days.filter((x) => x.date > d.day).slice(0, 5);
    body = html`<div class="stack">${suggestion ? html`<div class="alert"><p>${suggestion[0]} Your history stays as it is. <button class="btn-small" data-new="${suggestion[2]}">${suggestion[1]}</button></p></div>` : ""}
      <section class="card"><div class="card-head"><div><span class="eyebrow">${d.active.plan.title}</span><h2>Today</h2></div><span class="small muted">${t.lessons_done} of ${plural(t.lessons_total, "lesson")} done</span></div>
        ${t.today ? html`<ul class="tasks">${t.today.tasks.map((x) => taskLine(x, vocab))}</ul>` : html`<p class="muted">Today isn't a study day in your plan.${t.next ? ` Your next study day is ${dayName(t.next.date, true)}.` : ""}</p>
          ${vocab?.due_now ? html`<p><a class="btn" href="#/vocab/review">${icon("cards")} Review ${plural(vocab.due_now, "card")} anyway</a></p>` : ""}`}</section>
      ${upcoming.length ? html`<section class="card"><h2>Coming up</h2><div class="stack" style="gap:10px">${upcoming.map((x) => html`<div><p class="small strong" style="margin:0 0 4px">${dayName(x.date, true)} · ${mins(x.minutes)}</p><ul class="tasks">${x.tasks.map((y) => taskLine(y))}</ul></div>`)}</div></section>` : ""}
      ${t.missed.length ? html`<section class="card"><h2>Missed lessons</h2><ul class="mini-list">${t.missed.slice(0, 8).map((m) => html`<li><span class="small">${m.title}</span><span class="xs muted">${dayName(m.date)}</span></li>`)}</ul></section>` : ""}
      <section class="card"><h2>Weekly workload</h2>${legend}<div class="stack" style="gap:8px">${d.active.plan.weeks.slice(0, 8).map((w) => html`<div class="wl-row"><span class="small">${new Date(w.start + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span>${workloadBars(w)}<span class="xs muted">${mins(w.minutes)}</span></div>`)}</div>
        <p class="row" style="margin-top:14px"><button class="btn-small" data-new="regenerate">Make a new plan</button></p></section></div>`;
  } else body = html`<section class="card">${empty("calendar", "No study plan yet", d.profile_completed ? "We'll recommend a plan from your learning profile. You can change it before you confirm it." : "Answer a few questions about your goal and your time, or start with the usual settings and change them later.",
    html`<div class="row" style="justify-content:center">${d.profile_completed ? "" : html`<a class="btn btn-primary" href="#/profile">Set up my learning profile</a>`}<button class="${d.profile_completed ? "btn-primary" : ""}" data-new="new">Recommend a plan</button></div>`)}</section>`;
  view("My IELTS Roadmap", html`<div>${pageHead("My IELTS Roadmap", "Your recommended study plan. Nothing changes in your schedule until you confirm it.")}
    <div class="dash" style="grid-template-columns:minmax(0,1fr) minmax(260px,340px)">${body}${side}</div></div>`);
  const draft = async (reason, overrides) => { await api(`/api/roadmap/draft?today=${localDay()}`, { method: "POST", body: { reason, overrides } }); pagePlanner(); };
  main.querySelectorAll("[data-new]").forEach((b) => b.addEventListener("click", () => draft(b.dataset.new).catch((e) => toast(e.message))));
  if (d.draft) {
    const id = d.draft.id, reason = d.draft.reason;
    main.querySelector("[data-rm=confirm]").addEventListener("click", async () => { await api(`/api/roadmap/${id}/confirm`, { method: "POST", body: {} }); toast("Your plan is active"); pagePlanner(); });
    main.querySelector("[data-rm=regen]").addEventListener("click", () => draft("regenerate", d.draft.inputs.overrides));
    main.querySelector("[data-rm=reject]").addEventListener("click", async () => { if (!(await confirmBox("Reject this plan?", d.active ? "Your current plan stays active." : "You can ask for a new recommendation at any time.", "Reject plan"))) return; await api(`/api/roadmap/${id}/reject`, { method: "POST", body: {} }); pagePlanner(); });
    const eb = main.querySelector("[data-rm=edit]"), ef = $("#rmEdit");
    eb.addEventListener("click", () => { ef.hidden = !ef.hidden; eb.setAttribute("aria-expanded", !ef.hidden); if (!ef.hidden) ef.querySelector("select")?.focus(); });
    bindForm(ef, async (v, f) => { const fd = new FormData(f); await draft(reason, { minutes_per_day: Number(v.minutes_per_day), exam_date: v.exam_date || null, days: fd.getAll("days"), vocab_share: Number(v.vocab_share), new_cards_per_day: Number(v.new_cards_per_day) }); });
  }
}

// ---------- Vocabulary Studio ----------
const POS_LIST = ["", "noun", "verb", "adjective", "adverb", "phrase", "phrasal verb", "collocation", "idiom", "preposition", "conjunction", "other"];
const cardBadge = (w) => w.needs_definition ? html`<span class="badge badge-warn">Needs a definition</span>` : html`<span class="badge ${w.card_status === "mastered" ? "badge-ok" : w.card_status === "learning" ? "badge-ink" : "badge-line"}">${{ new: "New", learning: "Learning", mastered: "Mastered" }[w.card_status]}</span>${w.difficult ? html` <span class="badge badge-bad">Difficult</span>` : ""}`;
const nextDue = (w) => !w.due_at ? "" : Date.parse(w.due_at) <= Date.now() ? "Due now" : `Next review ${fmtDate(w.due_at)}`;
async function saveWord(body) {
  try { return await api("/api/vocab", { method: "POST", body }); }
  catch (e) {
    if (e.status !== 409 || !e.data?.matches) throw e;
    const m = e.data.matches[0];
    if (!(await confirmBox(`You've already saved "${m.term}"`, `${m.meaning ? `Saved meaning: ${m.meaning}. ` : ""}Save it again only if it has a different meaning or context here.`, "Save as a separate entry"))) return null;
    return api("/api/vocab", { method: "POST", body: { ...body, allow_duplicate: true } });
  }
}
async function pageVocab() {
  const p = qs(), q = p.get("q") || "", filter = p.get("filter") || "", course = p.get("course") || "", mod = p.get("module") || "";
  const params = new URLSearchParams(); if (q) params.set("q", q); if (filter) params.set("filter", filter); if (course) params.set("course", course); if (mod) params.set("module", mod);
  const d = await api(`/api/vocab${params.toString() ? "?" + params : ""}`);
  const c = d.counts; navCounts.vocab = c.due_now; renderNav();
  const go = (k, v) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); if (k === "course") n.delete("module"); location.hash = `#/vocab${n.toString() ? "?" + n : ""}`; };
  view("Vocabulary Studio", html`<div>${pageHead("Vocabulary Studio", "Words and phrases you've saved, with flashcards that bring each one back just before you'd forget it.")}
    <div class="vs-stats">${[["Saved", c.total], ["Due now", c.due_now], ["Learning", c.learning], ["Mastered", c.mastered]].map(([k, v]) => html`<div class="card"><div class="stat">${v}</div><div class="small muted">${k}</div></div>`)}</div>
    <div class="row" style="margin:14px 0 18px">${c.due_now || c.new_available ? html`<a class="btn btn-primary" href="#/vocab/review">${icon("cards")} Start review${c.due_now ? ` (${c.due_now} due)` : ""}</a>` : html`<span class="btn btn-primary" aria-disabled="true">${icon("check")} Nothing due now</span>`}
      ${c.difficult ? html`<a class="btn" href="#/vocab/review?filter=difficult">Review difficult words (${c.difficult})</a>` : ""}
      <a class="btn" href="#/vocab/practice?mode=mcq">Multiple choice</a><a class="btn" href="#/vocab/practice?mode=context">Words in context</a></div>
    ${c.needs_definition ? html`<div class="alert" style="margin-bottom:14px"><p class="small">${plural(c.needs_definition, "word")} ${c.needs_definition === 1 ? "needs" : "need"} a definition before ${c.needs_definition === 1 ? "it can be" : "they can be"} used in definition flashcards. <a href="#/vocab?filter=needs_definition">Show ${c.needs_definition === 1 ? "it" : "them"}</a></p></div>` : ""}
    <div class="dash" style="grid-template-columns:minmax(0,1fr) minmax(280px,360px)"><div>
      <div class="filters"><form class="search" id="vs" role="search">${icon("search")}<label class="sr" for="vq">Search your words</label><input id="vq" type="search" placeholder="Search your words" value="${q}"></form>
        <div class="chips" aria-label="Filter by status">${[["", "All"], ["new", "New"], ["learning", "Learning"], ["mastered", "Mastered"], ["difficult", "Difficult"]].map(([v, t]) => html`<button class="chip" data-f="${v}" aria-pressed="${filter === v}">${t}</button>`)}</div>
        ${d.courses.length ? html`<div class="row" style="gap:8px"><label class="sr" for="vc">Course</label><select id="vc" style="width:auto"><option value="">All courses</option>${d.courses.map((x) => html`<option value="${x.slug}" ${course === x.slug ? raw("selected") : ""}>${x.title}</option>`)}</select>
          ${course ? html`<label class="sr" for="vmd">Module</label><select id="vmd" style="width:auto"><option value="">All modules</option>${d.modules.filter((m) => m.course_slug === course).map((m) => html`<option value="${m.id}" ${mod === m.id ? raw("selected") : ""}>${m.title}</option>`)}</select>` : ""}</div>` : ""}</div>
      ${d.words.length ? html`<div class="stack">${d.words.map((w) => html`<article class="card vocab-item"><div><h3>${w.term}${w.part_of_speech ? html` <span class="xs muted" style="font-weight:400">${w.part_of_speech}</span>` : ""}</h3>
          <p style="margin:4px 0 0">${w.meaning || html`<span class="muted">No definition yet</span>`}${w.translation ? html` <span class="small muted">· ${w.translation}</span>` : ""}</p>
          ${w.context ? html`<blockquote class="ctx small">${w.context}</blockquote>` : w.context_locked ? html`<p class="xs muted" style="margin:6px 0 0">The original sentence is shown while you have access to its lesson.</p>` : ""}
          ${w.example ? html`<p class="small muted" style="margin:6px 0 0"><em>${w.example}</em></p>` : ""}${w.note ? html`<p class="small" style="margin:6px 0 0">${icon("note", "ico-sm")} ${w.note}</p>` : ""}
          <p class="xs muted" style="margin:8px 0 0">${cardBadge(w)} ${nextDue(w)}${w.lesson_title ? html` · From <a href="#/learn/${w.course_slug}/${w.lesson_slug}">${w.lesson_title}</a>` : ""}${w.source === "teacher" ? " · Definition from your teacher" : ""}</p></div>
        <span class="row" style="gap:4px;align-self:start"><button class="icon-btn btn-small btn-ghost" data-vedit="${w.id}" data-tip="Edit" aria-label="Edit ${w.term}">${icon("pen", "ico-sm")}</button><button class="icon-btn btn-small btn-ghost" data-vdel="${w.id}" data-tip="Delete" aria-label="Delete ${w.term}">${icon("trash", "ico-sm")}</button></span></article>`)}</div>`
        : empty("cards", c.total ? "No words match" : "Vocabulary Studio is empty", c.total ? "Try another search or filter." : "Select a word in any reading passage and choose Save word, or add one here.")}</div>
      <aside><section class="card"><h2 id="vf-title">Add a word or phrase</h2><form id="vf"><input type="hidden" name="id"><label for="vt">Word or phrase</label><input id="vt" name="term" required maxlength="120">
        <div class="field-row"><div><label for="vp">Part of speech</label><select id="vp" name="part_of_speech">${POS_LIST.map((x) => html`<option value="${x}">${x || "Not set"}</option>`)}</select></div><div><label for="vtr">Translation <span class="hint">(optional)</span></label><input id="vtr" name="translation" maxlength="200"></div></div>
        <label for="vm">Definition</label><textarea id="vm" name="meaning" rows="2" maxlength="500" placeholder="In your own words"></textarea>
        <label for="vcx">Original sentence <span class="hint">(optional)</span></label><textarea id="vcx" name="context" rows="2" maxlength="300"></textarea>
        <label for="ve">Your own example</label><textarea id="ve" name="example" rows="2" maxlength="500"></textarea>
        <label for="vn">Notes</label><input id="vn" name="note" maxlength="1000"><div class="form-msg"></div><p class="row" style="margin-top:14px"><button class="btn-primary">Save word</button><button type="button" id="vcancel" hidden>Cancel</button></p></form></section></aside></div></div>`);
  $("#vs").addEventListener("submit", (e) => { e.preventDefault(); go("q", $("#vq").value.trim()); });
  main.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => go("filter", b.dataset.f)));
  $("#vc")?.addEventListener("change", (e) => go("course", e.target.value));
  $("#vmd")?.addEventListener("change", (e) => go("module", e.target.value));
  main.querySelectorAll("[data-vdel]").forEach((b) => b.addEventListener("click", async () => { const w = d.words.find((x) => x.id === b.dataset.vdel); if (!(await confirmBox(`Delete "${w.term}"?`, "This removes the word and its review history.", "Delete", true))) return; await api(`/api/vocab/${w.id}`, { method: "DELETE" }); pageVocab(); }));
  const f = $("#vf");
  main.querySelectorAll("[data-vedit]").forEach((b) => b.addEventListener("click", () => {
    const w = d.words.find((x) => x.id === b.dataset.vedit);
    ["id", "term", "meaning", "example", "note", "translation", "part_of_speech", "context"].forEach((k) => (f[k].value = w[k] || ""));
    f.context.disabled = w.source !== "student"; f.context.title = w.source !== "student" ? "The sentence from the passage stays as you saved it." : "";
    $("#vf-title").textContent = "Edit word"; $("#vcancel").hidden = false; f.term.focus();
  }));
  $("#vcancel").addEventListener("click", () => { f.reset(); f.id.value = ""; f.context.disabled = false; $("#vf-title").textContent = "Add a word or phrase"; $("#vcancel").hidden = true; });
  bindForm(f, async (v) => { const { id, ...body } = v; if (id) { await api(`/api/vocab/${id}`, { method: "PATCH", body }); toast("Word updated"); } else { const r = await saveWord(body); if (!r) return; toast(r.needs_definition ? "Saved. Add a definition to use it in flashcards." : "Word saved"); } pageVocab(); });
}
const tokenId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^A-Za-z0-9_-]/g, "");
async function pageReview() {
  const p = qs(), filter = p.get("filter") || "due", mode = ["w2d", "d2w", "context"].includes(p.get("mode")) ? p.get("mode") : "w2d";
  const params = new URLSearchParams({ mode, filter }); for (const k of ["course", "module"]) if (p.get(k)) params.set(k, p.get(k));
  const d = await api(`/api/vocab/due?${params}`);
  const cards = d.cards, tally = { again: 0, hard: 0, good: 0 };
  let i = 0, shown = false, busy = false;
  const modeTabs = html`<div class="chips" aria-label="Card direction">${[["w2d", "Word → definition"], ["d2w", "Definition → word"], ["context", "Sentence → word"]].map(([v, t]) => html`<a class="chip" href="#/vocab/review?${new URLSearchParams({ ...Object.fromEntries(params), mode: v })}" aria-pressed="${mode === v}">${t}</a>`)}</div>`;
  if (!cards.length) {
    return view("Review", html`<div>${pageHead("Flashcard review", "")}${modeTabs}<div class="card" style="margin-top:14px">${empty("check", d.counts.total ? "Nothing to review right now" : "No words saved yet",
      d.counts.total ? (d.unusable ? `${plural(d.unusable, "word")} can't be used in this kind of card yet (no definition or sentence).` : "Your next cards will be ready later. You could practise words in context meanwhile.") : "Save words from reading passages to start reviewing.",
      html`<div class="row" style="justify-content:center">${d.counts.total >= 1 ? html`<a class="btn btn-primary" href="#/vocab/practice?mode=context">Practise in context</a>` : html`<a class="btn btn-primary" href="#/courses">Go to my courses</a>`}<a class="btn" href="#/vocab">Vocabulary Studio</a></div>`)}</div></div>`);
  }
  const front = (c) => mode === "w2d" ? html`<p class="fc-term">${c.term}</p>${c.part_of_speech ? html`<p class="small muted">${c.part_of_speech}</p>` : ""}`
    : mode === "d2w" ? html`<p class="fc-def">${c.meaning}</p>${c.part_of_speech ? html`<p class="small muted">${c.part_of_speech}</p>` : ""}`
    : html`<p class="fc-def">${clozeHtml(c)}</p>`;
  const back = (c) => html`${mode !== "w2d" ? html`<p class="fc-term">${c.term}</p>` : ""}${mode !== "d2w" && c.meaning ? html`<p class="fc-def">${c.meaning}</p>` : ""}${c.translation ? html`<p class="small muted">${c.translation}</p>` : ""}
    ${c.context && mode !== "context" ? html`<blockquote class="ctx small">${c.context}</blockquote>` : ""}${c.example ? html`<p class="small"><em>${c.example}</em></p>` : ""}
    ${c.lesson_title ? html`<p class="xs muted">From ${c.lesson_title}</p>` : ""}`;
  const draw = () => {
    if (i >= cards.length) {
      const n = tally.again + tally.hard + tally.good;
      view("Review complete", html`<div>${pageHead("Review complete", "")}<section class="card" style="max-width:640px">
        <div class="vs-stats">${[["Reviewed", n], ["Good", tally.good], ["Hard", tally.hard], ["Again", tally.again]].map(([k, v]) => html`<div><div class="stat">${v}</div><div class="small muted">${k}</div></div>`)}</div>
        <p style="margin-top:14px">${tally.again ? `${plural(tally.again, "card")} will come back in about 10 minutes.` : "Well done. Your next cards are scheduled."}</p>
        <div class="row"><a class="btn btn-primary" href="#/vocab/review?${params}">Check for more cards</a><a class="btn" href="#/vocab">Vocabulary Studio</a><a class="btn" href="#/planner">My roadmap</a></div></section></div>`);
      return;
    }
    const c = cards[i];
    view("Review", html`<div>${pageHead("Flashcard review", "")}${modeTabs}
      <div class="fc-wrap"><div class="spread small muted"><span>Card ${i + 1} of ${cards.length}</span><span>${c.difficult ? "Difficult word" : c.reps ? "Review" : "New word"}</span></div>${bar(Math.round((i / cards.length) * 100))}
      <button class="flashcard ${shown ? "shown" : ""}" id="fc" aria-live="polite" aria-label="${shown ? "Answer shown" : "Show the answer"}">${front(c)}${shown ? html`<hr>${back(c)}` : html`<span class="xs muted fc-hint">Tap, click or press Space to show the answer</span>`}</button>
      ${shown ? html`<div class="rate" role="group" aria-label="How well did you know it?"><button data-r="again"><b>Again</b><small>1 · about 10 min</small></button><button data-r="hard"><b>Hard</b><small>2 · tomorrow</small></button><button class="btn-primary" data-r="good"><b>Good</b><small>3 · ${nextGood(c)}</small></button></div>`
        : html`<p class="row" style="justify-content:center"><button class="btn-primary" id="show">Show answer</button></p>`}</div></div>`);
    $("#fc").addEventListener("click", () => { if (!shown) { shown = true; draw(); main.querySelector("[data-r=good]")?.focus(); } });
    $("#show")?.addEventListener("click", () => { shown = true; draw(); main.querySelector("[data-r=good]")?.focus(); });
    main.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => rate(b.dataset.r)));
  };
  const rate = async (r) => {
    if (busy || !shown) return; busy = true;
    const c = cards[i];
    try { await api(`/api/vocab/${c.id}/review`, { method: "POST", body: { rating: r, mode, token: tokenId(), reps: c.reps } }); tally[r]++; }
    catch (e) { if (e.status !== 409) { busy = false; return toast(e.message); } }
    i++; shown = false; busy = false; draw();
  };
  const onKey = (e) => {
    if (!location.hash.startsWith("#/vocab/review")) return document.removeEventListener("keydown", onKey);
    if (e.target.closest("input, textarea, select")) return;
    if (!shown && (e.key === " " || e.key === "Enter") && !e.target.closest("a, button:not(#fc)")) { e.preventDefault(); shown = true; draw(); main.querySelector("[data-r=good]")?.focus(); }
    else if (shown && ["1", "2", "3"].includes(e.key)) { e.preventDefault(); rate(["again", "hard", "good"][Number(e.key) - 1]); }
  };
  document.addEventListener("keydown", onKey);
  draw();
}
const LADDER = [3, 7, 14, 30];
const nextGood = (c) => { const days = LADDER[Math.min(LADDER.length, (c.step || 0) + 1) - 1]; return `${days} days`; };
function clozeHtml(c) {
  const t = c.term.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\-]+");
  const m = c.context.match(new RegExp(`(^|[^\\p{L}\\p{N}])(${t})(?=$|[^\\p{L}\\p{N}])`, "iu"));
  if (!m) return c.context;
  const at = m.index + m[1].length;
  return html`${c.context.slice(0, at)}<span class="blank" aria-label="blank">${"_".repeat(Math.min(12, Math.max(4, m[2].length)))}</span>${c.context.slice(at + m[2].length)}`;
}
async function pageVocabPractice() {
  const mode = qs().get("mode") === "context" ? "context" : "mcq";
  const d = await api(`/api/vocab/practice?mode=${mode}&count=10`);
  const title = mode === "mcq" ? "Multiple choice" : "Words in context";
  const tabs = html`<div class="chips">${[["mcq", "Multiple choice"], ["context", "Words in context"]].map(([v, t]) => html`<a class="chip" href="#/vocab/practice?mode=${v}" aria-pressed="${mode === v}">${t}</a>`)}</div>`;
  if (!d.items.length) return view(title, html`<div>${pageHead(title, "Practice doesn't change your review schedule.")}${tabs}<div class="card" style="margin-top:14px">${empty("cards",
    mode === "mcq" ? "Save a few more words first" : "No sentences to practise yet",
    mode === "mcq" ? `Multiple choice needs at least four words with different definitions. Save ${plural(d.needed, "more word")} with a definition to start.` : "Words you save from reading passages keep their original sentence. Save some words from a passage to practise them in context.",
    html`<a class="btn btn-primary" href="#/vocab">Vocabulary Studio</a>`)}</div></div>`);
  let i = 0, score = 0, answered = null;
  const draw = () => {
    if (i >= d.items.length) return view(title, html`<div>${pageHead(title, "")}<section class="card" style="max-width:600px"><div class="stat">${score} / ${d.items.length}</div><p class="muted">${mode === "context" ? "Including answers you marked as right yourself." : "Correct answers."} Practice doesn't change your review schedule.</p>
      <div class="row"><a class="btn btn-primary" href="#/vocab/practice?mode=${mode}" data-again>Practise again</a><a class="btn" href="#/vocab">Vocabulary Studio</a></div></section></div>`), main.querySelector("[data-again]").addEventListener("click", (e) => { e.preventDefault(); pageVocabPractice(); });
    const it = d.items[i];
    const head = html`<div class="spread small muted"><span>Question ${i + 1} of ${d.items.length}</span><span>Score ${score}</span></div>${bar(Math.round((i / d.items.length) * 100))}`;
    if (mode === "mcq") {
      view(title, html`<div>${pageHead(title, "Choose the definition that matches the word.")}${tabs}<div class="fc-wrap">${head}<section class="card"><p class="fc-term">${it.term}</p>${it.part_of_speech ? html`<p class="small muted">${it.part_of_speech}</p>` : ""}
        <fieldset><legend class="sr">Definitions</legend>${it.options.map((o, k) => html`<button class="choice ${answered ? (o.id === it.answer ? "right" : o.id === answered ? "wrong" : "") : ""}" data-o="${o.id}" ${answered ? raw("disabled") : ""}><span class="qnum">${String.fromCharCode(65 + k)}</span>${o.text}</button>`)}</fieldset>
        ${answered ? html`<p class="q-result ${answered === it.answer ? "ok" : "bad"}" role="status">${answered === it.answer ? "Correct." : "Not quite. The right answer is highlighted."}</p><p><button class="btn-primary" id="nx">Next</button></p>` : ""}</section></div></div>`);
      main.querySelectorAll("[data-o]").forEach((b) => b.addEventListener("click", () => { answered = b.dataset.o; if (answered === it.answer) score++; draw(); $("#nx")?.focus(); }));
    } else {
      const norm = (s) => String(s || "").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{N}'\s-]/gu, " ").replace(/[\s-]+/g, " ").trim();
      view(title, html`<div>${pageHead(title, "Type the missing word or phrase from your saved sentence.")}${tabs}<div class="fc-wrap">${head}<section class="card">
        <p class="fc-def">${it.before}<span class="blank">${answered ? it.answer : "_".repeat(Math.min(12, Math.max(4, it.letters)))}</span>${it.after}</p>
        <p class="small muted">Starts with “${it.hint}” · ${plural(it.letters, "letter")}${it.part_of_speech ? ` · ${it.part_of_speech}` : ""}</p>
        ${answered ? html`<p class="q-result ${answered === "right" ? "ok" : "bad"}" role="status">${answered === "right" ? "Correct." : html`The answer is <strong>${it.answer}</strong>.${it.meaning ? ` It means: ${it.meaning}` : ""}`}</p>
          <p class="row">${answered === "wrong" ? html`<button id="mine">My answer was also right</button>` : ""}<button class="btn-primary" id="nx">Next</button></p>`
        : html`<form id="cf" class="row"><label class="sr" for="ca">Your answer</label><input id="ca" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1;min-width:180px"><button class="btn-primary">Check</button></form>`}</section></div></div>`);
      $("#cf")?.addEventListener("submit", (e) => { e.preventDefault(); const v = norm($("#ca").value); if (!v) return; answered = it.accept.includes(v) ? "right" : "wrong"; if (answered === "right") score++; draw(); $("#nx")?.focus(); });
      $("#ca")?.focus();
      $("#mine")?.addEventListener("click", () => { score++; answered = "right"; draw(); $("#nx")?.focus(); });
    }
    $("#nx")?.addEventListener("click", () => { i++; answered = null; draw(); });
  };
  draw();
}

// ---------- search ----------
async function pageSearch() {
  const q = qs().get("q") || "";
  const d = q.length >= 2 ? await api(`/api/search?q=${encodeURIComponent(q)}`) : { results: {} };
  const R = d.results, groups = [
    ["Courses", "book", (R.courses || []).map((c) => html`<li><span><a class="strong" href="#/course/${c.slug}">${c.title}</a><br><span class="small muted">${c.subtitle || ""}</span></span></li>`)],
    ["Lessons", "play", (R.lessons || []).map((l) => html`<li><span class="lrow">${l.locked ? stateDot(null, true) : ""}<span>${l.locked ? html`<span>${l.title}</span>` : html`<a class="strong" href="#/learn/${l.course_slug}/${l.slug}">${l.title}</a>`}<br><span class="small muted">${l.course_title} · ${l.module_title}${l.locked ? " · included with the full course" : ""}</span></span></span></li>`)],
    ["Your notes", "note", (R.notes || []).map((n) => html`<li><span><a class="strong" href="#/learn/${n.course_slug}/${n.lesson_slug}">${n.lesson_title}</a><br><span class="small muted clamp">${n.body}</span></span></li>`)],
    ["Your bookmarks", "bookmark", (R.bookmarks || []).map((b) => html`<li><span><a class="strong" href="#/learn/${b.course_slug}/${b.lesson_slug}">${b.lesson_title}</a><br><span class="small muted">${b.label || (b.video_ts >= 0 ? `Moment at ${fmtTime(b.video_ts)}` : "Lesson bookmark")}</span></span></li>`)],
    ["Your vocabulary", "cards", (R.vocab || []).map((v) => html`<li><span><a class="strong" href="#/vocab?q=${encodeURIComponent(v.term)}">${v.term}</a><br><span class="small muted">${v.meaning}</span></span></li>`)],
    ["Resources", "file", (R.resources || []).map((r) => html`<li><span><a class="strong" href="#/resources">${r.title}</a><br><span class="small muted">${r.course_title || "General"}</span></span></li>`)],
  ].filter((g) => g[2].length);
  view("Search", html`<div>${pageHead(q ? `Results for "${q}"` : "Search", "Search courses, lessons, your notes, bookmarks, vocabulary and resources.")}
    <form class="filters" id="sf" role="search"><div class="search">${icon("search")}<label class="sr" for="sq">Search</label><input id="sq" type="search" value="${q}" placeholder="Search"></div><button class="btn-small">Search</button></form>
    ${q.length < 2 ? html`<p class="muted">Type at least two letters.</p>` : groups.length ? html`<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">${groups.map(([t, ic, items]) => html`<section class="card result-group"><h2>${icon(ic)} ${t} <span class="tab-count">${items.length}</span></h2><ul class="mini-list">${items}</ul></section>`)}</div>`
      : empty("search", "No results", "Try a shorter or different word.")}</div>`);
  $("#sf").addEventListener("submit", (e) => { e.preventDefault(); location.hash = `#/search?q=${encodeURIComponent($("#sq").value.trim())}`; });
  if ($("#tsq")) $("#tsq").value = q;
}

// ---------- subscription & account ----------
const activeAccess = (d) => d.access.filter((a) => a.status === "active" && (!a.ends_at || a.ends_at > d.now));
async function pageBilling() {
  const d = await api("/api/billing");
  const p = qs(), act = activeAccess(d), sub = d.subscriptions[0];
  const headline = act.some((a) => a.scope === "academy") ? "Full academy access" : act.length ? `Access to ${plural(act.length, "course")}` : "Free account";
  view("Subscription", html`<div class="stack">${pageHead("Subscription", "Your access, your plan and your payments.")}
    ${p.get("checkout") === "success" ? html`<div class="alert alert-ok"><p>Thanks! Your payment is being confirmed. Your access appears here within a minute.</p></div>` : ""}
    ${!d.enabled ? html`<div class="alert alert-info"><p>Online payments are not switched on yet${d.mode === "test" ? " (test mode)" : ""}. Nothing can be bought or charged here.</p></div>` : d.mode === "test" ? html`<div class="alert"><p>Test mode: no real money is taken.</p></div>` : ""}
    <section class="card"><div class="status-hero"><span class="avatar avatar-lg" aria-hidden="true">${icon(act.length ? "check" : "user")}</span><div><div class="big">${headline}</div>
      <p class="muted" style="margin:2px 0 0">${sub ? `${sub.product_title || "Subscription"}: ${sub.status}${sub.current_period_end ? `, ${sub.cancel_at_period_end ? "ends on" : "renews on"} ${fmtDate(sub.current_period_end)}` : ""}` : act.length ? "Your access is shown below." : "Free courses and preview lessons are open to you."}</p></div></div>
      ${d.enabled && d.subscriptions.length ? html`<p style="margin:14px 0 0"><button data-act="portal">${icon("card", "ico-sm")} Manage payment method or cancel</button></p><p class="small muted" style="margin:8px 0 0">You can cancel at any time. You keep access until the end of the period you've paid for.</p>` : ""}</section>
    <section class="card"><h2>Your access</h2>${d.access.length ? html`<div class="table-wrap"><table><thead><tr><th scope="col">Course or plan</th><th scope="col">How you got it</th><th scope="col">Status</th><th scope="col">Until</th></tr></thead><tbody>${d.access.map((a) => html`<tr><td>${a.scope === "academy" ? "Whole academy" : a.course_title || a.product_title}</td><td>${{ purchase: "Purchase", subscription: "Subscription", manual: "Added by the academy", complimentary: "Complimentary", promotional: "Promotion" }[a.source] || a.source}</td><td>${a.status === "active" && (!a.ends_at || a.ends_at > d.now) ? html`<span class="badge badge-ok">Active</span>` : html`<span class="badge">${a.status === "active" ? "Ended" : a.status}</span>`}</td><td>${a.ends_at ? fmtDate(a.ends_at) : "No end date"}</td></tr>`)}</tbody></table></div>`
      : html`<p class="muted">No paid access yet.</p>`}<p class="small muted" style="margin:10px 0 0">If your access ends, your progress, notes and highlights stay saved for when you come back.</p></section>
    ${d.products.length && d.enabled ? html`<section class="card"><h2>Plans</h2><div class="row">${d.products.map((x) => html`<button class="btn-primary" data-act="buy" data-p="${x.slug}">${x.title}</button>`)}</div></section>` : ""}
    <section class="card"><h2>Payment history</h2>${d.payments.length ? html`<div class="table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead><tbody>${d.payments.map((x) => html`<tr><td>${fmtDate(x.created_at)}</td><td>${x.description}</td><td>${money(x.amount, x.currency)}</td><td>${x.status}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">No payments yet.</p>`}</section></div>`);
  main.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    try { const r = b.dataset.act === "buy" ? await api("/api/billing/checkout", { method: "POST", body: { product: b.dataset.p } }) : await api("/api/billing/portal", { method: "POST" });
      if (/^https:\/\/(checkout|billing)\.stripe\.com\//.test(r.url)) location.href = r.url; } catch (err) { toast(err.message); }
  });
}
async function pageAccount() {
  const u = state.user;
  const [prefsR, bill] = await Promise.all([api("/api/study/prefs").catch(() => ({ prefs: {} })), api("/api/billing").catch(() => null)]);
  const pr = prefsR.prefs || {}, act = bill ? activeAccess(bill) : [];
  const rate = Number(localStorage.getItem("dna_rate")) || pr.playback_rate || 1;
  const sec = (id, title, body) => html`<section class="card" id="${id}" aria-labelledby="${id}-h"><h2 id="${id}-h">${title}</h2>${body}</section>`;
  view("Profile and settings", html`<div>${pageHead("Profile and settings")}
    ${u.staff_needs_two_factor ? html`<div class="alert" role="status" style="margin-bottom:16px"><p><strong>Admin tools are locked.</strong> Staff accounts must sign in with two-step sign-in. Turn it on below, then the Admin menu appears.</p></div>` : ""}
    <div class="settings"><nav class="settings-nav" aria-label="Settings sections">${[["profile", "Profile"], ["learning", "Learning preferences"], ["security", "Sign-in and security"], ["subscription", "Subscription"], ["privacy", "Privacy"], ["data", "Your data"]].map(([k, t]) => html`<a href="#/account" data-jump="${k}">${t}</a>`)}</nav>
    <div class="stack">
      ${sec("profile", "Profile", html`<div class="row" style="margin-bottom:6px"><span class="avatar avatar-xl" aria-hidden="true">${initials(u.name)}</span><div><strong>${u.name}</strong><p class="small muted" style="margin:0">${u.email}</p><p class="xs muted" style="margin:2px 0 0">Your initials are shown as your profile picture.</p></div></div>
        <form id="pf"><label for="nm">Name</label><input id="nm" name="name" value="${u.name}" required maxlength="80" autocomplete="name"><input type="hidden" name="progress_emails" value=""><div class="form-msg"></div><p style="margin-top:14px"><button class="btn-primary">Save name</button></p></form>`)}
      ${sec("learning", "Learning preferences", html`<p class="small" style="margin:0 0 12px">Your goal, exam date and study time are in your <a href="#/profile">learning profile</a>, which shapes your study plan.</p><form id="lpf"><div class="field-row">
        <div><label for="lp-size">Reading text size</label><select id="lp-size" name="reading_size">${[["s", "Small"], ["m", "Medium"], ["l", "Large"], ["xl", "Extra large"]].map(([v, t]) => html`<option value="${v}" ${(pr.reading_size || document.documentElement.dataset.size || "m") === v ? raw("selected") : ""}>${t}</option>`)}</select></div>
        <div><label for="lp-rate">Video and audio speed</label><select id="lp-rate" name="playback_rate">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => html`<option value="${r}" ${rate === r ? raw("selected") : ""}>${r}×</option>`)}</select></div>
        <div><label for="lp-week">Weekly study target</label><select id="lp-week" name="weekly_minutes">${[60, 90, 120, 150, 180, 240, 300, 420, 600].map((m) => html`<option value="${m}" ${(pr.weekly_minutes || 150) === m ? raw("selected") : ""}>${mins(m)}</option>`)}</select></div>
        <div><label for="lp-rem">Study reminders</label><select id="lp-rem" name="reminders">${[["off", "Off"], ["weekly", "Weekly summary"], ["study_days", "On my study days"]].map(([v, t]) => html`<option value="${v}" ${(pr.reminders || "off") === v ? raw("selected") : ""}>${t}</option>`)}</select></div></div>
        <p class="hint" style="margin-top:6px">Reminder emails are not switched on yet. We'll save your choice for when they are.</p>
        <label class="check" style="margin-top:10px"><input type="checkbox" name="captions_default" ${pr.captions_default !== false ? raw("checked") : ""}> Show captions on videos by default</label>
        <label class="check"><input type="checkbox" name="reduce_motion" ${pr.reduce_motion ? raw("checked") : ""}> Reduce movement and animation</label>
        <div class="form-msg"></div><p style="margin-top:14px"><button class="btn-primary">Save preferences</button></p></form>
        <p class="small muted" style="margin:10px 0 0">Your weekly study target is also used by the <a href="#/planner">study planner</a>.</p>`)}
      ${sec("security", "Sign-in and security", html`<h3>Change password</h3><form id="wf"><div class="field-row"><div><label for="cp2">Current password</label><input id="cp2" name="current_password" type="password" required autocomplete="current-password"></div><div><label for="np">New password <span class="hint">(at least 10 characters)</span></label><input id="np" name="new_password" type="password" required autocomplete="new-password"></div></div><div class="form-msg"></div><p style="margin-top:12px"><button>Change password</button></p></form>
        <hr style="border:0;border-top:1px solid var(--border);margin:18px 0"><h3>Change email</h3><form id="ef"><div class="field-row"><div><label for="ne">New email</label><input id="ne" name="new_email" type="email" required autocomplete="email"></div><div><label for="cp1">Current password</label><input id="cp1" name="current_password" type="password" required autocomplete="current-password"></div></div><div class="form-msg"></div><p style="margin-top:12px"><button>Send confirmation</button></p></form>
        <hr style="border:0;border-top:1px solid var(--border);margin:18px 0"><div id="tfa"><h3>Two-step sign-in ${u.two_factor ? html`<span class="badge badge-ok">On</span>` : html`<span class="badge">Off</span>`}</h3>${u.two_factor
          ? html`<p class="small muted">Each sign-in asks for a code from your authenticator app.</p><form id="tff"><div class="field-row"><div><label for="cp4">Current password</label><input id="cp4" name="current_password" type="password" required autocomplete="current-password"></div><div><label for="tc4">Current 6-digit code</label><input id="tc4" name="code" inputmode="numeric" autocomplete="one-time-code" required></div></div><div class="form-msg"></div><p style="margin-top:12px"><button>Turn off</button></p></form>`
          : html`<p class="small muted">Add a second step to your sign-in with an authenticator app (for example Google Authenticator, Microsoft Authenticator or 1Password). Required for staff.</p><form id="tfs"><label for="cp5">Current password</label><input id="cp5" name="current_password" type="password" required autocomplete="current-password" style="max-width:360px"><div class="form-msg"></div><p style="margin-top:12px"><button class="btn-primary">Set up two-step sign-in</button></p></form><div id="tfstep"></div>`}</div>`)}
      ${sec("subscription", "Subscription", html`<p>${act.some((a) => a.scope === "academy") ? "You have full academy access." : act.length ? `You have access to ${plural(act.length, "course")}.` : "You're on a free account."}</p><a class="btn" href="#/billing">${icon("card", "ico-sm")} View subscription and payments</a>`)}
      ${sec("privacy", "Privacy", html`<form id="prf"><label class="check"><input type="checkbox" name="progress_emails" ${u.prefs.progress_emails !== false ? raw("checked") : ""}> Course and account emails (recommended)</label>
        <label class="check"><input type="checkbox" name="marketing_emails" ${u.prefs.marketing_emails ? raw("checked") : ""}> News about new courses</label><div class="form-msg"></div><p style="margin-top:12px"><button class="btn-primary">Save privacy choices</button></p></form>
        <p class="small muted" style="margin:10px 0 0">Your notes, bookmarks, highlights and vocabulary are private to you. Staff can't read them.</p>`)}
      ${sec("data", "Your data", html`<p>Download everything we keep about you, as a file you can open.</p><a class="btn" href="/api/me/export">${icon("file", "ico-sm")} Download my data</a>
        <hr style="border:0;border-top:1px solid var(--border);margin:18px 0"><h3>Close account</h3><p class="small muted">This signs you out everywhere and asks us to delete your account and learning history.</p>
        <form id="df"><label for="cp3">Current password</label><input id="cp3" name="current_password" type="password" required autocomplete="current-password" style="max-width:360px"><div class="form-msg"></div><p style="margin-top:12px"><button class="btn-danger">Close my account</button></p></form>`)}
    </div></div></div>`);
  main.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); const el = document.getElementById(a.dataset.jump); el?.scrollIntoView?.({ block: "start" }); el?.querySelector("input,select,button,a")?.focus({ preventScroll: true }); }));
  bindForm("#pf", async (d) => { await api("/api/me", { method: "PATCH", body: { name: d.name } }); await loadMe(); toast("Saved"); });
  bindForm("#prf", async (d) => { await api("/api/me", { method: "PATCH", body: { prefs: { progress_emails: d.progress_emails, marketing_emails: d.marketing_emails } } }); await loadMe(); toast("Privacy choices saved"); });
  bindForm("#lpf", async (d) => { await savePrefs({ reading_size: d.reading_size, playback_rate: Number(d.playback_rate), weekly_minutes: Number(d.weekly_minutes), reminders: d.reminders, captions_default: d.captions_default, reduce_motion: d.reduce_motion });
    try { localStorage.setItem("dna_rate", d.playback_rate); } catch {}
    const pl = await api("/api/plan").catch(() => null); if (pl?.saved) await api("/api/plan", { method: "PUT", body: { ...pl.settings, weekly_minutes: Number(d.weekly_minutes) } }).catch(() => {});
    toast("Preferences saved"); });
  bindForm("#ef", async (d, f) => { const r = await api("/api/me/email", { method: "POST", body: d }); f.reset(); toast(r.message); });
  bindForm("#tfs", async (d) => {
    const r = await api("/api/me/2fa/setup", { method: "POST", body: d });
    $("#tfstep").innerHTML = val(html`<ol class="small"><li>In your authenticator app, add an account and choose "enter a setup key".</li><li>Type this key: <code style="user-select:all;word-break:break-all">${r.secret.match(/.{1,4}/g).join(" ")}</code> (time-based).</li><li>Type the 6-digit code it shows.</li></ol>
      <form id="tfe"><label for="tc6">6-digit code</label><input id="tc6" name="code" inputmode="numeric" autocomplete="one-time-code" required style="max-width:200px"><div class="form-msg"></div><p style="margin-top:12px"><button class="btn-primary">Turn on</button></p></form>`);
    bindForm("#tfe", async (d2) => { const e = await api("/api/me/2fa/enable", { method: "POST", body: d2 }); await loadMe();
      $("#tfa").innerHTML = val(html`<h3>Two-step sign-in is on</h3><p><strong>Save these recovery codes now.</strong> Each works once if you lose your phone. They won't be shown again.</p><pre style="user-select:all">${e.recovery_codes.join("\n")}</pre><p><a class="btn" href="#/">Continue</a></p>`); renderNav(); });
  });
  bindForm("#tff", async (d) => { await api("/api/me/2fa/disable", { method: "POST", body: d }); await loadMe(); toast("Two-step sign-in is off."); pageAccount(); });
  bindForm("#wf", async (d, f) => { await api("/api/me/password", { method: "POST", body: d }); f.reset(); toast("Password changed. Other devices were signed out."); });
  bindForm("#df", async (d) => { if (!(await confirmBox("Close your account?", "This can't be undone once it's processed. Your progress, notes and vocabulary will be deleted.", "Close my account", true))) return; await api("/api/me/delete", { method: "POST", body: d }); state.user = null; renderNav(); view("Account closed", html`<div class="form card"><h1>Account closed</h1><p>Your account is closed and queued for deletion.</p></div>`); });
}

// ---------- help ----------
function pageHelp() {
  const p = qs(), course = p.get("course"), lesson = p.get("lesson");
  const faq = (q, a) => html`<details class="faq"><summary>${q} ${icon("down", "chev")}</summary><div>${a}</div></details>`;
  view("Help and support", html`<div>${pageHead("Help and support", "Answers to common questions, and a way to tell us about a problem.")}
    <div class="dash" style="grid-template-columns:minmax(0,1.4fr) minmax(280px,1fr)"><div class="stack">
      <section class="card"><h2>Getting started</h2><ol style="margin:0;padding-left:20px"><li>Open <a href="#/catalogue">Explore courses</a> and choose a course.</li><li>Start with a free preview lesson. Your progress saves automatically when you're signed in.</li><li>Use the <a href="#/planner">study planner</a> to choose your study days, and check <a href="#/mistakes">Mistake review</a> after each practice.</li></ol></section>
      <section class="card"><h2>Frequently asked questions</h2>
        ${faq("How do lessons work?", "Most lessons have three parts: a short introduction, the main lesson with slides or demonstrations, and a summary. When one part finishes, the next one starts. Practice, key takeaways, the transcript and downloads are in the tabs under the video.")}
        ${faq("How do I highlight in a reading passage?", "Select words in the passage and choose Highlight, or press the Highlight button above the passage. Highlights stay when you come back. To remove one, select the highlighted words and confirm. On a phone, switch between Passage and Questions with the tabs: your answers stay when you switch.")}
        ${faq("Can I make the reading text bigger?", "Yes. Use A− and A+ above any reading passage, or choose a size in Profile and settings, under Learning preferences.")}
        ${faq("Are my scores IELTS band scores?", "No. Practice scores show how many answers you got right. They are not official IELTS band scores, and we don't estimate bands from them.")}
        ${faq("Who can see my notes?", "Only you. Notes, bookmarks, highlights and vocabulary are private. Staff can't read them.")}
        ${faq("Keyboard shortcuts", html`In a lesson, press <code>[</code> or <code>]</code> to move between the parts of the lesson, and <code>Esc</code> to leave focus mode. In a reading passage, focus the bar between the passage and the questions and use the arrow keys to resize them.`)}</section>
      <section class="card"><h2>Video and audio problems</h2><ul style="margin:0;padding-left:20px"><li>Reload the page, then press play again. Your place is saved.</li><li>Check that your browser is up to date. Chrome, Edge, Firefox and Safari all work.</li><li>On a slow connection, wait a few seconds after pressing play, or lower the speed.</li><li>If captions don't appear, use the Captions button under the video.</li><li>Still not working? Report the lesson below and say which device and browser you use.</li></ul></section>
      <section class="card"><h2>Account and subscription</h2><ul style="margin:0;padding-left:20px"><li>Change your name, password, email or two-step sign-in in <a href="#/account">Profile and settings</a>.</li><li>See your access and payments in <a href="#/billing">Subscription</a>. You can cancel at any time and keep access until the end of the paid period.</li><li>Download your data or close your account under Your data.</li><li>The terms of use and privacy policy are drafts and will be reviewed before the academy opens to paying students.</li></ul></section>
    </div><aside class="stack">
      ${state.user ? html`<section class="card" id="report"><h2>${icon("flag")} Report a problem</h2>${course && lesson ? html`<p class="small"><span class="badge badge-ink">Lesson: ${lesson}</span> This report will be linked to the lesson.</p>` : ""}
        <form id="rf"><label for="rk">What is it about?</label><select id="rk" name="kind"><option value="lesson" ${course ? raw("selected") : ""}>A lesson (video, text or questions)</option><option value="account">My account or subscription</option><option value="other">Something else</option></select>
        <label for="rm">What happened?</label><textarea id="rm" name="message" required minlength="5" maxlength="3000" placeholder="For example: the video stops at 2:10 on my phone"></textarea><div class="form-msg"></div><p style="margin-top:12px"><button class="btn-primary">Send report</button></p></form>
        <p class="xs muted" style="margin:8px 0 0">Reports go to the academy team. You won't get an automatic email.</p></section>` : ""}
      <section class="card"><h2>${icon("mail")} Contact</h2><p>Email <a href="mailto:dave.naserbakht@gmail.com">dave.naserbakht@gmail.com</a>. We usually reply within two working days.</p></section></aside></div></div>`);
  bindForm("#rf", async (d, f) => { const r = await api("/api/support/report", { method: "POST", body: { ...d, course, lesson } }); f.reset(); toast(r.linked ? "Report sent and linked to the lesson. Thank you." : "Report sent. Thank you."); });
  if (location.hash.includes("#report") || (course && lesson)) setTimeout(() => $("#report")?.scrollIntoView?.({ block: "start" }), 50);
}

// ---------- design system reference (development and staging only) ----------
function pageDesign() {
  if (isProd()) return view("Not found", html`<h1>Page not found</h1>`);
  const sw = (n) => html`<div class="swatch"><i style="background:var(${n})"></i><span>${n}</span></div>`;
  view("Design system", html`<div class="stack">${pageHead("Design system", "Tokens and components used across the academy. Development and staging only.")}
    <section class="card"><h2>Colour</h2><div class="swatches">${["--bg", "--bg-2", "--surface", "--surface-2", "--text", "--muted", "--border", "--ink", "--accent", "--accent-fill", "--ok", "--bad", "--sun"].map(sw)}</div></section>
    <section class="card"><h2>Type</h2><h1>Page title <span class="serif">accent</span></h1><h2>Section title</h2><h3>Card title</h3><p>Body text at 16 px with a 1.6 line height.</p><p class="small muted">Small muted text for supporting details.</p><span class="eyebrow">Eyebrow label</span></section>
    <section class="card"><h2>Buttons, chips and badges</h2><div class="row"><button class="btn-primary">Primary</button><button>Secondary</button><button class="btn-ghost">Ghost</button><button class="btn-danger">Danger</button><button class="btn-small">Small</button><button class="icon-btn" data-tip="Tooltip" aria-label="Icon button">${icon("bookmark")}</button></div>
      <div class="row" style="margin-top:12px"><span class="chip" aria-pressed="true">Selected chip</span><span class="chip">Chip</span><span class="badge badge-ok">Success</span><span class="badge badge-warn">Warning</span><span class="badge badge-bad">Error</span><span class="badge badge-ink">Info</span><span class="badge">Neutral</span></div></section>
    <section class="card"><h2>Progress</h2><div class="row" style="gap:28px">${ring(38, { size: 130 })}<div style="flex:1;min-width:220px">${bar(62)}<p class="small muted">Bar</p>${seg(0.6)}<p class="small muted">Segmented</p></div></div></section>
    <section class="card"><h2>Alerts and states</h2><div class="stack"><div class="alert"><p>Notice.</p></div><div class="alert alert-info"><p>Information.</p></div><div class="alert alert-ok"><p>Success.</p></div><div class="error">Error message.</div>${empty("cards", "Empty state", "What to do next.")}<span class="skel" style="height:60px"></span></div></section>
    <section class="card"><h2>Course covers</h2><p class="small muted">One cover per skill. These are placeholders until real artwork is supplied (set the course's cover_url).</p>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">${[["ielts-reading", "IELTS Reading"], ["ielts-writing", "IELTS Writing"], ["ielts-listening", "IELTS Listening"], ["ielts-speaking", "IELTS Speaking"], ["general-english", "General English"], ["academic-english", "Academic English"], ["grammar", "Grammar"], ["vocabulary", "Vocabulary"]].map(([slug, title]) => html`<div>${coverEl({ slug, title }, { tag: false })}<p class="small strong" style="margin:6px 0 0">${title}</p></div>`)}</div></section></div>`);
}
async function pageAdminReports() {
  const d = await api("/api/admin/reports");
  view("Lesson reports", html`<div>${pageHead("Lesson reports", "Problems students reported. Students aren't emailed automatically.")}
    ${d.reports.length ? html`<div class="table-wrap card"><table><thead><tr><th scope="col">When</th><th scope="col">About</th><th scope="col">Message</th><th scope="col">Student</th></tr></thead><tbody>${d.reports.map((r) => html`<tr><td class="small">${fmtDate(r.created_at)}</td><td>${r.kind}${r.lesson_title ? html`<br><a class="small" href="#/learn/${r.course_slug}/${r.lesson_slug}">${r.lesson_title}</a>` : ""}</td><td style="white-space:pre-wrap">${r.message}</td><td class="small">${r.student_name || "(deleted)"}</td></tr>`)}</tbody></table></div>` : empty("flag", "No reports", "")}</div>`);
}

// ---------- admin ----------
async function pageAdmin() {
  const s = await api("/api/admin/stats");
  view("Admin", html`<div class="stack"><h1>Academy admin</h1>
    <div class="stats">${[["Students", s.students], ["Active in last 7 days", s.active_7d], ["Students with access", s.entitled_students], ["New in 30 days", s.registrations_30d], ["Lessons completed", s.lessons_completed], ["Practice correct", s.practice?.percent == null ? "–" : s.practice.percent + "%"]].map(([l, v]) => html`<div class="card"><div class="stat">${v}</div><div class="small muted">${l}</div></div>`)}</div>
    <p class="small muted">Counts exclude ${s.demo_accounts} demo account(s) where noted. Revenue: ${s.revenue_paid.length ? s.revenue_paid.map((r) => money(r.cents, r.currency)).join(", ") : "none recorded"}.</p>
    <section class="card"><h2>Courses</h2><div class="table-wrap"><table><thead><tr><th scope="col">Course</th><th scope="col">Status</th><th scope="col">Lessons</th><th scope="col">Students</th><th scope="col">Completions</th></tr></thead><tbody>${s.courses.map((c) => html`<tr><td>${c.title}</td><td>${c.status}</td><td>${c.lessons}</td><td>${c.enrolled}</td><td>${c.completions}</td></tr>`)}</tbody></table></div></section>
    <section class="card"><h2>Recent registrations</h2><ul>${s.recent_registrations.map((u) => html`<li><a href="#/admin/students/${u.id}">${u.name || u.email}</a> ${u.is_demo ? html`<span class="badge">demo</span>` : ""} <span class="small muted">${fmtDate(u.created_at)}</span></li>`)}</ul></section>
    <p class="row"><a class="btn" href="#/admin/outbox">Email outbox (dev)</a><a class="btn" href="#/admin/requests">Data requests</a></p></div>`);
}
async function pageAdminStudents() {
  const q = qs().get("q") || "";
  const d = await api(`/api/admin/students?q=${encodeURIComponent(q)}`);
  view("Students", html`<h1>Students</h1><form id="sf" class="inline-form" role="search"><div><label for="sq">Search name or email</label><input id="sq" name="q" value="${q}"></div><button>Search</button></form>
    <div class="table-wrap card" style="margin-top:14px"><table><thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Access</th><th scope="col">Joined</th></tr></thead><tbody>${d.students.map((u) => html`<tr><td><a href="#/admin/students/${u.id}">${u.name || "(no name)"}</a> ${u.is_demo ? html`<span class="badge">demo</span>` : ""}</td><td>${u.email}</td><td>${u.status}${u.email_verified_at ? "" : " · unverified"}</td><td>${u.active_access}</td><td>${fmtDate(u.created_at)}</td></tr>`)}</tbody></table></div>`);
  $("#sf").addEventListener("submit", (e) => { e.preventDefault(); location.hash = `#/admin/students?q=${encodeURIComponent($("#sq").value)}`; });
}
async function pageAdminStudent(id) {
  const [d, cs] = await Promise.all([api(`/api/admin/students/${id}`), api("/api/admin/courses")]);
  const s = d.student;
  view(s.name || s.email, html`<div class="stack"><p class="crumb"><a href="#/admin/students">Students</a> / ${s.name}</p><h1>${s.name} ${s.is_demo ? html`<span class="badge">demo</span>` : ""}</h1>
    <p>${s.email} · ${s.status} · joined ${fmtDate(s.created_at)} · last sign-in ${fmtDate(s.last_login_at) || "never"} · roles: ${d.roles.join(", ")}</p>
    <section class="card"><h2>Access</h2>${d.entitlements.length ? html`<div class="table-wrap"><table><thead><tr><th scope="col">What</th><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Ends</th><th scope="col"><span class="sr">Actions</span></th></tr></thead><tbody>${d.entitlements.map((e) => html`<tr><td>${e.scope === "academy" ? "Whole academy" : e.course_title || e.product_title}</td><td>${e.source}${e.note ? ` (${e.note})` : ""}</td><td>${e.status}</td><td>${e.ends_at ? fmtDate(e.ends_at) : "–"}</td><td>${e.status === "active" ? html`<button class="btn-small btn-danger" data-revoke="${e.id}">Revoke</button>` : ""}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">No access records.</p>`}
      <h3>Grant access</h3><form id="gf" class="inline-form"><div><label for="gc">Course</label><select id="gc" name="course"><option value="__academy">Whole academy</option>${cs.courses.map((c) => html`<option value="${c.id}">${c.title}</option>`)}</select></div>
      <div><label for="gs">Type</label><select id="gs" name="source"><option value="manual">Manual</option><option value="complimentary">Complimentary</option><option value="promotional">Promotional</option></select></div>
      <div><label for="ge">Ends (optional)</label><input id="ge" type="date" name="ends_at"></div><div><label for="gn">Note</label><input id="gn" name="note" maxlength="300"></div><button class="btn-primary">Grant</button></form><div class="form-msg"></div></section>
    <section class="card"><h2>Progress</h2>${d.progress.length ? html`<ul>${d.progress.map((p) => html`<li>${p.course_title}: ${p.completed} completed of ${p.lessons_opened} opened · ${fmtDur(p.engaged_sec)} · last ${fmtDate(p.last_activity)}</li>`)}</ul>` : html`<p class="muted">No learning yet.</p>`}
      <p class="small muted">Notes, bookmarks and highlights are private to the student and are not shown here.</p></section>
    <section class="card"><h2>Account status</h2><button data-status="${s.status === "active" ? "disabled" : "active"}" class="${s.status === "active" ? "btn-danger" : ""}">${s.status === "active" ? "Disable account" : "Re-enable account"}</button></section></div>`);
  $("#gf").addEventListener("submit", async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { await api(`/api/admin/students/${id}/access`, { method: "POST", body: { scope: f.course === "__academy" ? "academy" : "course", course: f.course, source: f.source, ends_at: f.ends_at || null, note: f.note } }); toast("Access granted"); pageAdminStudent(id); } catch (err) { toast(err.message); } });
  main.querySelectorAll("[data-revoke]").forEach((b) => b.addEventListener("click", async () => { if (!confirm("Revoke this access?")) return; await api(`/api/admin/entitlements/${b.dataset.revoke}/revoke`, { method: "POST" }); toast("Access revoked"); pageAdminStudent(id); }));
  main.querySelector("[data-status]").addEventListener("click", async (e) => { await api(`/api/admin/students/${id}/status`, { method: "POST", body: { status: e.target.dataset.status } }).catch((err) => toast(err.message)); pageAdminStudent(id); });
}
async function pageAdminCourses() {
  const d = await api("/api/admin/courses");
  view("Courses", html`<div class="stack"><h1>Courses</h1><div class="table-wrap card"><table><thead><tr><th scope="col">Course</th><th scope="col">Status</th><th scope="col">Lessons</th></tr></thead><tbody>${d.courses.map((c) => html`<tr><td><a href="#/admin/courses/${c.id}">${c.title}</a> ${c.is_demo ? html`<span class="badge">demo</span>` : ""}</td><td>${c.status}</td><td>${c.lesson_count}</td></tr>`)}</tbody></table></div>
    <section class="card"><h2>New course</h2><form id="cf"><label for="ct">Title</label><input id="ct" name="title" required><label for="cs">Slug <span class="hint">(used in links, e.g. ielts-reading)</span></label><input id="cs" name="slug" required pattern="[a-z0-9][a-z0-9-]*">
      <label class="check"><input type="checkbox" name="is_free"> Free course</label><div class="form-msg"></div><button class="btn-primary">Create draft course</button></form></section></div>`);
  bindForm("#cf", async (f) => { const r = await api("/api/admin/courses", { method: "POST", body: f }); location.hash = `#/admin/courses/${r.id}`; });
}
async function pageAdminCourse(id) {
  const d = await api(`/api/admin/courses/${id}`);
  const c = d.course;
  const st = (type, obj) => html`<select data-status-of="${type}" data-id="${obj.id}" aria-label="Status of ${obj.title}">${["draft", "published", "archived"].map((s) => html`<option ${obj.status === s ? raw("selected") : ""}>${s}</option>`)}</select>`;
  const mv = (type, ids, i) => html`<button class="btn-small" data-move="${type}" data-ids="${ids.join(",")}" data-i="${i}" data-dir="-1" aria-label="Move up" ${i === 0 ? raw("disabled") : ""}>↑</button><button class="btn-small" data-move="${type}" data-ids="${ids.join(",")}" data-i="${i}" data-dir="1" aria-label="Move down" ${i === ids.length - 1 ? raw("disabled") : ""}>↓</button>`;
  const mids = d.modules.map((m) => m.id);
  view(c.title, html`<div class="stack"><p class="crumb"><a href="#/admin/courses">Courses</a> / ${c.title}</p>
    <div class="spread"><h1>${c.title}</h1><a class="btn" href="#/course/${c.slug}">Preview as student</a></div>
    <section class="card"><h2>Course details</h2><form id="cdf"><label for="t">Title</label><input id="t" name="title" value="${c.title}"><label for="st">Subtitle</label><input id="st" name="subtitle" value="${c.subtitle}">
      <label for="ds">Description <span class="hint">(Markdown: blank line between paragraphs)</span></label><textarea id="ds" name="description">${c.description}</textarea>
      <div class="inline-form"><div><label for="lv">Level</label><input id="lv" name="level" value="${c.level}"></div><div><label for="cv">Cover image URL</label><input id="cv" name="cover_url" value="${c.cover_url || ""}"></div>
      <div><label for="cst">Status</label><select id="cst" name="status">${["draft", "published", "archived"].map((s) => html`<option ${c.status === s ? raw("selected") : ""}>${s}</option>`)}</select></div></div>
      <label class="check"><input type="checkbox" name="is_free" ${c.is_free ? raw("checked") : ""}> Free course</label><div class="form-msg"></div><button class="btn-primary">Save course</button></form></section>
    <section class="card"><h2>Modules and lessons</h2>${d.modules.map((m, mi) => html`<div class="module"><div class="spread"><h3>${m.title}</h3><span class="row">${st("modules", m)}${mv("modules", mids, mi)}</span></div>
      <ul class="lesson-list">${m.lessons.map((l, li) => html`<li><span><strong>${l.title}</strong> <span class="small muted">${l.slug} · ${l.activities.length} activities${l.is_preview ? " · free preview" : ""}</span>
        <details><summary class="small">Activities</summary><ul class="tree">${l.activities.map((a) => html`<li class="small">${a.type}: ${a.title || a.slug} (v${a.version}) <button class="link" data-edit-act="${l.id}" data-slug="${a.slug}">Edit JSON</button></li>`)}</ul>
        <button class="btn-small" data-edit-act="${l.id}" data-slug="">Add activity</button></details></span>
        <span class="row"><label class="check small" style="margin:0"><input type="checkbox" data-preview="${l.id}" ${l.is_preview ? raw("checked") : ""}> Preview</label>${st("lessons", l)}${mv("lessons", m.lessons.map((x) => x.id), li)}</span></li>`)}</ul>
      <form class="inline-form" data-add-lesson="${m.id}"><div><label>New lesson title<input name="title" required></label></div><div><label>Slug<input name="slug" required pattern="[a-z0-9][a-z0-9-]*"></label></div><button class="btn-small">Add lesson</button></form></div>`)}
      <form class="inline-form" id="amf"><div><label for="mt">New module title</label><input id="mt" name="title" required></div><div><label for="ms">Slug</label><input id="ms" name="slug" required pattern="[a-z0-9][a-z0-9-]*"></div><button class="btn-small">Add module</button></form></section>
    <section class="card" id="actEditor" hidden><h2>Activity JSON</h2><p class="small muted">See docs/CONTENT_IMPORT.md for every activity type. Answer keys stay on the server and are never sent to students before they submit.</p>
      <form id="aef"><input type="hidden" name="lesson"><textarea name="json" rows="16" style="font-family:monospace;font-size:.85rem" aria-label="Activity JSON"></textarea><div class="form-msg"></div><div class="row"><button class="btn-primary">Save activity</button><button type="button" data-close-editor>Close</button></div></form></section>
    <section class="card"><h2>Upload a file</h2><form id="uf"><div class="inline-form"><div><label for="uk">Kind</label><select id="uk" name="kind"><option value="media">Lesson media (video, audio, captions, slide image)</option><option value="resource">Downloadable resource</option></select></div>
      <div><label for="ufile">File</label><input id="ufile" type="file" name="file" required></div></div><label for="ut">Resource title (downloads only)</label><input id="ut" name="title"><label for="us">Resource slug (downloads only)</label><input id="us" name="slug" pattern="[a-z0-9][a-z0-9-]*">
      <label class="check"><input type="checkbox" name="watermark"> Watermark PDF with the student's email</label><div class="form-msg"></div><button>Upload</button></form><pre class="json" id="uout" hidden></pre></section>
    ${d.resources.length ? html`<section class="card"><h2>Resources</h2><ul class="lesson-list">${d.resources.map((r) => html`<li><span>${r.title} <span class="small muted">${r.access} · ${r.file_key ? "file uploaded" : "no file yet"}</span></span>${st("resources", r)}</li>`)}</ul></section>` : ""}</div>`);
  const reload = () => pageAdminCourse(id);
  bindForm("#cdf", async (f) => { await api(`/api/admin/courses/${id}`, { method: "PATCH", body: f }); toast("Course saved"); });
  bindForm("#amf", async (f) => { await api(`/api/admin/courses/${id}/modules`, { method: "POST", body: f }); reload(); });
  main.querySelectorAll("[data-add-lesson]").forEach((f) => f.addEventListener("submit", async (e) => { e.preventDefault(); try { await api(`/api/admin/modules/${f.dataset.addLesson}/lessons`, { method: "POST", body: Object.fromEntries(new FormData(f)) }); reload(); } catch (err) { toast(err.message); } }));
  main.querySelectorAll("[data-status-of]").forEach((s) => s.addEventListener("change", async () => { try { await api(`/api/admin/${s.dataset.statusOf}/${s.dataset.id}`, { method: "PATCH", body: { status: s.value } }); toast("Status saved"); } catch (err) { toast(err.message); } }));
  main.querySelectorAll("[data-preview]").forEach((s) => s.addEventListener("change", async () => { await api(`/api/admin/lessons/${s.dataset.preview}`, { method: "PATCH", body: { is_preview: s.checked } }).catch((err) => toast(err.message)); toast("Saved"); }));
  main.querySelectorAll("[data-move]").forEach((b) => b.addEventListener("click", async () => { const ids = b.dataset.ids.split(","), i = Number(b.dataset.i), j = i + Number(b.dataset.dir); [ids[i], ids[j]] = [ids[j], ids[i]]; await api("/api/admin/reorder", { method: "POST", body: { type: b.dataset.move, ids } }); reload(); }));
  const ed = $("#actEditor"), aef = $("#aef");
  main.querySelectorAll("[data-edit-act]").forEach((b) => b.addEventListener("click", () => {
    const l = d.modules.flatMap((m) => m.lessons).find((x) => x.id === b.dataset.editAct);
    const a = l.activities.find((x) => x.slug === b.dataset.slug);
    aef.lesson.value = l.id; aef.json.value = JSON.stringify(a ? { slug: a.slug, type: a.type, title: a.title, required: !!a.required, data: a.data } : { slug: "new-activity", type: "text", title: "", data: { body: "" } }, null, 2);
    ed.hidden = false; ed.scrollIntoView?.(); aef.json.focus();
  }));
  $("[data-close-editor]").addEventListener("click", () => (ed.hidden = true));
  bindForm("#aef", async (f) => { let obj; try { obj = JSON.parse(f.json); } catch { throw new Error("That isn't valid JSON."); } await api(`/api/admin/lessons/${f.lesson}/activities`, { method: "PUT", body: obj }); toast("Activity saved"); reload(); });
  $("#uf").addEventListener("submit", async (e) => { e.preventDefault(); const fd = new FormData(e.target); fd.set("course_id", id); fd.set("watermark", e.target.watermark.checked ? "1" : "0");
    try { const r = await api("/api/admin/files", { method: "POST", body: fd }); $("#uout").hidden = false; $("#uout").textContent = JSON.stringify(r, null, 2); toast("Uploaded"); } catch (err) { toast(err.message); } });
}
function pageAdminImport() {
  view("Content import", html`<div class="stack"><h1>Content import</h1><p>Paste or choose a course manifest (format in docs/CONTENT_IMPORT.md). Check runs a dry run: nothing changes until you press Apply. Imported items stay as drafts until you publish them.</p>
    <form id="imf"><label for="mf">Manifest file</label><input id="mf" type="file" accept="application/json,.json"><label for="mj">Or paste JSON</label><textarea id="mj" name="json" rows="12" style="font-family:monospace;font-size:.85rem"></textarea>
    <div class="form-msg"></div><div class="row"><button class="btn-primary" value="dry">Check (dry run)</button><button type="button" id="apply" disabled>Apply import</button></div></form><pre class="json" id="imout" hidden></pre></div>`);
  $("#mf").addEventListener("change", async (e) => { const f = e.target.files[0]; if (f) $("#mj").value = await f.text(); });
  const run = async (dry) => {
    let m; try { m = JSON.parse($("#mj").value); } catch { toast("That isn't valid JSON."); return; }
    try { const r = await api(`/api/admin/import?dry_run=${dry ? 1 : 0}`, { method: "POST", body: m }); $("#imout").hidden = false; $("#imout").textContent = JSON.stringify(r, null, 2); $("#apply").disabled = !dry; toast(dry ? "Dry run finished: nothing changed yet." : "Import applied. New items are drafts."); }
    catch (err) { $("#imout").hidden = false; $("#imout").textContent = JSON.stringify(err.data || err.message, null, 2); $("#apply").disabled = true; }
  };
  $("#imf").addEventListener("submit", (e) => { e.preventDefault(); run(true); });
  $("#apply").addEventListener("click", () => { if (confirm("Apply this import?")) run(false); });
}
async function pageAdminLog() {
  const d = await api("/api/admin/audit?limit=100");
  view("Audit log", html`<h1>Audit log</h1><div class="table-wrap card"><table><thead><tr><th scope="col">When</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Detail</th></tr></thead><tbody>${d.entries.map((e) => html`<tr><td class="small">${new Date(e.created_at).toLocaleString("en-AU")}</td><td>${e.action}</td><td class="small">${e.target_type || ""} ${e.target_id || ""}</td><td class="small"><code>${e.detail}</code></td></tr>`)}</tbody></table></div>`);
}
async function pageAdminOutbox() {
  const d = await api("/api/admin/outbox");
  view("Email outbox", html`<h1>Email outbox</h1><p class="notice">Development and staging only. Emails are kept here until a real email service is connected.</p>${d.emails.map((m) => html`<article class="card" style="margin-bottom:10px"><p><strong>${m.subject}</strong> → ${m.to_email} <span class="badge">${m.status}</span></p><pre class="json">${m.body}</pre></article>`)}`);
}
async function pageAdminRequests() {
  const d = await api("/api/admin/data-requests");
  view("Data requests", html`<h1>Data requests</h1>${d.requests.length ? html`<ul class="lesson-list card">${d.requests.map((r) => html`<li><span>${r.kind} · ${r.email || "(deleted)"} · ${fmtDate(r.created_at)} · ${r.status}</span>${r.status === "open" && r.kind === "deletion" ? html`<button class="btn-small btn-danger" data-done="${r.id}">Delete account now</button>` : ""}</li>`)}</ul>` : html`<div class="empty">No requests.</div>`}`);
  main.querySelectorAll("[data-done]").forEach((b) => b.addEventListener("click", async () => { if (!confirm("Permanently delete this account and its learning history?")) return; await api(`/api/admin/data-requests/${b.dataset.done}/complete`, { method: "POST" }); pageAdminRequests(); }));
}

// ---------- router ----------
async function loadMe() {
  const [r, c] = await Promise.all([api("/api/me"), state.config ? state.config : api("/api/config").catch(() => ({}))]);
  state.user = r.user; state.env = r.env; state.config = c;
  if (state.user && !state.prefs) { try { state.prefs = (await api("/api/study/prefs")).prefs || {}; applyPrefs(state.prefs); } catch { state.prefs = {}; } }
  renderNav();
}
const PUBLIC = ["login", "register", "verify", "forgot", "reset", "confirm-email", "catalogue", "course", "learn", "help"];
async function route() {
  cleanupPlayer();
  const parts = location.hash.slice(2).split("?")[0].split("/").filter(Boolean).map(decodeURIComponent);
  const [p0, p1, p2] = parts;
  renderNav();
  if (!state.user && !PUBLIC.includes(p0 || "")) { if (p0 !== "logout") { try { sessionStorage.setItem("dna_next", location.hash); } catch {} location.hash = "#/login"; return; } }
  // Replace the main element's listeners by cloning it, so pages don't stack click handlers.
  const fresh = main.cloneNode(false); main.replaceWith(fresh); main = fresh;
  main.innerHTML = val(html`<div aria-busy="true"><p class="sr" role="status">Loading…</p><span class="skel" style="height:34px;max-width:320px;margin-bottom:18px"></span><span class="skel" style="height:180px;margin-bottom:16px"></span><span class="skel" style="height:120px"></span></div>`);
  try {
    switch (p0 || "") {
      case "": return await pageDashboard();
      case "login": return state.user ? (location.hash = "#/") : await pageLogin();
      case "register": return pageRegister();
      case "verify": return await pageToken("verify");
      case "confirm-email": return await pageToken("confirm-email");
      case "forgot": return pageForgot();
      case "reset": return pageReset();
      case "logout": await api("/api/auth/logout", { method: "POST" }).catch(() => {}); state.user = null; state.prefs = null; location.hash = "#/login"; return;
      case "welcome": return await pageWelcome();
      case "profile": return await pageWelcome(true);
      case "courses": return await pageMyCourses();
      case "catalogue": return await pageCatalogue();
      case "course": return await pageCourse(p1);
      case "learn": return await pageLesson(p1, p2);
      case "notes": return await pageNotes();
      case "bookmarks": return await pageBookmarks();
      case "progress": return await pageProgress();
      case "practice": return await pagePractice();
      case "mistakes": return await pageMistakes();
      case "planner": return await pagePlanner();
      case "vocab": return p1 === "review" ? await pageReview() : p1 === "practice" ? await pageVocabPractice() : await pageVocab();
      case "search": return await pageSearch();
      case "resources": return await pageResources();
      case "billing": return await pageBilling();
      case "account": return await pageAccount();
      case "help": return pageHelp();
      case "design": return pageDesign();
      case "admin":
        if (!isAdmin()) throw Object.assign(new Error("You don't have permission for that."), { status: 403 });
        if (!p1) return await pageAdmin();
        if (p1 === "students") return p2 ? await pageAdminStudent(p2) : await pageAdminStudents();
        if (p1 === "courses") return p2 ? await pageAdminCourse(p2) : await pageAdminCourses();
        if (p1 === "import") return pageAdminImport();
        if (p1 === "log") return await pageAdminLog();
        if (p1 === "outbox") return await pageAdminOutbox();
        if (p1 === "requests") return await pageAdminRequests();
        if (p1 === "reports") return await pageAdminReports();
        break;
    }
    view("Not found", html`<div class="form card"><h1>Page not found</h1><p><a href="#/">Go to your overview</a></p></div>`);
  } catch (e) {
    if (e.status === 401) { state.user = null; location.hash = "#/login"; return; }
    view("Problem", html`<div class="form card"><h1>Something went wrong</h1>${errorBox(e)}<p style="margin-top:12px"><a href="#/">Back to your overview</a></p></div>`);
  }
}
window.addEventListener("hashchange", route);
(async () => {
  try { await loadMe(); } catch { state.user = null; renderNav(); }
  if (state.env && state.env !== "production") { $("#env").hidden = false; $("#env").textContent = state.env === "staging" ? "Staging: sample data" : "Development"; }
  route();
})();
})();

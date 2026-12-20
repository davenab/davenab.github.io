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

// ---------- navigation ----------
const NAV = [
  ["Learn", [["#/", "Dashboard"], ["#/courses", "My courses"], ["#/catalogue", "Course catalogue"], ["#/progress", "My progress"], ["#/notes", "My notes"], ["#/bookmarks", "Bookmarks"], ["#/resources", "Resources"]]],
  ["Account", [["#/billing", "Subscription and billing"], ["#/account", "Account settings"], ["#/help", "Help and support"]]],
];
const ADMIN_NAV = ["Admin", [["#/admin", "Overview"], ["#/admin/students", "Students"], ["#/admin/courses", "Courses"], ["#/admin/import", "Content import"], ["#/admin/log", "Audit log"]]];
function renderNav() {
  const groups = state.user ? [...NAV, ...(isAdmin() ? [ADMIN_NAV] : [])] : [["", [["#/catalogue", "Course catalogue"], ["#/login", "Sign in"], ["#/register", "Create account"], ["#/help", "Help"]]]];
  const cur = "#" + (location.hash.slice(1).split("?")[0] || "/");
  const active = (href) => href === cur || (href !== "#/" && href !== "#/admin" && cur.startsWith(href));
  nav.innerHTML = val(groups.map(([g, items]) => html`${g ? html`<div class="group">${g}</div>` : ""}<ul>${items.map(([h, t]) => html`<li><a href="${h}" ${active(h) ? raw('aria-current="page"') : ""}>${t}</a></li>`)}</ul>`))
    + (state.user ? val(html`<ul><li><a href="#/logout">Sign out</a></li></ul><p class="small muted" style="padding:0 12px">Signed in as ${state.user.name}</p>`) : "");
}
$("#menuBtn").addEventListener("click", () => { const o = nav.classList.toggle("open"); $("#menuBtn").setAttribute("aria-expanded", o); });
nav.addEventListener("click", (e) => { if (e.target.closest("a")) { nav.classList.remove("open"); $("#menuBtn").setAttribute("aria-expanded", "false"); } });

function view(title, content) {
  document.title = `${title} · DaveNab Academy`;
  main.innerHTML = val(content);
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
const errorBox = (e) => html`<div class="error" role="alert">${e.message}</div>`;
function setBusy(form, busy) { form.querySelectorAll("button, input, select, textarea").forEach((x) => (x.disabled = busy)); }

// Generic form submit with error display.
function bindForm(sel, handler) {
  const form = $(sel);
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const out = form.querySelector(".form-msg");
    if (out) out.innerHTML = "";
    const data = Object.fromEntries(new FormData(form));
    form.querySelectorAll("input[type=checkbox]").forEach((c) => (data[c.name] = c.checked));
    setBusy(form, true);
    try { await handler(data, form); }
    catch (err) { if (out) { out.innerHTML = val(errorBox(err)); out.querySelector("[role=alert]")?.focus?.(); } else toast(err.message); }
    finally { if (document.body.contains(form)) setBusy(form, false); }
  });
}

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
function pageWelcome() {
  const o = state.user.onboarding || {};
  const opt = (name, value, label, type = "radio", checked) => html`<label class="opt"><input type="${type}" name="${name}" value="${value}" ${checked ? raw("checked") : ""}> ${label}</label>`;
  view("Welcome", html`<div class="form stack" style="max-width:620px"><h1>Welcome, ${state.user.name}</h1><p class="muted">A few optional questions help us show what's useful to you. Skip any of them.</p>
    <form id="f"><fieldset><legend>What are you studying English for?</legend>${[["ielts", "IELTS"], ["university", "University study"], ["work", "Work"], ["migration", "Migration"], ["general", "General improvement"]].map(([v, l]) => opt("purpose", v, l, "radio", o.purpose === v))}</fieldset>
    <fieldset><legend>Which exam are you preparing for?</legend>${[["ielts-academic", "IELTS Academic"], ["ielts-general", "IELTS General Training"], ["pte", "PTE"], ["toefl", "TOEFL"], ["none", "No exam"]].map(([v, l]) => opt("exam", v, l, "radio", o.exam === v))}</fieldset>
    <label for="tb">Target IELTS band <span class="hint">(optional)</span></label><select id="tb" name="target_band"><option value="">Not sure</option>${[5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9].map((b) => html`<option ${o.target_band === b ? raw("selected") : ""}>${b}</option>`)}</select>
    <label for="ed">Planned exam date <span class="hint">(optional)</span></label><input id="ed" type="date" name="exam_date" value="${o.exam_date || ""}">
    <fieldset><legend>Skills you'd like to improve</legend>${["reading", "writing", "listening", "speaking", "grammar", "vocabulary"].map((s) => opt("skills", s, s[0].toUpperCase() + s.slice(1), "checkbox", (o.skills || []).includes(s)))}</fieldset>
    <div class="row"><button class="btn-primary">Save</button><button type="button" data-act="skip">Skip for now</button></div></form></div>`);
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api("/api/me/onboarding", { method: "POST", body: { purpose: fd.get("purpose"), exam: fd.get("exam"), target_band: fd.get("target_band"), exam_date: fd.get("exam_date"), skills: fd.getAll("skills") } });
    await loadMe(); location.hash = "#/";
  });
  $("[data-act=skip]").addEventListener("click", async () => { await api("/api/me/onboarding", { method: "POST", body: {} }); await loadMe(); location.hash = "#/"; });
}

// ---------- dashboard ----------
function courseCard(c, { showProgress = true } = {}) {
  const p = c.progress || { percent: 0, completed: 0, total: c.lesson_count || 0 };
  const target = c.last_lesson ? `#/learn/${c.slug}/${c.last_lesson.slug}` : c.next ? `#/learn/${c.slug}/${c.next.slug}` : `#/course/${c.slug}`;
  const label = c.last_lesson ? "Continue" : c.access === "full" ? "Start learning" : "View course";
  return html`<article class="card">${c.cover_url ? html`<img class="cover" src="${c.cover_url}" alt="">` : html`<div class="cover" aria-hidden="true">${c.title}</div>`}
    <h3><a href="#/course/${c.slug}">${c.title}</a></h3><p class="small muted">${c.subtitle || ""}</p>
    <p>${c.access === "full" ? html`<span class="badge badge-ok">Enrolled</span>` : c.access === "preview" ? html`<span class="badge badge-warn">Free preview</span>` : ""}</p>
    ${showProgress ? html`${bar(p.percent)}<p class="small muted" style="margin-top:6px">${p.completed} of ${p.total} lessons · ${p.percent}% complete</p>` : ""}
    <a class="btn btn-primary" href="${target}">${label}</a></article>`;
}
async function pageDashboard() {
  const d = await api("/api/dashboard");
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const ob = d.onboarding || {};
  const days = Array.from({ length: 7 }, (_, i) => { const dt = new Date(Date.now() - (6 - i) * 86400000); const k = dt.toISOString().slice(0, 10); return { k, label: dt.toLocaleDateString("en-AU", { weekday: "short" }), row: d.week.find((w) => w.day === k) }; });
  const maxSec = Math.max(60, ...days.map((x) => x.row?.sec || 0));
  const examDays = ob.exam_date ? Math.ceil((new Date(ob.exam_date) - new Date()) / 86400000) : null;
  const c = d.continue;
  view("Dashboard", html`<div class="stack">
    <div><h1>${greet}, ${state.user.name.split(" ")[0]}</h1>
      ${ob.target_band || examDays != null ? html`<p class="muted">${ob.target_band ? `Your target: IELTS band ${ob.target_band}. ` : ""}${examDays != null && examDays >= 0 ? `Your exam is in ${examDays} days.` : ""}</p>` : ""}
      ${!ob.completed_at ? html`<p class="notice">Tell us what you're studying for, and we'll show what's most useful. <a href="#/welcome">Answer 5 quick questions</a></p>` : ""}</div>
    ${c ? html`<section class="card" aria-labelledby="cl"><h2 id="cl">Continue learning</h2><p><strong>${c.title}</strong>: ${c.last_lesson.title}${c.last_lesson.position_sec > 5 ? html` <span class="muted">(from ${fmtTime(c.last_lesson.position_sec)})</span>` : ""}</p>
      ${bar(c.progress.percent)}<p class="small muted" style="margin-top:6px">${c.progress.percent}% of the course complete</p>
      <div class="row"><a class="btn btn-primary" href="#/learn/${c.slug}/${c.last_lesson.slug}">Resume lesson</a>
      ${c.next && c.next.slug !== c.last_lesson.slug ? html`<a class="btn" href="#/learn/${c.slug}/${c.next.slug}">Next: ${c.next.title}</a>` : ""}</div></section>`
      : html`<section class="card"><h2>Start learning</h2><p>You haven't opened a lesson yet. Free preview lessons are open to everyone.</p><a class="btn btn-primary" href="#/catalogue">Browse courses</a></section>`}
    <section aria-labelledby="mc"><h2 id="mc">My courses</h2>${d.courses.length ? html`<div class="grid">${d.courses.map((x) => courseCard(x))}</div>` : html`<div class="empty">Courses you open or join will appear here.</div>`}</section>
    <section aria-labelledby="lo"><h2 id="lo">Learning overview</h2>
      <div class="stats"><div class="card"><div class="stat">${d.stats.lessons_completed}</div><div class="muted small">lessons completed</div></div>
      <div class="card"><div class="stat">${fmtDur(d.stats.engaged_sec)}</div><div class="muted small">recorded learning time</div></div>
      <div class="card"><div class="stat">${d.stats.quiz_attempts}</div><div class="muted small">practice activities submitted</div></div>
      <div class="card"><div class="stat">${d.stats.practice_percent == null ? "–" : d.stats.practice_percent + "%"}</div><div class="muted small">correct answers in practice</div></div></div>
      <div class="card" style="margin-top:12px"><h3>This week</h3>${d.week.length ? html`<div class="week" role="img" aria-label="${days.map((x) => `${x.label}: ${fmtDur(x.row?.sec || 0)}`).join(", ")}">${days.map((x) => html`<div><i style="height:${Math.round(((x.row?.sec || 0) / maxSec) * 90)}%"></i>${x.label}</div>`)}</div>
        <p class="small muted">Recorded time counts minutes with a lesson open and playing or in use.</p>` : html`<p class="muted">No learning recorded in the last 7 days yet.</p>`}</div></section>
    ${d.recent.length ? html`<section><h2>Recent activity</h2><ul class="lesson-list card">${d.recent.map((r) => html`<li><a href="#/learn/${r.course_slug}/${r.lesson_slug}">${r.lesson_title}</a><span class="small muted">${r.status === "completed" ? "Completed" : "In progress"} · ${fmtDate(r.updated_at)}</span></li>`)}</ul></section>` : ""}
  </div>`);
}

async function pageMyCourses() {
  const d = await api("/api/dashboard");
  view("My courses", html`<h1>My courses</h1>${d.courses.length ? html`<div class="grid">${d.courses.map((c) => courseCard(c))}</div>` : html`<div class="empty">No courses yet. <a href="#/catalogue">Browse the catalogue</a>.</div>`}`);
}
async function pageCatalogue() {
  const d = await api("/api/catalogue");
  view("Course catalogue", html`<h1>Course catalogue</h1>${d.courses.length ? html`<div class="grid">${d.courses.map((c) => html`<article class="card">
    ${c.cover_url ? html`<img class="cover" src="${c.cover_url}" alt="">` : html`<div class="cover" aria-hidden="true">${c.title}</div>`}
    <h2 style="font-size:1.1rem"><a href="#/course/${c.slug}">${c.title}</a> ${c.is_demo ? html`<span class="badge">Sample</span>` : ""} ${c.status !== "published" ? html`<span class="badge badge-warn">${c.status}</span>` : ""}</h2>
    <p class="small">${c.subtitle}</p><p class="small muted">${c.lesson_count} lessons${c.preview_count ? ` · ${c.preview_count} free preview` : ""}${c.level ? ` · ${c.level}` : ""}</p>
    <p>${c.is_free ? html`<span class="badge badge-ok">Free</span>` : c.access === "full" ? html`<span class="badge badge-ok">You have access</span>` : html`<span class="badge">Premium</span>`}</p>
    <a class="btn btn-primary" href="#/course/${c.slug}">View course</a></article>`)}</div>` : html`<div class="empty">New courses are on the way.</div>`}`);
}

async function pageCourse(slug) {
  const d = await api(`/api/courses/${encodeURIComponent(slug)}`);
  const c = d.course;
  view(c.title, html`<div class="stack"><p class="crumb"><a href="#/catalogue">Courses</a> / ${c.title}</p>
    <div class="card"><h1>${c.title} ${c.is_demo ? html`<span class="badge">Sample material</span>` : ""}</h1><p>${c.subtitle}</p><div class="prose">${md(c.description)}</div>
      ${d.progress ? html`${bar(d.progress.percent)}<p class="small muted" style="margin-top:6px">${d.progress.completed} of ${d.progress.total} lessons complete${d.progress.est_minutes ? ` · about ${d.progress.est_minutes} min in total (estimate)` : ""}</p>` : ""}
      <div class="row">${d.next ? html`<a class="btn btn-primary" href="#/learn/${c.slug}/${d.next.slug}">${d.enrolled ? "Continue" : "Start"}: ${d.next.title}</a>` : ""}
      ${c.access === "preview" ? html`<span class="muted">${state.user ? html`Premium lessons need a subscription. <a href="#/billing">See options</a>` : html`<a href="#/register">Create a free account</a> to try the preview lessons.`}</span>` : ""}</div></div>
    ${d.modules.map((m) => html`<section class="module card"><h2>${m.title} ${m.status !== "published" ? html`<span class="badge badge-warn">${m.status}</span>` : ""}</h2>${m.summary ? html`<p class="muted small">${m.summary}</p>` : ""}
      <ul class="lesson-list">${m.lessons.map((l) => html`<li><span>${l.locked ? html`<span aria-hidden="true">🔒 </span>${l.title}<span class="sr">(locked)</span>` : html`<a href="#/learn/${c.slug}/${l.slug}">${l.title}</a>`}
        ${l.is_preview ? html` <span class="badge badge-ok">Free preview</span>` : ""} ${l.status !== "published" ? html`<span class="badge badge-warn">${l.status}</span>` : ""}</span>
        <span class="small muted">${l.progress === "completed" ? "✓ Done" : l.progress ? "In progress" : ""}${l.est_minutes ? ` · ${l.est_minutes} min` : ""}</span></li>`)}</ul></section>`)}</div>`);
}

// ---------- lesson player ----------
let playerCleanup = [];
function cleanupPlayer() { playerCleanup.forEach((f) => { try { f(); } catch {} }); playerCleanup = []; }

async function pageLesson(courseSlug, lessonSlug) {
  let d;
  try { d = await api(`/api/lessons/${encodeURIComponent(courseSlug)}/${encodeURIComponent(lessonSlug)}`); }
  catch (e) {
    if (e.code === "locked") return view("Locked", html`<div class="form"><h1>This lesson is locked</h1><p>${e.message}</p>${state.user ? html`<a class="btn btn-primary" href="#/billing">See subscription options</a>` : html`<a class="btn btn-primary" href="#/login">Sign in</a>`} <a class="btn" href="#/course/${courseSlug}">Back to course</a></div>`);
    throw e;
  }
  const L = d.lesson, signedIn = !!state.user;
  const done = new Set(d.done_activities || []);
  const roleLabel = { intro: "Introduction", main: "Main lesson", outro: "Summary" };
  const actHtml = (a) => {
    const D = a.data, head = html`${D.role ? html`<div class="role">${roleLabel[D.role] || D.role}</div>` : ""}<h2>${a.title || ""}</h2>`;
    if (a.type === "video" || a.type === "audio") {
      const src = D.media ? `/api/media/${encodeURIComponent(D.media)}` : D.src;
      const tag = a.type === "video" ? "video" : "audio";
      return html`<section class="activity" data-act-id="${a.id}" data-type="${a.type}">${head}
        <${raw(tag)} controls preload="metadata" playsinline data-media="${a.id}" src="${src}" ${D.poster ? raw(`poster="${esc(D.poster)}"`) : ""}>
        ${D.captions ? html`<track kind="captions" srclang="en" label="English" src="${D.captions.startsWith("http") ? D.captions : `/api/media/${encodeURIComponent(D.captions)}`}" default>` : ""}
        Your browser can't play this file.</${raw(tag)}>
        <div class="media-tools"><label class="small" style="margin:0">Speed <select data-speed="${a.id}" aria-label="Playback speed">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => html`<option value="${s}" ${s === 1 ? raw("selected") : ""}>${s}×</option>`)}</select></label>
        ${signedIn ? html`<button class="btn-small" data-act="bm-time" data-id="${a.id}">Bookmark this moment</button><button class="btn-small" data-act="note-time" data-id="${a.id}">Note at this time</button>` : ""}</div>
        ${D.transcript ? html`<details style="margin-top:8px"><summary>Transcript</summary><div class="prose">${md(D.transcript)}</div></details>` : ""}</section>`;
    }
    if (a.type === "slides") return html`<section class="activity" data-type="slides">${head}<div class="slides" data-slides="${a.id}" data-i="0" data-times="${JSON.stringify((D.slides || []).map((x) => (Number.isFinite(x.start) ? x.start : null)))}">
      ${(D.slides || []).map((s, i) => html`<figure ${i ? raw("hidden") : ""} data-slide="${i}"><img src="${s.image && !s.image.startsWith("http") ? `/api/media/${encodeURIComponent(s.image)}` : s.image}" alt="${s.alt || `Slide ${i + 1}`}">${s.caption ? html`<figcaption class="small muted">${s.caption}</figcaption>` : ""}</figure>`)}
      <div class="row" style="justify-content:center;margin-top:8px"><button class="btn-small" data-act="slide" data-dir="-1" data-id="${a.id}">Previous slide</button><span class="small" data-slide-count="${a.id}" aria-live="polite">1 / ${(D.slides || []).length}</span><button class="btn-small" data-act="slide" data-dir="1" data-id="${a.id}">Next slide</button></div>
      ${D.narration ? html`<audio controls preload="metadata" data-media="${a.id}" data-slide-sync="${a.id}" src="${D.narration.startsWith("http") ? D.narration : `/api/media/${encodeURIComponent(D.narration)}`}">
        ${D.captions ? html`<track kind="captions" srclang="en" label="English" src="${D.captions.startsWith("http") ? D.captions : `/api/media/${encodeURIComponent(D.captions)}`}" default>` : ""}</audio>
        <div class="media-tools"><label class="small" style="margin:0">Speed <select data-speed="${a.id}" aria-label="Narration speed">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((x) => html`<option value="${x}" ${x === 1 ? raw("selected") : ""}>${x}×</option>`)}</select></label>
        ${signedIn ? html`<button class="btn-small" data-act="bm-time" data-id="${a.id}">Bookmark this moment</button><button class="btn-small" data-act="note-time" data-id="${a.id}">Note at this time</button>` : ""}</div>
        ${D.transcript ? html`<details style="margin-top:8px"><summary>Transcript</summary><div class="prose">${md(D.transcript)}</div></details>` : ""}` : ""}</div></section>`;
    if (a.type === "text") return html`<section class="activity prose">${head}${md(D.body)}</section>`;
    if (a.type === "image") return html`<section class="activity">${head}<img src="${D.src}" alt="${D.alt || ""}"></section>`;
    if (a.type === "external") return html`<section class="activity">${head}<p>${D.description || ""}</p>${/^https:\/\//.test(D.url || "") ? html`<a class="btn" href="${D.url}" target="_blank" rel="noopener noreferrer">Open ${D.label || "link"} (new tab)</a>` : ""}</section>`;
    if (a.type === "pdf") return html`<section class="activity">${head}<p>${D.description || ""}</p>${D.resource_id ? html`<a class="btn" href="/api/resources/${D.resource_id}/download">Download PDF</a>` : ""}</section>`;
    if (a.type === "reading") return readingHtml(a, d);
    if (a.type === "questions") return html`<section class="activity" data-type="questions">${head}${D.instructions ? html`<p class="muted">${D.instructions}</p>` : ""}${questionsHtml(a, d)}</section>`;
    return html`<section class="activity"><p class="muted">This activity type (${a.type}) isn't supported yet.</p></section>`;
  };
  const sideTabs = ["notes", "bookmarks", "resources"];
  view(L.title, html`<p class="crumb"><a href="#/course/${d.course.slug}">${d.course.title}</a> / ${L.title}</p>
    <div class="spread"><h1>${L.title}</h1><span class="small muted">${L.est_minutes ? `About ${L.est_minutes} min (estimate)` : ""} ${L.is_preview ? html`<span class="badge badge-ok">Free preview</span>` : ""}</span></div>
    ${L.summary ? html`<p class="muted">${L.summary}</p>` : ""}
    ${!signedIn ? html`<p class="notice"><a href="#/register">Create a free account</a> to save your progress, notes and answers.</p>` : ""}
    <div class="player"><div>${d.activities.map(actHtml)}
      <div class="lesson-nav">${d.prev ? html`<a class="btn" href="#/learn/${d.course.slug}/${d.prev.slug}">← ${d.prev.title}</a>` : html`<span></span>`}
      ${signedIn ? (d.progress?.status === "completed" ? html`<span class="badge badge-ok" style="align-self:center">Lesson completed</span>` : html`<button class="btn-primary" data-act="complete">Mark lesson complete</button>`) : ""}
      ${d.next ? html`<a class="btn" href="#/learn/${d.course.slug}/${d.next.slug}">${d.next.locked ? "🔒 " : ""}${d.next.title} →</a>` : html`<span></span>`}</div></div>
    ${signedIn ? html`<aside class="side card" aria-label="Lesson tools"><div class="tabs" role="tablist">${sideTabs.map((t, i) => html`<button class="btn-small" role="tab" id="tab-${t}" aria-controls="panel-${t}" aria-selected="${i === 0}" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`)}</div>
      <div id="panel-notes" role="tabpanel" aria-labelledby="tab-notes"><form id="noteForm"><label for="nb" class="sr">New note</label><textarea id="nb" name="body" placeholder="Write a private note…" maxlength="5000" required></textarea>
        <input type="hidden" name="video_ts"><p class="small muted" id="noteTs"></p><button class="btn-small btn-primary">Save note</button></form><div id="noteList"></div></div>
      <div id="panel-bookmarks" role="tabpanel" aria-labelledby="tab-bookmarks" hidden><button class="btn-small" data-act="bm-lesson">Bookmark this lesson</button><div id="bmList"></div></div>
      <div id="panel-resources" role="tabpanel" aria-labelledby="tab-resources" hidden>${d.resources.length ? html`<ul class="lesson-list">${d.resources.map((r) => html`<li><span>${r.title}</span><a class="btn-small btn" href="/api/resources/${r.id}/download">Download</a></li>`)}</ul>` : html`<p class="muted small">No downloads for this lesson.</p>`}</div>
    </aside>` : ""}</div>`);
  wireLesson(d, done);
}

function wireLesson(d, done) {
  const L = d.lesson, signedIn = !!state.user;
  let notes = d.notes || [], bms = d.bookmarks || [], hls = d.highlights || [];
  const renderNotes = () => { const el = $("#noteList"); if (!el) return; el.innerHTML = val(notes.length ? notes.map((n) => html`<div class="note"><p>${n.body}</p><div class="row small muted">${n.video_ts != null ? html`<button class="link" data-act="seek" data-ts="${n.video_ts}">at ${fmtTime(n.video_ts)}</button>` : ""}${fmtDate(n.updated_at)}
    <button class="link" data-act="note-edit" data-id="${n.id}">Edit</button><button class="link" data-act="note-del" data-id="${n.id}">Delete</button></div></div>`) : html`<p class="muted small">Your notes are private to you.</p>`); };
  const renderBms = () => { const el = $("#bmList"); if (!el) return; el.innerHTML = val(bms.length ? html`<ul class="lesson-list">${bms.map((b) => html`<li><span>${b.label || (b.video_ts >= 0 ? `Moment at ${fmtTime(b.video_ts)}` : "This lesson")}</span><span class="row">${b.video_ts >= 0 ? html`<button class="btn-small" data-act="seek" data-ts="${b.video_ts}" data-id="${b.activity_id}">Go</button>` : ""}<button class="btn-small" data-act="bm-del" data-id="${b.id}" aria-label="Remove bookmark">Remove</button></span></li>`)}</ul>` : html`<p class="muted small" style="margin-top:8px">No bookmarks yet.</p>`); };
  const reloadSide = async () => { const r = await api(`/api/lessons/${d.course.slug}/${L.slug}`); notes = r.notes; bms = r.bookmarks; renderNotes(); renderBms(); };
  renderNotes(); renderBms();

  // media: resume, speed, heartbeats (one write about every 20 s while playing, plus on pause/leave)
  let lastMedia = null;
  main.querySelectorAll("[data-media]").forEach((m) => {
    const actId = m.dataset.media;
    if (d.progress?.media_activity_id === actId && d.progress.position_sec > 5) m.addEventListener("loadedmetadata", () => { if (m.duration && d.progress.position_sec < m.duration - 3) m.currentTime = d.progress.position_sec; }, { once: true });
    let engaged = 0, lastTick = null, timer = null;
    const flush = (beacon) => { if (!signedIn) return; const sec = Math.round(engaged); engaged = 0;
      api(`/api/lessons/${L.id}/progress`, { method: "POST", body: { activity_id: actId, position_sec: m.currentTime, engaged_sec: sec }, beacon }).catch(() => {}); };
    const tick = () => { const t = performance.now(); if (lastTick) engaged += Math.min((t - lastTick) / 1000, 30); lastTick = t; };
    m.addEventListener("play", () => { lastMedia = m; lastTick = performance.now(); timer = setInterval(() => { tick(); flush(); }, 20000); });
    m.addEventListener("pause", () => { tick(); lastTick = null; clearInterval(timer); flush(); });
    m.addEventListener("ended", () => { if (signedIn) api(`/api/activities/${actId}/done`, { method: "POST" }).catch(() => {}); });
    const leave = () => { if (!m.paused) { tick(); flush(true); } };
    document.addEventListener("visibilitychange", leave); playerCleanup.push(() => { document.removeEventListener("visibilitychange", leave); clearInterval(timer); leave(); });
  });
  // One speed for the whole lesson (intro, main, outro), remembered on this device.
  const savedRate = Number(localStorage.getItem("dna_rate")) || 1;
  const setRate = (r) => { main.querySelectorAll("[data-media]").forEach((m) => { m.playbackRate = r; m.defaultPlaybackRate = r; }); main.querySelectorAll("[data-speed]").forEach((x) => (x.value = String(r))); };
  setRate(savedRate);
  main.querySelectorAll("[data-speed]").forEach((s) => s.addEventListener("change", () => { const r = Number(s.value); localStorage.setItem("dna_rate", String(r)); setRate(r); }));
  // Slides follow the narration when the package gives each slide a start time (slides/timing.txt).
  main.querySelectorAll("[data-slide-sync]").forEach((au) => {
    const box = main.querySelector(`[data-slides="${au.dataset.slideSync}"]`); if (!box) return;
    const times = JSON.parse(box.dataset.times || "[]"); if (!times.some((t) => t != null)) return;
    au.addEventListener("timeupdate", () => { let i = 0; times.forEach((t, k) => { if (t != null && au.currentTime >= t) i = k; });
      if (String(i) === box.dataset.i) return; box.dataset.i = i; box.querySelectorAll("figure").forEach((f, k) => (f.hidden = k !== i));
      const c = main.querySelector(`[data-slide-count="${au.dataset.slideSync}"]`); if (c) c.textContent = `${i + 1} / ${times.length}`; });
  });
  // When one part ends (introduction, main lesson, summary), move to the next part and start it.
  const parts = [...main.querySelectorAll("[data-media]")];
  parts.forEach((m, i) => m.addEventListener("ended", () => { const nx = parts[i + 1]; if (!nx) return;
    nx.closest(".activity")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    nx.play().catch(() => {}); }));
  const currentMedia = (id) => (id && main.querySelector(`[data-media="${id}"]`)) || lastMedia || main.querySelector("[data-media]");

  wireReading(d, hls);
  wireQuestions(d);

  main.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act],[data-tab]"); if (!b || !main.contains(b)) return;
    try {
      if (b.dataset.tab) { main.querySelectorAll("[role=tab]").forEach((t) => { const on = t === b; t.setAttribute("aria-selected", on); $("#panel-" + t.dataset.tab).hidden = !on; }); return; }
      const act = b.dataset.act;
      if (act === "slide") { const box = main.querySelector(`[data-slides="${b.dataset.id}"]`); const figs = box.querySelectorAll("figure"); let i = Number(box.dataset.i) + Number(b.dataset.dir); i = Math.max(0, Math.min(figs.length - 1, i)); box.dataset.i = i; figs.forEach((f, k) => (f.hidden = k !== i)); main.querySelector(`[data-slide-count="${b.dataset.id}"]`).textContent = `${i + 1} / ${figs.length}`; }
      if (act === "seek") { const m = currentMedia(b.dataset.id); if (m) { m.currentTime = Number(b.dataset.ts); m.scrollIntoView({ block: "center" }); m.focus(); } }
      if (act === "complete") { await api(`/api/lessons/${L.id}/complete`, { method: "POST" }); toast("Lesson completed. Well done!"); b.outerHTML = '<span class="badge badge-ok" style="align-self:center">Lesson completed</span>'; }
      if (act === "bm-lesson") { await api("/api/bookmarks", { method: "POST", body: { lesson_id: L.id } }); toast("Lesson bookmarked"); await reloadSide(); }
      if (act === "bm-time") { const m = currentMedia(b.dataset.id); await api("/api/bookmarks", { method: "POST", body: { lesson_id: L.id, activity_id: b.dataset.id, video_ts: m.currentTime } }); toast(`Bookmarked ${fmtTime(m.currentTime)}`); await reloadSide(); }
      if (act === "bm-del") { await api(`/api/bookmarks/${b.dataset.id}`, { method: "DELETE" }); await reloadSide(); }
      if (act === "note-time") { const m = currentMedia(b.dataset.id); const f = $("#noteForm"); f.video_ts.value = m.currentTime; $("#noteTs").textContent = `This note will be linked to ${fmtTime(m.currentTime)}.`; $("#tab-notes").click(); f.body.focus(); }
      if (act === "note-del") { if (!confirm("Delete this note?")) return; await api(`/api/notes/${b.dataset.id}`, { method: "DELETE" }); await reloadSide(); }
      if (act === "note-edit") { const n = notes.find((x) => x.id === b.dataset.id); const body = prompt("Edit note", n.body); if (body && body.trim()) { await api(`/api/notes/${n.id}`, { method: "PATCH", body: { body } }); await reloadSide(); } }
    } catch (err) { toast(err.message); }
  });
  $("#noteForm")?.addEventListener("submit", async (e) => {
    e.preventDefault(); const f = e.target;
    try { await api("/api/notes", { method: "POST", body: { lesson_id: L.id, body: f.body.value, video_ts: f.video_ts.value === "" ? null : Number(f.video_ts.value) } });
      f.reset(); f.video_ts.value = ""; $("#noteTs").textContent = ""; await reloadSide(); toast("Note saved"); } catch (err) { toast(err.message); }
  });
}

// ---------- questions ----------
function questionsHtml(a, d) {
  const saved = d.saved_answers?.[a.id] || {}, last = d.last_attempts?.[a.id];
  const res = last?.results ? Object.fromEntries(last.results.map((r) => [r.id, r])) : {};
  const qs = a.data.questions || [];
  if (!qs.length) return "";
  const signedIn = !!state.user;
  const one = (q, n) => {
    const name = `${a.id}__${q.id}`, r = res[q.id];
    const opts = q.options || [];
    let field;
    if (q.type === "matching") field = html`${(q.items || []).map((it) => html`<div class="match-row"><label for="${name}__${it.id}" style="margin:0;font-weight:400">${it.text}</label>
      <select id="${name}__${it.id}" data-q="${q.id}" data-item="${it.id}"><option value="">Choose…</option>${opts.map((o) => html`<option ${saved[q.id]?.[it.id] === o ? raw("selected") : ""}>${o}</option>`)}</select></div>`)}`;
    else if (q.type === "gap" || q.type === "short") field = html`<input data-q="${q.id}" id="${name}" value="${saved[q.id] || ""}" autocomplete="off" aria-label="Answer for question ${n}">${q.max_words ? html`<p class="hint">No more than ${q.max_words} word${q.max_words > 1 ? "s" : ""}.</p>` : ""}`;
    else field = html`${opts.map((o, i) => html`<label class="opt"><input type="radio" name="${name}" value="${o}" data-q="${q.id}" ${saved[q.id] === o ? raw("checked") : ""}> ${o}</label>`)}`;
    const result = r ? html`<div class="q-result ${r.correct ? "q-ok" : "q-bad"}" role="note"><strong>${r.correct ? "Correct." : "Not quite."}</strong> ${!r.correct && r.answer ? html`Answer: <strong>${r.answer}</strong>. ` : ""}${r.explanation}</div>` : "";
    return html`<fieldset data-qbox="${q.id}"><legend>${n}. ${q.prompt}</legend>${field}${result}</fieldset>`;
  };
  return html`<form data-quiz="${a.id}" novalidate>${qs.map((q, i) => one(q, i + 1))}
    <div class="row">${signedIn ? html`<button class="btn-primary">Check answers</button>` : html`<a class="btn" href="#/login">Sign in to check your answers</a>`}<span class="small muted" data-quiz-msg="${a.id}" aria-live="polite">${last ? `Last score: ${last.score} / ${last.max}${last.stale ? " (on an earlier version of this activity)" : ""}` : ""}</span></div></form>`;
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
function wireQuestions(d) {
  main.querySelectorAll("[data-quiz]").forEach((form) => {
    const id = form.dataset.quiz;
    let t;
    form.addEventListener("input", () => { if (!state.user) return; clearTimeout(t); t = setTimeout(() => api(`/api/activities/${id}/answers`, { method: "PUT", body: { answers: collectAnswers(form) } }).catch(() => {}), 1200); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); clearTimeout(t);
      try {
        const r = await api(`/api/activities/${id}/attempts`, { method: "POST", body: { answers: collectAnswers(form) } });
        r.results.forEach((x) => { const box = form.querySelector(`[data-qbox="${CSS.escape(x.id)}"]`); box.querySelector(".q-result")?.remove();
          box.insertAdjacentHTML("beforeend", val(html`<div class="q-result ${x.correct ? "q-ok" : "q-bad"}" role="note"><strong>${x.correct ? "Correct." : "Not quite."}</strong> ${!x.correct && x.answer ? html`Answer: <strong>${x.answer}</strong>. ` : ""}${x.detail ? Object.values(x.detail).filter((v) => !v.correct).map((v) => `Correct match: ${v.answer}. `).join("") : ""}${x.explanation}</div>`)); });
        const msg = form.querySelector(`[data-quiz-msg="${CSS.escape(id)}"]`); msg.textContent = `You scored ${r.score} out of ${r.max}.`; msg.focus?.();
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
      inner += cover.length ? `<mark class="hl" data-hl="${esc(cover.map((h) => h.id).join(","))}" tabindex="0" title="Highlighted. Press to remove.">${seg}</mark>` : seg;
    }
    return `<p data-start="${s}">${inner}</p>`;
  }).join(""));
}
function readingHtml(a, d) {
  const D = a.data, hls = d.highlights || [];
  const stale = hls.filter((h) => h.activity_id === a.id && h.passage_hash !== D.passage_hash);
  return html`<section class="activity" data-type="reading" data-reading="${a.id}"><h2>${a.title || "Reading"}</h2>${D.instructions ? html`<p class="muted">${D.instructions}</p>` : ""}
    <div class="reading-tabs" role="tablist"><button role="tab" aria-selected="true" data-rtab="passage">Passage</button><button role="tab" aria-selected="false" data-rtab="questions">Questions</button></div>
    <div class="reading" style="--split:52%">
      <div class="pane passage" data-pane="passage" aria-label="Reading passage" tabindex="0">
        ${state.user ? html`<div class="hl-tools row"><button class="btn-small" data-hl-add="${a.id}">Highlight selected text</button><span class="small muted">Select words, then press the button. Press a highlight to remove it.</span></div>` : ""}
        ${D.passage_title ? html`<h3>${D.passage_title}</h3>` : ""}<div data-passage="${a.id}">${passageHtml(a, hls)}</div>
        ${stale.length ? html`<p class="small muted">${stale.length} highlight(s) were made on an earlier version of this passage and are no longer shown.</p>` : ""}</div>
      <button class="splitter" role="separator" aria-orientation="vertical" aria-label="Resize passage and questions" aria-valuemin="25" aria-valuemax="75" aria-valuenow="52" data-split="${a.id}"></button>
      <div class="pane" data-pane="questions">${D.questions?.length ? questionsHtml(a, d) : html`<div class="prose">${md(D.teaching || "")}</div>`}</div>
    </div></section>`;
}
function offsetIn(pEl, node, off) {
  const w = document.createTreeWalker(pEl, NodeFilter.SHOW_TEXT);
  let total = 0, n;
  while ((n = w.nextNode())) { if (n === node) return total + off; total += n.length; }
  // the boundary is an element (e.g. the paragraph itself): count text before child index `off`
  if (node.nodeType === 1) { let t = 0; for (let i = 0; i < off && i < node.childNodes.length; i++) t += node.childNodes[i].textContent.length; return t; }
  return total;
}
function wireReading(d, hls) {
  main.querySelectorAll("[data-reading]").forEach((sec) => {
    const aid = sec.dataset.reading, a = d.activities.find((x) => x.id === aid), grid = sec.querySelector(".reading");
    // mobile tabs
    sec.querySelectorAll("[data-rtab]").forEach((t) => t.addEventListener("click", () => {
      sec.querySelectorAll("[data-rtab]").forEach((x) => x.setAttribute("aria-selected", x === t));
      sec.querySelectorAll("[data-pane]").forEach((p) => (p.hidden = window.matchMedia("(max-width:820px)").matches && p.dataset.pane !== t.dataset.rtab));
    }));
    if (window.matchMedia("(max-width:820px)").matches) sec.querySelector('[data-pane="questions"]').hidden = true;
    // resizable split: pointer and keyboard
    const sp = sec.querySelector("[data-split]");
    const set = (pct) => { pct = Math.max(25, Math.min(75, Math.round(pct))); grid.style.setProperty("--split", pct + "%"); sp.setAttribute("aria-valuenow", pct); };
    sp.addEventListener("keydown", (e) => { const v = Number(sp.getAttribute("aria-valuenow")); if (e.key === "ArrowLeft") { set(v - 5); e.preventDefault(); } if (e.key === "ArrowRight") { set(v + 5); e.preventDefault(); } });
    sp.addEventListener("pointerdown", (e) => { sp.setPointerCapture(e.pointerId); const move = (ev) => { const r = grid.getBoundingClientRect(); set(((ev.clientX - r.left) / r.width) * 100); };
      sp.addEventListener("pointermove", move); sp.addEventListener("pointerup", () => sp.removeEventListener("pointermove", move), { once: true }); });
    // highlights
    const box = sec.querySelector(`[data-passage="${aid}"]`);
    const rerender = () => { box.innerHTML = val(passageHtml(a, hls)); };
    sec.querySelector(`[data-hl-add]`)?.addEventListener("click", async () => {
      const sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed) return toast("Select some words in the passage first.");
      const r = sel.getRangeAt(0);
      const pS = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest("[data-start]");
      const pE = (r.endContainer.nodeType === 1 ? r.endContainer : r.endContainer.parentElement).closest("[data-start]");
      if (!pS || !pE || !box.contains(pS) || !box.contains(pE)) return toast("Select words inside the passage.");
      const start = Number(pS.dataset.start) + offsetIn(pS, r.startContainer, r.startOffset);
      const end = Number(pE.dataset.start) + offsetIn(pE, r.endContainer, r.endOffset);
      if (end <= start) return;
      try { const res = await api("/api/highlights", { method: "POST", body: { activity_id: aid, start, end } });
        hls.push({ id: res.id, activity_id: aid, passage_hash: res.passage_hash, start_offset: start, end_offset: end, quote: res.quote }); sel.removeAllRanges(); rerender(); toast("Highlighted"); }
      catch (err) { toast(err.message); }
    });
    const removeHl = async (m) => { const ids = m.dataset.hl.split(","); if (!confirm("Remove this highlight?")) return;
      for (const id of ids) { await api(`/api/highlights/${id}`, { method: "DELETE" }); const i = hls.findIndex((h) => h.id === id); if (i >= 0) hls.splice(i, 1); } rerender(); toast("Highlight removed"); };
    box.addEventListener("click", (e) => { const m = e.target.closest("mark.hl"); if (m && window.getSelection().isCollapsed) removeHl(m).catch((err) => toast(err.message)); });
    box.addEventListener("keydown", (e) => { const m = e.target.closest("mark.hl"); if (m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); removeHl(m).catch((err) => toast(err.message)); } });
  });
}

// ---------- notes, bookmarks, progress, resources ----------
async function pageNotes() {
  const p = qs();
  const d = await api(`/api/notes?${new URLSearchParams({ ...(p.get("course") ? { course: p.get("course") } : {}), ...(p.get("q") ? { q: p.get("q") } : {}) })}`);
  const courses = [...new Map(d.notes.map((n) => [n.course_slug, n.course_title])).entries()];
  view("My notes", html`<h1>My notes</h1><form id="nf" class="inline-form" role="search"><div><label for="nq">Search</label><input id="nq" name="q" value="${p.get("q") || ""}"></div>
    <div><label for="nc">Course</label><select id="nc" name="course"><option value="">All courses</option>${courses.map(([s, t]) => html`<option value="${s}" ${p.get("course") === s ? raw("selected") : ""}>${t}</option>`)}</select></div><button>Filter</button></form>
    <div class="stack" style="margin-top:16px">${d.notes.length ? d.notes.map((n) => html`<article class="card"><p class="small muted"><a href="#/learn/${n.course_slug}/${n.lesson_slug}">${n.course_title} · ${n.lesson_title}</a>${n.video_ts != null ? ` · at ${fmtTime(n.video_ts)}` : ""}</p><p style="white-space:pre-wrap">${n.body}</p><p class="small muted">${fmtDate(n.updated_at)}</p></article>`) : html`<div class="empty">No notes yet. Add notes from the side panel in any lesson.</div>`}</div>`);
  $("#nf").addEventListener("submit", (e) => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/notes?${new URLSearchParams([...f].filter(([, v]) => v))}`; });
}
async function pageBookmarks() {
  const d = await api("/api/bookmarks");
  view("Bookmarks", html`<h1>Bookmarks</h1>${d.bookmarks.length ? html`<ul class="lesson-list card">${d.bookmarks.map((b) => html`<li><span><a href="#/learn/${b.course_slug}/${b.lesson_slug}">${b.lesson_title}</a> <span class="small muted">${b.course_title}${b.video_ts >= 0 ? ` · ${fmtTime(b.video_ts)}` : ""}</span></span>
    <button class="btn-small" data-del="${b.id}">Remove</button></li>`)}</ul>` : html`<div class="empty">No bookmarks yet.</div>`}`);
  main.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => { await api(`/api/bookmarks/${b.dataset.del}`, { method: "DELETE" }); pageBookmarks(); }));
}
async function pageProgress() {
  const d = await api("/api/progress");
  view("My progress", html`<h1>My progress</h1>${d.courses.length ? d.courses.map((c) => html`<section class="card" style="margin-bottom:16px"><h2>${c.title}</h2>${bar(c.progress.percent)}
    <p class="small muted" style="margin-top:6px">${c.progress.completed} of ${c.progress.total} lessons · ${fmtDur(c.progress.engaged_sec)} recorded</p>
    <div class="table-wrap"><table><thead><tr><th scope="col">Lesson</th><th scope="col">Status</th><th scope="col">Recorded time</th></tr></thead><tbody>${c.lessons.map((l) => html`<tr><td><a href="#/learn/${c.slug}/${l.slug}">${l.title}</a></td><td>${l.status === "completed" ? "Completed" : l.status ? "In progress" : "Not started"}</td><td>${l.engaged_sec ? fmtDur(l.engaged_sec) : "–"}</td></tr>`)}</tbody></table></div></section>`) : html`<div class="empty">Open a lesson to start tracking your progress.</div>`}
    <h2>Practice results</h2>${d.attempts.length ? html`<div class="table-wrap card"><table><thead><tr><th scope="col">Activity</th><th scope="col">Score</th><th scope="col">Date</th></tr></thead><tbody>${d.attempts.map((a) => html`<tr><td><a href="#/learn/${a.course_slug}/${a.lesson_slug}">${a.lesson_title}</a>: ${a.activity_title}</td><td>${a.score} / ${a.max_score}</td><td>${fmtDate(a.submitted_at)}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">No practice submitted yet.</p>`}
    <p class="small muted">Scores show answers you got right in practice activities. They are not IELTS band scores.</p>`);
}
async function pageResources() {
  const d = await api("/api/resources");
  view("Resources", html`<h1>Resources</h1>${d.resources.length ? html`<ul class="lesson-list card">${d.resources.map((r) => html`<li><span><strong>${r.title}</strong><br><span class="small muted">${r.course_title || "General"}${r.lesson_title ? ` · ${r.lesson_title}` : ""} · ${r.access === "free" ? "Free" : r.access === "registered" ? "Free with account" : "Premium"}</span></span>
    ${r.can_download ? html`<a class="btn btn-small" href="/api/resources/${r.id}/download">Download</a>` : html`<span class="badge">🔒 ${state.user ? "Premium" : "Sign in"}</span>`}</li>`)}</ul>` : html`<div class="empty">No resources yet.</div>`}`);
}

// ---------- billing & account ----------
async function pageBilling() {
  const d = await api("/api/billing");
  const p = qs();
  view("Subscription and billing", html`<div class="stack"><h1>Subscription and billing</h1>
    ${p.get("checkout") === "success" ? html`<p class="notice">Thanks! Your payment is being confirmed. Access appears here within a minute.</p>` : ""}
    ${!d.enabled ? html`<p class="notice">Online payments are not switched on yet${d.mode === "test" ? " (test mode)" : ""}.</p>` : d.mode === "test" ? html`<p class="notice">Test mode: no real money is taken. Use Stripe's test cards.</p>` : ""}
    <section class="card"><h2>Your access</h2>${d.access.length ? html`<div class="table-wrap"><table><thead><tr><th scope="col">Course or plan</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Until</th></tr></thead><tbody>${d.access.map((a) => html`<tr><td>${a.scope === "academy" ? "Whole academy" : a.course_title || a.product_title}</td><td>${a.source}</td><td>${a.status === "active" && (!a.ends_at || a.ends_at > d.now) ? html`<span class="badge badge-ok">Active</span>` : html`<span class="badge">${a.status === "active" ? "expired" : a.status}</span>`}</td><td>${a.ends_at ? fmtDate(a.ends_at) : "No end date"}</td></tr>`)}</tbody></table></div>`
      : html`<p class="muted">You're on a free account. Free courses and preview lessons are open to you.</p>`}
      <p class="small muted">If your access ends, your progress, notes and highlights stay saved for when you come back.</p></section>
    <section class="card"><h2>Subscriptions</h2>${d.subscriptions.length ? html`<ul>${d.subscriptions.map((s) => html`<li>${s.product_title || "Subscription"}: ${s.status}${s.current_period_end ? `, ${s.cancel_at_period_end ? "ends" : "renews"} ${fmtDate(s.current_period_end)}` : ""}</li>`)}</ul>${d.enabled ? html`<button data-act="portal">Manage payment method or cancel</button>` : ""}` : html`<p class="muted">No subscriptions.</p>`}
      ${d.products.length && d.enabled ? html`<h3>Options</h3><div class="row">${d.products.map((x) => html`<button class="btn-primary" data-act="buy" data-p="${x.slug}">${x.title}</button>`)}</div>` : ""}</section>
    <section class="card"><h2>Billing history</h2>${d.payments.length ? html`<div class="table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead><tbody>${d.payments.map((x) => html`<tr><td>${fmtDate(x.created_at)}</td><td>${x.description}</td><td>${money(x.amount, x.currency)}</td><td>${x.status}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">No payments yet.</p>`}</section></div>`);
  main.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    try { const r = b.dataset.act === "buy" ? await api("/api/billing/checkout", { method: "POST", body: { product: b.dataset.p } }) : await api("/api/billing/portal", { method: "POST" });
      if (/^https:\/\/(checkout|billing)\.stripe\.com\//.test(r.url)) location.href = r.url; } catch (err) { toast(err.message); }
  });
}
async function pageAccount() {
  const u = state.user;
  view("Account settings", html`<div class="stack" style="max-width:640px"><h1>Account settings</h1>
    ${u.staff_needs_two_factor ? html`<div class="notice" role="status"><strong>Admin tools are locked.</strong> Staff accounts must sign in with two-step sign-in. Turn it on below, then the Admin menu appears.</div>` : ""}
    <section class="card"><h2>Profile</h2><form id="pf"><label for="nm">Name</label><input id="nm" name="name" value="${u.name}" required maxlength="80"><p class="small muted">Email: ${u.email}</p>
      <h3>Communication</h3><label class="check"><input type="checkbox" name="progress_emails" ${u.prefs.progress_emails !== false ? raw("checked") : ""}> Course and account emails (recommended)</label>
      <label class="check"><input type="checkbox" name="marketing_emails" ${u.prefs.marketing_emails ? raw("checked") : ""}> News about new courses</label><div class="form-msg"></div><button class="btn-primary">Save</button></form></section>
    <section class="card"><h2>Change email</h2><form id="ef"><label for="ne">New email</label><input id="ne" name="new_email" type="email" required autocomplete="email"><label for="cp1">Current password</label><input id="cp1" name="current_password" type="password" required autocomplete="current-password"><div class="form-msg"></div><button>Send confirmation</button></form></section>
    <section class="card"><h2>Change password</h2><form id="wf"><label for="cp2">Current password</label><input id="cp2" name="current_password" type="password" required autocomplete="current-password"><label for="np">New password <span class="hint">(at least 10 characters)</span></label><input id="np" name="new_password" type="password" required autocomplete="new-password"><div class="form-msg"></div><button>Change password</button></form></section>
    <section class="card" id="tfa"><h2>Two-step sign-in</h2>${u.two_factor
      ? html`<p>On. Each sign-in asks for a code from your authenticator app.</p><form id="tff"><label for="cp4">Current password</label><input id="cp4" name="current_password" type="password" required autocomplete="current-password"><label for="tc4">Current 6-digit code</label><input id="tc4" name="code" inputmode="numeric" autocomplete="one-time-code" required><div class="form-msg"></div><button>Turn off</button></form>`
      : html`<p>Add a second step to your sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password). Required for staff.</p><form id="tfs"><label for="cp5">Current password</label><input id="cp5" name="current_password" type="password" required autocomplete="current-password"><div class="form-msg"></div><button class="btn-primary">Set up</button></form><div id="tfstep"></div>`}</section>
    <section class="card"><h2>Your data</h2><p>Download everything we keep about you, as a JSON file.</p><a class="btn" href="/api/me/export">Download my data</a>
      <h3 style="margin-top:18px">Close account</h3><p class="muted small">This signs you out everywhere and asks us to delete your account and learning history.</p>
      <form id="df"><label for="cp3">Current password</label><input id="cp3" name="current_password" type="password" required autocomplete="current-password"><div class="form-msg"></div><button class="btn-danger">Close my account</button></form></section></div>`);
  bindForm("#pf", async (d) => { await api("/api/me", { method: "PATCH", body: { name: d.name, prefs: { progress_emails: d.progress_emails, marketing_emails: d.marketing_emails } } }); await loadMe(); toast("Saved"); });
  bindForm("#ef", async (d, f) => { const r = await api("/api/me/email", { method: "POST", body: d }); f.reset(); toast(r.message); });
  bindForm("#tfs", async (d) => {
    const r = await api("/api/me/2fa/setup", { method: "POST", body: d });
    $("#tfstep").innerHTML = val(html`<ol class="small"><li>In your authenticator app, add an account and choose "enter a setup key".</li><li>Type this key: <code style="user-select:all;word-break:break-all">${r.secret.match(/.{1,4}/g).join(" ")}</code> (time-based).</li><li>Type the 6-digit code it shows.</li></ol>
      <form id="tfe"><label for="tc6">6-digit code</label><input id="tc6" name="code" inputmode="numeric" autocomplete="one-time-code" required><div class="form-msg"></div><button class="btn-primary">Turn on</button></form>`);
    bindForm("#tfe", async (d2) => { const e = await api("/api/me/2fa/enable", { method: "POST", body: d2 }); await loadMe();
      $("#tfa").innerHTML = val(html`<h2>Two-step sign-in is on</h2><p><strong>Save these recovery codes now.</strong> Each works once if you lose your phone. They won't be shown again.</p><pre style="user-select:all">${e.recovery_codes.join("\n")}</pre><p><a class="btn" href="#/">Continue</a></p>`); renderNav(); });
  });
  bindForm("#tff", async (d) => { await api("/api/me/2fa/disable", { method: "POST", body: d }); await loadMe(); toast("Two-step sign-in is off."); pageAccount(); });
  bindForm("#wf", async (d, f) => { await api("/api/me/password", { method: "POST", body: d }); f.reset(); toast("Password changed. Other devices were signed out."); });
  bindForm("#df", async (d) => { if (!confirm("Close your account? This can't be undone once processed.")) return; await api("/api/me/delete", { method: "POST", body: d }); state.user = null; renderNav(); view("Account closed", html`<h1>Account closed</h1><p>Your account is closed and queued for deletion.</p>`); });
}
function pageHelp() {
  view("Help and support", html`<div class="stack prose" style="max-width:720px"><h1>Help and support</h1>
    <h2>Getting started</h2><p>Open <a href="#/catalogue">the catalogue</a>, choose a course, and start with a free preview lesson. Your progress saves automatically when you're signed in.</p>
    <h2>Lessons</h2><p>Each lesson can have a short introduction video, the main lesson, practice and a summary. Use the speed menu and captions on videos. Notes and bookmarks are in the panel next to the lesson.</p>
    <h2>Reading practice</h2><p>On a computer the passage is on the left and the questions on the right. Drag the bar in the middle, or focus it and use the arrow keys, to change the sizes. On a phone, switch between Passage and Questions with the tabs. To highlight, select words and press "Highlight selected text".</p>
    <h2>Privacy</h2><p>Your notes, bookmarks and highlights are private to you. You can download all your data or close your account in <a href="#/account">Account settings</a>.</p>
    <h2>Terms and privacy policy</h2><p class="notice">The terms of use and privacy policy are drafts and must be reviewed before the academy opens to paying students.</p>
    <h2>Contact</h2><p>Email <a href="mailto:dave.naserbakht@gmail.com">dave.naserbakht@gmail.com</a>.</p></div>`);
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
    ed.hidden = false; ed.scrollIntoView(); aef.json.focus();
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
  state.user = r.user; state.env = r.env; state.config = c; renderNav();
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
  main.innerHTML = '<p class="loading" role="status">Loading…</p>';
  try {
    switch (p0 || "") {
      case "": return await pageDashboard();
      case "login": return state.user ? (location.hash = "#/") : await pageLogin();
      case "register": return pageRegister();
      case "verify": return await pageToken("verify");
      case "confirm-email": return await pageToken("confirm-email");
      case "forgot": return pageForgot();
      case "reset": return pageReset();
      case "logout": await api("/api/auth/logout", { method: "POST" }).catch(() => {}); state.user = null; location.hash = "#/login"; return;
      case "welcome": return pageWelcome();
      case "courses": return await pageMyCourses();
      case "catalogue": return await pageCatalogue();
      case "course": return await pageCourse(p1);
      case "learn": return await pageLesson(p1, p2);
      case "notes": return await pageNotes();
      case "bookmarks": return await pageBookmarks();
      case "progress": return await pageProgress();
      case "resources": return await pageResources();
      case "billing": return await pageBilling();
      case "account": return pageAccount();
      case "help": return pageHelp();
      case "admin":
        if (!isAdmin()) throw Object.assign(new Error("You don't have permission for that."), { status: 403 });
        if (!p1) return await pageAdmin();
        if (p1 === "students") return p2 ? await pageAdminStudent(p2) : await pageAdminStudents();
        if (p1 === "courses") return p2 ? await pageAdminCourse(p2) : await pageAdminCourses();
        if (p1 === "import") return pageAdminImport();
        if (p1 === "log") return await pageAdminLog();
        if (p1 === "outbox") return await pageAdminOutbox();
        if (p1 === "requests") return await pageAdminRequests();
        break;
    }
    view("Not found", html`<h1>Page not found</h1><p><a href="#/">Go to your dashboard</a></p>`);
  } catch (e) {
    if (e.status === 401) { state.user = null; location.hash = "#/login"; return; }
    view("Problem", html`<h1>Something went wrong</h1>${errorBox(e)}<p><a href="#/">Back to the dashboard</a></p>`);
  }
}
window.addEventListener("hashchange", route);
(async () => {
  try { await loadMe(); } catch { state.user = null; }
  if (state.env && state.env !== "production") { $("#env").hidden = false; $("#env").textContent = state.env === "staging" ? "Staging: sample data" : "Development"; }
  route();
})();
})();

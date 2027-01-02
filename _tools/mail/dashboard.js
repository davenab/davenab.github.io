// The owner's dashboard (news.davenab.com/admin). Server-rendered; dashboard-ui adds dialogs, calendar paging and toasts.
// Forms post plain "action" fields to /admin, so the engine's sign-in and origin checks apply unchanged.
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const num = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("en-AU"));
const pct = (n, base, places = 1) => (base ? `${((100 * n) / base).toFixed(places)}%` : "—");
const when = (iso) => (iso ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "never");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const CSS = `
:root{--bg:#faf8f4;--card:#fff;--text:#172333;--muted:#566173;--line:#e2e4e8;--ink:#1f3a5f;--inkc:#fff;--accent:#d9822b;--soft:#fbeedd;--good:#286f50;--goodbg:#e3f2ea;--bad:#a3271f;--badbg:#fbe6e4;--warnbg:#fbf1d4;--warn:#7a5b00}
@media(prefers-color-scheme:dark){:root{--bg:#0f1319;--card:#1a2029;--text:#e8ebf0;--muted:#a2a9b5;--line:#2c3542;--ink:#9cc0ee;--inkc:#0f1319;--accent:#f4b860;--soft:#3a2c17;--good:#7fd1aa;--goodbg:#1a3128;--bad:#ff9d94;--badbg:#3a1d1b;--warnbg:#352d14;--warn:#ead07a}}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:70px}
body{margin:0;font:15px/1.5 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text)}
a{color:var(--ink)}h1{font-size:1.15rem;margin:0}h2{font-size:1.2rem;margin:34px 0 12px}h3{font-size:.95rem;margin:0 0 8px}
.wrap{max-width:1120px;margin:0 auto;padding:0 16px}
header{position:sticky;top:0;z-index:5;background:var(--card);border-bottom:1px solid var(--line)}
header .wrap{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding-top:10px;padding-bottom:10px}
.mark{width:36px;height:36px;border-radius:11px;background:#ff0;color:#14181f;display:grid;place-items:center;font-weight:800;font-size:.9rem}
header nav{display:flex;gap:14px;overflow-x:auto;margin-right:auto;font-size:14px}header nav a{text-decoration:none;white-space:nowrap}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}
.two{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;min-width:0}
.big{font-size:1.9rem;font-weight:700;line-height:1.15}.muted{color:var(--muted);font-size:13px}
.pill{display:inline-block;border-radius:99px;padding:2px 10px;font-size:12px;font-weight:700;background:var(--line)}
.on,.ok{background:var(--goodbg);color:var(--good)}.off{background:var(--warnbg);color:var(--warn)}.stop,.bad{background:var(--badbg);color:var(--bad)}
.bar{height:10px;border-radius:9px;background:var(--line);overflow:hidden;display:flex;margin:10px 0 6px}.bar i{display:block;height:100%;background:var(--ink)}.bar i+i{background:var(--accent)}
button,.btn,input,select,textarea{font:inherit}
button,.btn{cursor:pointer;border:1px solid var(--ink);background:var(--ink);color:var(--inkc);border-radius:9px;padding:8px 14px;font-weight:600;text-decoration:none;display:inline-block}
button.ghost,.btn.ghost{background:transparent;color:var(--ink)}button.danger{background:#a3271f;border-color:#a3271f;color:#fff}
input:not([type=hidden]),select,textarea{border:1px solid var(--line);border-radius:9px;padding:8px 10px;background:var(--card);color:var(--text);max-width:100%}textarea{width:100%}
form{margin:0}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}
.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-weight:600;font-size:12px}
.cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}.cal b{font-size:11px;color:var(--muted);text-align:center}
.day{min-height:64px;border:1px solid var(--line);border-radius:9px;padding:4px;font-size:12px;overflow:hidden}.day.none{border:0}.day.today{border-color:var(--accent);border-width:2px}
.ed{display:block;width:100%;text-align:left;padding:3px 5px;margin-top:3px;font-size:11px;line-height:1.25;border-radius:6px;font-weight:600;border:0;background:var(--soft);color:var(--text);overflow:hidden;max-height:44px}
.ed.sent{background:var(--goodbg)}.ed.skipped,.ed.draft{background:var(--line)}
@media(max-width:620px){.day{min-height:52px}.ed{font-size:0;height:22px;padding:0}}
.list li{margin:4px 0}.list{padding-left:18px;margin:6px 0}
dialog{border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--text);max-width:min(720px,94vw);width:100%;padding:18px}dialog::backdrop{background:rgba(10,15,25,.55)}
#confirm{max-width:min(440px,94vw)}iframe{width:100%;height:68vh;border:1px solid var(--line);border-radius:10px;background:#fff}iframe.phone{max-width:390px;display:block;margin:0 auto}
.toast{position:fixed;right:16px;bottom:16px;z-index:9;max-width:min(460px,92vw);padding:12px 16px;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.25);font-weight:600}
progress{width:100%;height:10px}pre{white-space:pre-wrap;font-size:13px}
`;

const FAILED = /^(Failed|Not started|FAILED|Enter|Unknown|No room|The announcement)/;
const pill = (state) => `<span class="pill ${state === "on" ? "on" : "off"}">${state === "on" ? "On" : "Off"}</span>`;
const form = (action, label, { cls = "", confirm = "", fields = "" } = {}) =>
  `<form method="post" action="/admin"${confirm ? ` data-confirm="${esc(confirm)}"` : ""}><input type="hidden" name="action" value="${action}">${fields}<button class="${cls}">${label}</button></form>`;
const tile = (label, value, sub = "") => `<div class="card"><div class="muted">${label}</div><div class="big">${value}</div><div class="muted">${sub}</div></div>`;
const meter = (parts, max) => `<div class="bar">${parts.map((v) => `<i style="width:${max ? Math.min(100, (100 * v) / max) : 0}%"></i>`).join("")}</div>`;

// Confirmed subscribers (still active) by week, last 12 weeks.
function growth(days, today) {
  const end = Date.parse(today), weeks = Array(12).fill(0);
  let before = 0;
  for (const { d, n } of days) {
    const ago = Math.floor((end - Date.parse(d)) / (7 * 86400e3));
    if (ago < 12) weeks[11 - Math.max(0, ago)] += n; else before += n;
  }
  let total = before;
  const totals = weeks.map((n) => (total += n)), max = Math.max(1, ...totals);
  return `<svg viewBox="0 0 240 90" role="img" aria-label="Subscribers at the end of each of the last 12 weeks: ${totals.join(", ")}" style="width:100%;height:120px" preserveAspectRatio="none">${totals.map((t, i) => `<rect x="${i * 20 + 3}" y="${88 - (80 * t) / max}" width="14" height="${(80 * t) / max + 2}" rx="2" fill="var(--ink)"><title>${t}</title></rect>`).join("")}</svg><div class="muted">12 weeks ago → this week. Highest: ${num(Math.max(...totals))}</div>`;
}

function calendar(camps, today) {
  const dated = camps.filter((c) => c.send_date);
  if (!dated.length) return "<p>No dated emails yet.</p>";
  const months = [...new Set(dated.map((c) => c.send_date.slice(0, 7)))].sort();
  const current = months.find((m) => m >= today.slice(0, 7)) || months.at(-1);
  return `<div class="row" style="margin:0 0 10px"><button type="button" class="ghost" data-cal="-1" aria-label="Previous month">←</button><button type="button" class="ghost" data-cal="1" aria-label="Next month">→</button><span class="muted">Select an email to preview it.</span></div>` + months.map((m) => {
    const [y, mo] = m.split("-").map(Number), first = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7, len = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    let cells = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<b>${d}</b>`).join("") + '<div class="day none"></div>'.repeat(first);
    for (let d = 1; d <= len; d++) {
      const date = `${m}-${String(d).padStart(2, "0")}`;
      cells += `<div class="day${date === today ? " today" : ""}">${d}${dated.filter((c) => c.send_date === date).map((c) => `<button type="button" class="ed ${esc(c.status)}" data-preview="${esc(c.id)}" data-title="${esc(c.subject)}" title="${esc(c.subject)} (${esc(c.status)})">${esc(c.subject)}</button>`).join("")}</div>`;
    }
    return `<div class="month" data-month="${m}"${m === current ? "" : " hidden"}><h3>${MONTHS[mo - 1]} ${y}</h3><div class="cal">${cells}</div></div>`;
  }).join("");
}

function delivery(t, title) {
  const rows = [["Delivered", t?.delivered, t?.sent, "of sent"], ["Clicked", t?.uniqueClicks, t?.delivered, "of delivered"], ["Hard bounces", t?.hardBounces, t?.sent, "pauses at 1.5%"], ["Soft bounces", t?.softBounces, t?.sent, "pauses at 5%"], ["Unsubscribed", t?.unsubscriptions, t?.delivered, "pauses at 0.8%"], ["Complaints", t?.complaints, t?.delivered, "pauses at 0.1%"]];
  return `<div class="card"><h3>${title}</h3>${t ? "" : '<div class="muted">No figures yet. Nothing has been measured, which is not the same as zero.</div>'}<table>${rows.map(([k, v, base, note]) => `<tr><td>${k}</td><td><b>${t ? num(v) : "—"}</b></td><td>${t ? pct(v, base, 2) : "—"}</td><td class="muted">${note}</td></tr>`).join("")}</table></div>`;
}

export function dashboard(d, message) {
  const { r, camps, problems, today } = d, i = r.intro, n = r.newsletter, used = r.quota.davenabUsed, cap = d.cap;
  const left = Math.max(0, i.eligible - i.sent), state = r.paused ? '<span class="pill stop">STOPPED</span>' : i.state === "on" || n.state === "on" ? '<span class="pill on">Sending on</span>' : '<span class="pill off">Campaigns off</span>';
  const opts = camps.map((c) => `<option value="${esc(c.id)}">${esc(c.id)} · ${esc(c.subject)}</option>`).join("");
  const a = r.academy && !r.academy.error ? r.academy : null;
  const revenue = a ? a.purchases.map((p) => `${esc(p.currency.toUpperCase())} ${Number(p.gross).toFixed(2)}`).join(", ") || "0" : "—";
  const health = [
    ["Scheduled run", d.tick && Date.parse(d.now) - Date.parse(d.tick) < 30 * 60e3, d.tick ? `last ran ${when(d.tick)}` : "has not run since this version was deployed"],
    ["Brevo connection", d.credits !== null, d.credits !== null ? `${num(d.credits)} credits left on the shared account` : "can't read the account right now"],
    ["Brevo reconciliation", !!d.reconciled && !d.reconcileAt, d.reconcileAt ? `in progress: ${num(d.reconcileAt)} contacts checked` : `last completed ${when(d.reconciled)}`],
    ["Blocklist protection", !!d.blockCheck, d.blockCheck ? `verified ${when(d.blockCheck)}` : "not verified yet (see Tools)"],
    ["Recent job errors", !d.fails, d.fails ? `${d.fails} failed runs in a row` : "none"],
  ];
  return `<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>DaveNab email</title><style>${CSS}</style>
<header><div class="wrap"><span class="mark">DN</span><h1>DaveNab email</h1>${state}<nav><a href="#overview">Overview</a><a href="#campaigns">Campaigns</a><a href="#calendar">Calendar</a><a href="#performance">Performance</a><a href="#activity">Activity</a><a href="#tools">Tools</a></nav>
${r.paused ? form("resume", "Resume after review", { confirm: "Resume sending? Only do this once you have dealt with the reason it stopped." }) : form("stop", "Emergency stop", { cls: "danger", confirm: "Stop all campaigns now? Confirmation and welcome emails still go out." })}</div></header>
<main class="wrap">
${message ? `<div class="toast ${FAILED.test(message) ? "bad" : "ok"}" role="status">${esc(message)}</div>` : ""}
${r.paused ? `<div class="card stop" style="margin-top:16px"><b>Sending is stopped:</b> ${esc(r.paused)}</div>` : ""}
<h2 id="overview">Overview</h2>
<div class="grid">
${tile("Introduction sent", num(i.sent), `of ${num(i.eligible)} eligible · ${pct(i.sent, i.eligible)}`)}
${tile("Newsletter subscribers", num(n.subscribers), `${num(n.new7d)} new in 7 days · ${num(n.pending)} awaiting confirmation`)}
${tile("Used in the last 24 hours", `${num(used)} <span class="muted">/ ${cap}</span>`, `${num(cap - used)} left for DaveNab`)}
${tile("Revenue from email", revenue, a ? `${num(a.registrations.reduce((s, x) => s + x.n, 0))} Academy registrations, ${num(a.purchases.reduce((s, x) => s + x.n, 0))} purchases` : "Academy figures unavailable")}
</div>
<div class="two" style="margin-top:12px">
<div class="card"><h3>Daily sending allocation</h3>${meter(d.usage.map((u) => u.n), cap)}<div class="muted">${d.usage.length ? d.usage.map((u) => `${esc(u.kind)}: ${num(u.n)}`).join(" · ") : "Nothing sent in the last 24 hours."}</div><div class="muted">Shared Brevo account: ${d.credits === null ? "unknown" : `${num(d.credits)} credits left`}. ByDave's share of 100 is protected.</div></div>
<div class="card"><h3>Before going live</h3>${problems.length ? `<ul class="list">${problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : '<span class="pill ok">All checks pass</span>'}</div>
</div>
<h2 id="campaigns">Campaigns</h2>
<div class="two">
<div class="card"><h3>Introduction ${pill(i.state)}</h3>${meter([i.sent], i.eligible)}<div>${num(i.sent)} sent, ${num(left)} to go</div><div class="muted">Sending day ${d.sendingDays + 1}: up to ${num(d.ramp)}. At the planned ramp, about ${num(d.daysLeft)} more sending days.</div>
<div class="row">${i.state === "on" ? form("intro-off", "Pause introduction", { cls: "ghost" }) : form("intro-on", "Start / resume introduction", { confirm: `Start sending the introduction to ${num(left)} people? It runs automatically each day until finished.` })}<button type="button" class="ghost" data-preview="intro-2027" data-title="Introduction email">Preview</button></div></div>
<div class="card"><h3>English with Dave ${pill(n.state)}</h3><div>${n.next ? `Next: <b>${esc(n.next.subject)}</b>, Tuesday ${esc(n.next.send_date)} at 6 pm Sydney` : "No edition scheduled."}</div><div class="muted">${Object.entries(n.editions).map(([k, v]) => `${num(v)} ${esc(k)}`).join(" · ")}</div>
<div class="row">${n.state === "on" ? form("news-off", "Pause newsletter", { cls: "ghost" }) : form("news-on", "Start newsletter", { confirm: "Start the weekly newsletter? Each edition goes to confirmed subscribers on its Tuesday." })}${n.next ? `<button type="button" class="ghost" data-preview="${esc(n.next.id)}" data-title="${esc(n.next.subject)}">Preview next</button>` : ""}</div></div>
</div>
<div class="card" style="margin-top:12px"><h3>Subscriber growth</h3>${n.subscribers ? growth(d.growth, today) : '<div class="muted">No confirmed subscribers yet.</div>'}</div>
<h2 id="calendar">Newsletter calendar</h2><div class="card">${calendar(camps, today)}</div>
<h2 id="performance">Performance</h2>
<div class="two">${delivery(r.last7days, "Last 7 days")}${delivery(r.allTime, "All time")}</div>
<div class="two" style="margin-top:12px">
<div class="card"><h3>Academy results from email</h3>${a ? `<table><tr><th>Email</th><th>Registrations</th><th>Purchases</th><th>Revenue</th></tr>${[...new Set([...a.registrations, ...a.purchases].map((x) => x.campaign))].map((c) => { const p = a.purchases.filter((x) => x.campaign === c); return `<tr><td>${esc(c.replace("email/", ""))}</td><td>${num(a.registrations.find((x) => x.campaign === c)?.n || 0)}</td><td>${num(p.reduce((s, x) => s + x.n, 0))}</td><td>${p.map((x) => `${esc(x.currency.toUpperCase())} ${Number(x.gross).toFixed(2)}`).join(", ") || "0"}</td></tr>`; }).join("") || '<tr><td colspan="4">None yet.</td></tr>'}</table><div class="muted">Counted only when the account or payment carried the email's label, so the true figure may be higher.</div>` : '<div class="muted">Unavailable.</div>'}</div>
<div class="card"><h3>Recent sends</h3><div class="scroll"><table><tr><th>Day</th><th>Email</th><th>People</th><th>Status</th><th>Delivered</th><th>Clicked</th></tr>${d.batches.map((b) => { const s = JSON.parse(b.stats || "{}"); return `<tr><td>${esc(b.day)}</td><td>${esc(b.campaign)}</td><td>${num(b.size)}</td><td>${esc(b.status)}</td><td>${num(s.delivered)}</td><td>${num(s.uniqueClicks)}</td></tr>`; }).join("") || '<tr><td colspan="6">No campaign has been sent.</td></tr>'}</table></div></div>
</div>
<h2 id="activity">Activity and system health</h2>
<div class="two">
<div class="card"><h3>System health</h3><table>${health.map(([k, ok, text]) => `<tr><td>${k}</td><td><span class="pill ${ok ? "ok" : "off"}">${ok ? "OK" : "Check"}</span></td><td class="muted">${esc(text)}</td></tr>`).join("")}</table></div>
<div class="card"><h3>Recent activity</h3><div class="scroll" style="max-height:320px;overflow-y:auto"><table>${d.activity.map((e) => `<tr><td class="muted">${when(e.at)}</td><td>${e.level === "info" ? "" : `<span class="pill ${e.level === "warn" ? "off" : "bad"}">${esc(e.level)}</span> `}${esc(e.msg)}</td></tr>`).join("") || "<tr><td>Nothing yet.</td></tr>"}</table></div></div>
</div>
<h2 id="tools">Tools</h2>
<div class="two">
<div class="card"><h3>Send a test</h3><form method="post" action="/admin"><input type="hidden" name="action" value="test"><div class="row"><input name="to" type="email" placeholder="your address" required><select name="id">${opts}</select><button>Send test</button></div></form><p><a href="/admin/signup-test">Test the sign-up flow</a></p></div>
<div class="card"><h3>Blocklist protection check</h3><div class="muted">In Brevo, blocklist an address you own. Then enter it here: the dashboard imports it the way a campaign does and confirms it stays blocked. No email is sent.</div><form method="post" action="/admin"><input type="hidden" name="action" value="block-check"><div class="row"><input name="email" type="email" placeholder="a blocklisted address you own" required><button>Run check</button></div></form></div>
<div class="card"><h3>Mailing list</h3><div class="muted">.xlsx or .csv, read in your browser. Only the addresses go to your private database.</div><div class="row"><input type="file" id="f" accept=".xlsx,.csv,.txt"></div><progress id="fp" hidden max="1" value="0"></progress><pre id="o" role="status"></pre></div>
<div class="card"><h3>Email content</h3><div class="muted">content.json: the newsletters, introduction and welcome emails.</div><div class="row"><input type="file" id="c" accept=".json"></div><progress id="cp" hidden max="1" value="0"></progress><pre id="co" role="status"></pre></div>
<div class="card"><h3>Brevo</h3><div class="row">${form("setup", "1. Set up Brevo lists", { cls: "ghost" })}${form("reconcile", "2. Reconcile with Brevo", { cls: "ghost" })}</div><div class="muted">${d.reconcileAt ? `Reconciliation in progress: ${num(d.reconcileAt)} contacts checked. Press Reconcile again.` : `Last reconciled ${when(d.reconciled)}.`}</div></div>
<div class="card"><h3>Promotional block</h3><form method="post" action="/admin"><input type="hidden" name="action" value="block"><div class="row"><select name="id">${opts}</select><select name="mode"><option value="auto">Automatic (checked against the Academy)</option><option value="remove">Remove it</option><option value="replace">Replace with the HTML below</option></select></div><div class="row"><textarea name="html" rows="3" placeholder="HTML (only for Replace)"></textarea><button>Save</button></div></form></div>
${camps.some((c) => c.kind === "launch") ? `<div class="card"><h3>Course announcement</h3><form method="post" action="/admin" data-confirm="Schedule this announcement to subscribers who asked for course news?"><input type="hidden" name="action" value="launch-approve"><div class="row"><select name="id">${camps.filter((c) => c.kind === "launch").map((c) => `<option>${esc(c.id)}</option>`).join("")}</select><input name="date" type="date" required><input name="subject" placeholder="Subject" required></div><div class="row"><textarea name="html" rows="3" placeholder="Filled template HTML"></textarea><button>Schedule</button></div></form></div>` : ""}
<div class="card"><h3>Postal address</h3><form method="post" action="/admin"><input type="hidden" name="action" value="address"><div class="row"><input name="address" size="32" value="${esc(d.address)}"><button>Save</button></div></form></div>
<div class="card"><h3>Delete a person's data</h3><form method="post" action="/admin" data-confirm="Delete this person's record? This cannot be undone."><input type="hidden" name="action" value="forget"><div class="row"><input name="email" type="email" required placeholder="address to delete"><button class="danger">Delete</button></div></form></div>
</div>
<div class="card" style="margin:12px 0 40px"><h3>All emails</h3><div class="scroll" style="max-height:360px;overflow-y:auto"><table><tr><th>Date</th><th>Subject</th><th>Status</th></tr>${camps.map((c) => `<tr><td>${esc(c.send_date || "")}</td><td><a href="/admin/preview?id=${encodeURIComponent(c.id)}" data-preview="${esc(c.id)}" data-title="${esc(c.subject)}">${esc(c.subject)}</a>${c.changed ? " (block edited)" : ""}</td><td>${esc(c.status)}</td></tr>`).join("")}</table></div></div>
</main>
<dialog id="confirm"><p id="confirm-text"></p><div class="row"><button type="button" id="confirm-yes">Yes, do it</button><button type="button" class="ghost" data-close>Cancel</button></div></dialog>
<dialog id="preview"><div class="row" style="margin:0 0 10px"><b id="preview-title" style="margin-right:auto"></b><button type="button" class="ghost" id="preview-size">Phone width</button><button type="button" data-close>Close</button></div><iframe title="Email preview" sandbox=""></iframe></dialog>
<script src="/admin-ui.js"></script><script src="/admin.js"></script></html>`;
}

// Runs in the browser. Kept as plain text so the bundler cannot rewrite it.
export const UI = `
const $=(s)=>document.querySelector(s);
if(document.querySelector(".toast")){history.replaceState(null,"","/admin");setTimeout(()=>{const t=$(".toast.ok");t&&t.remove()},8000)}
let pending=null;
document.addEventListener("submit",(e)=>{const f=e.target;if(!f.dataset.confirm||f.dataset.yes)return;e.preventDefault();pending=f;$("#confirm-text").textContent=f.dataset.confirm;$("#confirm").showModal()});
$("#confirm-yes").onclick=()=>{$("#confirm").close();pending.dataset.yes="1";pending.requestSubmit()};
document.addEventListener("click",(e)=>{
const p=e.target.closest("[data-preview]");
if(p){e.preventDefault();$("#preview-title").textContent=p.dataset.title;$("#preview iframe").src="/admin/preview?id="+encodeURIComponent(p.dataset.preview);$("#preview").showModal()}
if(e.target.closest("[data-close]"))e.target.closest("dialog").close();
const c=e.target.closest("[data-cal]");
if(c){const m=[...document.querySelectorAll(".month")],i=m.findIndex((x)=>!x.hidden),n=Math.min(m.length-1,Math.max(0,i+ +c.dataset.cal));m[i].hidden=true;m[n].hidden=false}
});
$("#preview-size").onclick=()=>{const on=$("#preview iframe").classList.toggle("phone");$("#preview-size").textContent=on?"Full width":"Phone width"};
`;

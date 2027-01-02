// davenab-mail: DaveNab's email engine (news.davenab.com). Design, runbook and thresholds: README.md.
// Bindings: DB (D1), ACADEMY (service), ACADEMY_DB (D1, aggregate reads only), SIGNUP_LIMITER.
// Secrets: BREVO_API_KEY, ADMIN_KEY, TOKEN_SECRET, REPORT_TOKEN (optional), TURNSTILE_SECRET and TURNSTILE_SITEKEY
// (sign-ups are refused without them).
// Nothing here logs or returns email addresses, except to the person who owns the address.

const CFG = {
  daveCap: 200, bydaveCap: 100, accountCap: 300,
  ramp: [[3, 25], [7, 50], [14, 100], [21, 150], [Infinity, 200]], // by sending day, not calendar day
  window: 24 * 3600e3,   // every limit counts the last 24 hours, so it holds whenever Brevo's own day starts
  reserve: [5, 30],      // kept back from batches for confirmations and welcomes, only once people are signing up
  doiDailyCap: 30,       // most confirmation emails in 24 hours (bot protection); the rest wait their turn
  queueMax: 200,         // most confirmations allowed to wait
  tz: "Australia/Sydney",
  introWindow: [12, 17], // Sydney hours
  newsWeekday: "Tue", newsHour: 18,
  // Brevo suspends above: hard bounce 2%, unsubscribe 1%, complaint 0.2%. We stop earlier.
  limits: { hard: [0.015, 3], complaint: [0.001, 1], unsub: [0.008, 5], soft: [0.05, 10] }, // [rate, minimum count]
  maxFails: 5,
};
import { dashboard, UI } from "./dashboard.js";
const SENDER = { name: "Dave Nab", email: "info@davenab.com" };
const SITE = "https://davenab.com";
const INTERESTS = ["general-english", "ielts-academic", "ielts-general", "academic-english", "grammar-vocabulary"];
const CONSENT_VERSION = "2027-01";

// ---------- small helpers ----------
const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}$/;
export const normalise = (v) => String(v || "").replace(/[\s\u00a0\u200b\ufeff]+/g, "").replace(/^mailto:/i, "").replace(/^<|>$|[;,]+$/g, "").toLowerCase();
export const validEmail = (e) => e.length <= 254 && EMAIL_RE.test(e) && !e.includes("..") && !/^\.|\.@/.test(e);
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
async function hmac(env, s) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.TOKEN_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(s))).slice(0, 32);
}
export const token = async (env, id, purpose, days = 0) => { const exp = days ? Math.floor(Date.now() / 1000) + days * 86400 : 0; return `${id}.${exp}.${await hmac(env, `${purpose}.${id}.${exp}`)}`; };
async function readToken(env, t, purpose) {
  const [id, exp, sig] = String(t || "").split(".");
  if (!sig || (+exp && +exp * 1000 < Date.now())) return null;
  return sig === await hmac(env, `${purpose}.${id}.${exp}`) ? id : null;
}
const rand = () => hex(crypto.getRandomValues(new Uint8Array(12)));
const q = (env, sql, ...a) => env.DB.prepare(sql).bind(...a);
const one = (env, sql, ...a) => q(env, sql, ...a).first();
const all = async (env, sql, ...a) => (await q(env, sql, ...a).all()).results;
const run = (env, sql, ...a) => q(env, sql, ...a).run();
export const getSet = async (env, k, d = "") => (await one(env, "SELECT value FROM settings WHERE key=?", k))?.value ?? d;
export const setSet = (env, k, v) => run(env, "INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", k, String(v));
const log = (env, level, msg) => run(env, "INSERT INTO log (at,level,msg) VALUES (?,?,?)", new Date().toISOString(), level, String(msg).replace(/[^\s@"']+@[^\s@"']+/g, "[address]").slice(0, 300));
export const utcDay = (d) => d.toISOString().slice(0, 10);
export function local(d, tz = CFG.tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour, weekday: p.weekday };
}

// ---------- Brevo ----------
export class BrevoError extends Error { constructor(status, code) { super(`Brevo ${status} ${code}`); this.status = status; } }
export async function brevo(env, method, path, body) {
  if (!env.BREVO_API_KEY) throw new BrevoError(0, "no API key set");
  const r = await (env.fetch || fetch)("https://api.brevo.com/v3" + path, { method, headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data = {}; try { data = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
  if (!r.ok) throw new BrevoError(r.status, data.code || "error"); // never include the message: it can echo addresses
  return data;
}
async function credits(env) {
  const a = await brevo(env, "GET", "/account");
  const p = (a.plan || []).find((x) => x.creditsType === "sendLimit" && x.type !== "sms");
  if (!p) throw new BrevoError(200, "no send credits in account response");
  return Math.max(0, Math.floor(p.credits));
}

// ---------- quota ----------
// quota is a ledger of every DaveNab send: batches, confirmations, welcomes, tests and alerts.
export const used = async (env, now) => (await one(env, "SELECT COALESCE(SUM(n),0) n FROM quota WHERE at>?", now.getTime() - CFG.window)).n;
// Atomic: the row is only written if the total stays within the cap, so parallel requests cannot oversubscribe.
export async function reserve(env, now, n, cap = CFG.daveCap, kind = "batch") {
  if (n <= 0) return 0;
  const r = await run(env, "INSERT INTO quota (at,n,kind) SELECT ?,?,? WHERE (SELECT COALESCE(SUM(n),0) FROM quota WHERE at>?)+?<=?", now.getTime(), n, kind, now.getTime() - CFG.window, n, Math.min(cap, CFG.daveCap));
  return r.meta.changes === 1 ? r.meta.last_row_id : 0;
}
export const release = (env, id, n) => run(env, "UPDATE quota SET n=MAX(0,n-?) WHERE id=?", n, id);
// What DaveNab may still send: its own cap, and what the account has left after protecting ByDave's share.
// unsent = DaveNab recipients already in the ledger that Brevo has not charged yet.
export function available(accountLeft, daveUsed, unsent = 0) {
  const bydaveUsed = Math.max(0, CFG.accountCap - accountLeft - (daveUsed - unsent));
  const bydaveHeld = Math.max(0, CFG.bydaveCap - bydaveUsed);
  return Math.max(0, Math.min(CFG.daveCap - daveUsed, accountLeft - unsent - bydaveHeld));
}
// Every send goes through this: the live Brevo credit figure first, then the ledger.
async function room(env, now) {
  const left = await credits(env), u = await used(env, now);
  const unsent = (await one(env, "SELECT COALESCE(SUM(size),0) n FROM batches WHERE status!='sent'")).n;
  return { used: u, free: available(left, u, unsent), left };
}
async function claim(env, now, kind) {
  const r = await room(env, now);
  return r.free < 1 ? 0 : reserve(env, now, 1, r.used + r.free, kind);
}
export async function systemReserve(env, now) {
  const n = (await one(env, "SELECT COALESCE(SUM(n),0) n FROM quota WHERE kind IN ('confirm','welcome') AND at>?", now.getTime() - 7 * 86400e3)).n
    + (await one(env, "SELECT COUNT(*) n FROM contacts WHERE confirm_due='due' OR welcome='due'")).n;
  return n ? Math.min(CFG.reserve[1], Math.max(CFG.reserve[0], 2 * Math.ceil(n / 7))) : 0;
}
export const rampSize = (sendingDay) => CFG.ramp.find(([upto]) => sendingDay <= upto)[1];

// ---------- suppression ----------
// 'unsubscribe' = our own DaveNab page: a fresh double opt-in may undo it.
// 'provider' = blocklisted in the Brevo account (shared with ByDave), 'hard_bounce', 'complaint': never undone here.
export async function suppress(env, email, reason) {
  const e = normalise(email), h = await sha(e);
  const c = await one(env, "SELECT id FROM contacts WHERE email=?", e);
  if (!c) return false; // not one of DaveNab's contacts (e.g. a ByDave event on the shared account)
  await run(env, "INSERT INTO suppressions (hash,reason,at) VALUES (?,?,?) ON CONFLICT(hash) DO UPDATE SET reason=CASE WHEN suppressions.reason='unsubscribe' OR (suppressions.reason='provider' AND excluded.reason IN ('hard_bounce','complaint')) THEN excluded.reason ELSE suppressions.reason END", h, reason, new Date().toISOString());
  await run(env, "UPDATE contacts SET news=CASE WHEN news='none' THEN 'none' ELSE 'unsub' END, welcome='' WHERE email=?", e);
  return true;
}
const notSuppressed = "NOT EXISTS (SELECT 1 FROM suppressions s WHERE s.hash=c.hash)";

// ---------- links, course blocks ----------
export function utm(html, campaign) {
  return html.replace(/href="(https:\/\/(?:learn\.)?davenab\.com[^"]*)"/g, (m, url) => {
    const u = new URL(url.replace(/&amp;/g, "&"));
    if (u.pathname.startsWith("/preferences") || u.pathname.startsWith("/unsubscribe")) return m;
    u.searchParams.set("utm_source", "email"); u.searchParams.set("utm_medium", "email"); u.searchParams.set("utm_campaign", campaign);
    return `href="${u.toString().replace(/&/g, "&amp;")}"`;
  });
}
const BLOCK_RE = /<!-- DYNAMIC:COURSE_RECOMMENDATION START -->[\s\S]*?<!-- DYNAMIC:COURSE_RECOMMENDATION END -->/;
export async function feed(env) {
  try {
    const r = await env.ACADEMY.fetch("https://learn.davenab.com/api/public/courses");
    const d = r.ok ? await r.json() : null;
    return d && Array.isArray(d.categories) ? d : null;
  } catch { return null; }
}
// Is the block still true today? Unknown or unreachable means "no", and the block is left out.
export function blockOk(key, html, d) {
  if (key === "none") return true;
  if (!d) return false;
  const open = d.categories.flatMap((c) => c.courses).filter((c) => c.open);
  const has = (s) => open.some((c) => c.slug === s);
  const bundle = (d.bundles || [])[0];
  const truth = {
    grammar: has("grammar-for-ielts"), writing: has("writing-task-1-academic"), vocabulary: has("vocabulary-for-ielts"), bundle: !!bundle,
    "reading-waitlist": !has("reading-for-ielts"), "free-lessons": has("grammar-for-ielts") && has("vocabulary-for-ielts"),
    "academy-overview": has("grammar-for-ielts") && has("vocabulary-for-ielts") && has("writing-task-1-academic") && !has("reading-for-ielts"),
  }[key];
  const inBundle = open.filter((c) => (bundle?.courses || ["grammar-for-ielts", "vocabulary-for-ielts"]).includes(c.slug));
  const prices = new Set([...open.map((c) => c.price), ...(bundle ? [bundle.price, inBundle.reduce((n, c) => n + c.price, 0)] : [])]);
  return !!truth && [...html.matchAll(/A\$(\d+)/g)].every((m) => prices.has(+m[1]));
}
const ADDRESS_SLOT = "[Postal address to be supplied]";
const ADDRESS = "Sydney, NSW, 2000"; // owner, 2 Jan 2027; can be changed on the admin page
const withAddress = async (env, s, isHtml = true) => { const a = await getSet(env, "address") || ADDRESS; return a ? s.split(ADDRESS_SLOT).join(isHtml ? esc(a) : a) : s; };
// The email images are deployed with this Worker (wrangler.toml), so they work before the website changes do.
const images = (env, html) => html.split(`${SITE}/assets/email/`).join(`${env.BASE_URL}/`);
export async function renderCampaign(env, c, d) {
  let html = images(env, await withAddress(env, c.html));
  const m = html.match(BLOCK_RE);
  if (m && c.override !== null && c.override !== undefined) html = html.replace(BLOCK_RE, () => c.override);
  else if (m && !blockOk(c.block, m[0], d)) html = html.replace(BLOCK_RE, "");
  return utm(html, c.id);
}
// The introduction email lists courses in its body, so it is held (not edited) if the catalogue has moved on.
export function introProblems(html, d) {
  if (!d) return ["the Academy course feed can't be reached"];
  const open = d.categories.flatMap((c) => c.courses).filter((c) => c.open).map((c) => c.slug).sort().join(",");
  const out = [];
  if (open !== "grammar-for-ielts,vocabulary-for-ielts,writing-task-1-academic") out.push("the open courses have changed since the email was written");
  const shown = [...html.matchAll(/A\$(\d+)/g)].map((m) => +m[1]);
  const now = d.categories.flatMap((c) => c.courses).filter((c) => c.open).map((c) => c.price).concat((d.bundles || []).map((b) => b.price)).sort((a, b) => a - b).join(",");
  if (shown.length && now !== "39,39,49,59") out.push("the Academy prices have changed since the email was written");
  return out;
}

// ---------- safety ----------
export function breaches(t) {
  const L = CFG.limits, out = [];
  const over = (name, n, base) => { const [rate, min] = L[name]; if (base && n >= min && n / base >= rate) out.push(`${name} ${n} of ${base} (${(100 * n / base).toFixed(2)}%)`); };
  over("hard", t.hardBounces, t.sent); over("complaint", t.complaints, t.delivered || t.sent); over("unsub", t.unsubscriptions, t.delivered || t.sent); over("soft", t.softBounces, t.sent);
  return out;
}
export async function totals(env, since = "") {
  const t = { sent: 0, delivered: 0, hardBounces: 0, softBounces: 0, complaints: 0, unsubscriptions: 0, uniqueClicks: 0 };
  for (const b of await all(env, "SELECT stats FROM batches WHERE status='sent' AND day>=?", since)) { const s = JSON.parse(b.stats); for (const k in t) t[k] += +s[k] || 0; }
  return t;
}
export async function pause(env, reason) {
  await setSet(env, "paused", reason);
  await log(env, "alert", "All campaigns paused: " + reason);
  // Tell the owner once. This uses one transactional send.
  try { if (await claim(env, new Date(), "alert")) await brevo(env, "POST", "/smtp/email", { sender: SENDER, to: [SENDER], subject: "DaveNab email sending is paused", textContent: `Campaigns are paused: ${reason}\nReview: ${env.BASE_URL}/admin` }); } catch { /* the admin page still shows it */ }
}
async function refreshStats(env, now) {
  const since = utcDay(new Date(now - 10 * 86400e3));
  for (const b of await all(env, "SELECT id,brevo_id FROM batches WHERE status='sent' AND day>=? AND brevo_id IS NOT NULL ORDER BY day DESC LIMIT 6", since)) {
    const r = await brevo(env, "GET", `/emailCampaigns/${b.brevo_id}?statistics=globalStats&excludeHtmlContent=true`);
    const s = r.statistics?.globalStats;
    if (s) await run(env, "UPDATE batches SET stats=? WHERE id=?", JSON.stringify(s), b.id);
  }
  const bad = breaches(await totals(env, utcDay(new Date(now - 7 * 86400e3))));
  // A breach the owner already reviewed is not raised again until the figures get worse.
  if (bad.length && bad.join("; ") !== await getSet(env, "reviewed")) await pause(env, bad.join("; "));
}

// ---------- batches ----------
const audience = (kind) => kind === "intro" ? "c.historic=1" : kind === "launch" ? "c.news='active' AND c.course_news=1" : "c.news='active'";
const remaining = async (env, c) => (await one(env, `SELECT COUNT(*) n FROM contacts c WHERE ${audience(c.kind)} AND ${notSuppressed} AND NOT EXISTS (SELECT 1 FROM sends s WHERE s.campaign=? AND s.contact=c.id)`, c.id)).n;

export async function plan(env, camp, size, now, cap = CFG.daveCap) {
  const day = utcDay(now), id = `${camp.id}:${day}`;
  if (size <= 0 || await one(env, "SELECT 1 FROM batches WHERE id=?", id)) return null;
  const quota = await reserve(env, now, size, cap);
  if (!quota) return null;
  const ins = await run(env, "INSERT OR IGNORE INTO batches (id,campaign,day,status,created_at) VALUES (?,?,?,'planned',?)", id, camp.id, day, new Date().toISOString());
  if (ins.meta.changes !== 1) { await release(env, quota, size); return null; }
  await run(env, `INSERT OR IGNORE INTO sends (campaign,contact,batch) SELECT ?,c.id,? FROM contacts c WHERE ${audience(camp.kind)} AND ${notSuppressed} AND NOT EXISTS (SELECT 1 FROM sends s WHERE s.campaign=? AND s.contact=c.id) ORDER BY c.created_at, c.email LIMIT ?`, camp.id, id, camp.id, size);
  const n = (await one(env, "SELECT COUNT(*) n FROM sends WHERE batch=?", id)).n;
  await release(env, quota, size - n);
  if (!n) { await run(env, "DELETE FROM batches WHERE id=?", id); return null; }
  await run(env, "UPDATE batches SET size=?, quota_id=? WHERE id=?", n, quota, id);
  await run(env, "UPDATE campaigns SET status='sending' WHERE id=? AND kind!='intro'", camp.id);
  return id;
}
async function cancel(env, b, why) {
  await run(env, "DELETE FROM sends WHERE batch=?", b.id);
  await run(env, "DELETE FROM batches WHERE id=?", b.id);
  await release(env, b.quota_id, b.size);
  await log(env, "warn", `Batch ${b.id} cancelled: ${why}. Recipients stay eligible.`);
}
// One step per run, so each run stays well inside the Worker limits.
export async function advance(env, b, now) {
  const camp = await one(env, "SELECT * FROM campaigns WHERE id=?", b.campaign);
  if (b.status !== "sending" && b.day !== utcDay(now)) return cancel(env, b, "not sent on its day");
  if (b.status === "planned") {
    const list = await brevo(env, "POST", "/contacts/lists", { name: `DaveNab batch ${b.id}`, folderId: +await getSet(env, "folder", "1") });
    const rows = await all(env, `SELECT c.email,c.id FROM sends s JOIN contacts c ON c.id=s.contact WHERE s.batch=? AND ${notSuppressed}`, b.id);
    if (!rows.length) return cancel(env, b, "nobody left to send to");
    const jsonBody = [];
    for (const r of rows) jsonBody.push({ email: r.email, attributes: { DN_TOKEN: await token(env, r.id, "pref") } });
    await brevo(env, "POST", "/contacts/import", { jsonBody, listIds: [list.id], updateExistingContacts: true, emptyContactsAttributes: false });
    return run(env, "UPDATE batches SET status='imported', list_id=? WHERE id=?", list.id, b.id);
  }
  if (b.status === "imported") {
    const name = `DaveNab ${b.id}`;
    let cid = b.brevo_id;
    if (!cid) { // a crash may have created it already
      const found = (await brevo(env, "GET", "/emailCampaigns?limit=50&sort=desc&excludeHtmlContent=true")).campaigns?.find((x) => x.name === name);
      cid = found?.id || (await brevo(env, "POST", "/emailCampaigns", { name, subject: camp.subject, previewText: camp.preview, sender: SENDER, replyTo: SENDER.email, htmlContent: await renderCampaign(env, camp, await feed(env)), recipients: { listIds: [b.list_id] } })).id;
    }
    await run(env, "UPDATE batches SET status='sending', brevo_id=? WHERE id=?", cid, b.id);
    b = { ...b, status: "sending", brevo_id: cid };
  }
  const st = (await brevo(env, "GET", `/emailCampaigns/${b.brevo_id}?excludeHtmlContent=true`)).status;
  if (st === "draft") {
    // ByDave may have used the account since this batch was planned, so check again; count it from now.
    const mine = (await one(env, "SELECT COALESCE(SUM(n),0) n FROM quota WHERE id=? AND at>?", b.quota_id, now.getTime() - CFG.window)).n;
    const r = await room(env, now), others = r.used - mine;
    const unsent = (await one(env, "SELECT COALESCE(SUM(size),0) n FROM batches WHERE status!='sent' AND id!=?", b.id)).n;
    if (available(r.left, others, unsent) < b.size) return;
    await run(env, "UPDATE quota SET at=?, n=? WHERE id=?", now.getTime(), b.size, b.quota_id);
    await brevo(env, "POST", `/emailCampaigns/${b.brevo_id}/sendNow`);
  }
  else if (st === "suspended" || st === "archive") return pause(env, `Brevo shows campaign ${b.id} as ${st}`);
  await run(env, "UPDATE batches SET status='sent', sent_at=? WHERE id=?", now.toISOString(), b.id);
  await log(env, "info", `Sent ${b.id} to ${b.size}`);
  if (camp.kind !== "intro" && !await remaining(env, camp)) await run(env, "UPDATE campaigns SET status='sent' WHERE id=?", camp.id);
}

// ---------- the scheduled run ----------
export const newsDue = (camp, now) => {
  const t = local(now);
  const late = (Date.parse(t.date) - Date.parse(camp.send_date)) / 86400e3;
  return late >= 0 && late <= 2 && (late > 0 || t.hour >= CFG.newsHour); // an edition more than 2 days late is not sent
};
// Confirmations and welcomes that are waiting for room in the allocation.
async function systemDue(env, now) {
  await run(env, "UPDATE contacts SET confirm_due='' WHERE confirm_due='due' AND doi_sent_at<?", new Date(now - 3 * 86400e3).toISOString());
  for (const c of await all(env, `SELECT c.email,c.id FROM contacts c WHERE c.confirm_due='due' AND c.news='pending' AND ${notSuppressed} ORDER BY doi_sent_at LIMIT 5`)) {
    const recent = (await one(env, "SELECT COALESCE(SUM(n),0) n FROM quota WHERE kind='confirm' AND at>?", now.getTime() - CFG.window)).n;
    if (recent >= CFG.doiDailyCap) break;
    if (!await sendConfirm(env, c, now)) break;
  }
  for (const c of await all(env, `SELECT c.email,c.id FROM contacts c WHERE c.welcome='due' AND ${notSuppressed} LIMIT 5`)) {
    const q1 = await claim(env, now, "welcome");
    if (!q1) return;
    try { await sendSystem(env, "welcome", c); } catch (e) { await release(env, q1, 1); throw e; }
    await run(env, "UPDATE contacts SET welcome='sent' WHERE email=?", c.email);
  }
}
async function sendConfirm(env, c, now) {
  const q1 = await claim(env, now, "confirm");
  if (!q1) return false;
  try { await sendSystem(env, "confirm", c, { confirm: `${env.BASE_URL}/confirm?t=${await token(env, c.id, "confirm", 7)}` }); }
  catch (e) { await release(env, q1, 1); throw e; }
  await run(env, "UPDATE contacts SET confirm_due='', doi_sent_at=?, doi_count=doi_count+1 WHERE id=?", now.toISOString(), c.id);
  return true;
}
// Retention: sign-ups that were never confirmed are removed after 30 days.
export async function purge(env, now) {
  const old = new Date(now - 30 * 86400e3).toISOString();
  await run(env, "DELETE FROM contacts WHERE historic=0 AND news='pending' AND doi_sent_at<?", old);
  await run(env, "UPDATE contacts SET news='none', interests='[]', source='', doi_sent_at=NULL, doi_count=0, confirm_due='' WHERE historic=1 AND news='pending' AND doi_sent_at<?", old);
  await run(env, "DELETE FROM quota WHERE at<?", now.getTime() - 60 * 86400e3);
  await run(env, "DELETE FROM auth_fail WHERE at<?", now.getTime() - 86400e3);
}
export async function tick(env, now = new Date()) {
  await run(env, "INSERT OR IGNORE INTO settings (key,value) VALUES ('lock','0')");
  const got = await run(env, "UPDATE settings SET value=? WHERE key='lock' AND CAST(value AS INTEGER)<?", String(now.getTime() + 5 * 60e3), now.getTime());
  if (got.meta.changes !== 1) return "locked";
  try {
    await setSet(env, "tick_at", now.toISOString());
    if (+await getSet(env, "retry_after", "0") > now.getTime()) return "backing off";
    const out = await work(env, now);
    await setSet(env, "fails", 0);
    return out;
  } catch (e) {
    const n = +await getSet(env, "fails", "0") + 1;
    await setSet(env, "fails", n);
    await setSet(env, "retry_after", now.getTime() + 10 * 60e3 * 2 ** n);
    await log(env, "error", e.message);
    if ([401, 402, 403].includes(e.status) || n >= CFG.maxFails) await pause(env, `provider or job error (${e.message})`);
    return "error";
  } finally { await setSet(env, "lock", 0); }
}
async function work(env, now) {
  if (!env.BREVO_API_KEY) return "not configured";
  const day = utcDay(now), t = local(now);
  await purge(env, now);
  await systemDue(env, now);
  // Unsubscribes and blocks made anywhere in the shared Brevo account are re-read every day before sending.
  if (await getSet(env, "reconciled") < new Date(now - 20 * 3600e3).toISOString() && await getSet(env, "intro", "off") + await getSet(env, "news", "off") !== "offoff") { await reconcile(env, now); if (await getSet(env, "reconcile_at", "0") !== "0") return "reconciling"; }
  if (await getSet(env, "stats_at") < new Date(now - 3600e3).toISOString()) { await refreshStats(env, now); await setSet(env, "stats_at", now.toISOString()); }
  await watchLaunches(env, now);
  if (await getSet(env, "paused")) return "paused";

  const open = await one(env, "SELECT * FROM batches WHERE status!='sent' ORDER BY created_at LIMIT 1");
  if (open) {
    const kind = (await one(env, "SELECT kind FROM campaigns WHERE id=?", open.campaign)).kind;
    if (await getSet(env, kind === "intro" ? "intro" : "news", "off") !== "on" && open.status !== "sending") { await cancel(env, open, "that stream is paused"); return "cancelled"; }
    await advance(env, open, now); return `advanced ${open.id}`;
  }
  // An address blocked anywhere in the account is never imported: re-read the blocks within the hour before a batch.
  if (await sendingDue(env, now) && await getSet(env, "reconciled") < new Date(now - 3600e3).toISOString()) { await reconcile(env, now); if (await getSet(env, "reconcile_at", "0") !== "0") return "reconciling"; }
  const r = await room(env, now), cap = r.used + r.free;
  const free = r.free - await systemReserve(env, now);
  const newsOn = await getSet(env, "news", "off") === "on";
  const camps = await all(env, "SELECT * FROM campaigns WHERE kind!='intro' AND status IN ('scheduled','sending') ORDER BY kind='launch', send_date");
  let holdForNews = 0;
  for (const c of camps) {
    const started = c.status === "sending";
    if (c.kind === "news" && !newsOn) continue;
    if (!started && c.send_date === t.date && t.hour < CFG.newsHour) { holdForNews += await remaining(env, c); continue; } // keep room for tonight's edition
    if (!started && !newsDue(c, now)) continue;
    if (!await remaining(env, c)) { if (started || c.kind === "news") await run(env, "UPDATE campaigns SET status=? WHERE id=?", started ? "sent" : "skipped", c.id); continue; }
    const id = await plan(env, c, Math.min(free, await remaining(env, c)), now, cap);
    if (id) return `planned ${id}`;
    holdForNews += await remaining(env, c);
  }
  if (await getSet(env, "intro", "off") !== "on") return "idle";
  if (t.hour < CFG.introWindow[0] || t.hour >= CFG.introWindow[1]) return "outside the introduction window";
  const intro = await one(env, "SELECT * FROM campaigns WHERE kind='intro'");
  if (!intro) return "no introduction email imported";
  const problems = introProblems(intro.html, await feed(env));
  if (problems.length) { await pause(env, "introduction held: " + problems.join("; ")); return "held"; }
  const days = (await one(env, "SELECT COUNT(*) n FROM batches WHERE campaign=? AND status='sent'", intro.id)).n;
  const id = await plan(env, intro, Math.min(rampSize(days + 1), free - holdForNews), now, cap);
  return id ? `planned ${id}` : "idle";
}

// Is any batch about to be planned?
async function sendingDue(env, now) {
  const t = local(now), today = utcDay(now);
  const planned = async (id) => !!await one(env, "SELECT 1 FROM batches WHERE id=?", `${id}:${today}`);
  if (await getSet(env, "news", "off") === "on")
    for (const c of await all(env, "SELECT * FROM campaigns WHERE kind!='intro' AND status IN ('scheduled','sending') ORDER BY send_date"))
      if ((c.status === "sending" || newsDue(c, now)) && !await planned(c.id) && await remaining(env, c)) return true;
  if (await getSet(env, "intro", "off") !== "on" || t.hour < CFG.introWindow[0] || t.hour >= CFG.introWindow[1]) return false;
  const intro = await one(env, "SELECT * FROM campaigns WHERE kind='intro'");
  return !!intro && !await planned(intro.id) && !!await remaining(env, intro);
}

// A course that newly opens gets a DRAFT announcement. Nothing is sent until the owner writes and approves it.
async function watchLaunches(env, now) {
  if (await getSet(env, "feed_at") >= new Date(now - 6 * 3600e3).toISOString()) return;
  const d = await feed(env);
  if (!d) return;
  const open = d.categories.flatMap((c) => c.courses).filter((c) => c.open);
  const known = JSON.parse(await getSet(env, "known_courses", "null"));
  if (known) for (const c of open.filter((x) => !known.includes(x.slug))) {
    await run(env, "INSERT OR IGNORE INTO campaigns (id,kind,subject,html,status,version,updated_at,topic) VALUES (?,'launch',?,'','draft','0',?,?)", `launch-${c.slug}`, `Now open: ${c.title}`, now.toISOString(), c.title);
    await log(env, "info", `Draft announcement prepared for ${c.slug}`);
  }
  await setSet(env, "known_courses", JSON.stringify([...new Set([...(known || []), ...open.map((c) => c.slug)])]));
  await setSet(env, "feed_at", now.toISOString());
}

// ---------- system emails ----------
async function sendSystem(env, key, contact, extra = {}) {
  const t = JSON.parse(await getSet(env, "tpl_" + key, "null"));
  if (!t) throw new Error(`template ${key} not imported`);
  const pref = await token(env, contact.id, "pref");
  const vars = { "{{ doubleoptin }}": extra.confirm, "{{ unsubscribe }}": `${env.BASE_URL}/unsubscribe?t=${pref}`, "{{ update_profile }}": `${env.BASE_URL}/preferences?t=${pref}`, "{{ mirror }}": SITE };
  let html = images(env, await withAddress(env, key === "welcome" ? utm(t.html, "welcome") : t.html)), text = await withAddress(env, t.text || "", false);
  for (const [k, v] of Object.entries(vars)) if (v) { html = html.split(k).join(v); text = text.split(k).join(v); }
  await brevo(env, "POST", "/smtp/email", {
    sender: SENDER, replyTo: SENDER, to: [{ email: contact.email }], subject: t.subject, htmlContent: html, ...(text && { textContent: text }), tags: ["davenab-" + key],
    ...(key === "welcome" && { headers: { "List-Unsubscribe": `<${env.BASE_URL}/unsubscribe?t=${pref}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }),
  });
}

// ---------- public pages ----------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const page = (title, body, status = 200) => new Response(`<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>
body{font:17px/1.55 system-ui,sans-serif;max-width:640px;margin:0 auto;padding:32px 18px;color:#14213d;background:#fbfaf6}h1{font-size:1.6rem}button,.b{font:inherit;font-weight:600;background:#14213d;color:#fff;border:0;border-radius:8px;padding:11px 18px;cursor:pointer;text-decoration:none;display:inline-block;margin:4px 0}.q{background:none;color:#14213d;text-decoration:underline;padding:4px 0}label{display:block;margin:6px 0}a{color:#14213d}table{border-collapse:collapse;width:100%;font-size:15px}td,th{border-bottom:1px solid #ddd;padding:5px;text-align:left;vertical-align:top}
@media(prefers-color-scheme:dark){body{background:#0f1729;color:#e8ecf4}a,.q{color:#e8ecf4}button,.b{background:#f5a524;color:#14213d}td,th{border-color:#334}}</style><h1>${esc(title)}</h1>${body}`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-frame-options": "DENY" } });
const json = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const OK_ORIGINS = [SITE, "https://www.davenab.com"];

async function subscribe(req, env) {
  const origin = req.headers.get("origin") || "";
  const cors = { "access-control-allow-origin": OK_ORIGINS.includes(origin) ? origin : SITE, "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST", vary: "origin" };
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST" || (!OK_ORIGINS.includes(origin) && origin !== env.BASE_URL)) return json({ ok: false }, 403, cors);
  if (env.SIGNUP_LIMITER && !(await env.SIGNUP_LIMITER.limit({ key: req.headers.get("cf-connecting-ip") || "?" })).success) return json({ ok: false, error: "slow" }, 429, cors);
  let b; try { b = JSON.parse((await req.text()).slice(0, 4000)); } catch { return json({ ok: false }, 400, cors); }
  if (b.website) return json({ ok: true }, 200, cors); // honeypot
  const email = normalise(b.email);
  if (!validEmail(email)) return json({ ok: false, error: "invalid" }, 400, cors);
  // Fails closed: without the bot check, strangers could use up the day's allocation.
  if (!env.TURNSTILE_SECRET) return json({ ok: false, error: "server" }, 503, cors);
  let v = null;
  try { v = await (env.fetch || fetch)("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(b.turnstile || ""), remoteip: req.headers.get("cf-connecting-ip") || "" }) }).then((r) => r.json()); } catch { return json({ ok: false, error: "server" }, 503, cors); }
  if (!v.success || (v.action && v.action !== "newsletter") || (v.hostname && ![...OK_ORIGINS, env.BASE_URL].some((o) => new URL(o).hostname === v.hostname))) return json({ ok: false, error: "check" }, 400, cors);
  // The reply is the same for every address, so nobody can use the form to find out who is on the list.
  const interests = JSON.stringify((Array.isArray(b.interests) ? b.interests : []).filter((i) => INTERESTS.includes(i)));
  const source = String(b.source || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 30);
  const now = new Date(), h = await sha(email);
  const sup = await one(env, "SELECT reason FROM suppressions WHERE hash=?", h);
  if (sup && sup.reason !== "unsubscribe") return json({ ok: true }, 200, cors);
  await run(env, "INSERT OR IGNORE INTO contacts (email,hash,id,created_at) VALUES (?,?,?,?)", email, h, rand(), now.toISOString());
  const c = await one(env, "SELECT * FROM contacts WHERE email=?", email);
  if (c.news === "active" || (c.doi_sent_at && c.doi_sent_at > new Date(now - 86400e3).toISOString())) return json({ ok: true }, 200, cors);
  if (c.doi_count >= 3) return json({ ok: true }, 200, cors); // three unanswered confirmations is enough
  if ((await one(env, "SELECT COUNT(*) n FROM contacts WHERE confirm_due='due'")).n >= CFG.queueMax) return json({ ok: false, error: "server" }, 503, cors);
  await run(env, "UPDATE contacts SET news='pending', interests=?, source=?, doi_sent_at=?, confirm_due='due' WHERE email=?", interests, source, now.toISOString(), email);
  const recent = (await one(env, "SELECT COALESCE(SUM(n),0) n FROM quota WHERE kind='confirm' AND at>?", now.getTime() - CFG.window)).n;
  // If it cannot go now it waits in the queue and the scheduled run sends it when there is room.
  try { if (recent >= CFG.doiDailyCap || !await sendConfirm(env, c, now)) await log(env, "warn", "A confirmation email is waiting for room in the allocation"); }
  catch (e) { await log(env, "error", "Confirmation delayed: " + e.message); }
  return json({ ok: true }, 200, cors);
}

async function publicPage(req, env, url) {
  const path = url.pathname, t = url.searchParams.get("t");
  const id = await readToken(env, t, path === "/confirm" ? "confirm" : "pref");
  const c = id && await one(env, "SELECT * FROM contacts WHERE id=?", id);
  if (!c) return page("This link has expired", `<p>Please <a href="${SITE}/newsletter/">subscribe again</a>, or write to <a href="mailto:info@davenab.com">info@davenab.com</a>.</p>`, 400);
  const form = req.method === "POST" ? await req.formData().catch(() => new FormData()) : null;
  if (path === "/confirm") {
    // A button, not an automatic confirm: mail scanners open links.
    if (!form) return page("Confirm your subscription", `<p>One click and you're in.</p><form method="post"><button>Yes, send me English with Dave</button></form>`);
    const sup = await one(env, "SELECT reason FROM suppressions WHERE hash=?", c.hash);
    const blocked = () => page("We can't restart emails automatically", `<p>This address is on the do-not-email list of our email provider, so we have not added it. To receive English with Dave, please write to <a href="mailto:info@davenab.com">info@davenab.com</a> from this address.</p>`, 400);
    if (sup && sup.reason !== "unsubscribe") return blocked();
    if (c.news === "pending") {
      // Never reverse a block in the shared account (it may be a ByDave unsubscribe, a bounce or a complaint).
      if (env.BREVO_API_KEY) {
        const held = await brevo(env, "GET", `/contacts/${encodeURIComponent(c.email)}`).catch((e) => { if (e.status === 404) return {}; throw e; });
        if (held.emailBlacklisted) { await suppress(env, c.email, "provider"); return blocked(); }
      }
      await run(env, "DELETE FROM suppressions WHERE hash=? AND reason='unsubscribe'", c.hash);
      await run(env, "UPDATE contacts SET news='active', confirmed_at=?, consent_version=?, welcome='due', confirm_due='', doi_count=0 WHERE id=?", new Date().toISOString(), CONSENT_VERSION, c.id);
      if (env.BREVO_API_KEY) {
        try {
          await brevo(env, "POST", "/contacts", { email: c.email, updateEnabled: true, listIds: [+await getSet(env, "list_weekly")].filter(Boolean) });
          await systemDue(env, new Date());
        } catch (e) { await log(env, "error", "After confirmation: " + e.message); }
      }
    }
    return page("You're in. Welcome to English with Dave!", `<p>Thank you for confirming. Your welcome email is on its way.</p><ul><li><a href="${SITE}/level-check/">Check your level</a></li><li><a href="${SITE}/apps/">Try a free app</a></li><li><a href="${SITE}/resources/students/">Browse free resources</a></li></ul><p>You can change your interests or unsubscribe from any email.</p>`);
  }
  const leave = async () => {
    await suppress(env, c.email, "unsubscribe");
    for (const b of await all(env, "SELECT b.list_id FROM sends s JOIN batches b ON b.id=s.batch WHERE s.contact=? AND b.status IN ('imported','sending') AND b.list_id IS NOT NULL", c.id))
      await brevo(env, "POST", `/contacts/lists/${b.list_id}/contacts/remove`, { emails: [c.email] }).catch(() => {});
    const weekly = +await getSet(env, "list_weekly");
    if (weekly) await brevo(env, "POST", `/contacts/lists/${weekly}/contacts/remove`, { emails: [c.email] }).catch(() => {});
    return page("You've been unsubscribed", `<p>You won't receive English with Dave any more. Thank you for reading.</p><p>Changed your mind? <a href="${SITE}/newsletter/">Subscribe again</a>.</p>`);
  };
  if (path === "/unsubscribe") return form ? leave() : page("Unsubscribe", `<p>Stop all DaveNab emails to <b>${esc(c.email)}</b>?</p><form method="post"><button>Unsubscribe</button></form>`);
  if (form?.get("leave")) return leave();
  let saved = "";
  if (form) {
    await run(env, "UPDATE contacts SET interests=?, course_news=? WHERE id=?", JSON.stringify(form.getAll("i").filter((i) => INTERESTS.includes(i))), form.get("course_news") ? 1 : 0, c.id);
    saved = "<p><b>Your preferences have been saved.</b></p>";
  }
  const now = await one(env, "SELECT * FROM contacts WHERE id=?", c.id), mine = JSON.parse(now.interests);
  const names = ["General English", "IELTS Academic", "IELTS General Training", "Academic English", "Grammar and Vocabulary"];
  return page("Your English with Dave preferences", `${saved}<p>${esc(c.email)}</p><form method="post">${INTERESTS.map((v, i) => `<label><input type="checkbox" name="i" value="${v}"${mine.includes(v) ? " checked" : ""}> ${names[i]}</label>`).join("")}<label><input type="checkbox" name="course_news"${now.course_news ? " checked" : ""}> Tell me when a new Dave Academy course opens</label><button>Save my preferences</button></form><form method="post"><input type="hidden" name="leave" value="1"><button class="q">Unsubscribe from all emails</button></form>`);
}

// ---------- webhooks ----------
const BAD = { unsubscribed: "provider", unsubscribe: "provider", hardbounce: "hard_bounce", invalid: "hard_bounce", invalidemail: "hard_bounce", spam: "complaint", complaint: "complaint" };
async function webhook(req, env, url) {
  if (url.pathname !== `/webhook/${await hmac(env, "webhook")}` || req.method !== "POST") return new Response("Not found", { status: 404 });
  const body = await req.json().catch(() => null);
  for (const e of [].concat(body || []).slice(0, 50)) {
    const reason = BAD[String(e.event || "").toLowerCase().replace(/_/g, "")];
    if (!reason || !e.email) continue;
    if (await suppress(env, e.email, reason) && reason === "complaint") await pause(env, "a spam complaint was received; review before resuming");
  }
  return new Response("ok");
}

// ---------- report (aggregates only) ----------
async function measured(env, since = "") {
  const r = await one(env, "SELECT COUNT(*) n FROM batches WHERE status='sent' AND day>=? AND stats!='{}'", since);
  return r.n ? totals(env, since) : null;
}
export async function report(env, now = new Date()) {
  const day = utcDay(now), week = utcDay(new Date(now - 7 * 86400e3));
  const n = async (sql, ...a) => (await one(env, sql, ...a)).n;
  const intro = await one(env, "SELECT id FROM campaigns WHERE kind='intro'");
  const sup = Object.fromEntries((await all(env, "SELECT reason, COUNT(*) n FROM suppressions GROUP BY reason")).map((r) => [r.reason, r.n]));
  const next = await one(env, "SELECT id, send_date, subject FROM campaigns WHERE kind='news' AND status='scheduled' AND send_date>=? ORDER BY send_date LIMIT 1", local(now).date);
  const errors = await all(env, "SELECT at, level, msg FROM log WHERE level!='info' ORDER BY id DESC LIMIT 8");
  let academy = null;
  if (env.ACADEMY_DB) {
    try {
      const a = async (sql) => (await env.ACADEMY_DB.prepare(sql).all()).results;
      academy = {
        basis: "observed: the account or payment carried an email campaign label. Not counted if the visitor used another device or declined analytics.",
        registrations: await a("SELECT source AS campaign, COUNT(*) AS n FROM users WHERE source LIKE 'email/%' AND is_demo=0 GROUP BY source"),
        purchases: await a("SELECT source AS campaign, currency, COUNT(*) AS n, SUM(amount)/100.0 AS gross FROM payments WHERE source LIKE 'email/%' AND status='paid' GROUP BY source, currency"),
      };
    } catch { academy = { error: "Academy figures unavailable" }; }
  }
  return {
    at: now.toISOString(),
    paused: await getSet(env, "paused") || null,
    intro: { state: await getSet(env, "intro", "off"), eligible: await n(`SELECT COUNT(*) n FROM contacts c WHERE c.historic=1 AND ${notSuppressed}`), sent: intro ? await n("SELECT COALESCE(SUM(size),0) n FROM batches WHERE campaign=? AND status='sent'", intro.id) : 0 },
    newsletter: { state: await getSet(env, "news", "off"), subscribers: await n("SELECT COUNT(*) n FROM contacts WHERE news='active'"), new7d: await n("SELECT COUNT(*) n FROM contacts WHERE news='active' AND confirmed_at>=?", week), pending: await n("SELECT COUNT(*) n FROM contacts WHERE news='pending'"), next, editions: Object.fromEntries((await all(env, "SELECT status, COUNT(*) n FROM campaigns WHERE kind='news' GROUP BY status")).map((r) => [r.status, r.n])) },
    quota: { day, davenabUsed: await used(env, now), davenabLeft: Math.max(0, CFG.daveCap - await used(env, now)), confirmationsWaiting: await n("SELECT COUNT(*) n FROM contacts WHERE confirm_due='due'") },
    // null means "not measured": nothing has been sent, or Brevo's figures have not been read yet.
    last7days: await measured(env, week), allTime: await measured(env), suppressed: sup,
    errors, academy,
  };
}

// ---------- admin ----------
// Five wrong passwords from one address locks it out for 15 minutes, even if the next guess is right.
async function authed(req, env) {
  const [, b64] = (req.headers.get("authorization") || "").match(/^Basic (.+)$/) || [];
  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 12 || !b64) return 401;
  const ip = await hmac(env, "ip." + (req.headers.get("cf-connecting-ip") || "?")), now = Date.now();
  if ((await one(env, "SELECT COUNT(*) n FROM auth_fail WHERE ip=? AND at>?", ip, now - 15 * 60e3)).n >= 5) return 429;
  let pass = ""; try { pass = atob(b64).split(":").slice(1).join(":"); } catch { /* counts as wrong */ }
  if (await sha(pass) === await sha(env.ADMIN_KEY)) return 200;
  await run(env, "INSERT INTO auth_fail (ip,at) VALUES (?,?)", ip, now);
  return 401;
}

// A deletion request: remove what we can, and keep only a hash so the address is never emailed again.
export async function forget(env, raw) {
  const email = normalise(raw);
  if (!validEmail(email)) return "Enter the address to delete";
  const hash = await sha(email), c = await one(env, "SELECT * FROM contacts WHERE email=?", email);
  await run(env, "INSERT OR IGNORE INTO suppressions (hash,reason,at) VALUES (?,'unsubscribe',?)", hash, new Date().toISOString());
  let brevoNote = "Brevo was not checked (no API key)";
  if (env.BREVO_API_KEY) {
    const held = await brevo(env, "GET", `/contacts/${encodeURIComponent(email)}`).catch((e) => { if (e.status === 404) return null; throw e; });
    const ours = new Set((await all(env, "SELECT list_id id FROM batches WHERE list_id IS NOT NULL")).map((r) => r.id));
    for (const k of ["list_existing", "list_weekly", "list_customers"]) ours.add(+await getSet(env, k));
    if (!held) brevoNote = "not held in Brevo";
    else if (!held.emailBlacklisted && (held.listIds || []).every((id) => ours.has(id))) { await brevo(env, "DELETE", `/contacts/${encodeURIComponent(email)}`); brevoNote = "deleted from Brevo"; }
    else brevoNote = "KEPT in Brevo, because it is blocklisted or on a list DaveNab does not own (ByDave). Handle that record in Brevo by hand";
  }
  if (c) { await run(env, "DELETE FROM sends WHERE contact=?", c.id); await run(env, "DELETE FROM contacts WHERE email=?", email); }
  return `${c ? "Deleted from the DaveNab database" : "Not in the DaveNab database"}; ${brevoNote}. A hash is kept so it is never emailed again.`;
}

export async function importContacts(env, emails, label) {
  const list = [...new Set(emails.map(normalise).filter(validEmail))].slice(0, 1000);
  const rows = [];
  for (const e of list) rows.push([e, await sha(e), rand()]);
  const before = (await one(env, "SELECT COUNT(*) n FROM contacts WHERE historic=1")).n;
  await run(env, `INSERT INTO contacts (email,hash,id,historic,source,created_at)
    SELECT json_extract(value,'$[0]'), json_extract(value,'$[1]'), json_extract(value,'$[2]'), 1, ?, ? FROM json_each(?) WHERE true
    ON CONFLICT(email) DO UPDATE SET historic=1`, String(label).slice(0, 60), new Date().toISOString(), JSON.stringify(rows));
  return { received: emails.length, accepted: list.length, added: (await one(env, "SELECT COUNT(*) n FROM contacts WHERE historic=1")).n - before };
}
export async function audit(env) {
  return {
    unique: (await one(env, "SELECT COUNT(*) n FROM contacts WHERE historic=1")).n,
    suppressed: (await one(env, `SELECT COUNT(*) n FROM contacts c WHERE historic=1 AND NOT (${notSuppressed})`)).n,
    eligible: (await one(env, `SELECT COUNT(*) n FROM contacts c WHERE historic=1 AND ${notSuppressed}`)).n,
    // Only common providers are named, so a private domain can never identify a person.
    providers: await all(env, `SELECT CASE WHEN n>=20 THEN d ELSE 'other' END AS provider, SUM(n) AS n FROM (SELECT substr(email, instr(email,'@')+1) AS d, COUNT(*) AS n FROM contacts WHERE historic=1 GROUP BY d) GROUP BY provider ORDER BY n DESC`),
  };
}

// Creates the Brevo folder, lists, attribute and webhook. Safe to run again.
async function setup(env) {
  const find = async (path, key, name) => (await brevo(env, "GET", path))[key]?.find((x) => x.name === name)?.id;
  const folder = await find("/contacts/folders?limit=50&offset=0", "folders", "DaveNab") || (await brevo(env, "POST", "/contacts/folders", { name: "DaveNab" })).id;
  await setSet(env, "folder", folder);
  for (const [key, name] of [["list_existing", "DaveNab — Eligible Existing Contacts"], ["list_weekly", "DaveNab — Weekly English Subscribers"], ["list_customers", "DaveNab — Academy Customers"]]) {
    const id = await find("/contacts/lists?limit=50&offset=0", "lists", name) || (await brevo(env, "POST", "/contacts/lists", { name, folderId: folder })).id;
    await setSet(env, key, id);
  }
  await brevo(env, "POST", "/contacts/attributes/normal/DN_TOKEN", { type: "text" }).catch((e) => { if (e.status !== 400) throw e; });
  const hook = `${env.BASE_URL}/webhook/${await hmac(env, "webhook")}`;
  for (const [type, events] of [["marketing", ["unsubscribed", "hardBounce", "spam"]], ["transactional", ["unsubscribed", "hardBounce", "spam", "invalid"]]]) {
    const have = (await brevo(env, "GET", `/webhooks?type=${type}`).catch(() => ({}))).webhooks?.some((w) => w.url === hook);
    if (!have) await brevo(env, "POST", "/webhooks", { url: hook, type, events, description: "davenab-mail" });
  }
  return "Brevo folder, lists, attribute and webhooks are ready";
}
// Previous unsubscribes and bounces already in the Brevo account are honoured before any introduction email.
async function reconcile(env, at) {
  const now = at instanceof Date ? at : new Date();
  let offset = +await getSet(env, "reconcile_at", "0"), found = 0;
  for (let i = 0; i < 10; i++) {
    const r = await brevo(env, "GET", `/contacts?limit=1000&offset=${offset}`);
    const bad = (r.contacts || []).filter((c) => c.emailBlacklisted && c.email).map((c) => normalise(c.email));
    if (bad.length) {
      const j = JSON.stringify(bad);
      found += (await run(env, "INSERT INTO suppressions (hash,reason,at) SELECT hash,'provider',? FROM contacts WHERE email IN (SELECT value FROM json_each(?)) ON CONFLICT(hash) DO UPDATE SET reason='provider' WHERE suppressions.reason='unsubscribe'", new Date().toISOString(), j)).meta.changes;
      await run(env, "UPDATE contacts SET news='unsub', welcome='' WHERE news!='none' AND email IN (SELECT value FROM json_each(?))", j);
    }
    offset += 1000;
    if ((r.contacts || []).length < 1000) { await setSet(env, "reconcile_at", 0); await setSet(env, "reconciled", now.toISOString()); return `Reconciled with Brevo: ${found} newly suppressed`; }
  }
  await setSet(env, "reconcile_at", offset);
  return `${found} suppressed so far: press Reconcile again`;
}
// Everything that must be true before the introduction email can be switched on.
export async function readiness(env) {
  const out = [];
  const need = (ok, what) => { if (!ok) out.push(what); };
  need(env.BREVO_API_KEY, "Brevo API key is not set");
  const intro = await one(env, "SELECT html FROM campaigns WHERE kind='intro'");
  need(intro, "the introduction email is not imported");
  need(!intro || !/\{\{ *[A-Z_]+ *\}\}|example\.invalid/.test(intro.html), "the introduction email still has a placeholder");
  need(env.TURNSTILE_SECRET && env.TURNSTILE_SITEKEY, "the bot check (Turnstile) keys are not set");
  need(await getSet(env, "reconciled"), "contacts not yet reconciled with Brevo");
  need(await getSet(env, "test_sent"), "no test email has been sent");
  need((await audit(env)).eligible > 0, "no eligible contacts imported");
  need(await getSet(env, "block_check"), "the blocklist protection check has not been run (Tools)");
  if (env.BREVO_API_KEY) {
    try { const d = await brevo(env, "GET", "/senders/domains/davenab.com"); need(d.authenticated && d.verified, "davenab.com is not authenticated in Brevo"); }
    catch (e) { out.push("davenab.com authentication can't be checked (" + e.message + ")"); }
  }
  return out;
}

const ACTIONS = {
  "intro-on": async (env) => { const p = await readiness(env); if (p.length) return "Not started: " + p.join("; "); await setSet(env, "intro", "on"); return "Introduction campaign is on"; },
  "intro-off": async (env) => { await setSet(env, "intro", "off"); return "Introduction campaign paused"; },
  "news-on": async (env) => { await setSet(env, "news", "on"); return "Newsletter sending is on"; },
  "news-off": async (env) => { await setSet(env, "news", "off"); return "Newsletter sending paused"; },
  stop: async (env) => { await setSet(env, "paused", "stopped by the owner"); return "EMERGENCY STOP: no campaigns will be sent"; },
  resume: async (env) => {
    await setSet(env, "reviewed", breaches(await totals(env, utcDay(new Date(Date.now() - 7 * 86400e3)))).join("; "));
    await setSet(env, "paused", ""); await setSet(env, "fails", 0); await setSet(env, "retry_after", 0); return "Resumed";
  },
  setup, reconcile,
  "block-check": async (env, f) => blockCheck(env, f.get("email")),
  address: async (env, f) => { await setSet(env, "address", String(f.get("address") || "").replace(/\s+/g, " ").trim().slice(0, 200)); return "Postal address saved"; },
  test: async (env, f) => {
    const to = normalise(f.get("to")), camp = await one(env, "SELECT * FROM campaigns WHERE id=?", f.get("id"));
    if (!validEmail(to) || !camp) return "Enter your address and choose an email";
    const q1 = await claim(env, new Date(), "test");
    if (!q1) return "No room in the allocation right now";
    const html = (await renderCampaign(env, camp, await feed(env))).replace(/\{\{ *(unsubscribe|update_profile|mirror|contact\.DN_TOKEN) *\}\}/g, SITE);
    try { await brevo(env, "POST", "/smtp/email", { sender: SENDER, replyTo: SENDER, to: [{ email: to }], subject: "[TEST] " + camp.subject, htmlContent: html }); }
    catch (e) { await release(env, q1, 1); throw e; }
    await setSet(env, "test_sent", new Date().toISOString());
    return "Test sent";
  },
  forget: async (env, f) => forget(env, f.get("email")),
  block: async (env, f) => { const mode = f.get("mode"); await run(env, "UPDATE campaigns SET override=? WHERE id=?", mode === "auto" ? null : mode === "remove" ? "" : String(f.get("html")), f.get("id")); return "Promotional block updated"; },
  "launch-approve": async (env, f) => {
    const html = String(f.get("html") || ""), d = f.get("date");
    if (!html.includes("{{ unsubscribe }}") || /\{\{[A-Z_0-9]+\}\}/.test(html) || !/^\d{4}-\d\d-\d\d$/.test(d || "")) return "The announcement needs a date, no unfilled fields and the {{ unsubscribe }} link";
    await run(env, "UPDATE campaigns SET html=?, subject=?, send_date=?, status='scheduled', version=? WHERE id=? AND kind='launch' AND status IN ('draft','scheduled')", html, String(f.get("subject")), d, (await sha(html)).slice(0, 12), f.get("id"));
    return "Announcement scheduled";
  },
};

// Public pages send no referrer (their addresses hold private tokens). Admin pages must use "same-origin":
// with "no-referrer" browsers send "Origin: null" on their own forms, which the origin check refuses.
async function admin(req, env, url) {
  const res = await adminRoute(req, env, url);
  res.headers.set("referrer-policy", "same-origin");
  return res;
}
async function adminRoute(req, env, url) {
  const auth = await authed(req, env);
  if (auth === 429) return new Response("Too many attempts. Try again in 15 minutes.", { status: 429 });
  if (auth !== 200) return new Response("Sign in", { status: 401, headers: { "www-authenticate": 'Basic realm="DaveNab email"' } });
  const api = url.pathname.startsWith("/admin/api/");
  // Every admin change must come from this site. Browsers name the origin on every POST ("null" when hidden).
  if (req.method === "POST" && req.headers.get("origin") !== env.BASE_URL) return new Response("Wrong origin", { status: 403 });
  if (url.pathname === "/admin/api/contacts" && req.method === "POST") { const b = await req.json(); return json(await importContacts(env, b.emails || [], b.label)); }
  if (url.pathname === "/admin/api/audit") return json(await audit(env));
  if (url.pathname === "/admin/api/content" && req.method === "POST") return json(await importContent(env, await req.json()));
  if (api) return json({ error: "not found" }, 404);
  // The owner's own sign-up form, to test the whole flow before any form goes on the website.
  if (url.pathname === "/admin/signup-test") return page("Test sign-up", `<p>Use an address you own. This sends a real confirmation email.</p><form id="t"><label>Email <input name="email" type="email" required></label><div class="cf-turnstile" data-sitekey="${esc(env.TURNSTILE_SITEKEY)}" data-action="newsletter"></div><button>Subscribe</button></form><p id="m"></p><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script><script src="/admin/signup-test.js"></script>`);
  if (url.pathname === "/admin/signup-test.js") return new Response(`const f=document.getElementById("t"),m=document.getElementById("m");f.onsubmit=async(e)=>{e.preventDefault();m.textContent="Sending...";const r=await fetch("/subscribe",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:f.email.value,source:"admin-test",turnstile:f.elements["cf-turnstile-response"]?.value||""})});m.textContent=r.ok?"Accepted. Check your inbox.":"Refused ("+r.status+")";window.turnstile?.reset()}`, { headers: { "content-type": "text/javascript", "cache-control": "no-store" } });
  if (url.pathname === "/admin/preview") {
    const c = await one(env, "SELECT * FROM campaigns WHERE id=?", url.searchParams.get("id"));
    if (!c) return page("Not found", "", 404);
    return new Response(await renderCampaign(env, c, await feed(env)), { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": "script-src 'none'", "cache-control": "no-store" } });
  }
  let message = "";
  if (req.method === "POST") {
    const f = await req.formData(), action = ACTIONS[f.get("action")];
    try { message = action ? await action(env, f) : "Unknown action"; } catch (e) { message = "Failed: " + e.message; }
    await log(env, "info", `Owner action ${f.get("action")}`);
  }
  return adminPage(env, message);
}

async function adminPage(env, message) {
  const now = new Date(), r = await report(env, now), today = local(now).date;
  const camps = await all(env, "SELECT id,kind,send_date,subject,status,block,override IS NOT NULL AS changed FROM campaigns ORDER BY kind!='intro', send_date, id");
  const sendingDays = (await one(env, "SELECT COUNT(*) n FROM batches WHERE campaign='intro-2027' AND status='sent'")).n;
  let daysLeft = 0;
  for (let left = r.intro.eligible - r.intro.sent; left > 0 && daysLeft < 999; daysLeft++) left -= rampSize(sendingDays + daysLeft + 1);
  const data = {
    r, camps, today, now: now.toISOString(), cap: CFG.daveCap, sendingDays, daysLeft, ramp: rampSize(sendingDays + 1),
    problems: await readiness(env),
    credits: env.BREVO_API_KEY ? await credits(env).catch(() => null) : null,
    usage: await all(env, "SELECT kind, SUM(n) AS n FROM quota WHERE at>? GROUP BY kind HAVING SUM(n)>0", now.getTime() - CFG.window),
    growth: await all(env, "SELECT substr(confirmed_at,1,10) AS d, COUNT(*) AS n FROM contacts WHERE news='active' AND confirmed_at IS NOT NULL GROUP BY d"),
    batches: await all(env, "SELECT campaign,day,size,status,stats FROM batches ORDER BY created_at DESC LIMIT 12"),
    activity: await all(env, "SELECT at,level,msg FROM log ORDER BY id DESC LIMIT 20"),
    tick: await getSet(env, "tick_at"), reconciled: await getSet(env, "reconciled"), reconcileAt: +await getSet(env, "reconcile_at", "0"),
    blockCheck: await getSet(env, "block_check"), fails: +await getSet(env, "fails", "0"),
    address: await getSet(env, "address") || ADDRESS,
  };
  return new Response(dashboard(data, message), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" } });
}

// Proves, on the live account, that importing a blocklisted contact (as every batch does) leaves it blocked.
export async function blockCheck(env, raw, wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const email = normalise(raw), path = `/contacts/${encodeURIComponent(email)}`;
  if (!validEmail(email)) return "Enter the blocklisted address you own";
  const get = () => brevo(env, "GET", path).catch((e) => { if (e.status === 404) return null; throw e; });
  if (!(await get())?.emailBlacklisted) return "Not started: that address is not blocklisted in Brevo. Blocklist it there first, then run the check.";
  const list = await brevo(env, "POST", "/contacts/lists", { name: "DaveNab block check", folderId: +await getSet(env, "folder", "1") });
  await brevo(env, "POST", "/contacts/import", { jsonBody: [{ email }], listIds: [list.id], updateExistingContacts: true, emptyContactsAttributes: false });
  let after = null;
  for (let i = 0; i < 8 && !after?.listIds?.includes(list.id); i++) { await wait(2500); after = await get(); }
  const done = !!after?.listIds?.includes(list.id), blocked = !!after?.emailBlacklisted;
  await brevo(env, "DELETE", `/contacts/lists/${list.id}`).catch(() => {});
  if (after && !blocked) { await setSet(env, "block_check", ""); await pause(env, "a Brevo import removed a block; do not send until this is resolved"); return "FAILED: the import removed the block. Sending is stopped. Blocklist the address again in Brevo."; }
  if (!done) return "Not finished: Brevo had not processed the import yet. Run the check again.";
  await setSet(env, "block_check", new Date().toISOString());
  return "Confirmed: the address stayed blocklisted after the import";
}

// Runs in the owner's browser: reads the spreadsheet, cleans and de-duplicates, uploads in chunks.
export function analyseCells(cells) {
  const out = { records: 0, duplicates: 0, invalid: 0, emails: [] }, seen = new Set();
  for (const raw of cells) {
    const e = normalise(raw);
    if (!e || /^e-?mail(address)?s?$/.test(e)) continue;
    out.records++;
    if (!validEmail(e)) out.invalid++;
    else if (seen.has(e)) out.duplicates++;
    else { seen.add(e); out.emails.push(e); }
  }
  return out;
}
// The functions below are sent to the browser as text. Wrangler's bundler wraps them in __name(), so define it.
const CLIENT = () => `const __name=(f)=>f;
const EMAIL_RE=${EMAIL_RE};
const normalise=${normalise.toString()};
const validEmail=${validEmail.toString()};
${analyseCells.toString()}
${readRows.toString()}
const bar=(id,v)=>{const b=document.getElementById(id);if(b){b.hidden=false;b.value=v}};
document.getElementById("c").onchange=async(ev)=>{const o=document.getElementById("co");try{
const p=JSON.parse(await ev.target.files[0].text()),t={campaigns:0,unchanged:0,templates:0,problems:[]};
for(let i=0;i<p.campaigns.length;i+=15){o.textContent="Uploading "+i+" of "+p.campaigns.length;bar("cp",i/p.campaigns.length);const r=await fetch("/admin/api/content",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({campaigns:p.campaigns.slice(i,i+15),templates:i?{}:p.templates})});if(!r.ok)throw new Error("upload failed "+r.status);const d=await r.json();t.campaigns+=d.campaigns;t.unchanged+=d.unchanged;t.templates+=d.templates;t.problems.push(...d.problems)}
bar("cp",1);o.textContent="Imported "+t.campaigns+" emails and "+t.templates+" system emails; "+t.unchanged+" unchanged. "+t.problems.join("; ")}catch(e){o.textContent="Import failed: "+e.message}};
document.getElementById("f").onchange=async(ev)=>{const file=ev.target.files[0],o=document.getElementById("o");try{
o.textContent="Reading...";const rows=await readRows(file);
// One record per row: the cell that looks like an address, otherwise the first filled cell.
const a=analyseCells(rows.map(r=>r.find(c=>String(c).includes("@"))??r.find(c=>String(c).trim())??""));
for(let i=0;i<a.emails.length;i+=1000){o.textContent="Uploading "+i+" of "+a.emails.length;bar("fp",i/a.emails.length);const r=await fetch("/admin/api/contacts",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({emails:a.emails.slice(i,i+1000),label:file.name})});if(!r.ok)throw new Error("upload failed "+r.status)}
bar("fp",1);const s=await(await fetch("/admin/api/audit")).json();
o.textContent=["IMPORT REPORT","Original records: "+a.records,"Valid unique: "+a.emails.length,"Duplicates: "+a.duplicates,"Invalid (syntax only): "+a.invalid,"Suppressed: "+s.suppressed,"Eligible: "+s.eligible,"Providers:",...s.providers.map(p=>"  "+p.provider+": "+p.n)].join("\\n")}catch(e){o.textContent="Import failed: "+e.message}}`;

async function readRows(file) {
  const buf = await file.arrayBuffer();
  if (!/\.xlsx$/i.test(file.name)) return new TextDecoder().decode(buf).split(/\r?\n/).map((l) => l.split(/[,;\t]/).map((c) => c.replace(/^"|"$/g, "")));
  const v = new DataView(buf), files = {};
  let end = buf.byteLength - 22;
  while (v.getUint32(end, true) !== 0x06054b50) end--;
  let p = v.getUint32(end + 16, true);
  for (let i = 0; i < v.getUint16(end + 10, true); i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), skip = n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, n));
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    files[name] = async () => { const b = new Blob([new Uint8Array(buf, start, size)]); return method === 0 ? b.text() : new Response(b.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text(); };
    p += 46 + skip;
  }
  const unxml = (s) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const shared = files["xl/sharedStrings.xml"] ? [...(await files["xl/sharedStrings.xml"]()).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml(m[1])) : [];
  const rows = [];
  for (const name of Object.keys(files).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort())
    for (const row of (await files[name]()).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [...row[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((m) => { const val = m[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1]; return /t="s"/.test(m[1]) ? shared[+val] || "" : /t="inlineStr"/.test(m[1]) ? unxml(m[2] || "") : unxml(val || ""); }).filter(Boolean);
      if (cells.length) rows.push(cells);
    }
  return rows;
}

// ---------- content import ----------
export async function importContent(env, pack) {
  const out = { campaigns: 0, unchanged: 0, templates: 0, problems: [] }, at = new Date().toISOString();
  for (const [key, t] of Object.entries(pack.templates || {})) {
    if (!["confirm", "welcome"].includes(key) || !t.html || !t.subject) { out.problems.push(`template ${key} incomplete`); continue; }
    await setSet(env, "tpl_" + key, JSON.stringify(t)); out.templates++;
  }
  for (const c of (pack.campaigns || []).slice(0, 15)) {
    const bad = !c.id || !["intro", "news"].includes(c.kind) || !c.subject || !c.html?.includes("{{ unsubscribe }}") || /\{\{[A-Z_0-9]+\}\}/.test(c.html) || (c.kind === "news" && !/^\d{4}-\d\d-\d\d$/.test(c.send_date));
    if (bad) { out.problems.push(`${c.id || "?"}: missing field, placeholder or unsubscribe link`); continue; }
    const version = (await sha(JSON.stringify(c))).slice(0, 12);
    const old = await one(env, "SELECT version, status FROM campaigns WHERE id=?", c.id);
    if (old && (old.version === version || ["sent", "sending"].includes(old.status))) { out.unchanged++; continue; }
    await run(env, `INSERT INTO campaigns (id,kind,week,send_date,subject,preview,html,block,topic,interests,status,version,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,'scheduled',?,?)
      ON CONFLICT(id) DO UPDATE SET send_date=excluded.send_date, subject=excluded.subject, preview=excluded.preview, html=excluded.html, block=excluded.block, topic=excluded.topic, interests=excluded.interests, version=excluded.version, updated_at=excluded.updated_at`,
      c.id, c.kind, c.week || null, c.send_date || null, c.subject, c.preview || "", c.html, c.block || "none", c.topic || "", JSON.stringify(c.interests || []), version, at);
    out.campaigns++;
  }
  return out;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname === "/subscribe") return await subscribe(req, env);
      if (url.pathname === "/config") return json({ sitekey: env.TURNSTILE_SITEKEY || null }, 200, { "access-control-allow-origin": "*" });
      if (["/confirm", "/preferences", "/unsubscribe"].includes(url.pathname)) return await publicPage(req, env, url);
      if (url.pathname.startsWith("/webhook/")) return await webhook(req, env, url);
      if (url.pathname === "/admin-ui.js") return new Response(UI, { headers: { "content-type": "text/javascript", "cache-control": "no-store" } });
      if (url.pathname === "/admin.js") return new Response(CLIENT(), { headers: { "content-type": "text/javascript", "cache-control": "no-store" } });
      if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) return await admin(req, env, url);
      if (url.pathname === "/report") return env.REPORT_TOKEN && req.headers.get("authorization") === `Bearer ${env.REPORT_TOKEN}` ? json(await report(env)) : json({ error: "unauthorised" }, 401);
      if (url.pathname === "/") return Response.redirect(SITE + "/newsletter/", 302);
      return new Response("Not found", { status: 404 });
    } catch (e) {
      await log(env, "error", `${url.pathname.split("/")[1]}: ${e.message}`).catch(() => {});
      return page("Something went wrong", "<p>Please try again in a minute.</p>", 500);
    }
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(tick(env)); },
};

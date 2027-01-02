// node _tools/mail/test.mjs [content.json]   Synthetic contacts and a fake Brevo: nothing leaves this machine.
import { readFileSync, existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import * as M from "./worker.js";
import { UI } from "./dashboard.js";

const here = new URL(".", import.meta.url);
let fails = 0, count = 0;
const ok = (name, cond, got) => { count++; if (!cond) { fails++; console.log("FAIL", name, got ?? ""); } };

function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("schema.sql", here), "utf8"));
  const prepare = (sql) => ({ bind: (...a) => ({
    first: async () => db.prepare(sql).get(...a) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...a) }),
    run: async () => { const r = db.prepare(sql).run(...a); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  }), all: async () => ({ results: db.prepare(sql).all() }) });
  return { prepare, raw: db };
}
const FEED = { categories: [{ key: "vocabulary", courses: [{ slug: "vocabulary-for-ielts", title: "Vocabulary", open: true, price: 39 }] }, { key: "grammar", courses: [{ slug: "grammar-for-ielts", title: "Grammar", open: true, price: 39 }] }, { key: "reading", courses: [] }], bundles: [{ price: 59, courses: ["vocabulary-for-ielts", "grammar-for-ielts"] }] };
FEED.categories.push({ key: "writing", courses: [{ slug: "writing-task-1-academic", title: "Academic Writing Task 1", open: true, price: 49 }] });

function world() {
  const brevo = { credits: 300, calls: [], campaigns: [], lists: 10, fail: null, mail: [], stats: {}, imports: [], blacklisted: [], contacts: {}, bodies: [], human: true };
  let feed = structuredClone(FEED);
  const env = {
    DB: d1(), BREVO_API_KEY: "test", TOKEN_SECRET: "s".repeat(32), ADMIN_KEY: "correct-horse-battery", BASE_URL: "https://news.davenab.com",
    TURNSTILE_SECRET: "t", TURNSTILE_SITEKEY: "k",
    ACADEMY: { fetch: async () => new Response(JSON.stringify(feed)) },
    fetch: async (url, o) => {
      if (url.includes("siteverify")) return new Response(JSON.stringify({ success: brevo.human && o.body.get("response") === "token", hostname: "davenab.com", action: "newsletter" }));
      const path = url.replace("https://api.brevo.com/v3", ""), body = o.body && JSON.parse(o.body);
      brevo.calls.push(o.method + " " + path); if (body) brevo.bodies.push(body);
      const res = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
      if (brevo.fail) return res({ code: "x", message: "someone@example.com" }, brevo.fail);
      if (path === "/account") return res({ plan: [{ type: "free", creditsType: "sendLimit", credits: brevo.credits }] });
      if (path === "/contacts/lists" && o.method === "POST") return res({ id: ++brevo.lists }, 201);
      if (path === "/contacts/import") { brevo.imports.push(body); return res({ processId: 1 }, 202); }
      if (path === "/smtp/email") { brevo.mail.push(body); brevo.credits--; return res({ messageId: "m" }, 201); }
      if (path.startsWith("/senders/domains")) return res({ verified: true, authenticated: true });
      if (path === "/emailCampaigns" && o.method === "POST") { const c = { id: brevo.campaigns.length + 1, name: body.name, status: "draft", body }; brevo.campaigns.push(c); return res({ id: c.id }, 201); }
      if (path.startsWith("/emailCampaigns?")) return res({ campaigns: brevo.campaigns.map((c) => ({ id: c.id, name: c.name })) });
      const m = path.match(/^\/emailCampaigns\/(\d+)(\/sendNow)?/);
      if (m) { const c = brevo.campaigns[m[1] - 1]; if (m[2]) { c.status = "sent"; c.sends = (c.sends || 0) + 1; brevo.credits -= brevo.imports.at(-1).jsonBody.length; return res({}); } return res({ status: c.status, statistics: { globalStats: brevo.stats } }); }
      if (o.method === "GET" && /^\/contacts\/[^/?]+%40/.test(path)) { const c = brevo.contacts[decodeURIComponent(path.slice(10))]; return c ? res(c) : res({ code: "not_found" }, 404); }
      if (o.method === "DELETE") return res({});
      if (path.startsWith("/contacts?")) return res({ contacts: brevo.blacklisted.map((email) => ({ email, emailBlacklisted: true })) });
      return res({}, 201);
    },
  };
  return { env, brevo, setFeed: (f) => (feed = f) };
}
const basic = "Basic " + btoa("dave:correct-horse-battery");
const call = (env, path, o = {}) => M.default.fetch(new Request("https://news.davenab.com" + path, o), env);
const post = (env, path, body, headers = {}) => call(env, path, { method: "POST", headers: { origin: "https://news.davenab.com", authorization: basic, ...headers }, body });
const action = (env, a, extra = {}) => post(env, "/admin", new URLSearchParams({ action: a, ...extra }).toString(), { "content-type": "application/x-www-form-urlencoded" }).then((r) => r.text());
const pack = JSON.parse(readFileSync(process.argv[2] && existsSync(process.argv[2]) ? process.argv[2] : new URL("fixtures.json", here), "utf8"));
const load = async (env) => { let t = { campaigns: 0, problems: [] }; for (let i = 0; i < pack.campaigns.length; i += 15) { const r = await M.importContent(env, { campaigns: pack.campaigns.slice(i, i + 15), templates: i ? {} : pack.templates }); t.campaigns += r.campaigns; t.problems.push(...r.problems); } return t; };
const people = (n, p = "u") => Array.from({ length: n }, (_, i) => `${p}${String(i).padStart(4, "0")}@example.com`);
const at = (iso) => new Date(iso);
const rows = (env, sql) => env.DB.raw.prepare(sql).all();

// --- cleaning the list ---
{
  const a = M.analyseCells(["Email", " A.B@Example.com ", "a.b@example.com", "bad@", "x@y", "", "c@d.co", "mailto:e@f.org;", "two..dots@x.com"]);
  ok("list report counts", a.records === 7 && a.emails.length === 3 && a.duplicates === 1 && a.invalid === 3, JSON.stringify(a));
}
// --- quota ---
{
  const { env } = world();
  ok("ByDave share held back", M.available(300, 0) === 200);
  ok("ByDave already used its share", M.available(200, 0) === 200);
  ok("ByDave over its share reduces ours", M.available(120, 0) === 120);
  ok("ByDave partly used", M.available(260, 0) === 200 && M.available(150, 100) === 100 && M.available(80, 100) === 80);
  ok("our cap", M.available(100, 200) === 0);
  ok("unsent batches are not counted twice", M.available(300, 150, 150) === 50 && M.available(100, 0, 60) === 40);
  const t0 = at("2027-01-04T02:00:00Z");
  const got = await Promise.all(Array.from({ length: 10 }, () => M.reserve(env, t0, 50)));
  ok("parallel reservations can't exceed 200", got.filter(Boolean).length === 4);
  ok("still full 23 hours later, free after 24", !(await M.reserve(env, at("2027-01-05T01:00:00Z"), 1)) && !!(await M.reserve(env, at("2027-01-05T02:00:01Z"), 1)));
  ok("no reserve before anyone signs up", await M.systemReserve(env, t0) === 0);
  ok("ramp", [1, 3, 4, 7, 8, 14, 15, 21, 22, 90].map(M.rampSize).join() === "25,25,50,50,100,100,150,150,200,200");
}
// --- content import ---
{
  const { env } = world();
  const r = await load(env);
  ok("all emails import", r.campaigns === pack.campaigns.length && !r.problems.length, JSON.stringify(r));
  ok("re-import changes nothing", (await load(env)).campaigns === 0);
}
// --- introduction campaign, end to end ---
{
  const { env, brevo, setFeed } = world();
  await load(env);
  await M.importContacts(env, people(600), "test");
  await M.importContacts(env, people(600), "again");
  ok("import is de-duplicated", (await M.audit(env)).unique === 600);
  brevo.blacklisted = ["u0000@example.com", "stranger@bydave.example"];
  ok("cannot start before checks", (await action(env, "intro-on")).includes("Not started"));
  await action(env, "reconcile");
  const noWait = async () => {};
  ok("block check needs a blocked address", (await M.blockCheck(env, "free@example.com", noWait)).startsWith("Not started"));
  ok("intro waits for the block check", (await action(env, "intro-on")).includes("blocklist protection check"));
  brevo.contacts["mine@example.com"] = { emailBlacklisted: true, listIds: [brevo.lists + 1] };
  ok("block check confirms", (await M.blockCheck(env, "mine@example.com", noWait)).startsWith("Confirmed"));
    await action(env, "test", { to: "owner@example.com", id: "intro-2027" });
  ok("test email has address and no open tags", brevo.mail[0].htmlContent.includes("Sydney, NSW, 2000") && !brevo.mail[0].htmlContent.includes("{{"));
  ok("starts when checks pass", (await action(env, "intro-on")).includes("campaign is on"));
  const noon = (d) => at(`2027-01-${String(d).padStart(2, "0")}T02:00:00Z`); // 13:00 Sydney
  env.DB.raw.exec("DELETE FROM quota");
  ok("not outside window", (await M.tick(env, at("2027-01-04T10:00:00Z"))).includes("outside"));
  brevo.credits = 300;
  ok("plans", (await M.tick(env, noon(4))).startsWith("planned"));
  await M.tick(env, noon(4)); // import into Brevo
  ok("first batch is 25 and skips the blacklisted address", brevo.imports.at(-1).jsonBody.length === 25 && !brevo.imports.at(-1).jsonBody.some((c) => c.email === "u0000@example.com"));
  await M.tick(env, noon(4)); // create and send
  ok("campaign sent once", brevo.campaigns.length === 1 && brevo.campaigns[0].sends === 1);
  const sent = brevo.campaigns[0].body;
  ok("sender, reply-to, utm, unsubscribe", sent.sender.email === "info@davenab.com" && sent.replyTo === "info@davenab.com" && sent.htmlContent.includes("utm_campaign=intro-2027") && sent.htmlContent.includes("{{ unsubscribe }}"));
  await M.tick(env, noon(4)); await M.tick(env, noon(4));
  ok("one batch a day", brevo.campaigns.length === 1);
  // crash after sendNow but before recording it
  brevo.credits = 300;
  await M.tick(env, noon(5)); await M.tick(env, noon(5));
  await M.tick(env, noon(5));
  env.DB.raw.exec("UPDATE batches SET status='sending' WHERE day='2027-01-05'");
  await M.tick(env, noon(5));
  ok("retry does not send again", brevo.campaigns[1].sends === 1 && brevo.campaigns.length === 2);
  ok("nobody gets it twice", rows(env, "SELECT COUNT(*) n, COUNT(DISTINCT contact) d FROM sends")[0].n === 50);
  // interrupted batch carries forward
  brevo.credits = 300;
  await M.tick(env, noon(6));
  await action(env, "stop");
  ok("emergency stop", await M.tick(env, noon(6)) === "paused" && brevo.campaigns.length === 2);
  await action(env, "resume");
  await M.tick(env, noon(7));
  ok("stale batch released", rows(env, "SELECT COUNT(*) n FROM sends")[0].n === 50 && rows(env, "SELECT COALESCE(SUM(n),0) n FROM quota WHERE kind='batch'")[0].n === 50);
  // ByDave used the whole account
  brevo.credits = 0;
  ok("no room, no batch", await M.tick(env, noon(7)) === "idle");
  // safety pause from bounce figures
  brevo.credits = 300; brevo.stats = { sent: 25, delivered: 20, hardBounces: 4, complaints: 0, unsubscriptions: 0, softBounces: 0 };
  ok("bounce rate pauses", await M.tick(env, noon(8)) === "paused" && (await M.report(env, noon(8))).paused.includes("hard"));
  await action(env, "resume");
  ok("reviewed breach does not re-pause", await M.tick(env, noon(9)) !== "paused");
  // price change holds the introduction email
  env.DB.raw.exec("DELETE FROM batches WHERE status!='sent'");
  const dearer = structuredClone(FEED); dearer.categories[1].courses[0].price = 49; setFeed(dearer);
  if (!rows(env, "SELECT html FROM campaigns WHERE kind='intro'")[0].html.includes("A$")) env.DB.raw.exec("UPDATE campaigns SET html=html||' A$39' WHERE kind='intro'");
  ok("changed price holds intro", await M.tick(env, noon(10)) === "held");
  // provider auth failure pauses
  await action(env, "resume"); brevo.fail = 401;
  await M.tick(env, noon(11));
  ok("401 pauses", (await M.report(env, noon(11))).paused.includes("401"));
  ok("no address in logs", !JSON.stringify(rows(env, "SELECT msg FROM log")).includes("@"));
}
// --- sign-up, double opt-in, welcome, preferences, unsubscribe, webhooks ---
{
  const { env, brevo } = world();
  await load(env);
  const sub = (body, origin = "https://davenab.com") => call(env, "/subscribe", { method: "POST", headers: { origin }, body: JSON.stringify({ turnstile: "token", ...body }) });
  ok("other sites refused", (await sub({ email: "a@example.com" }, "https://evil.example")).status === 403);
  ok("bad address refused", (await sub({ email: "nope" })).status === 400);
  await sub({ email: "bot@example.com", website: "x" });
  ok("honeypot sends nothing", brevo.mail.length === 0);
  ok("sign-up accepted", (await (await sub({ email: " New@Example.com ", interests: ["ielts-academic", "junk"], source: "footer" })).json()).ok);
  await sub({ email: "new@example.com" });
  ok("one confirmation only", brevo.mail.length === 1 && rows(env, "SELECT news FROM contacts")[0].news === "pending");
  const link = brevo.mail[0].htmlContent.match(/news\.davenab\.com\/confirm\?t=([^"&]+)/)[1];
  ok("link has no address in it", !link.includes("@"));
  await call(env, "/confirm?t=" + link);
  ok("opening the link does not subscribe", rows(env, "SELECT news FROM contacts")[0].news === "pending");
  await call(env, "/confirm?t=" + link, { method: "POST", body: new URLSearchParams() });
  ok("confirmed and welcomed", rows(env, "SELECT news,welcome FROM contacts")[0].welcome === "sent" && brevo.mail.length === 2 && brevo.mail[1].headers["List-Unsubscribe"]);
  ok("tampered link refused", (await call(env, "/preferences?t=" + link)).status === 400);
  const pref = brevo.mail[1].htmlContent.match(/preferences\?t=([^"&]+)/)[1];
  await call(env, "/preferences?t=" + pref, { method: "POST", body: new URLSearchParams([["i", "general-english"], ["course_news", "on"]]) });
  ok("preferences saved", rows(env, "SELECT interests,course_news FROM contacts")[0].interests === '["general-english"]');
  await call(env, "/unsubscribe?t=" + pref);
  ok("opening unsubscribe changes nothing", rows(env, "SELECT news FROM contacts")[0].news === "active");
  await call(env, "/unsubscribe?t=" + pref, { method: "POST", body: new URLSearchParams() });
  ok("unsubscribed", rows(env, "SELECT news FROM contacts")[0].news === "unsub" && rows(env, "SELECT * FROM suppressions").length === 1);
  // our own unsubscribe can be undone by a fresh double opt-in; Brevo is never told to unblock
  env.DB.raw.exec("UPDATE contacts SET doi_sent_at=NULL");
  await sub({ email: "new@example.com" });
  await call(env, "/confirm?t=" + brevo.mail.at(-1).htmlContent.match(/confirm\?t=([^"&]+)/)[1], { method: "POST", body: new URLSearchParams() });
  ok("fresh opt-in returns after our unsubscribe", rows(env, "SELECT news FROM contacts")[0].news === "active" && !brevo.calls.some((c) => c.startsWith("PUT /contacts")));
  // blocklisted elsewhere in the shared account (e.g. a ByDave unsubscribe)
  brevo.contacts["shared@example.com"] = { emailBlacklisted: true };
  await sub({ email: "shared@example.com" });
  const blockedPage = await (await call(env, "/confirm?t=" + brevo.mail.at(-1).htmlContent.match(/confirm\?t=([^"&]+)/)[1], { method: "POST", body: new URLSearchParams() })).text();
  ok("account-wide block is not reversed", blockedPage.includes("automatically") && rows(env, "SELECT news FROM contacts WHERE email='shared@example.com'")[0].news === "unsub" && !brevo.bodies.some((b) => /blacklist/i.test(JSON.stringify(b))));
  await call(env, "/unsubscribe?t=" + pref, { method: "POST", body: new URLSearchParams() });
  env.DB.raw.exec("DELETE FROM contacts WHERE email='shared@example.com'; DELETE FROM suppressions WHERE reason='provider'");
  await M.importContacts(env, ["new@example.com", "b@example.com", "c@example.com"], "x");
  ok("import cannot resubscribe", (await M.audit(env)).eligible === 2);
  const hook = (e) => {
    const h = brevo.hookPath; return call(env, h, { method: "POST", body: JSON.stringify(e) });
  };
  await action(env, "setup");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.TOKEN_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  brevo.hookPath = "/webhook/" + Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("webhook"))).toString("hex").slice(0, 32);
  ok("wrong webhook path", (await call(env, "/webhook/abc", { method: "POST", body: "{}" })).status === 404);
  await hook({ event: "hardBounce", email: "b@example.com" });
  await hook({ event: "unsubscribed", email: "not-ours@bydave.example" });
  ok("hard bounce suppressed, other brands ignored", rows(env, "SELECT * FROM suppressions").length === 2);
  await hook({ event: "spam", email: "c@example.com" });
  ok("complaint suppresses and pauses", (await M.audit(env)).eligible === 0 && (await M.report(env)).paused.includes("complaint"));
  const before = brevo.mail.length;
  await sub({ email: "b@example.com" });
  ok("bounced address gets nothing", brevo.mail.length === before);
  // admin and report
  // deletion request
  brevo.contacts["c@example.com"] = { emailBlacklisted: true };
  ok("deletion keeps only a hash and leaves shared Brevo blocks", (await M.forget(env, "c@example.com")).includes("KEPT") && !rows(env, "SELECT 1 FROM contacts WHERE email='c@example.com'").length);
  ok("admin needs the key", (await call(env, "/admin")).status === 401);
  const guess = (p) => call(env, "/admin", { headers: { authorization: "Basic " + btoa("dave:" + p), "cf-connecting-ip": "9.9.9.9" } }).then((r) => r.status);
  for (let i = 0; i < 5; i++) await guess("wrong-password-" + i);
  ok("lockout even with the right password", await guess("correct-horse-battery") === 429);
  ok("cross-site post refused", (await post(env, "/admin", "action=resume", { origin: "https://evil.example" })).status === 403);
  ok("hidden or missing origin refused", (await post(env, "/admin", "action=resume", { origin: "null" })).status === 403 && (await call(env, "/admin/api/contacts", { method: "POST", headers: { authorization: basic }, body: "{}" })).status === 403);
  ok("admin forms can name their origin", (await call(env, "/admin", { headers: { authorization: basic } })).headers.get("referrer-policy") === "same-origin" && (await call(env, "/unsubscribe?t=x")).headers.get("referrer-policy") === "no-referrer");
  ok("report closed without token", (await call(env, "/report")).status === 401);
  ok("report has no addresses", !JSON.stringify(await M.report(env)).includes("@"));
  const adminHtml = await (await call(env, "/admin", { headers: { authorization: basic } })).text();
  ok("admin page renders", ["DaveNab email", adminHtml.includes("Emergency stop") ? "Emergency stop" : "Resume after review", "Newsletter calendar", "System health", 'data-preview="ewd-2027-w01"'].every((x) => adminHtml.includes(x)));
  ok("dashboard has no addresses", !adminHtml.replace(/info@davenab\.com/g, "").match(/[a-z0-9]@[a-z0-9-]+\./i));
  ok("dashboard script parses", (() => { try { new Function("document", "history", UI); return true; } catch { return false; } })());
  const js = await (await call(env, "/admin.js")).text();
  ok("browser script parses", (() => { try { new Function("document", js); return true; } catch (e) { console.log(e.message); return false; } })());
}
// --- bot protection and a full allocation ---
{
  const { env, brevo } = world();
  await load(env);
  const sub = (body, e = env) => call(e, "/subscribe", { method: "POST", headers: { origin: "https://davenab.com" }, body: JSON.stringify(body) });
  ok("no token refused", (await sub({ email: "a@example.com" })).status === 400);
  ok("wrong token refused", (await sub({ email: "a@example.com", turnstile: "forged" })).status === 400);
  ok("closed without Turnstile keys", (await sub({ email: "a@example.com", turnstile: "token" }, { ...env, TURNSTILE_SECRET: "" })).status === 503);
  ok("nothing sent or stored", brevo.mail.length === 0 && rows(env, "SELECT * FROM contacts").length === 0);
  ok("site key is public", (await (await call(env, "/config")).json()).sitekey === "k");
  for (let i = 0; i < 40; i++) await sub({ email: `flood${i}@example.com`, turnstile: "token" });
  ok("at most 30 confirmations a day, the rest wait", brevo.mail.length === 30 && rows(env, "SELECT COUNT(*) n FROM contacts WHERE confirm_due='due'")[0].n === 10);
  for (let i = 0; i < 5; i++) await sub({ email: "flood0@example.com", turnstile: "token" });
  ok("repeat submissions send nothing", brevo.mail.length === 30);
  ok("reserve appears once people sign up", await M.systemReserve(env, new Date()) >= 5);
  await M.tick(env, new Date(Date.now() + 25 * 3600e3));
  ok("waiting confirmations go later", brevo.mail.length === 35);
  brevo.credits = 0;
  await sub({ email: "late@example.com", turnstile: "token" });
  ok("an empty shared account holds sign-ups too", brevo.mail.length === 35 && rows(env, "SELECT confirm_due FROM contacts WHERE email='late@example.com'")[0].confirm_due === "due");
  ok("test email respects the account", (await action(env, "test", { to: "owner@example.com", id: "intro-2027" })).includes("No room"));
  await M.purge(env, new Date(Date.now() + 33 * 86400e3));
  ok("unconfirmed sign-ups are removed after 30 days", rows(env, "SELECT * FROM contacts").length === 0);
}
// --- a block removed by an import stops everything ---
{
  const { env, brevo } = world();
  await load(env);
  const inner = env.fetch;
  env.fetch = async (u, o) => { if (u.endsWith("/contacts/import")) brevo.contacts["mine@example.com"] = { emailBlacklisted: false, listIds: [brevo.lists] }; return inner(u, o); };
  brevo.contacts["mine@example.com"] = { emailBlacklisted: true };
  ok("unblocking import stops sending", (await M.blockCheck(env, "mine@example.com", async () => {})).startsWith("FAILED") && (await M.report(env)).paused.includes("removed a block"));
}
// --- testing on the deployed Worker, before the website form exists ---
{
  const { env, brevo } = world();
  await load(env);
  ok("test form is private", (await call(env, "/admin/signup-test")).status === 401);
  ok("test form renders", (await (await call(env, "/admin/signup-test", { headers: { authorization: basic } })).text()).includes('data-sitekey="k"'));
  const inner = env.fetch;
  env.fetch = async (u, o) => u.includes("siteverify") ? new Response(JSON.stringify({ success: true, hostname: "news.davenab.com", action: "newsletter" })) : inner(u, o);
  await call(env, "/subscribe", { method: "POST", headers: { origin: "https://news.davenab.com" }, body: JSON.stringify({ email: "me@example.com" }) });
  ok("test form sends a confirmation", brevo.mail.length === 1);
  const html = await M.renderCampaign(env, { id: "x", html: '<img src="https://davenab.com/assets/email/dn-logo-96.png">', block: "none" }, FEED);
  ok("email images come from the Worker", html.includes("https://news.davenab.com/dn-logo-96.png"));
}
// --- weekly newsletter ---
{
  const { env, brevo, setFeed } = world();
  await load(env);
  await action(env, "news-on");
  const ins = env.DB.raw.prepare("INSERT INTO contacts (email,hash,id,news,created_at) VALUES (?,?,?,'active','2027')");
  people(3, "s").forEach((e, i) => ins.run(e, "h" + i, "id" + i));
  const first = rows(env, "SELECT id, send_date, block FROM campaigns WHERE kind='news' ORDER BY send_date LIMIT 1")[0];
  ok("Monday: nothing", await M.tick(env, at("2027-01-04T07:00:00Z")) === "idle");
  ok("Tuesday 5:59 pm Sydney: nothing", await M.tick(env, at("2027-01-05T06:59:00Z")) === "idle");
  ok("Tuesday 6 pm Sydney (summer)", (await M.tick(env, at("2027-01-05T07:00:00Z"))).startsWith("planned " + first.id));
  await M.tick(env, at("2027-01-05T07:10:00Z")); await M.tick(env, at("2027-01-05T07:20:00Z"));
  ok("edition sent", rows(env, `SELECT status FROM campaigns WHERE id='${first.id}'`)[0].status === "sent" && brevo.campaigns[0].sends === 1);
  ok("winter time is 6 pm too", M.newsDue({ send_date: "2027-07-06" }, at("2027-07-06T08:00:00Z")) && !M.newsDue({ send_date: "2027-07-06" }, at("2027-07-06T07:00:00Z")));
  ok("an old edition is not sent to new people", !M.newsDue({ send_date: "2027-01-05" }, at("2027-01-09T07:00:00Z")));
  // course blocks
  const block = '<!-- DYNAMIC:COURSE_RECOMMENDATION START -->Grammar A$39<!-- DYNAMIC:COURSE_RECOMMENDATION END -->';
  const c = { id: "x", html: "a " + block + " b", block: "grammar", override: null };
  ok("true block kept", (await M.renderCampaign(env, c, FEED)).includes("A$39"));
  ok("unreachable feed drops block", !(await M.renderCampaign(env, c, null)).includes("A$39"));
  const closed = structuredClone(FEED); closed.categories[1].courses = [];
  ok("closed course drops block", !(await M.renderCampaign(env, c, closed)).includes("A$39"));
  ok("owner override", (await M.renderCampaign(env, { ...c, override: "NEW" }, FEED)).includes("NEW"));
  // more subscribers than a day allows
  people(250, "t").forEach((e, i) => ins.run(e, "t" + i, "tid" + i));
  brevo.credits = 300;
  await M.tick(env, at("2027-01-12T07:00:00Z"));
  ok("batch stays within the day", rows(env, "SELECT size FROM batches ORDER BY day DESC LIMIT 1")[0].size === 200);
  ok("every Brevo write leaves blocklists alone", !brevo.bodies.some((b) => /blacklist/i.test(JSON.stringify(b))));
  // new course -> draft only
  const more = structuredClone(FEED); more.categories[2].courses = [{ slug: "reading-for-ielts", title: "Reading", open: true, price: 39 }];
  env.DB.raw.exec("DELETE FROM settings WHERE key='feed_at'"); setFeed(more);
  await M.tick(env, at("2027-01-13T07:00:00Z"));
  ok("launch makes a draft only", rows(env, "SELECT status FROM campaigns WHERE id='launch-reading-for-ielts'")[0]?.status === "draft");
}
console.log(`${count - fails} of ${count} checks passed`);
process.exit(fails ? 1 : 0);

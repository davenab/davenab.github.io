// Regression and adversarial tests added by the independent audit (Dec 2026). Run against the seeded local Worker
// (scripts/test-local.sh). Each test names the finding it guards (see the audit report).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { client } from "../scripts/client.mjs";
import { totpAt } from "../src/lib/totp.js";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET || "whsec_local_test_only";
const COURSE = "demo-reading-sample";
const uniq = "a" + Date.now().toString(36);
let admin;
const demo = async (email) => { const c = client(BASE); assert.equal((await c.demo(email)).status, 200); return c; };
const lastLink = async (to, kind) => {
  const m = (await admin.get("/api/admin/outbox")).data.emails.find((e) => e.to_email === to && e.body.includes(`/${kind}?token=`));
  assert.ok(m, `email with ${kind} link for ${to}`);
  return new URL(m.body.match(/https?:\/\/\S+/)[0].replace("#/", "")).searchParams.get("token");
};
// Each test student comes from its own address, so the per-address sign-up limit (10 an hour) is not hit by the
// suite itself. Locally the header is trusted; on Cloudflare it is always set by Cloudflare and can't be forged.
const ipOf = (tag) => ({ headers: { "CF-Connecting-IP": `198.51.100.${(tag.length * 37 + tag.charCodeAt(0)) % 250}` } });
async function student(tag, password = "correct-horse-battery") {
  const email = `${tag}-${uniq}@example.test`, c = client(BASE), ip = ipOf(tag);
  assert.equal((await c.post("/api/auth/register", { name: "Audit " + tag, email, password, accept_terms: true }, ip)).status, 200);
  assert.equal((await c.post("/api/auth/verify", { token: await lastLink(email, "verify") }, ip)).status, 200);
  assert.equal((await c.post("/api/auth/login", { email, password }, ip)).status, 200);
  c.ip = ip;
  c.email = email; c.id = (await c.get("/api/me")).data.user.id;
  return c;
}
before(async () => { admin = await demo("admin@demo.davenab.invalid"); });

// A small free course built through the importer, so tests can change it without touching the demo course.
async function makeCourse(slug, extra = {}) {
  const m = { manifest_version: 1, course: { slug, title: "Audit " + slug, is_free: true }, modules: [{ slug: "m1", title: "M1", lessons: [
    { slug: "l1", title: "L1", activities: [{ slug: "r1", type: "reading", title: "R", data: { passage: "Alpha beta.\n\nGamma delta.", teacher_notes: "SECRET-NOTE", answer_location: "para 2",
      questions: [{ id: "q1", type: "tfng", prompt: "P1", answer: "TRUE", explanation: "SECRET-EXPL", evidence: "SECRET-EVIDENCE", rationale: "SECRET-WHY" },
        { id: "q2", type: "matching", prompt: "P2", options: ["A", "B"], items: [{ id: "i1", text: "T1", answer: "B", hint: "SECRET-HINT" }] },
        { id: "q3", type: "gap", prompt: "P3", answer: "delta", accept: ["SECRET-ACCEPT"] }] } }] }] }], ...extra };
  const r = await admin.post("/api/admin/import?dry_run=0", m);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const c = (await admin.get(`/api/admin/courses/${r.data.course_id}`)).data;
  await admin.patch(`/api/admin/courses/${c.course.id}`, { status: "published" });
  await admin.patch(`/api/admin/modules/${c.modules[0].id}`, { status: "published" });
  await admin.patch(`/api/admin/lessons/${c.modules[0].lessons[0].id}`, { status: "published" });
  return c;
}

test("H2: answer keys, explanations and unknown fields never reach a student before submitting", async () => {
  await makeCourse(`keys-${uniq}`);
  const s = await student("keys");
  const r = await s.get(`/api/lessons/keys-${uniq}/l1`);
  assert.equal(r.status, 200);
  const body = JSON.stringify(r.data.activities);
  for (const secret of ["SECRET-", "\"answer\"", "answer_location", "\"accept\"", "\"explanation\""]) assert.ok(!body.includes(secret), `lesson JSON leaks ${secret}`);
  assert.ok(body.includes("Alpha beta"), "passage still sent");
  assert.deepEqual(r.data.activities[0].data.questions[1].items, [{ id: "i1", text: "T1" }]);
  // After submitting, the explanation is shown.
  const a = await s.post(`/api/activities/${r.data.activities[0].id}/attempts`, { answers: { q1: "TRUE", q2: { i1: "B" }, q3: "Delta" } });
  assert.equal(a.data.score, 3);
  assert.equal(a.data.results[0].explanation, "SECRET-EXPL");
});

test("M2: a published lesson in a draft module stays closed", async () => {
  const c = await makeCourse(`mod-${uniq}`);
  const s = await student("mod");
  assert.equal((await s.get(`/api/lessons/mod-${uniq}/l1`)).status, 200);
  await admin.patch(`/api/admin/modules/${c.modules[0].id}`, { status: "draft" });
  assert.equal((await s.get(`/api/lessons/mod-${uniq}/l1`)).status, 403, "lesson in draft module refused");
  const lessonId = c.modules[0].lessons[0].id;
  assert.equal((await s.post(`/api/lessons/${lessonId}/progress`, { position_sec: 5 })).status, 403, "progress write refused too");
  assert.equal((await s.post("/api/notes", { lesson_id: lessonId, body: "x" })).status, 403, "note refused too");
});

test("draft lessons: students can't open them by URL or by id", async () => {
  const d = (await admin.get(`/api/courses/${COURSE}`)).data;
  const draft = d.modules.flatMap((m) => m.lessons).find((l) => l.status === "draft");
  assert.ok(draft, "demo course has a draft lesson");
  const sub = await demo("subscribed.student@demo.davenab.invalid");
  assert.equal((await sub.get(`/api/lessons/${COURSE}/${draft.slug}`)).status, 403);
  assert.equal((await sub.post(`/api/lessons/${draft.id}/progress`, { position_sec: 1 })).status, 403);
});

test("M3 + duplicate imports: re-import changes nothing; another course can't take a resource slug", async () => {
  const slug = `imp-${uniq}`;
  const m = { manifest_version: 1, course: { slug, title: "Imp" }, modules: [{ slug: "m", title: "M", lessons: [{ slug: "l", title: "L", activities: [{ slug: "t", type: "text", data: { body: "x" } }] }] }],
    resources: [{ slug: `res-${uniq}`, title: "R", lesson: "l" }] };
  assert.equal((await admin.post("/api/admin/import?dry_run=0", m)).status, 200);
  const again = await admin.post("/api/admin/import?dry_run=0", m);
  assert.deepEqual([again.data.plan.lessons.create, again.data.plan.activities.create, again.data.plan.resources.create], [0, 0, 0], "no duplicates");
  const thief = { ...m, course: { slug: `thief-${uniq}`, title: "Thief" } };
  const r = await admin.post("/api/admin/import?dry_run=1", thief);
  assert.equal(r.status, 422);
  assert.match(r.data.errors.join(" "), /belongs to another course/);
  const broken = await admin.post("/api/admin/import?dry_run=0", { ...m, modules: [{ slug: "m", title: "M", lessons: [{ slug: "l", title: "L", activities: [{ slug: "q", type: "questions", data: { questions: [{ id: "1", type: "mcq", prompt: "p", options: ["a"], answer: "b" }] } }] }] }] });
  assert.equal(broken.status, 422, "invalid manifest refused as a whole");
  const after = (await admin.get("/api/admin/courses")).data.courses.find((c) => c.slug === slug);
  assert.equal(after.lesson_count, 1, "failed import changed nothing");
});

test("M1: late or duplicate Stripe events can't revive a cancelled subscription; renewal restores access", async () => {
  const s = await student("stripe");
  const prod = (await admin.get("/api/admin/products")).data.products.find((p) => p.slug === "demo-course-subscription");
  const sign = (b) => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${createHmac("sha256", WHSEC).update(`${t}.${b}`).digest("hex")}`; };
  const send = (id, type, obj, created) => { const b = JSON.stringify({ id, type, created, livemode: false, data: { object: obj } });
    return client(BASE).raw("POST", "/api/stripe/webhook", b, { headers: { "Stripe-Signature": sign(b) } }); };
  const now = Math.floor(Date.now() / 1000);
  const sub = { id: `sub_o_${uniq}`, customer: `cus_o_${uniq}`, status: "active", current_period_end: now + 30 * 86400, metadata: { user_id: s.id, product_id: prod.id } };
  const premium = `/api/lessons/${COURSE}/rooftop-gardens-sample`;
  assert.equal((await send(`evt_1_${uniq}`, "customer.subscription.created", sub, now - 100)).status, 200);
  assert.equal((await s.get(premium)).status, 200, "active subscription opens the course");
  assert.equal((await send(`evt_3_${uniq}`, "customer.subscription.deleted", { ...sub, status: "canceled" }, now - 10)).status, 200);
  assert.equal((await s.get(premium)).status, 403);
  // An "updated: active" event created before the cancellation arrives late.
  assert.equal((await send(`evt_2_${uniq}`, "customer.subscription.updated", sub, now - 50)).status, 200);
  assert.equal((await s.get(premium)).status, 403, "late event ignored");
  // Even a newer non-delete event can't revive a cancelled subscription.
  await send(`evt_4_${uniq}`, "customer.subscription.updated", sub, now);
  assert.equal((await s.get(premium)).status, 403, "cancelled stays cancelled");
  // A second subscription: payment fails (unpaid) then renewal succeeds -> access back.
  const sub2 = { ...sub, id: `sub_r_${uniq}` };
  await send(`evt_5_${uniq}`, "customer.subscription.created", sub2, now - 40);
  await send(`evt_6_${uniq}`, "customer.subscription.updated", { ...sub2, status: "unpaid" }, now - 30);
  assert.equal((await s.get(premium)).status, 403, "unpaid ends access");
  await send(`evt_7_${uniq}`, "customer.subscription.updated", { ...sub2, status: "active" }, now - 20);
  assert.equal((await s.get(premium)).status, 200, "renewal restores access");
  const forged = await client(BASE).raw("POST", "/api/stripe/webhook", JSON.stringify({ id: "evt_x", type: "customer.subscription.created", data: { object: sub } }),
    { headers: { "Stripe-Signature": `t=${now},v1=${"0".repeat(64)}` } });
  assert.equal(forged.status, 400, "forged signature refused");
});

test("media: range requests, seeking, and access checks on every request", async () => {
  const sub = await demo("subscribed.student@demo.davenab.invalid");
  const l = (await sub.get(`/api/lessons/${COURSE}/rooftop-gardens-sample`)).data;
  const welcome = (await sub.get(`/api/lessons/${COURSE}/welcome-sample`)).data;
  const mediaId = [...l.activities, ...welcome.activities].map((a) => a.data.media).find(Boolean);
  assert.ok(mediaId, "a lesson uses private media");
  const r = await sub.get(`/api/media/${mediaId}`, { headers: { Range: "bytes=0-99" } });
  assert.equal(r.status, 206);
  assert.match(r.headers.get("content-range"), /^bytes 0-99\/\d+$/);
  assert.equal(r.data.length, 100);
  const total = Number(r.headers.get("content-range").split("/")[1]);
  const tail = await sub.get(`/api/media/${mediaId}`, { headers: { Range: "bytes=-50" } });
  assert.equal(tail.data.length, 50, "suffix range (seek to end)");
  assert.equal((await sub.get(`/api/media/${mediaId}`, { headers: { Range: `bytes=${total + 10}-` } })).status, 416);
  // Premium-only media: anonymous and unentitled students are refused even with the id.
  const premiumMedia = l.activities.map((a) => a.data.media || a.data.narration).find((x) => x && !welcome.activities.some((w) => w.data.media === x));
  if (premiumMedia) {
    assert.equal((await client(BASE).get(`/api/media/${premiumMedia}`)).status, 401);
    const free = await demo("free.student@demo.davenab.invalid");
    assert.equal((await free.get(`/api/media/${premiumMedia}`, { headers: { Range: "bytes=0-10" } })).status, 403);
  }
  assert.equal((await client(BASE).get("/api/media/med_doesnotexist")).status, 404);
});

test("concurrent progress updates add up and resume works from another device", async () => {
  const sub = await demo("subscribed.student@demo.davenab.invalid");
  const l = (await sub.get(`/api/lessons/${COURSE}/rooftop-gardens-sample`)).data;
  const before = l.progress?.engaged_sec || 0;
  const act = l.activities.find((a) => a.type === "video" || a.type === "slides")?.id || null;
  await Promise.all(Array.from({ length: 12 }, (_, i) => sub.post(`/api/lessons/${l.lesson.id}/progress`, { activity_id: act, position_sec: 40 + i, engaged_sec: 10 })));
  const other = await demo("subscribed.student@demo.davenab.invalid"); // a second device = a second session
  const p = (await other.get(`/api/lessons/${COURSE}/rooftop-gardens-sample`)).data.progress;
  assert.equal(p.engaged_sec, before + 120, "no lost updates");
  assert.ok(p.position_sec >= 40 && p.position_sec <= 51, "position saved for the other device");
  assert.equal(p.media_activity_id, act);
  assert.equal((await sub.post(`/api/lessons/${l.lesson.id}/progress`, { position_sec: 1, engaged_sec: 99999 })).status, 200);
  const p2 = (await other.get(`/api/lessons/${COURSE}/rooftop-gardens-sample`)).data.progress;
  assert.ok(p2.engaged_sec <= before + 180, "one heartbeat adds at most 60 s");
});

test("privilege escalation: students can't use staff routes or give themselves roles", async () => {
  const s = await student("esc");
  for (const [m, p] of [["get", "/api/admin/stats"], ["get", "/api/admin/students"], ["get", "/api/admin/outbox"], ["get", "/api/admin/audit"],
    ["post", "/api/admin/import?dry_run=0"], ["post", `/api/admin/students/${s.id}/access`], ["post", "/api/admin/reorder"]]) {
    assert.equal((await s[m](p, m === "post" ? { scope: "academy" } : undefined)).status, 403, `${m} ${p}`);
  }
  await s.patch("/api/me", { name: "Esc", roles: ["admin"], is_demo: 1, email: "admin@demo.davenab.invalid" });
  const me = (await s.get("/api/me")).data.user;
  assert.deepEqual(me.roles, ["student"]);
  assert.equal(me.is_demo, false);
  assert.equal(me.email, s.email);
  assert.equal((await client(BASE).post("/api/auth/demo", { email: s.email })).status, 404, "demo sign-in refuses real accounts");
});

test("password reset and email links: single use, wrong kind refused, old sessions ended", async () => {
  const s = await student("rst");
  assert.equal((await client(BASE).post("/api/auth/forgot", { email: s.email }, s.ip)).status, 200);
  const token = await lastLink(s.email, "reset");
  assert.equal((await client(BASE).post("/api/auth/verify", { token })).status, 400, "reset token can't verify an email");
  assert.equal((await client(BASE).post("/api/auth/reset", { token, password: "short" }, s.ip)).status, 400);
  assert.equal((await client(BASE).post("/api/auth/reset", { token, password: "a-new-strong-pass-1" }, s.ip)).status, 200, "a refused weak password doesn't use the token");
  assert.equal((await client(BASE).post("/api/auth/reset", { token, password: "another-strong-pass-2" }, s.ip)).status, 400, "single use");
  assert.equal((await s.get("/api/me")).data.user, null, "old session signed out");
  assert.equal((await client(BASE).post("/api/auth/reset", { token: "x".repeat(43), password: "another-strong-pass-2" }, s.ip)).status, 400);
  const out = (await admin.get("/api/admin/outbox")).data.emails.find((e) => e.to_email === s.email && /password was reset/i.test(e.subject));
  assert.ok(out, "security notice sent");
});

test("two-step sign-in: setup, challenge, wrong codes, recovery code used once", async () => {
  const pw = "correct-horse-battery", s = await student("tfa", pw);
  assert.equal((await s.post("/api/me/2fa/setup", { current_password: "wrong-password-x" })).status, 401);
  const setup = (await s.post("/api/me/2fa/setup", { current_password: pw })).data;
  assert.match(setup.secret, /^[A-Z2-7]{32}$/);
  assert.equal((await s.post("/api/me/2fa/enable", { code: "000000" })).status, 400);
  const en = await s.post("/api/me/2fa/enable", { code: await totpAt(setup.secret) });
  assert.equal(en.status, 200);
  assert.equal(en.data.recovery_codes.length, 10);
  assert.equal((await s.get("/api/me")).data.user.two_factor, true);
  const c = client(BASE);
  const l1 = await c.post("/api/auth/login", { email: s.email, password: pw }, s.ip);
  assert.equal(l1.data.two_factor, true);
  assert.equal(c.cookie, "", "no session before the second step");
  assert.equal((await c.post("/api/auth/2fa", { challenge: l1.data.challenge, code: "123456" })).status, 401);
  assert.equal((await c.post("/api/auth/2fa", { challenge: "forged-challenge-value-1234567890", code: await totpAt(setup.secret) })).status, 401);
  assert.equal((await c.post("/api/auth/2fa", { challenge: l1.data.challenge, code: await totpAt(setup.secret) })).status, 200);
  assert.equal((await c.post("/api/auth/2fa", { challenge: l1.data.challenge, code: await totpAt(setup.secret) })).status, 401, "challenge single use");
  const rc = en.data.recovery_codes[0];
  const c2 = client(BASE), l2 = await c2.post("/api/auth/login", { email: s.email, password: pw }, s.ip);
  assert.equal((await c2.post("/api/auth/2fa", { challenge: l2.data.challenge, recovery_code: rc })).status, 200);
  const c3 = client(BASE), l3 = await c3.post("/api/auth/login", { email: s.email, password: pw }, s.ip);
  assert.equal((await c3.post("/api/auth/2fa", { challenge: l3.data.challenge, recovery_code: rc })).status, 401, "recovery code works once");
  const c4 = client(BASE), l4 = await c4.post("/api/auth/login", { email: s.email, password: pw }, s.ip);
  for (let i = 0; i < 5; i++) await c4.post("/api/auth/2fa", { challenge: l4.data.challenge, code: "111111" });
  assert.equal((await c4.post("/api/auth/2fa", { challenge: l4.data.challenge, code: await totpAt(setup.secret) })).status, 401, "5 wrong tries end the challenge");
});

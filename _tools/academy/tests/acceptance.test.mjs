// Acceptance tests (owner's brief, section 23). Run against a seeded local or staging Worker:
//   BASE=http://127.0.0.1:8787 STRIPE_WEBHOOK_SECRET=whsec_local_test_only node --test tests/
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { client } from "../scripts/client.mjs";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET || "whsec_local_test_only";
const COURSE = "demo-reading-sample";
const uniq = Date.now().toString(36);
const D = { free: "free.student@demo.davenab.invalid", sub: "subscribed.student@demo.davenab.invalid", expired: "expired.student@demo.davenab.invalid",
  granted: "granted.student@demo.davenab.invalid", admin: "admin@demo.davenab.invalid" };
const as = async (who) => { const c = client(BASE); const r = await c.demo(D[who]); assert.equal(r.status, 200, `demo login ${who}`); return c; };
let admin;
const lastLink = async (to, kind) => {
  const r = await admin.get("/api/admin/outbox");
  const m = r.data.emails.find((e) => e.to_email === to && e.body.includes(`/${kind}?token=`));
  assert.ok(m, `email with ${kind} link for ${to}`);
  return new URL(m.body.match(/https?:\/\/\S+/)[0].replace("#/", "")).searchParams.get("token");
};
async function registerAndVerify(email, password = "correct-horse-battery") {
  const c = client(BASE);
  const r = await c.post("/api/auth/register", { name: "Test Student", email, password, accept_terms: true });
  assert.equal(r.status, 200);
  const token = await lastLink(email, "verify");
  assert.equal((await c.post("/api/auth/verify", { token })).status, 200);
  assert.equal((await c.post("/api/auth/login", { email, password })).status, 200);
  return c;
}
let course;
before(async () => {
  admin = await as("admin");
  course = (await admin.get(`/api/courses/${COURSE}`)).data;
  assert.ok(course.course, "demo course is seeded");
});
const lessonPath = (slug) => `/api/lessons/${COURSE}/${slug}`;

test("1. a new student can register and verify their account", async () => {
  const email = `reg-${uniq}@example.test`, c = client(BASE);
  assert.equal((await c.post("/api/auth/register", { name: "New", email, password: "short", accept_terms: true })).status, 400, "weak password refused");
  assert.equal((await c.post("/api/auth/register", { name: "New", email, password: "a-strong-pass-phrase" })).status, 400, "terms required");
  const r = await c.post("/api/auth/register", { name: "New", email, password: "a-strong-pass-phrase", accept_terms: true });
  assert.equal(r.status, 200);
  assert.equal((await c.post("/api/auth/login", { email, password: "a-strong-pass-phrase" })).data.error, "unverified");
  const token = await lastLink(email, "verify");
  assert.equal((await c.post("/api/auth/verify", { token })).status, 200);
  assert.equal((await c.post("/api/auth/verify", { token })).status, 400, "token is single-use");
  assert.equal((await c.post("/api/auth/login", { email, password: "a-strong-pass-phrase" })).status, 200);
  assert.equal((await c.get("/api/me")).data.user.email, email);
  // Registering again with the same email gives the same answer (no account enumeration).
  const again = await client(BASE).post("/api/auth/register", { name: "X", email, password: "another-long-pass", accept_terms: true });
  assert.deepEqual(again.data, r.data);
});

test("2. a student can sign in, sign out and reset their password", async () => {
  const email = `reset-${uniq}@example.test`;
  const c = await registerAndVerify(email);
  assert.equal((await client(BASE).post("/api/auth/login", { email, password: "wrong-password!!" })).status, 401);
  const unknown = await client(BASE).post("/api/auth/login", { email: `nobody-${uniq}@example.test`, password: "wrong-password!!" });
  assert.equal(unknown.data.message, "That email and password don't match.", "same message for unknown email");
  const other = client(BASE);
  assert.equal((await other.post("/api/auth/forgot", { email })).status, 200);
  const token = await lastLink(email, "reset");
  assert.equal((await other.post("/api/auth/reset", { token, password: "brand-new-password-1" })).status, 200);
  assert.equal((await c.get("/api/me")).data.user, null, "old sessions are signed out after a reset");
  assert.equal((await other.post("/api/auth/login", { email, password: "brand-new-password-1" })).status, 200);
  assert.equal((await other.post("/api/auth/logout", {})).status, 200);
  assert.equal((await other.get("/api/me")).data.user, null);
});

test("3. a free student cannot open premium lessons but can open free previews", async () => {
  const c = await as("free");
  assert.equal((await c.get(lessonPath("welcome-sample"))).status, 200);
  const r = await c.get(lessonPath("rooftop-gardens-sample"));
  assert.equal(r.status, 403);
  assert.equal((await client(BASE).get(lessonPath("rooftop-gardens-sample"))).status, 401, "visitors too");
  assert.equal((await c.post(`/api/activities/${course.modules[1].lessons[0].id}/attempts`, { answers: {} })).status, 404);
});

test("4. entitled students can open the right course (subscription and manual access)", async () => {
  for (const who of ["sub", "granted"]) {
    const r = await (await as(who)).get(lessonPath("rooftop-gardens-sample"));
    assert.equal(r.status, 200, who);
    const json = JSON.stringify(r.data.activities);
    assert.ok(!/"answer"\s*:/.test(json) && !/"explanation"\s*:/.test(json), "answer keys never sent before submitting");
  }
});

test("5. students cannot read or change other students' private data", async () => {
  const a = await as("sub"), b = await as("granted");
  const L = (await a.get(lessonPath("rooftop-gardens-sample"))).data;
  const note = await a.post("/api/notes", { lesson_id: L.lesson.id, body: `private note ${uniq}` });
  assert.equal(note.status, 200);
  assert.equal((await b.patch(`/api/notes/${note.data.id}`, { body: "hacked" })).status, 404);
  assert.equal((await b.del(`/api/notes/${note.data.id}`)).status, 404);
  assert.ok(!(await b.get("/api/notes")).data.notes.some((n) => n.id === note.data.id));
  const reading = L.activities.find((x) => x.type === "reading");
  const hl = await a.post("/api/highlights", { activity_id: reading.id, start: 0, end: 8 });
  assert.equal((await b.del(`/api/highlights/${hl.data.id}`)).status, 404);
  assert.ok(!(await b.get(lessonPath("rooftop-gardens-sample"))).data.highlights.some((h) => h.id === hl.data.id));
  assert.equal((await b.get("/api/admin/students")).status, 403, "students can't use admin routes");
  await a.del(`/api/highlights/${hl.data.id}`);
});

test("6-7. progress survives sign-out and the student can resume a lesson", async () => {
  let c = await as("sub");
  const L = (await c.get(lessonPath("welcome-sample"))).data;
  const vid = L.activities.find((a) => a.type === "video");
  assert.equal((await c.post(`/api/lessons/${L.lesson.id}/progress`, { activity_id: vid.id, position_sec: 4.5, engaged_sec: 20 })).status, 200);
  assert.equal((await c.post(`/api/lessons/${L.lesson.id}/progress`, { activity_id: vid.id, position_sec: 6, engaged_sec: 5000 })).status, 200, "huge heartbeat is capped");
  await c.post("/api/auth/logout", {});
  c = await as("sub");
  const again = (await c.get(lessonPath("welcome-sample"))).data;
  assert.equal(again.progress.media_activity_id, vid.id);
  assert.equal(again.progress.position_sec, 6);
  assert.ok(again.progress.engaged_sec <= 20 + 60, "engagement is capped per heartbeat");
  const dash = (await c.get("/api/dashboard")).data;
  assert.equal(dash.continue.slug, COURSE);
});

test("8. reading highlights persist and are tied to the passage version", async () => {
  const c = await as("granted");
  const L = (await c.get(lessonPath("rooftop-gardens-sample"))).data;
  const reading = L.activities.find((x) => x.type === "reading");
  assert.equal((await c.post("/api/highlights", { activity_id: reading.id, start: 50, end: 10 })).status, 400);
  assert.equal((await c.post("/api/highlights", { activity_id: reading.id, start: 0, end: 999999 })).status, 400);
  const r = await c.post("/api/highlights", { activity_id: reading.id, start: 3, end: 14 });
  assert.equal(r.status, 200);
  assert.equal(r.data.quote, "many large ", "quote comes from the server's copy of the passage");
  const after = (await c.get(lessonPath("rooftop-gardens-sample"))).data;
  const h = after.highlights.find((x) => x.id === r.data.id);
  assert.equal(h.passage_hash, reading.data.passage_hash);
  assert.equal((await c.del(`/api/highlights/${r.data.id}`)).status, 200);
});

test("9. notes and bookmarks persist", async () => {
  const c = await as("granted");
  const L = (await c.get(lessonPath("welcome-sample"))).data;
  const n = await c.post("/api/notes", { lesson_id: L.lesson.id, body: `remember skimming ${uniq}`, video_ts: 3 });
  assert.equal((await c.patch(`/api/notes/${n.data.id}`, { body: `edited ${uniq}` })).status, 200);
  assert.ok((await c.get(`/api/notes?q=${uniq}`)).data.notes.some((x) => x.body === `edited ${uniq}`), "search finds it");
  assert.equal((await c.post("/api/bookmarks", { lesson_id: L.lesson.id, activity_id: L.activities[0].id, video_ts: 3 })).status, 200);
  assert.equal((await c.post("/api/bookmarks", { lesson_id: L.lesson.id, activity_id: L.activities[0].id, video_ts: 3 })).status, 200, "duplicate is ignored");
  const bms = (await c.get("/api/bookmarks")).data.bookmarks.filter((b) => b.lesson_slug === "welcome-sample" && b.video_ts === 3);
  assert.equal(bms.length, 1);
  await c.del(`/api/bookmarks/${bms[0].id}`);
  await c.del(`/api/notes/${n.data.id}`);
});

test("10. quiz answers and results are saved and graded on the server", async () => {
  const c = await as("granted");
  const L = (await c.get(lessonPath("rooftop-gardens-sample"))).data;
  const reading = L.activities.find((x) => x.type === "reading");
  assert.equal((await c.put(`/api/activities/${reading.id}/answers`, { answers: { r1: "TRUE" } })).status, 200);
  assert.equal((await c.get(lessonPath("rooftop-gardens-sample"))).data.saved_answers[reading.id].r1, "TRUE");
  const answers = { r1: "true", r2: "FALSE", r3: "TRUE", r4: "cost", r5: { p1: "D: The growth of rooftop gardens", p2: "C: The effect on temperature", p3: "A: Why gardens are hard to add", p4: "B: Government support" }, r6: "Patchy ", r7: "two grants here" };
  const r = await c.post(`/api/activities/${reading.id}/attempts`, { answers });
  assert.equal(r.status, 200);
  assert.equal(r.data.max, 10);
  assert.equal(r.data.score, 8, "r3 wrong; r7 over the word limit");
  const after = (await c.get(lessonPath("rooftop-gardens-sample"))).data;
  assert.equal(after.last_attempts[reading.id].score, 8);
  assert.equal((await c.post(`/api/lessons/${L.lesson.id}/complete`, {})).status, 200, "required activity done, lesson can be completed");
});

test("11 & 13. expired or revoked access blocks premium lessons without deleting progress; admins grant and revoke", async () => {
  const exp = await as("expired");
  assert.equal((await exp.get(lessonPath("rooftop-gardens-sample"))).status, 403);
  const email = `grant-${uniq}@example.test`;
  const s = await registerAndVerify(email);
  const id = (await s.get("/api/me")).data.user.id;
  assert.equal((await s.get(lessonPath("rooftop-gardens-sample"))).status, 403);
  const g = await admin.post(`/api/admin/students/${id}/access`, { scope: "course", course: COURSE, source: "complimentary", note: "test" });
  assert.equal(g.status, 200);
  const L = (await s.get(lessonPath("rooftop-gardens-sample"))).data;
  await s.post(`/api/lessons/${L.lesson.id}/progress`, { position_sec: 0, engaged_sec: 30 });
  await s.post("/api/notes", { lesson_id: L.lesson.id, body: "kept after access ends" });
  assert.equal((await admin.post(`/api/admin/entitlements/${g.data.id}/revoke`, {})).status, 200);
  assert.equal((await s.get(lessonPath("rooftop-gardens-sample"))).status, 403);
  const exportRes = await s.get("/api/me/export");
  const data = exportRes.data;
  assert.ok(data.lesson_progress.some((p) => p.lesson_id === L.lesson.id), "progress kept");
  assert.ok(data.notes.some((n) => n.body === "kept after access ends"), "notes kept");
  const log = (await admin.get("/api/admin/audit?limit=50")).data.entries;
  assert.ok(log.some((e) => e.action === "access.grant") && log.some((e) => e.action === "access.revoke"), "audit log records both");
});

test("12. administrators can create and edit courses, modules, lessons and activities", async () => {
  const s = `admin-test-${uniq}`;
  const c = await admin.post("/api/admin/courses", { slug: s, title: "Admin test course" });
  assert.equal(c.status, 200);
  assert.equal((await admin.patch(`/api/admin/courses/${c.data.id}`, { title: "Edited title" })).status, 200);
  const m = await admin.post(`/api/admin/courses/${c.data.id}/modules`, { slug: "m1", title: "Module" });
  const l = await admin.post(`/api/admin/modules/${m.data.id}/lessons`, { slug: "l1", title: "Lesson" });
  assert.equal((await admin.put(`/api/admin/lessons/${l.data.id}/activities`, { slug: "q", type: "questions", data: { questions: [{ id: "a", type: "mcq", prompt: "?", options: ["x", "y"], answer: "z" }] } })).status, 400, "invalid answer key refused");
  assert.equal((await admin.put(`/api/admin/lessons/${l.data.id}/activities`, { slug: "t", type: "text", title: "Text", data: { body: "Hello" } })).status, 200);
  const tree = (await admin.get(`/api/admin/courses/${c.data.id}`)).data;
  assert.equal(tree.course.title, "Edited title");
  assert.equal(tree.modules[0].lessons[0].activities[0].slug, "t");
  const stu = await as("free");
  assert.equal((await stu.patch(`/api/admin/courses/${c.data.id}`, { title: "x" })).status, 403);
});

test("14-15. imports support dry runs and re-imports don't create duplicates", async () => {
  const s = `import-test-${uniq}`;
  const m = { manifest_version: 1, course: { slug: s, title: "Import test" }, modules: [{ slug: "m", title: "M", lessons: [
    { slug: "a", title: "A", activities: [{ slug: "t", type: "text", data: { body: "one" } }] }, { slug: "b", title: "B", activities: [] }] }] };
  const bad = await admin.post("/api/admin/import", { ...m, course: { slug: "Bad Slug" } });
  assert.equal(bad.status, 422);
  const dry = await admin.post("/api/admin/import", m);
  assert.equal(dry.data.dry_run, true);
  assert.equal(dry.data.plan.lessons.create, 2);
  assert.ok(!(await admin.get("/api/admin/courses")).data.courses.some((c) => c.slug === s), "dry run changed nothing");
  const first = await admin.post("/api/admin/import?dry_run=0", m);
  assert.equal(first.status, 200);
  const second = await admin.post("/api/admin/import?dry_run=0", m);
  assert.equal(second.data.plan.lessons.unchanged, 2);
  assert.equal(second.data.plan.lessons.create, 0);
  const tree = (await admin.get(`/api/admin/courses/${first.data.course_id}`)).data;
  assert.equal(tree.modules.length, 1);
  assert.equal(tree.modules[0].lessons.length, 2);
  assert.equal(tree.course.status, "draft", "imports are never published automatically");
  m.modules[0].lessons[0].activities[0].data.body = "two";
  const third = await admin.post("/api/admin/import?dry_run=0", m);
  assert.equal(third.data.plan.activities.update, 1);
});

test("16. unpublished courses and lessons stay hidden from students", async () => {
  const c = await as("sub");
  assert.equal((await c.get("/api/courses/demo-unpublished-sample")).status, 404);
  assert.ok(!(await c.get("/api/catalogue")).data.courses.some((x) => x.slug === "demo-unpublished-sample"));
  assert.ok([403, 404].includes((await c.get(lessonPath("draft-lesson-sample"))).status));
  assert.equal((await admin.get(lessonPath("draft-lesson-sample"))).status, 200, "admins can preview drafts");
});

test("17. premium resources can't be downloaded without access", async () => {
  const list = (await admin.get("/api/resources")).data.resources;
  const prem = list.find((r) => r.slug === "sample-worksheet"), free = list.find((r) => r.slug === "sample-study-guide");
  assert.equal((await client(BASE).get(`/api/resources/${prem.id}/download`)).status, 401);
  assert.equal((await (await as("free")).get(`/api/resources/${prem.id}/download`)).status, 403);
  assert.equal((await (await as("expired")).get(`/api/resources/${prem.id}/download`)).status, 403);
  const ok = await (await as("sub")).get(`/api/resources/${prem.id}/download`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "private, no-store");
  assert.equal(new TextDecoder().decode(ok.data.slice(0, 5)), "%PDF-");
  // Premium PDFs carry the student's watermark: the file served differs from the uploaded original, while a free
  // resource comes back byte for byte (a silent fail-open would serve the untouched original).
  const orig = readFileSync(new URL("../seed/media/sample-worksheet.pdf", import.meta.url));
  assert.ok(!Buffer.from(ok.data).equals(orig), "premium PDF is watermarked, not the untouched original");
  const freeDl = await client(BASE).get(`/api/resources/${free.id}/download`);
  assert.ok(Buffer.from(freeDl.data).equals(readFileSync(new URL("../seed/media/sample-study-guide.pdf", import.meta.url))), "free resource is served unchanged");
  assert.equal((await client(BASE).get(`/api/resources/${free.id}/download`)).status, 200, "free resource is open");
  // Private media: premium video blocked for visitors unless it is used by a free preview lesson.
  const L = (await (await as("sub")).get(lessonPath("welcome-sample"))).data;
  const mediaId = L.activities.find((a) => a.type === "video").data.media;
  const vid = await client(BASE).get(`/api/media/${mediaId}`, { headers: { Range: "bytes=0-99" } });
  assert.equal(vid.status, 206, "preview video streams with byte ranges");
  assert.equal(vid.data.length, 100);
});

test("security: media used only by a draft lesson, or by nothing, stays locked for entitled students", async () => {
  const tree = (await admin.get(`/api/admin/courses/${course.course.id}`)).data;
  const mod = tree.modules.find((m) => m.status === "published");
  const up = async () => { const fd = new FormData(); fd.set("file", new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }), "x.png");
    fd.set("kind", "media"); fd.set("course_id", course.course.id); const r = await admin.post("/api/admin/files", fd); assert.equal(r.status, 200); return r.data.media_id; };
  const orphan = await up(), drafted = await up();
  const sub = await as("sub");
  assert.equal((await sub.get(`/api/media/${orphan}`)).status, 403, "file used by no lesson is locked");
  const l = await admin.post(`/api/admin/modules/${mod.id}/lessons`, { slug: `draft-media-${uniq}`, title: "Draft with media" });
  assert.equal(l.status, 200);
  assert.equal((await admin.put(`/api/admin/lessons/${l.data.id}/activities`, { slug: "img", type: "image", title: "Image", data: { media: drafted, alt: "x" } })).status, 200);
  assert.equal((await sub.get(`/api/media/${drafted}`)).status, 403, "file used only by a draft lesson is locked");
  assert.equal((await admin.get(`/api/media/${drafted}`)).status, 200, "staff can still preview it");
  assert.equal((await admin.patch(`/api/admin/lessons/${l.data.id}`, { status: "published" })).status, 200);
  assert.equal((await sub.get(`/api/media/${drafted}`)).status, 200, "opens once the lesson is published");
  assert.equal((await (await as("free")).get(`/api/media/${drafted}`)).status, 403, "still locked for a free student (not a preview lesson)");
  assert.equal((await admin.patch(`/api/admin/lessons/${l.data.id}`, { status: "draft" })).status, 200);
});

test("security: changing the sign-in email signs the account out everywhere and cancels older links", async () => {
  const email = `move-${uniq}@example.test`, newEmail = `moved-${uniq}@example.test`, pw = "correct-horse-battery";
  const a = await registerAndVerify(email, pw);
  const b = client(BASE);
  assert.equal((await b.post("/api/auth/login", { email, password: pw })).status, 200);
  assert.equal((await client(BASE).post("/api/auth/forgot", { email })).status, 200);
  const oldReset = await lastLink(email, "reset");
  assert.equal((await a.post("/api/me/email", { current_password: pw, new_email: newEmail })).status, 200);
  assert.ok((await b.get("/api/me")).data.user, "still signed in until the change is confirmed");
  const token = await lastLink(newEmail, "confirm-email");
  assert.equal((await client(BASE).post("/api/auth/confirm-email", { token })).status, 200);
  assert.equal((await a.get("/api/me")).data.user, null, "session A signed out");
  assert.equal((await b.get("/api/me")).data.user, null, "session B signed out");
  assert.equal((await client(BASE).post("/api/auth/reset", { token: oldReset, password: "another-new-password-1" })).status, 400, "reset link sent to the old address no longer works");
  assert.equal((await client(BASE).post("/api/auth/login", { email, password: pw })).status, 401, "old address no longer signs in");
  assert.equal((await client(BASE).post("/api/auth/login", { email: newEmail, password: pw })).status, 200, "new address signs in");
});

test("19. Stripe webhooks are verified and processed once (test mode)", async () => {
  const email = `pay-${uniq}@example.test`;
  const s = await registerAndVerify(email);
  const userId = (await s.get("/api/me")).data.user.id;
  const prod = (await admin.get("/api/admin/products")).data.products.find((p) => p.slug === "demo-course-subscription");
  const sign = (body) => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${createHmac("sha256", WHSEC).update(`${t}.${body}`).digest("hex")}`; };
  const event = (id, type, obj) => JSON.stringify({ id, type, livemode: false, data: { object: obj } });
  const sub = { id: `sub_${uniq}`, object: "subscription", customer: `cus_${uniq}`, status: "active", cancel_at_period_end: false,
    current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, metadata: { user_id: userId, product_id: prod.id } };
  const body1 = event(`evt_a_${uniq}`, "customer.subscription.created", sub);
  const hook = client(BASE);
  assert.equal((await hook.raw("POST", "/api/stripe/webhook", body1, { headers: { "Stripe-Signature": "t=1,v1=bad" } })).status, 400, "unsigned/forged events refused");
  assert.equal((await hook.raw("POST", "/api/stripe/webhook", body1, { headers: { "Stripe-Signature": sign(body1 + "x") } })).status, 400, "tampered body refused");
  const ok = await hook.raw("POST", "/api/stripe/webhook", body1, { headers: { "Stripe-Signature": sign(body1) } });
  assert.equal(ok.status, 200);
  assert.equal((await s.get(lessonPath("rooftop-gardens-sample"))).status, 200, "subscription unlocks the course");
  const dup = await hook.raw("POST", "/api/stripe/webhook", body1, { headers: { "Stripe-Signature": sign(body1) } });
  assert.equal(dup.data.duplicate, true, "same event processed once");
  const body2 = event(`evt_b_${uniq}`, "customer.subscription.deleted", { ...sub, status: "canceled" });
  assert.equal((await hook.raw("POST", "/api/stripe/webhook", body2, { headers: { "Stripe-Signature": sign(body2) } })).status, 200);
  assert.equal((await s.get(lessonPath("rooftop-gardens-sample"))).status, 403, "cancelled subscription ends access");
  const bill = (await s.get("/api/billing")).data;
  assert.equal(bill.enabled, false, "checkout stays off without a test key");
  assert.equal((await s.post("/api/billing/checkout", { product: "demo-course-subscription" })).status, 503);
});

test("security: CSRF header, origin check, headers and rate limiting", async () => {
  const r1 = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(r1.status, 403, "missing X-DNA header refused");
  const r2 = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", "X-DNA": "1", Origin: "https://evil.example" }, body: "{}" });
  assert.equal(r2.status, 403, "cross-origin request refused");
  const page = await fetch(`${BASE}/`);
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  const c = client(BASE), email = `limit-${uniq}@example.test`;
  const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await c.post("/api/auth/login", { email, password: "wrong-password-x" })).status);
  assert.ok(codes.includes(429), "repeated failed logins are rate limited");
});

test("account: profile, onboarding, change password and deletion request", async () => {
  const email = `acct-${uniq}@example.test`;
  const s = await registerAndVerify(email);
  assert.equal((await s.post("/api/me/onboarding", { purpose: "ielts", exam: "ielts-academic", target_band: 7, skills: ["reading", "hacking"] })).status, 200);
  const me = (await s.get("/api/me")).data.user;
  assert.deepEqual(me.onboarding.skills, ["reading"]);
  assert.equal((await s.post("/api/me/password", { current_password: "nope-nope-nope", new_password: "another-good-one-2" })).status, 401);
  assert.equal((await s.post("/api/me/password", { current_password: "correct-horse-battery", new_password: "another-good-one-2" })).status, 200);
  assert.equal((await s.post("/api/me/delete", { current_password: "another-good-one-2" })).status, 200);
  assert.equal((await client(BASE).post("/api/auth/login", { email, password: "another-good-one-2" })).status, 401, "closed account can't sign in");
  const reqs = (await admin.get("/api/admin/data-requests")).data.requests;
  const dr = reqs.find((r) => r.email === email);
  assert.ok(dr);
  assert.equal((await admin.post(`/api/admin/data-requests/${dr.id}/complete`, {})).status, 200);
  assert.ok(!(await admin.get(`/api/admin/students?q=${encodeURIComponent(email)}`)).data.students.length, "account removed");
});

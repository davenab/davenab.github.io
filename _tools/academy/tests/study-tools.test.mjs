// Regression tests for the study tools added with the premium student experience (Dec 2026):
// Mistake Review Centre, question-type performance, vocabulary, study planner, preferences, search, lesson reports.
// Pure rules are tested directly; the API is tested against the seeded local Worker (scripts/test-local.sh).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { client } from "../scripts/client.mjs";
import { questionCategory, performanceLevel, buildPlan, cleanPlanSettings, mistakesFromAttempt } from "../src/lib/practice.js";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const uniq = "s" + Date.now().toString(36);
let admin;
const demo = async (email) => { const c = client(BASE); assert.equal((await c.demo(email)).status, 200); return c; };
const ipOf = (tag) => ({ headers: { "CF-Connecting-IP": `203.0.113.${(tag.length * 41 + tag.charCodeAt(0)) % 250}` } });
async function student(tag) {
  const email = `${tag}-${uniq}@example.test`.toLowerCase(), password = "correct-horse-battery", c = client(BASE), ip = ipOf(tag);
  assert.equal((await c.post("/api/auth/register", { name: "Study " + tag, email, password, accept_terms: true }, ip)).status, 200);
  const m = (await admin.get("/api/admin/outbox")).data.emails.find((e) => e.to_email === email && e.body.includes("/verify?token="));
  const token = new URL(m.body.match(/https?:\/\/\S+/)[0].replace("#/", "")).searchParams.get("token");
  assert.equal((await c.post("/api/auth/verify", { token }, ip)).status, 200);
  assert.equal((await c.post("/api/auth/login", { email, password }, ip)).status, 200);
  return c;
}
let course, actId, lessonId;
before(async () => {
  admin = await demo("admin@demo.davenab.invalid");
  const slug = "study-" + uniq;
  const m = { manifest_version: 1, course: { slug, title: "Study " + slug, is_free: true }, modules: [{ slug: "m1", title: "Module one", lessons: [
    { slug: "l1", title: "Lesson one", est_minutes: 20, activities: [{ slug: "r1", type: "reading", title: "R", data: { passage: "Alpha beta.\n\nGamma delta.",
      questions: [{ id: "q1", type: "tfng", prompt: "Alpha comes first.", answer: "TRUE", explanation: "WHY-Q1" },
        { id: "q2", type: "matching", prompt: "Choose the correct heading for each paragraph.", options: ["A", "B"], items: [{ id: "i1", text: "Paragraph 1", answer: "B" }] },
        { id: "q3", type: "gap", prompt: "Complete the summary.", answer: "delta", explanation: "WHY-Q3" }] } }] },
    { slug: "l2", title: "Lesson two", est_minutes: 30, activities: [{ slug: "t", type: "text", title: "T", data: { body: "Hi" } }] }] }] };
  const r = await admin.post("/api/admin/import?dry_run=0", m);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  course = (await admin.get(`/api/admin/courses/${r.data.course_id}`)).data;
  await admin.patch(`/api/admin/courses/${course.course.id}`, { status: "published" });
  await admin.patch(`/api/admin/modules/${course.modules[0].id}`, { status: "published" });
  for (const l of course.modules[0].lessons) await admin.patch(`/api/admin/lessons/${l.id}`, { status: "published" });
  lessonId = course.modules[0].lessons[0].id;
  actId = course.modules[0].lessons[0].activities[0].id;
});

// ---------- pure rules ----------
test("question categories: types, wording and an optional manifest category", () => {
  assert.equal(questionCategory({ type: "tfng" }), "tfng");
  assert.equal(questionCategory({ type: "matching", prompt: "Choose the correct heading" }), "matching-headings");
  assert.equal(questionCategory({ type: "matching", prompt: "Which paragraph contains" }), "matching-information");
  assert.equal(questionCategory({ type: "gap", prompt: "Complete the summary" }), "summary");
  assert.equal(questionCategory({ type: "gap", prompt: "Complete the sentence" }), "sentence");
  assert.equal(questionCategory({ type: "short", category: "summary" }), "summary");
});
test("performance: fewer than 5 marked answers is 'insufficient', never 'focus'", () => {
  assert.equal(performanceLevel(0, 4), "insufficient");
  assert.equal(performanceLevel(4, 5), "strong");
  assert.equal(performanceLevel(3, 5), "developing");
  assert.equal(performanceLevel(1, 5), "focus");
});
test("planner: deterministic, respects study days and exam date, never drops a long lesson", () => {
  const lessons = [{ slug: "a", minutes: 20 }, { slug: "b", minutes: 90 }, { slug: "c" }];
  const s = { days: ["mon", "thu"], weekly_minutes: 60, exam_date: "2027-01-01" };
  const p1 = buildPlan(s, lessons, "2026-12-20"), p2 = buildPlan(s, lessons, "2026-12-20");
  assert.deepEqual(p1, p2);
  const days = p1.weeks.flatMap((w) => w.days);
  assert.ok(days.every((d) => [1, 4].includes(new Date(d.date + "T00:00:00Z").getUTCDay())), "only Mondays and Thursdays");
  assert.equal(days.flatMap((d) => d.lessons).length, 3, "every lesson scheduled, including the 90-minute one");
  assert.equal(p1.total_minutes, 125, "lessons with no time count as 15 minutes");
  assert.equal(p1.fits_before_exam, true);
  assert.equal(buildPlan({ ...s, exam_date: "2026-12-22" }, lessons, "2026-12-20").fits_before_exam, false);
});
test("planner settings are cleaned (no invalid bands, days or minutes)", () => {
  const s = cleanPlanSettings({ days: ["mon", "funday"], weekly_minutes: 5, target_band: 6.3, exam_date: "next week", goals: ["  write an essay ", 7, ""] });
  assert.deepEqual(s, { exam_date: null, target_band: null, days: ["mon"], weekly_minutes: 150, goals: ["write an essay"] });
});
test("mistakes come only from a graded attempt and include the key only for wrong answers", () => {
  const act = { data: JSON.stringify({ questions: [{ id: "q1", type: "tfng", prompt: "P", answer: "TRUE", explanation: "E" }, { id: "q2", type: "gap", prompt: "G", answer: "x" }] }) };
  const m = mistakesFromAttempt(act, { q1: "FALSE", q2: "x" });
  assert.equal(m.length, 1);
  assert.equal(m[0].answer, "TRUE"); assert.equal(m[0].given, "FALSE"); assert.equal(m[0].explanation, "E");
});

// ---------- API ----------
test("study tools need a signed-in student", async () => {
  const anon = client(BASE);
  for (const p of ["/api/practice", "/api/vocab", "/api/plan", "/api/home", "/api/search?q=ab", "/api/study/prefs"]) assert.equal((await anon.get(p)).status, 401, p);
  assert.equal((await anon.post("/api/support/report", { message: "hello there" })).status, 401);
});

test("Mistake review: wrong answers appear only after submitting, with key and explanation, private to the student", async () => {
  const a = await student("mistA"), b = await student("mistB");
  assert.equal((await a.get(`/api/lessons/${course.course.slug}/l1`)).status, 200);
  assert.equal((await a.get("/api/practice")).data.mistakes.length, 0, "nothing before a submission");
  await a.put(`/api/activities/${actId}/answers`, { answers: { q1: "FALSE" } });
  assert.equal((await a.get("/api/practice")).data.mistakes.length, 0, "saved (unsubmitted) answers reveal nothing");
  assert.equal((await a.post(`/api/activities/${actId}/attempts`, { answers: { q1: "FALSE", q2: { i1: "A" }, q3: "delta" } })).status, 200);
  const p = (await a.get("/api/practice")).data;
  const q1 = p.mistakes.find((m) => m.question_id === "q1"), q2 = p.mistakes.find((m) => m.question_id === "q2");
  assert.equal(p.mistakes.length, 2);
  assert.equal(q1.answer, "TRUE"); assert.equal(q1.given, "FALSE"); assert.equal(q1.explanation, "WHY-Q1"); assert.equal(q1.category, "tfng");
  assert.equal(q2.category, "matching-headings"); assert.equal(q2.items[0].answer, "B");
  assert.equal(q1.lesson.slug, "l1"); assert.equal(q1.module.title, "Module one");
  const tf = p.performance.find((x) => x.category === "tfng");
  assert.equal(tf.answers, 1); assert.equal(tf.level, "insufficient");
  assert.equal(p.performance.find((x) => x.category === "summary").got, 1);
  // isolation: another student sees nothing and can't mark this student's questions
  assert.equal((await b.get("/api/practice")).data.mistakes.length, 0);
  assert.equal((await b.post("/api/mistakes/status", { activity_id: actId, question_id: "q1", status: "mastered" })).status, 404);
  // marking
  assert.equal((await a.post("/api/mistakes/status", { activity_id: actId, question_id: "q1", status: "nonsense" })).status, 400);
  assert.equal((await a.post("/api/mistakes/status", { activity_id: actId, question_id: "q1", status: "mastered" })).status, 200);
  assert.equal((await a.get("/api/practice")).data.mistakes.find((m) => m.question_id === "q1").status, "mastered");
  assert.equal((await a.get("/api/home")).data.mistakes_open, 1);
  // a correct new attempt clears the mistakes
  await a.post(`/api/activities/${actId}/attempts`, { answers: { q1: "TRUE", q2: { i1: "B" }, q3: "delta" } });
  assert.equal((await a.get("/api/practice")).data.mistakes.length, 0);
});

test("Mistake review: no answer keys from lessons the student can no longer open", async () => {
  const a = await student("mistC");
  await a.get(`/api/lessons/${course.course.slug}/l1`);
  await a.post(`/api/activities/${actId}/attempts`, { answers: { q1: "FALSE" } });
  assert.ok((await a.get("/api/practice")).data.mistakes.length > 0);
  await admin.patch(`/api/admin/lessons/${lessonId}`, { status: "draft" });
  try {
    const p = (await a.get("/api/practice")).data;
    assert.equal(p.mistakes.length, 0); assert.equal(p.skipped, 1);
    assert.ok(!JSON.stringify(p).includes("WHY-Q1"));
  } finally { await admin.patch(`/api/admin/lessons/${lessonId}`, { status: "published" }); }
});

test("Vocabulary: add, edit, status, search; private to each student; locked lessons refused", async () => {
  const a = await student("vocA"), b = await student("vocB");
  assert.equal((await a.post("/api/vocab", { term: "" })).status, 400);
  const r = await a.post("/api/vocab", { term: "mitigate", meaning: "make less severe", example: "Trees mitigate heat.", lesson_id: lessonId });
  assert.equal(r.status, 200);
  const list = (await a.get("/api/vocab?q=mitig")).data.words;
  assert.equal(list.length, 1); assert.equal(list[0].lesson_slug, "l1"); assert.equal(list[0].status, "new");
  assert.equal((await a.patch(`/api/vocab/${r.data.id}`, { status: "known", note: "C1 word" })).status, 200);
  assert.equal((await a.get("/api/vocab")).data.words[0].status, "known");
  assert.equal((await a.patch(`/api/vocab/${r.data.id}`, { status: "bogus" })).status, 400);
  assert.equal((await b.get("/api/vocab")).data.words.length, 0);
  assert.equal((await b.patch(`/api/vocab/${r.data.id}`, { term: "x" })).status, 404);
  assert.equal((await b.del(`/api/vocab/${r.data.id}`)).status, 404);
  const sub = await demo("free.student@demo.davenab.invalid");
  const draft = (await admin.get("/api/admin/courses")).data.courses.find((c) => c.slug === "demo-reading-sample");
  const dl = (await admin.get(`/api/admin/courses/${draft.id}`)).data.modules.flatMap((m) => m.lessons);
  const locked = dl.find((l) => l.status === "published" && !l.is_preview), unpublished = dl.find((l) => l.status !== "published");
  assert.equal((await sub.post("/api/vocab", { term: "x", lesson_id: locked.id })).status, 403, "premium lesson without access");
  assert.equal((await sub.post("/api/vocab", { term: "x", lesson_id: unpublished.id })).status, 403, "draft lesson");
  const exp = await a.get("/api/me/export");
  const ex = exp.data instanceof Uint8Array ? JSON.parse(new TextDecoder().decode(exp.data)) : exp.data;
  assert.ok(ex.vocabulary.some((w) => w.term === "mitigate"), "export includes vocabulary");
  assert.equal((await a.del(`/api/vocab/${r.data.id}`)).status, 200);
});

test("Study planner: saved settings give the same plan; remaining lessons only", async () => {
  const a = await student("planA");
  await a.get(`/api/lessons/${course.course.slug}/l1`);
  const put = await a.put("/api/plan", { days: ["tue", "sat"], weekly_minutes: 120, target_band: 7, exam_date: "2030-01-01" });
  assert.equal(put.status, 200);
  const g = (await a.get("/api/plan")).data;
  assert.equal(g.saved, true); assert.deepEqual(g.settings.days, ["tue", "sat"]); assert.equal(g.settings.target_band, 7);
  assert.equal(g.weeks.flatMap((w) => w.days.flatMap((d) => d.lessons)).length, 2);
  assert.equal(g.fits_before_exam, true);
  await a.post(`/api/lessons/${lessonId}/complete`).catch(() => {});
  await a.post(`/api/activities/${actId}/attempts`, { answers: { q1: "TRUE" } });
  await a.post(`/api/lessons/${lessonId}/complete`);
  assert.equal((await a.get("/api/plan")).data.weeks.flatMap((w) => w.days.flatMap((d) => d.lessons)).length, 1, "completed lessons drop out");
});

test("Preferences: only known keys and values are stored", async () => {
  const a = await student("prefA");
  const r = await a.put("/api/study/prefs", { reading_size: "xl", playback_rate: 1.5, reminders: "weekly", admin: true, reading_size_x: "huge", weekly_minutes: 99999 });
  assert.equal(r.status, 200);
  assert.deepEqual((await a.get("/api/study/prefs")).data.prefs, { reading_size: "xl", playback_rate: 1.5, reminders: "weekly" });
});

test("Search: never lists draft lessons; premium lessons are locked with no summary", async () => {
  const free = await demo("free.student@demo.davenab.invalid");
  const s1 = (await free.get("/api/search?q=Unpublished")).data.results;
  assert.equal(s1.lessons.length, 0, "draft lesson title must not appear");
  const s2 = (await free.get("/api/search?q=Rooftop")).data.results;
  const l = s2.lessons.find((x) => x.slug === "rooftop-gardens-sample");
  assert.ok(l, "published premium lesson is listed"); assert.equal(l.locked, true); assert.equal(l.summary, "");
  const sub = await demo("subscribed.student@demo.davenab.invalid");
  assert.equal((await sub.get("/api/search?q=Rooftop")).data.results.lessons.find((x) => x.slug === "rooftop-gardens-sample").locked, false);
  assert.deepEqual((await sub.get("/api/search?q=a")).data.results, {}, "one letter returns nothing");
});

test("Lesson reports: linked to a visible lesson, readable by staff only", async () => {
  const a = await student("repA");
  assert.equal((await a.post("/api/support/report", { kind: "lesson", message: "x" })).status, 400, "too short");
  const r = await a.post("/api/support/report", { kind: "lesson", message: "Video stops at 2:10", course: course.course.slug, lesson: "l1" });
  assert.equal(r.status, 200); assert.equal(r.data.linked, true);
  assert.equal((await a.get("/api/admin/reports")).status, 403);
  assert.ok((await admin.get("/api/admin/reports")).data.reports.some((x) => x.message === "Video stops at 2:10" && x.lesson_slug === "l1"));
});

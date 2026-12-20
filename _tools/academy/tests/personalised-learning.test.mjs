// Personalised learning (Dec 2026): learning profile, My IELTS Roadmap, Vocabulary Studio, spaced repetition,
// practice modes. Pure rules use an explicit clock; API tests move the server clock with x-test-clock, which only
// local development honours (scripts/test-local.sh sets TEST_CLOCK=on).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { client } from "../scripts/client.mjs";
import { schedule, cardStatus, isDifficult, clozeFor, normAnswer, LADDER_DAYS } from "../src/lib/srs.js";
import { cleanProfile, buildRoadmap, trackPlan, materialChange } from "../src/lib/roadmap.js";
import { buildMcq, buildContext, sentenceAround } from "../src/routes/learning.js";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const uniq = "p" + Date.now().toString(36);
const DAY = 86400000, T0 = Date.parse("2027-01-04T09:00:00Z");
let admin, course, actId, lessonId, lesson2Id;
const demo = async (email) => { const c = client(BASE); assert.equal((await c.demo(email)).status, 200); return c; };
const ipOf = (tag) => `198.51.100.${(tag.length * 37 + tag.charCodeAt(0) * 3) % 250}`;
async function student(tag) {
  const email = `${tag}-${uniq}@example.test`.toLowerCase(), password = "correct-horse-battery", c = client(BASE), headers = { "CF-Connecting-IP": ipOf(tag) };
  assert.equal((await c.post("/api/auth/register", { name: "Plan " + tag, email, password, accept_terms: true }, { headers })).status, 200);
  const m = (await admin.get("/api/admin/outbox")).data.emails.find((e) => e.to_email === email && e.body.includes("/verify?token="));
  const token = new URL(m.body.match(/https?:\/\/\S+/)[0].replace("#/", "")).searchParams.get("token");
  assert.equal((await c.post("/api/auth/verify", { token }, { headers })).status, 200);
  assert.equal((await c.post("/api/auth/login", { email, password }, { headers })).status, 200);
  return c;
}
const at = (ms) => ({ headers: { "x-test-clock": new Date(ms).toISOString() } });
const PASSAGE = "Urban heat is rising. Rooftop gardens mitigate the heat island effect in dense cities.\n\nPlanners now treat green roofs as infrastructure.";
before(async () => {
  admin = await demo("admin@demo.davenab.invalid");
  const slug = "reading-pl-" + uniq;
  const m = { manifest_version: 1, course: { slug, title: "IELTS Reading " + uniq, is_free: true }, modules: [{ slug: "m1", title: "Module one", lessons: [
    { slug: "l1", title: "Green roofs", est_minutes: 25, activities: [{ slug: "r1", type: "reading", title: "R", data: { passage: PASSAGE,
      vocabulary: [{ term: "mitigate", definition: "to make something less harmful or serious", part_of_speech: "verb", example: "Trees mitigate flooding." }],
      questions: [{ id: "q1", type: "tfng", prompt: "Heat is rising.", answer: "TRUE" }] } }] },
    { slug: "l2", title: "Planning", est_minutes: 30, activities: [{ slug: "t", type: "text", title: "T", data: { body: "Hi" } }] },
    { slug: "l3", title: "Draft lesson", est_minutes: 10, activities: [{ slug: "t", type: "text", title: "T", data: { body: "Secret" } }] }] }] };
  const r = await admin.post("/api/admin/import?dry_run=0", m);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  course = (await admin.get(`/api/admin/courses/${r.data.course_id}`)).data;
  await admin.patch(`/api/admin/courses/${course.course.id}`, { status: "published" });
  await admin.patch(`/api/admin/modules/${course.modules[0].id}`, { status: "published" });
  for (const l of course.modules[0].lessons.slice(0, 2)) await admin.patch(`/api/admin/lessons/${l.id}`, { status: "published" });
  lessonId = course.modules[0].lessons[0].id; lesson2Id = course.modules[0].lessons[1].id;
  actId = course.modules[0].lessons[0].activities[0].id;
});
const enrol = (c) => c.get(`/api/lessons/${course.course.slug}/l1`);

// ---------- spaced repetition (pure, controllable clock) ----------
test("SRS: Again = 10 minutes, Hard = 1 day, Good climbs 3, 7, 14, 30 days", () => {
  let c = { step: 0, reps: 0, lapses: 0 };
  assert.equal(Date.parse(schedule(c, "again", T0).due_at) - T0, 10 * 60000);
  assert.equal(Date.parse(schedule(c, "hard", T0).due_at) - T0, DAY);
  const seen = [];
  for (let i = 0; i < 6; i++) { c = schedule(c, "good", T0); seen.push((Date.parse(c.due_at) - T0) / DAY); }
  assert.deepEqual(seen, [3, 7, 14, 30, 30, 30]);
  assert.equal(cardStatus(c), "mastered");
  assert.deepEqual(LADDER_DAYS, [3, 7, 14, 30]);
});
test("SRS: a forgotten card drops back to the start and counts a lapse; Hard keeps the step", () => {
  let c = { step: 3, reps: 5, lapses: 0 };
  const h = schedule(c, "hard", T0); assert.equal(h.step, 3); assert.equal(h.lapses, 0);
  c = schedule(c, "again", T0);
  assert.equal(c.step, 0); assert.equal(c.lapses, 1); assert.equal(cardStatus(c), "learning"); assert.ok(isDifficult(c));
  c = schedule(c, "good", T0); assert.equal((Date.parse(c.due_at) - T0) / DAY, 3, "relearning starts at 3 days again");
  assert.equal(cardStatus({ reps: 0 }), "new");
});
test("cloze and answer normalising: case, punctuation, multi-word, hyphens", () => {
  assert.deepEqual(clozeFor("mitigate", "Gardens Mitigate heat."), { before: "Gardens ", answer: "Mitigate", after: " heat." });
  assert.equal(clozeFor("heat island", "the heat-island effect").answer, "heat-island");
  assert.equal(clozeFor("cat", "a category"), null, "whole words only");
  assert.equal(normAnswer("  “Mitigate!” "), "mitigate");
  assert.equal(normAnswer("heat-island"), normAnswer("heat island"));
});
test("sentence capture keeps the sentence around the word and stays short", () => {
  const s = sentenceAround(PASSAGE, PASSAGE.indexOf("mitigate"), PASSAGE.indexOf("mitigate") + 8);
  assert.equal(s, "Rooftop gardens mitigate the heat island effect in dense cities.");
  const long = "word ".repeat(200) + "target " + "word ".repeat(200) + ".";
  const c = sentenceAround(long, long.indexOf("target"), long.indexOf("target") + 6);
  assert.ok(c.length <= 310 && c.includes("target"));
});
test("practice: multiple choice needs four distinct definitions and never repeats a definition", () => {
  const w = (id, term, meaning) => ({ id, term, meaning });
  assert.equal(buildMcq([w(1, "a", "x"), w(2, "b", "y"), w(3, "c", "z")], 5, 1).needed, 1);
  assert.equal(buildMcq([w(1, "a", "x"), w(2, "b", "X."), w(3, "c", "z"), w(4, "d", "q")], 5, 1).needed, 1, "same definition counts once");
  const r = buildMcq([w(1, "a", "x"), w(2, "b", "y"), w(3, "c", "z"), w(4, "d", "q"), w(5, "e", "")], 5, 7);
  assert.equal(r.items.length, 4);
  for (const it of r.items) { assert.equal(it.options.length, 4); assert.equal(new Set(it.options.map((o) => o.text)).size, 4); assert.ok(it.options.some((o) => o.id === it.answer)); }
  const ctx = buildContext([{ id: 1, term: "mitigate", context: "Gardens mitigate heat." }, { id: 2, term: "x", context: "" }], 5, 1);
  assert.equal(ctx.items.length, 1); assert.equal(ctx.items[0].before, "Gardens "); assert.ok(ctx.items[0].accept.includes("mitigate"));
});

// ---------- roadmap (pure) ----------
const L = (n, min = 20) => Array.from({ length: n }, (_, i) => ({ course_slug: "c", slug: "l" + i, title: "L" + i, minutes: min }));
test("profile validation: invalid bands, dates and days are dropped, unknown level is kept as unknown", () => {
  const p = cleanProfile({ module: "academic", current_overall: "unknown", target_overall: 7.25, target_skills: { reading: 7, writing: 12 }, exam_date: "soon",
    minutes_per_day: 2, days: ["mon", "noday"], score_source: "made-up", vocab_share: 0.9, weaknesses: ["tfng", "nonsense"] });
  assert.equal(p.current_overall, "unknown"); assert.equal(p.target_overall, null); assert.equal(p.target_skills.reading, 7); assert.equal(p.target_skills.writing, null);
  assert.equal(p.exam_date, null); assert.equal(p.minutes_per_day, 30); assert.deepEqual(p.days, ["mon"]); assert.equal(p.score_source, "unknown");
  assert.equal(p.vocab_share, 0.15); assert.deepEqual(p.weaknesses, ["tfng"]);
});
test("roadmap: deterministic, vocabulary about 15-20%, Reading label, no assessments invented", () => {
  const inputs = { profile: { minutes_per_day: 40, days: ["mon", "wed", "fri"] }, lessons: L(6), vocab: { total: 30, due_now: 4, new_available: 20 }, scope: { skills: ["reading"], reading_only: true } };
  const a = buildRoadmap(inputs, "2027-01-04"), b = buildRoadmap(inputs, "2027-01-04");
  assert.deepEqual(a, b);
  assert.equal(a.title, "Reading study plan");
  assert.ok(a.warnings.some((w) => w.code === "reading_only"));
  assert.ok(a.recommendations.some((r) => r.code === "no_assessments"));
  const later = a.days.slice(1);
  const share = later.reduce((t, d) => t + d.tasks.filter((x) => x.kind === "vocab").reduce((s, x) => s + x.minutes, 0), 0) / later.reduce((t, d) => t + d.minutes, 0);
  assert.ok(share >= 0.12 && share <= 0.3, `vocab share ${share}`);
  assert.ok(a.days.every((d) => [1, 3, 5].includes(new Date(d.date + "T00:00:00Z").getUTCDay())));
  assert.ok(a.days[0].tasks.find((t) => t.kind === "vocab").new_cards <= 10, "new cards capped");
  assert.equal(JSON.stringify(a).match(/band/gi), null, "no band predictions");
});
test("roadmap: unknown level says no diagnostic exists; impossible deadline is reported, not hidden", () => {
  const p = buildRoadmap({ profile: { current_overall: "unknown", exam_date: "2027-01-10", minutes_per_day: 20, days: ["mon"] }, lessons: L(10, 30) }, "2027-01-04");
  assert.ok(p.recommendations.some((r) => r.code === "level_unknown" && /isn't available/.test(r.text)));
  assert.equal(p.fits_before_exam, false); assert.ok(p.unscheduled > 0);
  assert.ok(p.warnings.some((w) => w.code === "deadline"));
  assert.ok(p.days.every((d) => d.date <= "2027-01-10"));
});
test("roadmap: no lessons left and no vocabulary are handled without inventing content", () => {
  const p = buildRoadmap({ profile: {}, lessons: [], vocab: { total: 0 } }, "2027-01-04");
  assert.ok(p.warnings.some((w) => w.code === "no_lessons")); assert.ok(p.recommendations.some((r) => r.code === "no_vocab"));
  assert.ok(p.days.every((d) => d.tasks.every((t) => t.kind === "revision")));
  assert.equal(p.finish_date, null);
});
test("roadmap tracking: completion from real activity, missed days detected, future untouched", () => {
  const plan = buildRoadmap({ profile: { minutes_per_day: 30, days: ["mon", "tue", "wed", "thu", "fri"] }, lessons: L(5), vocab: { total: 5, due_now: 1 } }, "2027-01-04");
  const facts = { completed: new Set(["c/l0"]), reviews: { "2027-01-04": 12 }, mistake_marks: {}, attempts: {}, due_now: 0, mistakes_open: null };
  const t = trackPlan(plan, facts, "2027-01-06");
  assert.equal(t.days[0].tasks.find((x) => x.kind === "lesson").status, "done");
  assert.equal(t.days[0].tasks.find((x) => x.kind === "vocab").status, "done");
  assert.ok(t.missed.length >= 1, "Tuesday's lesson was missed");
  assert.ok(t.days.filter((d) => d.date > "2027-01-06").every((d) => d.tasks.every((x) => x.status === "upcoming")));
  assert.ok(materialChange({ minutes_per_day: 30 }, { minutes_per_day: 45 })); assert.ok(!materialChange({ target_overall: 6 }, { target_overall: 7 }));
});

// ---------- API ----------
test("profile: private, validated, skippable, and saving keeps the older welcome record in step", async () => {
  const a = await student("prof-a"), b = await student("prof-b"), anon = client(BASE);
  for (const p of ["/api/profile", "/api/roadmap", "/api/vocab/due", "/api/vocab/practice", "/api/vocab/history"]) assert.equal((await anon.get(p)).status, 401, p);
  assert.equal((await anon.post("/api/roadmap/draft", {})).status, 401);
  const skip = await a.put("/api/profile", { skip: true });
  assert.equal(skip.status, 200); assert.ok(skip.data.skipped_at); assert.equal(skip.data.completed_at, null);
  const r = await a.put("/api/profile", { complete: true, profile: { module: "academic", current_overall: "unknown", target_overall: 7, exam_date: "2027-03-01", minutes_per_day: 45, days: ["mon", "wed"], weaknesses: ["tfng"] } });
  assert.equal(r.status, 200); assert.equal(r.data.profile.target_overall, 7); assert.ok(r.data.completed_at);
  const g = (await a.get("/api/profile")).data;
  assert.equal(g.profile.minutes_per_day, 45); assert.equal(g.diagnostic, null);
  assert.equal((await a.get("/api/me")).data.onboarding?.target_band ?? (await a.get("/api/me")).data.user?.onboarding?.target_band, 7);
  assert.equal((await b.get("/api/profile")).data.profile.target_overall, null, "other student's profile is not visible");
});
test("roadmap: draft, edit, reject, confirm; only confirmed plans are active; drafts of others are 404", async () => {
  const a = await student("road-a"), b = await student("road-b");
  await enrol(a);
  await a.put("/api/profile", { complete: true, profile: { minutes_per_day: 30, days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] } });
  const d1 = await a.post("/api/roadmap/draft", {});
  assert.equal(d1.status, 200);
  const lessons = d1.data.plan.days.flatMap((d) => d.tasks).filter((t) => t.kind === "lesson").map((t) => t.title);
  assert.ok(lessons.includes("Green roofs") && lessons.includes("Planning"));
  assert.ok(!lessons.includes("Draft lesson"), "draft lessons are never planned");
  assert.equal((await a.get("/api/roadmap")).data.active, null, "a draft is not active");
  assert.equal((await b.post(`/api/roadmap/${d1.data.id}/confirm`, {})).status, 404);
  assert.equal((await a.post(`/api/roadmap/${d1.data.id}/reject`, {})).status, 200);
  assert.equal((await a.post(`/api/roadmap/${d1.data.id}/confirm`, {})).status, 409, "a rejected plan can't be confirmed");
  const d2 = await a.post("/api/roadmap/draft", { reason: "regenerate", overrides: { minutes_per_day: 60 } });
  assert.equal(d2.data.plan.profile.minutes_per_day, 60);
  assert.equal((await a.get("/api/profile")).data.profile.minutes_per_day, 30, "edits apply only once confirmed");
  assert.equal((await a.post(`/api/roadmap/${d2.data.id}/confirm`, {})).status, 200);
  assert.equal((await a.post(`/api/roadmap/${d2.data.id}/confirm`, {})).data.already, true, "confirming twice is harmless");
  assert.equal((await a.get("/api/profile")).data.profile.minutes_per_day, 60);
  const st = (await a.get("/api/roadmap")).data;
  assert.equal(st.active.id, d2.data.id); assert.equal(st.draft, null);
  assert.ok(st.history.some((h) => h.id === d1.data.id && h.status === "rejected"));
  // a confirmed plan is replaced only by confirming another; the old one is kept as history
  const d3 = await a.post("/api/roadmap/draft", { reason: "regenerate" });
  assert.equal((await a.get("/api/roadmap")).data.active.id, d2.data.id, "the active plan stays until the new one is confirmed");
  await a.post(`/api/roadmap/${d3.data.id}/confirm`, {});
  const st2 = (await a.get("/api/roadmap")).data;
  assert.equal(st2.active.id, d3.data.id); assert.ok(st2.history.some((h) => h.id === d2.data.id && h.status === "superseded"));
  assert.equal((await b.get("/api/roadmap")).data.active, null);
  // a change to study time suggests a new plan rather than silently changing the schedule
  await a.put("/api/profile", { profile: { minutes_per_day: 20 } });
  const st3 = (await a.get("/api/roadmap")).data;
  assert.equal(st3.suggestion?.reason, "profile_change"); assert.equal(st3.active.id, d3.data.id);
});
test("vocabulary capture: word and sentence come from the server's passage; teacher definition applied; duplicates detected", async () => {
  const a = await student("cap-a");
  const start = PASSAGE.indexOf("mitigate");
  const r = await a.post("/api/vocab", { activity_id: actId, start, end: start + 8 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.term, "mitigate"); assert.equal(r.data.context, "Rooftop gardens mitigate the heat island effect in dense cities.");
  assert.equal(r.data.source, "teacher"); assert.match(r.data.meaning, /less harmful/);
  const dup = await a.post("/api/vocab", { term: "Mitigate" });
  assert.equal(dup.status, 409); assert.equal(dup.data.matches[0].term, "mitigate");
  assert.equal((await a.post("/api/vocab", { term: "Mitigate", meaning: "a different sense", allow_duplicate: true })).status, 200, "distinct meanings can be kept");
  const s2 = PASSAGE.indexOf("infrastructure");
  const r2 = await a.post("/api/vocab", { activity_id: actId, start: s2, end: s2 + 15 });
  assert.equal(r2.data.term, "infrastructure"); assert.equal(r2.data.needs_definition, true, "no fabricated definition");
  assert.equal((await a.post("/api/vocab", { activity_id: actId, start: 0, end: PASSAGE.length })).status, 400, "a whole paragraph is not a word");
  assert.equal((await a.post("/api/vocab", { activity_id: actId, start: -5, end: 3 })).status, 400);
  const draftAct = course.modules[0].lessons[2].activities[0].id;
  assert.equal((await a.post("/api/vocab", { activity_id: draftAct, start: 0, end: 3 })).status, 403, "draft content can't be captured");
  // editing: definition and own example are editable; the captured sentence is not
  await a.patch(`/api/vocab/${r2.data.id}`, { meaning: "basic systems a city needs", example: "My own example.", context: "Changed!", part_of_speech: "noun" });
  const w = (await a.get("/api/vocab?q=infra")).data.words[0];
  assert.equal(w.meaning, "basic systems a city needs"); assert.equal(w.part_of_speech, "noun"); assert.equal(w.context, "Planners now treat green roofs as infrastructure.");
  assert.equal(w.needs_definition, false);
});
test("vocabulary from a locked course: course sentences and teacher definitions are hidden, the student's own words kept", async () => {
  const a = await student("lock-a");
  const start = PASSAGE.indexOf("mitigate");
  const r = await a.post("/api/vocab", { activity_id: actId, start, end: start + 8, note: "my note" });
  await admin.patch(`/api/admin/courses/${course.course.id}`, { is_free: false });
  try {
    const w = (await a.get("/api/vocab")).data.words.find((x) => x.id === r.data.id);
    assert.equal(w.context, ""); assert.equal(w.context_locked, true); assert.equal(w.meaning, ""); assert.equal(w.note, "my note"); assert.equal(w.lesson_title, null);
    assert.equal((await a.get("/api/vocab/practice?mode=context")).data.items.length, 0, "no locked passage text in practice");
    const ex = (await a.get("/api/me/export")).data;
    const data = ex instanceof Uint8Array ? JSON.parse(Buffer.from(ex).toString()) : ex;
    assert.ok(!JSON.stringify(data.vocabulary).includes("Rooftop gardens"), "export has no passage text");
  } finally { await admin.patch(`/api/admin/courses/${course.course.id}`, { is_free: true }); }
});
test("flashcards: due queue, scheduling with a controllable clock, repeated and stale submissions don't advance", async () => {
  const a = await student("srs-a"), b = await student("srs-b");
  const w = await a.post("/api/vocab", { term: "resilient", meaning: "able to recover quickly" });
  await a.post("/api/vocab", { term: "nodef" });
  let due = (await a.get("/api/vocab/due", at(T0))).data;
  assert.deepEqual(due.cards.map((c) => c.term), ["resilient"], "cards without a definition wait for one");
  assert.equal(due.unusable, 1);
  const tok = "tok" + uniq + "aaaa";
  const r1 = await a.post(`/api/vocab/${w.data.id}/review`, { rating: "good", mode: "w2d", token: tok, reps: 0 }, at(T0));
  assert.equal(r1.status, 200); assert.equal(Date.parse(r1.data.due_at) - T0, 3 * DAY);
  const again = await a.post(`/api/vocab/${w.data.id}/review`, { rating: "good", mode: "w2d", token: tok, reps: 0 }, at(T0));
  assert.equal(again.data.repeated, true, "same submission twice is recognised");
  assert.equal((await a.post(`/api/vocab/${w.data.id}/review`, { rating: "good", mode: "w2d", token: tok + "b", reps: 0 }, at(T0))).status, 409, "stale review rejected");
  assert.equal((await a.get("/api/vocab/due", at(T0 + DAY))).data.cards.length, 0, "not due tomorrow");
  assert.equal((await a.get("/api/vocab/due", at(T0 + 3 * DAY + 1000))).data.cards.length, 1, "due after 3 days");
  const r2 = await a.post(`/api/vocab/${w.data.id}/review`, { rating: "good", mode: "d2w", token: tok + "c", reps: 1 }, at(T0 + 3 * DAY + 1000));
  assert.equal(Math.round((Date.parse(r2.data.due_at) - (T0 + 3 * DAY)) / DAY), 7);
  const r3 = await a.post(`/api/vocab/${w.data.id}/review`, { rating: "again", mode: "w2d", token: tok + "d", reps: 2 }, at(T0 + 10 * DAY + 1000));
  assert.equal(r3.data.step, 0); assert.equal(r3.data.difficult, true);
  const words = (await a.get("/api/vocab?filter=difficult")).data.words; assert.equal(words[0].term, "resilient");
  // cross-device: the state lives on the server, so another session sees the same schedule
  const a2 = client(BASE); a2.cookie = a.cookie;
  assert.equal((await a2.get("/api/vocab?q=resil")).data.words[0].reps, 3);
  const h = (await a.get(`/api/vocab/history?id=${w.data.id}`, at(T0 + 10 * DAY + 2000))).data;
  assert.equal(h.card.length, 3, "review history kept");
  // isolation
  assert.equal((await b.post(`/api/vocab/${w.data.id}/review`, { rating: "good", mode: "w2d", token: tok + "e" })).status, 404);
  assert.equal((await b.get("/api/vocab/due")).data.cards.length, 0);
  assert.equal((await a.post(`/api/vocab/${w.data.id}/review`, { rating: "easy", token: tok + "f" })).status, 400);
  // deleting a word deletes its history; export covers profile, plans and reviews
  const ex = (await a.get("/api/me/export")).data; const data = ex instanceof Uint8Array ? JSON.parse(Buffer.from(ex).toString()) : ex;
  assert.equal(data.vocabulary_reviews.length, 3); assert.ok("learning_profile" in data && "study_plans" in data);
  assert.equal((await a.del(`/api/vocab/${w.data.id}`)).status, 200);
  assert.equal((await a.get(`/api/vocab/history?id=${w.data.id}`)).data.card.length, 0);
});
test("new cards are capped per day by the learning profile", async () => {
  const a = await student("cap-new");
  await a.put("/api/profile", { profile: { new_cards_per_day: 2 } });
  for (const t of ["one", "two", "three", "four"]) await a.post("/api/vocab", { term: t, meaning: "meaning of " + t });
  const due = (await a.get("/api/vocab/due", at(T0))).data;
  assert.equal(due.cards.length, 2); assert.equal(due.new_cap_left, 2);
  const c = due.cards[0];
  await a.post(`/api/vocab/${c.id}/review`, { rating: "good", token: "newcap" + uniq + "x1", reps: 0 }, at(T0));
  assert.equal((await a.get("/api/vocab/due", at(T0 + 1000))).data.new_cap_left, 1);
});
test("planner integration: vocabulary tasks appear and are completed by real reviews; empty vocabulary handled", async () => {
  const a = await student("plan-v");
  await enrol(a);
  await a.put("/api/profile", { complete: true, profile: { minutes_per_day: 30, days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] } });
  const empty = await a.post("/api/roadmap/draft", {});
  assert.ok(empty.data.plan.days.every((d) => d.tasks.every((t) => t.kind !== "vocab")), "no vocabulary tasks with no words");
  assert.ok(empty.data.plan.recommendations.some((r) => r.code === "no_vocab"));
  const w = await a.post("/api/vocab", { term: "robust", meaning: "strong" });
  const d = await a.post("/api/roadmap/draft", {});
  assert.ok(d.data.plan.days[0].tasks.some((t) => t.kind === "vocab"));
  await a.post(`/api/roadmap/${d.data.id}/confirm`, {});
  const day = d.data.plan.days[0].date;
  let today = (await a.get(`/api/roadmap?today=${day}`)).data.tracking.today;
  assert.equal(today.tasks.find((t) => t.kind === "vocab").status, "today");
  await a.post(`/api/vocab/${w.data.id}/review`, { rating: "good", token: "plan" + uniq + "zz", reps: 0 });
  today = (await a.get(`/api/roadmap?today=${day}`)).data.tracking.today;
  assert.equal(today.tasks.find((t) => t.kind === "vocab").status, "done", "completed from the real review");
  const home = (await a.get("/api/home")).data;
  assert.equal(home.roadmap.active, true); assert.equal(home.vocab_studio.total, 1); assert.equal(home.vocab_studio.reviews_today, 1);
});
test("practice modes: multiple choice asks for more words when there aren't enough; context uses the student's sentences", async () => {
  const a = await student("prac-a");
  await a.post("/api/vocab", { term: "alpha", meaning: "first" });
  const few = (await a.get("/api/vocab/practice?mode=mcq")).data;
  assert.equal(few.items.length, 0); assert.equal(few.needed, 3);
  for (const [t, m] of [["beta", "second"], ["gamma", "third"], ["delta", "fourth"]]) await a.post("/api/vocab", { term: t, meaning: m, context: `The ${t} test was hard.` });
  const mcq = (await a.get("/api/vocab/practice?mode=mcq&count=4")).data;
  assert.equal(mcq.items.length, 4);
  const ctx = (await a.get("/api/vocab/practice?mode=context")).data;
  assert.equal(ctx.items.length, 3); assert.ok(ctx.items.every((i) => i.before === "The " && i.after === " test was hard."));
  const before = (await a.get("/api/vocab")).data.words.map((x) => x.reps).join();
  assert.equal(before, "0,0,0,0", "practice doesn't change the schedule");
});
test("Studio compatibility: the synthetic vocabulary manifest passes a dry-run import unchanged", async () => {
  const { readFile } = await import("node:fs/promises");
  const m = JSON.parse(await readFile(new URL("../samples/vocabulary-manifest-sample.json", import.meta.url), "utf8"));
  const r = await admin.post("/api/admin/import?dry_run=1", m);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(!(r.data.errors || []).length, JSON.stringify(r.data.errors));
});
test("teacher vocabulary is not sent to the lesson page (only applied when a student saves that word)", async () => {
  const a = await student("teach-a");
  const l = (await a.get(`/api/lessons/${course.course.slug}/l1`)).data;
  assert.ok(!JSON.stringify(l).includes("less harmful"), "the vocabulary list stays on the server");
});

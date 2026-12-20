// Personalised learning: learning profile and onboarding, My IELTS Roadmap (recommended plans the student confirms),
// Vocabulary Studio capture, flashcard reviews with spaced repetition, and practice modes.
// Everything is the signed-in student's own data. Course text only ever comes from lessons the student can open.
import { json, fail, now, today, newId, readJson, str, parseJson, rateLimit } from "../lib/core.js";
import { requireUser } from "../lib/auth.js";
import { entitledCourseIds, courseAccess, lessonAccess } from "../lib/access.js";
import { cleanProfile, buildRoadmap, trackPlan, materialChange, PLAN_FIELDS, SKILLS } from "../lib/roadmap.js";
import { schedule, cardStatus, isDifficult, needsDefinition, clozeFor, normAnswer, RATINGS, MASTERED_STEP } from "../lib/srs.js";
import { collectMistakes, remainingLessons } from "./study.js";

const hideDemo = (env, c) => env.ENVIRONMENT === "production" && c.is_demo;
// Controllable clock for automated tests only: honoured in local development when TEST_CLOCK=on, never elsewhere.
export function clock(env, req) {
  const h = req?.headers?.get("x-test-clock");
  if (h && env.ENVIRONMENT === "development" && env.TEST_CLOCK === "on" && !isNaN(Date.parse(h))) return Date.parse(h);
  return Date.now();
}
// The student's own calendar day (sent by the app) is accepted when it is within a day of the server's date.
function studentDay(env, req, url, nowMs) {
  const d = url?.searchParams?.get("today");
  const server = new Date(nowMs).toISOString().slice(0, 10);
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && Math.abs(Date.parse(d) - Date.parse(server)) <= 86400000) return d;
  return server;
}
const skillOfCourse = (c) => {
  const t = `${c.slug || ""} ${c.title || ""} ${c.category || ""}`.toLowerCase();
  return SKILLS.find((k) => t.includes(k)) || "other";
};

// ---------- learning profile ----------
async function profileRow(env, user) {
  const r = await env.DB.prepare("SELECT profile, completed_at, skipped_at, updated_at FROM learning_profiles WHERE user_id = ?").bind(user.id).first();
  if (r) return { profile: cleanProfile(parseJson(r.profile, {})), completed_at: r.completed_at, skipped_at: r.skipped_at, updated_at: r.updated_at, saved: true };
  // Start from the older welcome answers when there is no profile yet.
  const onb = parseJson(user.onboarding, {});
  return { profile: cleanProfile({ module: onb.exam === "ielts-general" ? "general" : onb.exam === "ielts-academic" ? "academic" : null,
    target_overall: onb.target_band, exam_date: onb.exam_date, priority_skills: onb.skills }), completed_at: null, skipped_at: null, saved: false };
}
async function availableScope(env, user) {
  const ent = await entitledCourseIds(env, user.id);
  const courses = (await env.DB.prepare("SELECT id, slug, title, category, status, is_free, is_demo FROM courses WHERE status = 'published' ORDER BY sort LIMIT 100").all()).results
    .filter((c) => !hideDemo(env, c));
  const skills = new Set();
  for (const c of courses) if ((await courseAccess(env, user, c, ent)) !== "none") skills.add(skillOfCourse(c));
  const list = SKILLS.filter((s) => skills.has(s));
  return { skills: list, reading_only: list.length === 1 && list[0] === "reading" && !skills.has("other") };
}
export async function getProfile(req, env, url, user) {
  requireUser(user);
  const p = await profileRow(env, user);
  return json({ ...p, scope: await availableScope(env, user),
    diagnostic: null, // no diagnostic test exists in the academy yet; the app says so rather than estimating a band
  });
}
export async function saveProfile(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `prof:${user.id}`, 60, 600);
  const b = await readJson(req, 20_000);
  const before = await profileRow(env, user);
  const profile = b.skip ? before.profile : cleanProfile({ ...before.profile, ...(b.profile || {}) });
  const t = now();
  const completed = b.complete ? t : before.completed_at;
  const skipped = b.skip && !before.completed_at ? t : before.skipped_at;
  await env.DB.prepare(`INSERT INTO learning_profiles (user_id, profile, completed_at, skipped_at, updated_at) VALUES (?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET profile = excluded.profile, completed_at = excluded.completed_at, skipped_at = excluded.skipped_at, updated_at = excluded.updated_at`)
    .bind(user.id, JSON.stringify(profile), completed, skipped, t).run();
  // Keep the older welcome record in step, so existing screens that read it keep working.
  const onb = parseJson(user.onboarding, {});
  const next = { ...onb, completed_at: onb.completed_at || t };
  if (profile.module) next.exam = profile.module === "general" ? "ielts-general" : "ielts-academic";
  if (profile.target_overall) next.target_band = profile.target_overall; else delete next.target_band;
  if (profile.exam_date) next.exam_date = profile.exam_date; else delete next.exam_date;
  await env.DB.prepare("UPDATE users SET onboarding = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(next), t, user.id).run();
  const active = await env.DB.prepare("SELECT inputs FROM study_plans WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
  const plan_update_suggested = !!active && materialChange(parseJson(active.inputs, {}).profile, profile);
  return json({ ok: true, profile, completed_at: completed, skipped_at: skipped, plan_update_suggested });
}

// ---------- vocabulary workload ----------
export async function vocabCounts(env, user, nowMs) {
  const iso = new Date(nowMs).toISOString();
  const r = await env.DB.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN due_at IS NOT NULL AND due_at <= ?2 AND TRIM(meaning) != '' THEN 1 ELSE 0 END) AS due_now,
      SUM(CASE WHEN due_at IS NOT NULL AND due_at <= ?2 AND TRIM(meaning) != '' AND (lapses >= 2 OR last_rating IN ('again','hard')) THEN 1 ELSE 0 END) AS difficult_due,
      SUM(CASE WHEN due_at IS NULL AND TRIM(meaning) != '' THEN 1 ELSE 0 END) AS new_available,
      SUM(CASE WHEN TRIM(meaning) = '' THEN 1 ELSE 0 END) AS needs_definition,
      SUM(CASE WHEN reps > 0 AND step >= ?3 THEN 1 ELSE 0 END) AS mastered,
      SUM(CASE WHEN reps > 0 AND step < ?3 THEN 1 ELSE 0 END) AS learning,
      SUM(CASE WHEN reps = 0 THEN 1 ELSE 0 END) AS fresh,
      SUM(CASE WHEN reps > 0 AND (lapses >= 2 OR last_rating IN ('again','hard')) THEN 1 ELSE 0 END) AS difficult
    FROM vocab WHERE user_id = ?1`).bind(user.id, iso, MASTERED_STEP).first();
  const day = iso.slice(0, 10);
  const rv = await env.DB.prepare("SELECT COUNT(*) AS reviews FROM vocab_reviews WHERE user_id = ? AND reviewed_at >= ?").bind(user.id, day).first();
  const n = (k) => Number(r?.[k] || 0);
  return { total: n("total"), due_now: n("due_now"), difficult_due: n("difficult_due"), new_available: n("new_available"), needs_definition: n("needs_definition"),
    mastered: n("mastered"), learning: n("learning"), new: n("fresh"), difficult: n("difficult"), reviews_today: Number(rv?.reviews || 0) };
}

// ---------- roadmap ----------
async function roadmapInputs(env, user, profile, nowMs) {
  const [lessons, mistakes, vocab, scope] = await Promise.all([remainingLessons(env, user), collectMistakes(env, user), vocabCounts(env, user, nowMs), availableScope(env, user)]);
  return { profile, lessons, practice: mistakes.performance, mistakes_open: mistakes.mistakes.filter((m) => m.status === "open").length, vocab, scope, assessments: [] };
}
async function planFacts(env, user, fromDay, nowMs, withMistakes) {
  const [done, rev, marks, atts] = await env.DB.batch([
    env.DB.prepare(`SELECT c.slug AS course_slug, l.slug AS lesson_slug FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id JOIN courses c ON c.id = l.course_id
      WHERE lp.user_id = ? AND lp.status = 'completed' LIMIT 2000`).bind(user.id),
    env.DB.prepare("SELECT substr(reviewed_at, 1, 10) AS d, COUNT(*) AS n FROM vocab_reviews WHERE user_id = ? AND reviewed_at >= ? GROUP BY d").bind(user.id, fromDay),
    env.DB.prepare("SELECT substr(updated_at, 1, 10) AS d, COUNT(*) AS n FROM mistake_status WHERE user_id = ? AND updated_at >= ? GROUP BY d").bind(user.id, fromDay),
    env.DB.prepare(`SELECT substr(qa.submitted_at, 1, 10) AS d, c.slug AS course_slug, l.slug AS lesson_slug FROM quiz_attempts qa JOIN activities a ON a.id = qa.activity_id
      JOIN lessons l ON l.id = a.lesson_id JOIN courses c ON c.id = l.course_id WHERE qa.user_id = ? AND qa.submitted_at >= ? LIMIT 2000`).bind(user.id, fromDay),
  ]);
  const attempts = {};
  for (const a of atts.results) (attempts[a.d] = attempts[a.d] || new Set()).add(`${a.course_slug}/${a.lesson_slug}`);
  const v = await vocabCounts(env, user, nowMs);
  const mistakesOpen = withMistakes ? (await collectMistakes(env, user)).mistakes.filter((m) => m.status === "open").length : null;
  return { completed: new Set(done.results.map((r) => `${r.course_slug}/${r.lesson_slug}`)), reviews: Object.fromEntries(rev.results.map((r) => [r.d, r.n])),
    mistake_marks: Object.fromEntries(marks.results.map((r) => [r.d, r.n])), attempts, due_now: v.due_now, mistakes_open: mistakesOpen };
}
const planOut = (r) => !r ? null : { id: r.id, status: r.status, reason: r.reason, created_at: r.created_at, decided_at: r.decided_at, plan: parseJson(r.plan, {}), inputs: parseJson(r.inputs, {}) };

export async function roadmapState(env, user, req, url) {
  const nowMs = clock(env, req), day = studentDay(env, req, url, nowMs);
  const prof = await profileRow(env, user);
  const rows = (await env.DB.prepare("SELECT * FROM study_plans WHERE user_id = ? ORDER BY created_at DESC LIMIT 12").bind(user.id).all()).results;
  const active = planOut(rows.find((r) => r.status === "active"));
  const draft = planOut(rows.find((r) => r.status === "draft"));
  let tracking = null, suggestion = null;
  if (active) {
    const hasMistakeTasks = (active.plan.days || []).some((d) => d.tasks.some((t) => t.kind === "mistakes"));
    tracking = trackPlan(active.plan, await planFacts(env, user, active.created_at.slice(0, 10), nowMs, hasMistakeTasks), day);
    if (tracking.missed.length) suggestion = { reason: "missed", count: tracking.missed.length };
    else if (materialChange(active.inputs.profile, prof.profile)) suggestion = { reason: "profile_change" };
    else if (!tracking.next && !(tracking.today)) suggestion = { reason: "finished" };
  }
  return { day, profile: prof.profile, profile_completed: !!prof.completed_at, profile_skipped: !!prof.skipped_at, active, draft, tracking, suggestion,
    history: rows.filter((r) => r.status !== "draft").map((r) => ({ id: r.id, status: r.status, reason: r.reason, created_at: r.created_at, decided_at: r.decided_at, title: parseJson(r.plan, {}).title })) };
}
export async function getRoadmap(req, env, url, user) {
  requireUser(user);
  return json(await roadmapState(env, user, req, url));
}
export async function draftRoadmap(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `rmd:${user.id}`, 40, 600);
  const b = await readJson(req, 20_000);
  const nowMs = clock(env, req), day = studentDay(env, req, url, nowMs);
  const prof = await profileRow(env, user);
  // "Edit" in the preview: changes to time and workload settings apply to this draft and are saved on confirm.
  const overrides = {};
  for (const k of PLAN_FIELDS) if (b.overrides && k in b.overrides) overrides[k] = b.overrides[k];
  const profile = cleanProfile({ ...prof.profile, ...overrides });
  const reason = ["new", "regenerate", "missed", "profile_change"].includes(b.reason) ? b.reason : "new";
  const inputs = await roadmapInputs(env, user, profile, nowMs);
  const plan = buildRoadmap(inputs, day);
  const id = newId("plan"), t = now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM study_plans WHERE user_id = ? AND status = 'draft'").bind(user.id), // undecided drafts are not history
    env.DB.prepare("INSERT INTO study_plans (id, user_id, status, reason, inputs, plan, created_at) VALUES (?,?, 'draft', ?,?,?,?)")
      .bind(id, user.id, reason, JSON.stringify({ profile, overrides, vocab: inputs.vocab, mistakes_open: inputs.mistakes_open, lessons: inputs.lessons.length, scope: inputs.scope }), JSON.stringify(plan), t),
  ]);
  return json({ ok: true, id, plan, overrides });
}
async function ownedPlan(env, user, id) {
  const r = await env.DB.prepare("SELECT * FROM study_plans WHERE id = ? AND user_id = ?").bind(String(id).slice(0, 40), user.id).first();
  if (!r) fail(404, "not_found");
  return r;
}
export async function confirmRoadmap(req, env, url, user, p) {
  requireUser(user);
  await rateLimit(env, `rmc:${user.id}`, 30, 600);
  const r = await ownedPlan(env, user, p.id);
  if (r.status === "active") return json({ ok: true, id: r.id, already: true });
  if (r.status !== "draft") fail(409, "not_draft", "This plan can no longer be confirmed. Make a new one.");
  const t = now();
  const inputs = parseJson(r.inputs, {});
  const stmts = [
    env.DB.prepare("UPDATE study_plans SET status = 'superseded', decided_at = ? WHERE user_id = ? AND status = 'active'").bind(t, user.id),
    env.DB.prepare("UPDATE study_plans SET status = 'active', decided_at = ? WHERE id = ? AND user_id = ? AND status = 'draft'").bind(t, r.id, user.id),
  ];
  if (inputs.overrides && Object.keys(inputs.overrides).length) {
    const prof = await profileRow(env, user);
    stmts.push(env.DB.prepare(`INSERT INTO learning_profiles (user_id, profile, completed_at, skipped_at, updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET profile = excluded.profile, updated_at = excluded.updated_at`)
      .bind(user.id, JSON.stringify(cleanProfile({ ...prof.profile, ...inputs.overrides })), prof.completed_at, prof.skipped_at, t));
  }
  const res = await env.DB.batch(stmts);
  if (!res[1].meta.changes) fail(409, "not_draft", "This plan can no longer be confirmed. Make a new one.");
  return json({ ok: true, id: r.id });
}
export async function rejectRoadmap(req, env, url, user, p) {
  requireUser(user);
  const r = await ownedPlan(env, user, p.id);
  if (r.status !== "draft") fail(409, "not_draft", "Only a plan you haven't confirmed can be rejected.");
  await env.DB.prepare("UPDATE study_plans SET status = 'rejected', decided_at = ? WHERE id = ? AND user_id = ?").bind(now(), r.id, user.id).run();
  return json({ ok: true });
}

// ---------- Vocabulary Studio ----------
const MODES = ["w2d", "d2w", "context"];
const POS = ["", "noun", "verb", "adjective", "adverb", "phrase", "phrasal verb", "collocation", "idiom", "preposition", "conjunction", "other"];
const keyOf = (t) => normAnswer(t);
// The sentence around a selection, cut to at most 300 characters.
export function sentenceAround(text, start, end) {
  let s = start, e = end;
  while (s > 0 && !/[.!?\n]/.test(text[s - 1])) s--;
  while (e < text.length && !/[.!?\n]/.test(text[e])) e++;
  if (e < text.length && /[.!?]/.test(text[e])) e++;
  let out = text.slice(s, e).replace(/\s+/g, " ").trim();
  if (out.length > 300) {
    const sel = text.slice(start, end), at = out.indexOf(sel), from = Math.max(0, Math.min(at - 140, out.length - 300));
    out = (from > 0 ? "… " : "") + out.slice(from, from + 296).trim() + " …";
  }
  return out;
}
// Teacher-approved vocabulary in the optional manifest field activity.data.vocabulary (docs/VOCABULARY-STUDIO-SPEC.md).
function teacherEntry(data, term) {
  const list = Array.isArray(data?.vocabulary) ? data.vocabulary : [];
  const k = keyOf(term);
  return list.find((v) => v && typeof v.term === "string" && keyOf(v.term) === k) || null;
}
async function lessonCtxForActivity(env, user, activityId) {
  const a = await env.DB.prepare("SELECT * FROM activities WHERE id = ?").bind(String(activityId).slice(0, 40)).first();
  if (!a) fail(404, "not_found");
  const l = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(a.lesson_id).first();
  const c = l && await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(l.course_id).first();
  if (!c || hideDemo(env, c) || !(await lessonAccess(env, user, c, l))) fail(403, "locked");
  return { a, l, c };
}
const clip = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const vocabFieldsV2 = (b) => ({
  term: str(b.term, { min: 1, max: 120, field: "Word or phrase" }), meaning: str(b.meaning, { max: 500, field: "Definition" }),
  example: str(b.example, { max: 500, field: "Your example" }), note: str(b.note, { max: 1000, field: "Notes" }),
  part_of_speech: POS.includes(String(b.part_of_speech || "").toLowerCase()) ? String(b.part_of_speech || "").toLowerCase() : "",
  translation: str(b.translation, { max: 200, field: "Translation" }),
});
async function duplicates(env, user, term) {
  const k = keyOf(term);
  const rows = (await env.DB.prepare(`SELECT v.id, v.term, v.meaning, v.context, l.title AS lesson_title FROM vocab v LEFT JOIN lessons l ON l.id = v.lesson_id
    WHERE v.user_id = ? AND LOWER(v.term) LIKE ? LIMIT 50`).bind(user.id, `%${k.split(" ")[0] || ""}%`).all()).results;
  return rows.filter((r) => keyOf(r.term) === k).slice(0, 5);
}
export async function captureVocab(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `voc:${user.id}`, 120, 600);
  const b = await readJson(req, 10_000);
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM vocab WHERE user_id = ?").bind(user.id).first();
  if ((count?.n || 0) >= 3000) fail(400, "limit", "Vocabulary Studio is full (3,000 entries). Remove some words first.");
  let f, source = "student", context = "", course = null, lesson = null, activityId = null;
  if (b.activity_id) {
    // Captured from a reading passage: the word and sentence come from the server's copy of the passage.
    const { a, l, c } = await lessonCtxForActivity(env, user, b.activity_id);
    const data = parseJson(a.data, {});
    if (typeof data.passage !== "string") fail(400, "no_passage");
    const start = Math.floor(Number(b.start)), end = Math.floor(Number(b.end));
    if (!(start >= 0 && end > start && end <= data.passage.length && end - start <= 120)) fail(400, "invalid_range", "Select a word or a short phrase.");
    const term = clip(data.passage.slice(start, end).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""), 120);
    if (!term || term.split(" ").length > 6) fail(400, "invalid_range", "Select a word or a short phrase of up to six words.");
    context = sentenceAround(data.passage, start, end);
    const t = teacherEntry(data, term);
    f = vocabFieldsV2({ term, meaning: b.meaning ?? t?.definition ?? "", example: b.example ?? t?.example ?? "", part_of_speech: b.part_of_speech ?? t?.part_of_speech ?? "",
      translation: b.translation ?? "", note: b.note ?? "" });
    source = t && !b.meaning ? "teacher" : "reading";
    course = c; lesson = l; activityId = a.id;
  } else {
    f = vocabFieldsV2(b);
    context = str(b.context, { max: 300, field: "Original sentence" });
    if (b.lesson_id) {
      const l = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(String(b.lesson_id).slice(0, 40)).first();
      const c = l && await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(l.course_id).first();
      if (!l) fail(404, "not_found");
      if (!c || hideDemo(env, c) || !(await lessonAccess(env, user, c, l))) fail(403, "locked");
      course = c; lesson = l;
    }
  }
  if (!b.allow_duplicate) {
    const dup = await duplicates(env, user, f.term);
    if (dup.length) return json({ error: "duplicate", message: "You've already saved this word. Save it again only if it has a different meaning or context.", matches: dup }, 409);
  }
  const id = newId("voc"), t = now();
  await env.DB.prepare(`INSERT INTO vocab (id, user_id, term, meaning, example, note, course_id, lesson_id, status, created_at, updated_at, part_of_speech, translation, context, source, activity_id)
    VALUES (?,?,?,?,?,?,?,?,'new',?,?,?,?,?,?,?)`)
    .bind(id, user.id, f.term, f.meaning, f.example, f.note, course?.id || null, lesson?.id || null, t, t, f.part_of_speech, f.translation, context, source, activityId).run();
  return json({ ok: true, id, term: f.term, context, meaning: f.meaning, source, needs_definition: !f.meaning.trim() });
}

// Course-derived text (the passage sentence, a teacher definition) is shown only while the student can open the lesson.
async function withAccess(env, user, rows) {
  const ids = [...new Set(rows.filter((r) => r.lesson_id && r.source !== "student").map((r) => r.lesson_id))];
  const ok = {};
  if (ids.length) {
    const ent = await entitledCourseIds(env, user.id);
    const ls = (await env.DB.prepare(`SELECT * FROM lessons WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results;
    const cs = {};
    for (const l of ls) {
      cs[l.course_id] = cs[l.course_id] || await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(l.course_id).first();
      ok[l.id] = !!cs[l.course_id] && !hideDemo(env, cs[l.course_id]) && await lessonAccess(env, user, cs[l.course_id], l, ent);
    }
  }
  return rows.map((r) => {
    const locked = r.lesson_id && r.source !== "student" && !ok[r.lesson_id];
    return { ...r, context: locked ? "" : r.context, meaning: locked && r.source === "teacher" ? "" : r.meaning, context_locked: !!locked && !!r.context,
      lesson_title: locked ? null : r.lesson_title, lesson_slug: locked ? null : r.lesson_slug, course_slug: locked ? null : r.course_slug,
      card_status: cardStatus(r), difficult: isDifficult(r), needs_definition: needsDefinition(locked && r.source === "teacher" ? { meaning: "" } : r) };
  });
}
const CARD_COLS = `v.id, v.term, v.meaning, v.example, v.note, v.status, v.part_of_speech, v.translation, v.context, v.source, v.lesson_id, v.course_id,
  v.step, v.reps, v.lapses, v.last_rating, v.due_at, v.last_reviewed_at, v.created_at, v.updated_at,
  l.slug AS lesson_slug, l.title AS lesson_title, m.id AS module_id, m.title AS module_title, c.slug AS course_slug, c.title AS course_title`;
const CARD_FROM = "FROM vocab v LEFT JOIN lessons l ON l.id = v.lesson_id LEFT JOIN modules m ON m.id = l.module_id LEFT JOIN courses c ON c.id = v.course_id";
export async function listVocabV2(req, env, url, user) {
  requireUser(user);
  const q = url.searchParams.get("q");
  const args = [user.id]; let cond = "";
  if (q) { cond += " AND (v.term LIKE ? ESCAPE '\\' OR v.meaning LIKE ? ESCAPE '\\' OR v.note LIKE ? ESCAPE '\\')"; const like = `%${q.slice(0, 80).replace(/[\\%_]/g, (m) => "\\" + m)}%`; args.push(like, like, like); }
  const course = url.searchParams.get("course"); if (course) { cond += " AND c.slug = ?"; args.push(course.slice(0, 80)); }
  const mod = url.searchParams.get("module"); if (mod) { cond += " AND m.id = ?"; args.push(mod.slice(0, 40)); }
  let words = await withAccess(env, user, (await env.DB.prepare(`SELECT ${CARD_COLS} ${CARD_FROM} WHERE v.user_id = ?${cond} ORDER BY v.updated_at DESC LIMIT 1000`).bind(...args).all()).results);
  const filter = url.searchParams.get("filter");
  if (filter === "new" || filter === "learning" || filter === "mastered") words = words.filter((w) => w.card_status === filter);
  if (filter === "difficult") words = words.filter((w) => w.difficult);
  if (filter === "needs_definition") words = words.filter((w) => w.needs_definition);
  const sources = [...new Map(words.filter((w) => w.course_slug).map((w) => [w.course_slug, { slug: w.course_slug, title: w.course_title }])).values()];
  const modules = [...new Map(words.filter((w) => w.module_id).map((w) => [w.module_id, { id: w.module_id, title: w.module_title, course_slug: w.course_slug }])).values()];
  return json({ words, counts: await vocabCounts(env, user, clock(env, req)), courses: sources, modules });
}
export async function updateVocabV2(req, env, url, user, p) {
  requireUser(user);
  await rateLimit(env, `vocu:${user.id}`, 300, 600);
  const b = await readJson(req, 10_000);
  const row = await env.DB.prepare("SELECT * FROM vocab WHERE id = ? AND user_id = ?").bind(p.id, user.id).first();
  if (!row) fail(404, "not_found");
  const f = vocabFieldsV2({ ...row, ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) });
  // Student-made words may have their sentence edited; a sentence taken from a passage stays as captured.
  const context = row.source === "student" && b.context !== undefined ? str(b.context, { max: 300, field: "Original sentence" }) : row.context;
  // Once the student writes their own definition, the definition is theirs.
  const source = row.source === "teacher" && b.meaning !== undefined && b.meaning !== row.meaning ? "reading" : row.source;
  const status = b.status === undefined ? row.status : ["new", "learning", "known"].includes(b.status) ? b.status : fail(400, "invalid", "Status must be new, learning or known.");
  await env.DB.prepare(`UPDATE vocab SET term = ?, meaning = ?, example = ?, note = ?, status = ?, part_of_speech = ?, translation = ?, context = ?, source = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
    .bind(f.term, f.meaning, f.example, f.note, status, f.part_of_speech, f.translation, context, source, now(), p.id, user.id).run();
  return json({ ok: true });
}
export async function deleteVocabV2(req, env, url, user, p) {
  requireUser(user);
  const r = await env.DB.batch([
    env.DB.prepare("DELETE FROM vocab WHERE id = ? AND user_id = ?").bind(p.id, user.id),
    env.DB.prepare("DELETE FROM vocab_reviews WHERE vocab_id = ? AND user_id = ?").bind(p.id, user.id),
  ]);
  if (!r[0].meta.changes) fail(404, "not_found");
  return json({ ok: true });
}

// Cards for a review session: due cards first (difficult, then most overdue), then new cards up to today's cap.
export async function dueCards(req, env, url, user) {
  requireUser(user);
  const nowMs = clock(env, req), iso = new Date(nowMs).toISOString();
  const mode = MODES.includes(url.searchParams.get("mode")) ? url.searchParams.get("mode") : "w2d";
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 30));
  const filter = url.searchParams.get("filter") || "due";
  const args = [user.id]; let cond = "";
  const course = url.searchParams.get("course"); if (course) { cond += " AND c.slug = ?"; args.push(course.slice(0, 80)); }
  const mod = url.searchParams.get("module"); if (mod) { cond += " AND m.id = ?"; args.push(mod.slice(0, 40)); }
  const rows = await withAccess(env, user, (await env.DB.prepare(`SELECT ${CARD_COLS} ${CARD_FROM} WHERE v.user_id = ?${cond} ORDER BY v.created_at LIMIT 3000`).bind(...args).all()).results);
  const usable = rows.filter((r) => (mode === "context" ? !!clozeFor(r.term, r.context) : !r.needs_definition));
  const prof = await profileRow(env, user);
  const counts = await vocabCounts(env, user, nowMs);
  const newToday = (await env.DB.prepare(`SELECT COUNT(DISTINCT vocab_id) AS n FROM vocab_reviews WHERE user_id = ?1 AND reviewed_at >= ?2 AND step_before = 0 AND vocab_id NOT IN
    (SELECT vocab_id FROM vocab_reviews WHERE user_id = ?1 AND reviewed_at < ?2)`).bind(user.id, iso.slice(0, 10)).first())?.n || 0;
  const newCap = Math.max(0, prof.profile.new_cards_per_day - newToday);
  let cards;
  if (filter === "due") {
    const due = usable.filter((r) => r.due_at && r.due_at <= iso).sort((a, b) => (b.difficult - a.difficult) || a.due_at.localeCompare(b.due_at));
    const fresh = usable.filter((r) => !r.reps && !r.due_at).slice(0, newCap);
    cards = [...due, ...fresh];
  } else if (filter === "difficult") cards = usable.filter((r) => r.difficult);
  else if (["new", "learning", "mastered"].includes(filter)) cards = usable.filter((r) => r.card_status === filter);
  else cards = usable;
  return json({ mode, filter, cards: cards.slice(0, limit), total_matching: cards.length, new_cap_left: newCap, counts,
    unusable: rows.length - usable.length, now: iso });
}
export async function reviewCard(req, env, url, user, p) {
  requireUser(user);
  await rateLimit(env, `rev:${user.id}`, 600, 600);
  const b = await readJson(req, 2000);
  const rating = RATINGS.includes(b.rating) ? b.rating : fail(400, "invalid", "Rating must be again, hard or good.");
  const mode = MODES.includes(b.mode) ? b.mode : "w2d";
  const token = typeof b.token === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(b.token) ? b.token : fail(400, "invalid", "Missing review token.");
  const prev = await env.DB.prepare("SELECT vocab_id, rating, step_after, due_after FROM vocab_reviews WHERE user_id = ? AND token = ?").bind(user.id, token).first();
  if (prev) return json({ ok: true, repeated: true, step: prev.step_after, due_at: prev.due_after }); // the same submission sent twice
  const row = await env.DB.prepare("SELECT * FROM vocab WHERE id = ? AND user_id = ?").bind(p.id, user.id).first();
  if (!row) fail(404, "not_found");
  if (mode !== "context" && needsDefinition(row)) fail(400, "needs_definition", "Add a definition before reviewing this card.");
  if (b.reps !== undefined && Number(b.reps) !== row.reps) fail(409, "stale", "This card was already reviewed. The next card is ready.");
  const nowMs = clock(env, req);
  const next = schedule(row, rating, nowMs);
  const legacy = cardStatus(next) === "mastered" ? "known" : "learning";
  const res = await env.DB.batch([
    env.DB.prepare(`UPDATE vocab SET step = ?, reps = ?, lapses = ?, last_rating = ?, due_at = ?, last_reviewed_at = ?, status = ?, updated_at = ?
      WHERE id = ? AND user_id = ? AND reps = ?`).bind(next.step, next.reps, next.lapses, next.last_rating, next.due_at, next.last_reviewed_at, legacy, now(), row.id, user.id, row.reps),
    env.DB.prepare(`INSERT OR IGNORE INTO vocab_reviews (id, user_id, vocab_id, token, rating, mode, step_before, step_after, due_after, reviewed_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM vocab WHERE id = ? AND user_id = ? AND reps = ? AND last_reviewed_at = ?)`)
      .bind(newId("rev"), user.id, row.id, token, rating, mode, row.step, next.step, next.due_at, next.last_reviewed_at, row.id, user.id, next.reps, next.last_reviewed_at),
  ]);
  if (!res[0].meta.changes) fail(409, "stale", "This card was already reviewed. The next card is ready.");
  return json({ ok: true, step: next.step, reps: next.reps, due_at: next.due_at, card_status: cardStatus(next), difficult: isDifficult(next) });
}
export async function vocabHistory(req, env, url, user) {
  requireUser(user);
  const nowMs = clock(env, req);
  const since = new Date(nowMs - 30 * 86400000).toISOString().slice(0, 10);
  const id = url.searchParams.get("id");
  const [days, recent] = await env.DB.batch([
    env.DB.prepare(`SELECT substr(reviewed_at, 1, 10) AS day, COUNT(*) AS reviews, SUM(rating = 'again') AS again, SUM(rating = 'hard') AS hard, SUM(rating = 'good') AS good
      FROM vocab_reviews WHERE user_id = ? AND reviewed_at >= ? GROUP BY day ORDER BY day`).bind(user.id, since),
    id ? env.DB.prepare("SELECT rating, mode, step_after, due_after, reviewed_at FROM vocab_reviews WHERE user_id = ? AND vocab_id = ? ORDER BY reviewed_at DESC LIMIT 20").bind(user.id, id.slice(0, 40))
      : env.DB.prepare("SELECT 1 WHERE 0"),
  ]);
  return json({ days: days.results, card: id ? recent.results : undefined });
}

// Practice modes. They never change the review schedule.
function shuffle(list, seed) { let s = seed >>> 0 || 1; const a = [...list]; for (let i = a.length - 1; i > 0; i--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function buildMcq(words, count, seed) {
  // Only cards with a definition, and one card per distinct definition, so every question has exactly one right answer.
  const byDef = new Map();
  for (const w of words) { const k = normAnswer(w.meaning); if (k && !byDef.has(k)) byDef.set(k, w); }
  const pool = [...byDef.values()];
  if (pool.length < 4) return { items: [], needed: 4 - pool.length };
  const items = shuffle(pool, seed).slice(0, count).map((w, i) => {
    const others = shuffle(pool.filter((o) => o.id !== w.id && keyOf(o.term) !== keyOf(w.term)), seed + i + 1).slice(0, 3);
    if (others.length < 3) return null;
    const options = shuffle([w, ...others], seed + 97 * (i + 1)).map((o) => ({ id: o.id, text: o.meaning }));
    return { id: w.id, term: w.term, part_of_speech: w.part_of_speech, options, answer: w.id };
  }).filter(Boolean);
  return { items, needed: 0 };
}
export function buildContext(words, count, seed) {
  const items = [];
  for (const w of shuffle(words, seed)) {
    const c = clozeFor(w.term, w.context);
    if (!c) continue;
    items.push({ id: w.id, before: c.before, after: c.after, answer: c.answer, accept: [normAnswer(c.answer), normAnswer(w.term)].filter((x, i, a) => a.indexOf(x) === i),
      hint: c.answer.slice(0, 1), letters: c.answer.length, part_of_speech: w.part_of_speech, meaning: w.meaning });
    if (items.length >= count) break;
  }
  return { items, needed: items.length ? 0 : 1 };
}
export async function vocabPractice(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `vprac:${user.id}`, 120, 600);
  const mode = url.searchParams.get("mode") === "context" ? "context" : "mcq";
  const count = Math.max(1, Math.min(20, Number(url.searchParams.get("count")) || 10));
  const rows = await withAccess(env, user, (await env.DB.prepare(`SELECT ${CARD_COLS} ${CARD_FROM} WHERE v.user_id = ? ORDER BY v.updated_at DESC LIMIT 1000`).bind(user.id).all()).results);
  const seed = Math.floor(clock(env, req) / 1000);
  const r = mode === "mcq" ? buildMcq(rows, count, seed) : buildContext(rows, count, seed);
  return json({ mode, ...r });
}

// Dashboard summary (used by /api/home).
export async function personalSummary(env, user, req, url) {
  const st = await roadmapState(env, user, req, url);
  const v = await vocabCounts(env, user, clock(env, req));
  return {
    roadmap: { active: !!st.active, title: st.active?.plan.title || null, draft: !!st.draft, profile_completed: st.profile_completed, profile_skipped: st.profile_skipped,
      target_overall: st.profile.target_overall, exam_date: st.profile.exam_date,
      exam_days_left: st.profile.exam_date ? Math.ceil((Date.parse(st.profile.exam_date) - Date.parse(st.day)) / 86400000) : null,
      today: st.tracking?.today || null, next: st.tracking?.next || null, suggestion: st.suggestion,
      lessons_done: st.tracking?.lessons_done || 0, lessons_total: st.tracking?.lessons_total || 0 },
    vocab_studio: v,
  };
}

// Student-facing learning API: catalogue, courses, lessons, progress, answers, notes, bookmarks,
// highlights, dashboard, resources and private media.
import { json, fail, now, today, newId, readJson, str, parseJson, rateLimit, audit } from "../lib/core.js";
import { requireUser, isAdmin } from "../lib/auth.js";
import { entitledCourseIds, courseAccess, lessonAccess, resourceAccess, courseVisible } from "../lib/access.js";
import { publicActivity, grade } from "../lib/content.js";

const COURSE_COLS = "id, slug, title, subtitle, description, cover_url, category, level, status, is_free, is_demo, sort";

async function courseBySlug(env, s) { return env.DB.prepare("SELECT * FROM courses WHERE slug = ?").bind(s).first(); }

// Published lessons of a course (admins also see drafts), in module/lesson order.
async function courseLessons(env, courseId, admin) {
  const st = admin ? "" : "AND l.status = 'published' AND m.status = 'published'";
  return (await env.DB.prepare(
    `SELECT l.id, l.slug, l.title, l.summary, l.is_preview, l.est_minutes, l.status, l.module_id, m.slug AS module_slug
     FROM lessons l JOIN modules m ON m.id = l.module_id WHERE l.course_id = ? ${st} ORDER BY m.sort, l.sort`
  ).bind(courseId).all()).results;
}

async function progressMap(env, userId, courseId) {
  if (!userId) return {};
  const rows = (await env.DB.prepare("SELECT lesson_id, status, position_sec, engaged_sec, updated_at FROM lesson_progress WHERE user_id = ? AND course_id = ?").bind(userId, courseId).all()).results;
  return Object.fromEntries(rows.map((r) => [r.lesson_id, r]));
}

// Completion rule: completed published lessons / all published lessons in the course (documented in docs/ARCHITECTURE.md).
function summarise(lessons, prog) {
  const total = lessons.length;
  const done = lessons.filter((l) => prog[l.id]?.status === "completed").length;
  const engaged = lessons.reduce((s, l) => s + (prog[l.id]?.engaged_sec || 0), 0);
  const estMinutes = lessons.reduce((s, l) => s + (l.est_minutes || 0), 0);
  return { total, completed: done, percent: total ? Math.round((done / total) * 100) : 0, engaged_sec: engaged, est_minutes: estMinutes };
}

// Next lesson by deterministic rules: the first unfinished accessible lesson after the last one opened,
// otherwise the first unfinished accessible lesson in course order.
function nextLesson(lessons, prog, lastLessonId, canOpen) {
  const idx = lessons.findIndex((l) => l.id === lastLessonId);
  const ordered = idx >= 0 ? [...lessons.slice(idx), ...lessons.slice(0, idx)] : lessons;
  return ordered.find((l) => prog[l.id]?.status !== "completed" && canOpen(l)) || null;
}

export async function catalogue(req, env, url, user) {
  const admin = isAdmin(user);
  const rows = (await env.DB.prepare(`SELECT ${COURSE_COLS} FROM courses WHERE ${admin ? "status != 'archived'" : "status = 'published'"} ORDER BY sort, title`).all()).results;
  const ent = user ? await entitledCourseIds(env, user.id) : new Set();
  const out = [];
  for (const c of rows) {
    if (env.ENVIRONMENT === "production" && c.is_demo) continue; // demo content never shows in production
    const lessons = await courseLessons(env, c.id, false);
    const access = await courseAccess(env, user, c, ent);
    const prog = await progressMap(env, user?.id, c.id);
    out.push({ ...c, access, lesson_count: lessons.length, preview_count: lessons.filter((l) => l.is_preview).length, progress: user ? summarise(lessons, prog) : null });
  }
  return json({ courses: out });
}

export async function course(req, env, url, user, p) {
  const c = await courseBySlug(env, p.slug);
  if (!c || !courseVisible(user, c) || (env.ENVIRONMENT === "production" && c.is_demo)) fail(404, "not_found");
  const admin = isAdmin(user);
  const ent = user ? await entitledCourseIds(env, user.id) : new Set();
  const access = await courseAccess(env, user, c, ent);
  const modules = (await env.DB.prepare(`SELECT id, slug, title, summary, status FROM modules WHERE course_id = ? ${admin ? "" : "AND status = 'published'"} ORDER BY sort`).bind(c.id).all()).results;
  const lessons = await courseLessons(env, c.id, admin);
  const prog = await progressMap(env, user?.id, c.id);
  const enr = user ? await env.DB.prepare("SELECT * FROM enrolments WHERE user_id = ? AND course_id = ?").bind(user.id, c.id).first() : null;
  const canOpen = (l) => access === "full" || (access === "preview" && l.is_preview);
  const next = user ? nextLesson(lessons.filter((l) => l.status === "published"), prog, enr?.last_lesson_id, canOpen) : null;
  return json({
    course: { ...c, access },
    modules: modules.map((m) => ({ ...m, lessons: lessons.filter((l) => l.module_id === m.id).map((l) => ({
      id: l.id, slug: l.slug, title: l.title, summary: l.summary, is_preview: !!l.is_preview, est_minutes: l.est_minutes, status: l.status,
      locked: !canOpen(l), progress: prog[l.id]?.status || null })) })),
    progress: user ? summarise(lessons.filter((l) => l.status === "published"), prog) : null,
    enrolled: !!enr, last_lesson_id: enr?.last_lesson_id || null, next: next ? { slug: next.slug, title: next.title } : null,
  });
}

async function loadLessonCtx(env, user, courseSlug, lessonSlug, entitled) {
  const c = await courseBySlug(env, courseSlug);
  if (!c || !courseVisible(user, c)) fail(404, "not_found");
  const l = await env.DB.prepare("SELECT * FROM lessons WHERE course_id = ? AND slug = ?").bind(c.id, lessonSlug).first();
  if (!l) fail(404, "not_found");
  if (!(await lessonAccess(env, user, c, l, entitled))) fail(user ? 403 : 401, "locked", user ? "This lesson is part of a premium course." : "Please sign in.");
  return { c, l };
}
async function lessonById(env, user, lessonId) {
  const l = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(lessonId).first();
  if (!l) fail(404, "not_found");
  const c = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(l.course_id).first();
  if (!(await lessonAccess(env, user, c, l))) fail(403, "locked");
  return { c, l };
}
async function activityCtx(env, user, activityId) {
  const a = await env.DB.prepare("SELECT * FROM activities WHERE id = ?").bind(activityId).first();
  if (!a) fail(404, "not_found");
  const { c, l } = await lessonById(env, user, a.lesson_id);
  return { a, c, l };
}

export async function lesson(req, env, url, user, p) {
  const ent = user ? await entitledCourseIds(env, user.id) : new Set(); // looked up once, used for every access check below
  const { c, l } = await loadLessonCtx(env, user, p.course, p.lesson, ent);
  const admin = isAdmin(user);
  // Independent reads go to D1 as one batch (one round trip instead of three).
  const st = admin ? "" : "AND l.status = 'published' AND m.status = 'published'";
  const [actsR, allR, resR] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM activities WHERE lesson_id = ? ORDER BY sort").bind(l.id),
    env.DB.prepare(`SELECT l.id, l.slug, l.title, l.is_preview, l.status FROM lessons l JOIN modules m ON m.id = l.module_id
      WHERE l.course_id = ? ${st} ORDER BY m.sort, l.sort`).bind(c.id),
    env.DB.prepare("SELECT id, slug, title, description, kind, access FROM resources WHERE lesson_id = ? AND status = 'published'").bind(l.id),
  ]);
  const acts = actsR.results;
  const all = allR.results.filter((x) => admin || x.status === "published");
  const i = all.findIndex((x) => x.id === l.id);
  const access = await courseAccess(env, user, c, ent);
  const nav = (x) => (x ? { slug: x.slug, title: x.title, locked: !(access === "full" || (access === "preview" && x.is_preview)) } : null);
  const out = {
    course: { id: c.id, slug: c.slug, title: c.title, access },
    lesson: { id: l.id, slug: l.slug, title: l.title, summary: l.summary, est_minutes: l.est_minutes, is_preview: !!l.is_preview, status: l.status, content_version: l.content_version },
    activities: acts.map(publicActivity),
    prev: nav(all[i - 1]), next: nav(all[i + 1]),
    resources: resR.results,
  };
  if (user) {
    const t = now();
    const ids = acts.map((a) => a.id);
    const inList = ids.map(() => "?").join(",") || "''";
    // Record the visit (one row per day per lesson), remember the last lesson for "Continue learning", then read the
    // student's own data for this lesson, all in one batch (D1 runs it in order, so the reads see the writes).
    const r = await env.DB.batch([
      env.DB.prepare(`INSERT INTO enrolments (user_id, course_id, enrolled_at, last_lesson_id, last_accessed_at) VALUES (?,?,?,?,?)
        ON CONFLICT(user_id, course_id) DO UPDATE SET last_lesson_id = excluded.last_lesson_id, last_accessed_at = excluded.last_accessed_at`).bind(user.id, c.id, t, l.id, t),
      env.DB.prepare(`INSERT INTO lesson_progress (user_id, lesson_id, course_id, status, started_at, updated_at) VALUES (?,?,?, 'started', ?, ?)
        ON CONFLICT(user_id, lesson_id) DO NOTHING`).bind(user.id, l.id, c.id, t, t),
      env.DB.prepare("INSERT OR IGNORE INTO learning_events (user_id, day, course_id, lesson_id, kind) VALUES (?,?,?,?, 'opened')").bind(user.id, today(), c.id, l.id),
      env.DB.prepare("SELECT status, media_activity_id, position_sec, engaged_sec, completed_at FROM lesson_progress WHERE user_id = ? AND lesson_id = ?").bind(user.id, l.id),
      env.DB.prepare(`SELECT activity_id, answers FROM saved_answers WHERE user_id = ? AND activity_id IN (${inList})`).bind(user.id, ...ids),
      env.DB.prepare(`SELECT * FROM quiz_attempts WHERE user_id = ? AND activity_id IN (${inList}) ORDER BY submitted_at DESC`).bind(user.id, ...ids),
      env.DB.prepare(`SELECT activity_id FROM activity_progress WHERE user_id = ? AND activity_id IN (${inList})`).bind(user.id, ...ids),
      env.DB.prepare("SELECT id, activity_id, video_ts, body, created_at, updated_at FROM notes WHERE user_id = ? AND lesson_id = ? ORDER BY created_at").bind(user.id, l.id),
      env.DB.prepare("SELECT id, activity_id, video_ts, label FROM bookmarks WHERE user_id = ? AND lesson_id = ?").bind(user.id, l.id),
      env.DB.prepare(`SELECT id, activity_id, passage_hash, start_offset, end_offset, quote FROM highlights WHERE user_id = ? AND activity_id IN (${inList})`).bind(user.id, ...ids),
    ]);
    const [, , , progR, savedR, attR, doneR, notesR, bmR, hlR] = r;
    out.progress = progR.results[0] || null;
    out.saved_answers = Object.fromEntries(savedR.results.map((x) => [x.activity_id, parseJson(x.answers, {})]));
    out.last_attempts = {};
    for (const at of attR.results) {
      if (out.last_attempts[at.activity_id]) continue;
      const act = acts.find((a) => a.id === at.activity_id);
      out.last_attempts[at.activity_id] = { score: at.score, max: at.max_score, submitted_at: at.submitted_at, stale: act && act.version !== at.activity_version,
        ...(act && act.version === at.activity_version ? { results: grade(act, parseJson(at.answers, {})).results } : {}) };
    }
    out.done_activities = doneR.results.map((x) => x.activity_id);
    out.notes = notesR.results;
    out.bookmarks = bmR.results;
    out.highlights = hlR.results;
  }
  return json(out);
}

// Heartbeat from the player: playback position and recorded engagement. Called about every 15-30 s and on pause.
export async function saveProgress(req, env, url, user, p) {
  requireUser(user);
  await rateLimit(env, `prog:${user.id}`, 240, 600);
  const { c, l } = await lessonById(env, user, p.id);
  const b = await readJson(req, 2000);
  const pos = Math.max(0, Math.min(Number(b.position_sec) || 0, 6 * 3600));
  const engaged = Math.max(0, Math.min(Math.round(Number(b.engaged_sec) || 0), 60)); // a heartbeat can add at most 60 s
  const actId = typeof b.activity_id === "string" ? b.activity_id.slice(0, 40) : null;
  const t = now();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO lesson_progress (user_id, lesson_id, course_id, status, media_activity_id, position_sec, engaged_sec, started_at, updated_at)
      VALUES (?,?,?, 'in_progress', ?,?,?,?,?) ON CONFLICT(user_id, lesson_id) DO UPDATE SET
      status = CASE WHEN status = 'completed' THEN 'completed' ELSE 'in_progress' END,
      media_activity_id = COALESCE(excluded.media_activity_id, media_activity_id), position_sec = excluded.position_sec,
      engaged_sec = engaged_sec + excluded.engaged_sec, updated_at = excluded.updated_at`).bind(user.id, l.id, c.id, actId, pos, engaged, t, t),
    env.DB.prepare(`INSERT INTO learning_events (user_id, day, course_id, lesson_id, kind, engaged_sec) VALUES (?,?,?,?, 'engaged', ?)
      ON CONFLICT(user_id, day, lesson_id, kind) DO UPDATE SET engaged_sec = engaged_sec + excluded.engaged_sec`).bind(user.id, today(), c.id, l.id, engaged),
  ]);
  return json({ ok: true });
}

// A lesson can be completed once every required activity is done (quizzes: at least one submitted attempt).
export async function completeLesson(req, env, url, user, p) {
  requireUser(user);
  const { c, l } = await lessonById(env, user, p.id);
  const missing = (await env.DB.prepare(
    `SELECT a.title, a.slug FROM activities a WHERE a.lesson_id = ? AND a.required = 1
     AND NOT EXISTS (SELECT 1 FROM activity_progress ap WHERE ap.user_id = ? AND ap.activity_id = a.id)`
  ).bind(l.id, user.id).all()).results;
  if (missing.length) fail(409, "incomplete", `Finish first: ${missing.map((m) => m.title || m.slug).join(", ")}`);
  const t = now();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO lesson_progress (user_id, lesson_id, course_id, status, started_at, updated_at, completed_at) VALUES (?,?,?, 'completed', ?,?,?)
      ON CONFLICT(user_id, lesson_id) DO UPDATE SET status = 'completed', completed_at = COALESCE(completed_at, excluded.completed_at), updated_at = excluded.updated_at`)
      .bind(user.id, l.id, c.id, t, t, t),
    env.DB.prepare("INSERT OR IGNORE INTO learning_events (user_id, day, course_id, lesson_id, kind) VALUES (?,?,?,?, 'completed')").bind(user.id, today(), c.id, l.id),
  ]);
  return json({ ok: true });
}

export async function markActivityDone(req, env, url, user, p) {
  requireUser(user);
  const { a } = await activityCtx(env, user, p.id);
  if (["questions", "reading"].includes(a.type) && parseJson(a.data, {}).questions?.length) fail(400, "submit_required", "Submit your answers to finish this activity.");
  await env.DB.prepare("INSERT OR IGNORE INTO activity_progress (user_id, activity_id, completed_at) VALUES (?,?,?)").bind(user.id, a.id, now()).run();
  return json({ ok: true });
}

function cleanAnswers(b) {
  const ans = b.answers;
  if (!ans || typeof ans !== "object" || Array.isArray(ans)) fail(400, "invalid", "answers must be an object");
  const out = {};
  for (const [k, v] of Object.entries(ans).slice(0, 200)) {
    if (typeof v === "string") out[k.slice(0, 40)] = v.slice(0, 500);
    else if (v && typeof v === "object") out[k.slice(0, 40)] = Object.fromEntries(Object.entries(v).slice(0, 50).map(([x, y]) => [x.slice(0, 40), String(y).slice(0, 200)]));
  }
  return out;
}

export async function saveAnswers(req, env, url, user, p) {
  requireUser(user);
  await rateLimit(env, `ans:${user.id}`, 300, 600);
  const { a } = await activityCtx(env, user, p.id);
  const ans = cleanAnswers(await readJson(req, 50_000));
  await env.DB.prepare(`INSERT INTO saved_answers (user_id, activity_id, answers, updated_at) VALUES (?,?,?,?)
    ON CONFLICT(user_id, activity_id) DO UPDATE SET answers = excluded.answers, updated_at = excluded.updated_at`).bind(user.id, a.id, JSON.stringify(ans), now()).run();
  return json({ ok: true });
}

export async function submitAttempt(req, env, url, user, p) {
  requireUser(user);
  await rateLimit(env, `att:${user.id}`, 60, 600);
  const { a } = await activityCtx(env, user, p.id);
  const ans = cleanAnswers(await readJson(req, 50_000));
  const g = grade(a, ans);
  if (!g.max) fail(400, "no_questions");
  const t = now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO quiz_attempts (id, user_id, activity_id, activity_version, answers, score, max_score, submitted_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(newId("att"), user.id, a.id, a.version, JSON.stringify(ans), g.score, g.max, t),
    env.DB.prepare("INSERT OR IGNORE INTO activity_progress (user_id, activity_id, completed_at) VALUES (?,?,?)").bind(user.id, a.id, t),
    env.DB.prepare(`INSERT INTO saved_answers (user_id, activity_id, answers, updated_at) VALUES (?,?,?,?)
      ON CONFLICT(user_id, activity_id) DO UPDATE SET answers = excluded.answers, updated_at = excluded.updated_at`).bind(user.id, a.id, JSON.stringify(ans), t),
  ]);
  return json({ ok: true, ...g });
}

// ---------- notes ----------
export async function listNotes(req, env, url, user) {
  requireUser(user);
  const conds = ["n.user_id = ?"], args = [user.id];
  const course = url.searchParams.get("course"), lessonId = url.searchParams.get("lesson"), q = url.searchParams.get("q");
  if (course) { conds.push("c.slug = ?"); args.push(course); }
  if (lessonId) { conds.push("n.lesson_id = ?"); args.push(lessonId); }
  if (q) { conds.push("n.body LIKE ? ESCAPE '\\'"); args.push(`%${q.slice(0, 100).replace(/[\\%_]/g, (m) => "\\" + m)}%`); }
  const rows = (await env.DB.prepare(`SELECT n.id, n.body, n.video_ts, n.activity_id, n.created_at, n.updated_at, l.slug AS lesson_slug, l.title AS lesson_title,
    c.slug AS course_slug, c.title AS course_title FROM notes n JOIN lessons l ON l.id = n.lesson_id JOIN courses c ON c.id = n.course_id
    WHERE ${conds.join(" AND ")} ORDER BY n.updated_at DESC LIMIT 500`).bind(...args).all()).results;
  return json({ notes: rows });
}
export async function createNote(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `note:${user.id}`, 120, 600);
  const b = await readJson(req, 20_000);
  const { c, l } = await lessonById(env, user, String(b.lesson_id || ""));
  const body = str(b.body, { min: 1, max: 5000, field: "Note" });
  const ts = b.video_ts == null ? null : Math.max(0, Number(b.video_ts) || 0);
  const id = newId("not"), t = now();
  await env.DB.prepare("INSERT INTO notes (id, user_id, course_id, lesson_id, activity_id, video_ts, body, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(id, user.id, c.id, l.id, typeof b.activity_id === "string" ? b.activity_id.slice(0, 40) : null, ts, body, t, t).run();
  return json({ ok: true, id });
}
export async function updateNote(req, env, url, user, p) {
  requireUser(user);
  const body = str((await readJson(req, 20_000)).body, { min: 1, max: 5000, field: "Note" });
  const r = await env.DB.prepare("UPDATE notes SET body = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(body, now(), p.id, user.id).run();
  if (!r.meta.changes) fail(404, "not_found"); // other students' notes look exactly like missing ones
  return json({ ok: true });
}
export async function deleteNote(req, env, url, user, p) {
  requireUser(user);
  const r = await env.DB.prepare("DELETE FROM notes WHERE id = ? AND user_id = ?").bind(p.id, user.id).run();
  if (!r.meta.changes) fail(404, "not_found");
  return json({ ok: true });
}

// ---------- bookmarks ----------
export async function listBookmarks(req, env, url, user) {
  requireUser(user);
  const rows = (await env.DB.prepare(`SELECT b.id, b.label, b.video_ts, b.activity_id, b.created_at, l.slug AS lesson_slug, l.title AS lesson_title,
    c.slug AS course_slug, c.title AS course_title FROM bookmarks b JOIN lessons l ON l.id = b.lesson_id JOIN courses c ON c.id = b.course_id
    WHERE b.user_id = ? ORDER BY b.created_at DESC LIMIT 500`).bind(user.id).all()).results;
  return json({ bookmarks: rows });
}
export async function createBookmark(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `bm:${user.id}`, 120, 600);
  const b = await readJson(req);
  const { c, l } = await lessonById(env, user, String(b.lesson_id || ""));
  const ts = b.video_ts == null ? -1 : Math.max(0, Math.round(Number(b.video_ts) || 0));
  const id = newId("bmk");
  await env.DB.prepare(`INSERT INTO bookmarks (id, user_id, course_id, lesson_id, activity_id, video_ts, label, created_at) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id, lesson_id, activity_id, video_ts) DO NOTHING`)
    .bind(id, user.id, c.id, l.id, typeof b.activity_id === "string" ? b.activity_id.slice(0, 40) : "", ts, str(b.label, { max: 120, field: "Label" }), now()).run();
  return json({ ok: true });
}
export async function deleteBookmark(req, env, url, user, p) {
  requireUser(user);
  const r = await env.DB.prepare("DELETE FROM bookmarks WHERE id = ? AND user_id = ?").bind(p.id, user.id).run();
  if (!r.meta.changes) fail(404, "not_found");
  return json({ ok: true });
}

// ---------- highlights ----------
export async function createHighlight(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `hl:${user.id}`, 300, 600);
  const b = await readJson(req);
  const { a } = await activityCtx(env, user, String(b.activity_id || ""));
  const passage = parseJson(a.data, {}).passage;
  if (typeof passage !== "string") fail(400, "no_passage");
  const start = Math.floor(Number(b.start)), end = Math.floor(Number(b.end));
  if (!(start >= 0 && end > start && end <= passage.length && end - start <= 2000)) fail(400, "invalid_range");
  // The quote is taken from the server's copy of the passage, so a highlight always matches the real text.
  const quote = passage.slice(start, end);
  const id = newId("hl");
  await env.DB.prepare("INSERT INTO highlights (id, user_id, activity_id, passage_hash, start_offset, end_offset, quote, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(id, user.id, a.id, a.content_hash, start, end, quote, now()).run();
  return json({ ok: true, id, quote, passage_hash: a.content_hash });
}
export async function deleteHighlight(req, env, url, user, p) {
  requireUser(user);
  const r = await env.DB.prepare("DELETE FROM highlights WHERE id = ? AND user_id = ?").bind(p.id, user.id).run();
  if (!r.meta.changes) fail(404, "not_found");
  return json({ ok: true });
}

// ---------- dashboard & progress ----------
export async function dashboard(req, env, url, user) {
  requireUser(user);
  const enrolments = (await env.DB.prepare(`SELECT e.*, c.slug, c.title, c.subtitle, c.cover_url, c.status, c.is_free, c.is_demo FROM enrolments e JOIN courses c ON c.id = e.course_id
    WHERE e.user_id = ? ORDER BY e.last_accessed_at DESC`).bind(user.id).all()).results.filter((e) => e.status === "published" || isAdmin(user));
  const ent = await entitledCourseIds(env, user.id);
  const myCourses = [];
  for (const e of enrolments) {
    const c = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(e.course_id).first();
    const lessons = await courseLessons(env, c.id, false);
    const prog = await progressMap(env, user.id, c.id);
    const access = await courseAccess(env, user, c, ent);
    const canOpen = (l) => access === "full" || (access === "preview" && l.is_preview);
    const last = lessons.find((l) => l.id === e.last_lesson_id);
    const next = nextLesson(lessons, prog, e.last_lesson_id, canOpen);
    myCourses.push({ slug: c.slug, title: c.title, subtitle: c.subtitle, cover_url: c.cover_url, access, progress: summarise(lessons, prog),
      last_lesson: last ? { slug: last.slug, title: last.title, position_sec: prog[last.id]?.position_sec || 0, status: prog[last.id]?.status } : null,
      next: next ? { slug: next.slug, title: next.title } : null, last_accessed_at: e.last_accessed_at });
  }
  // Entitled courses the student hasn't opened yet also belong in "My courses".
  const entitledRows = (await env.DB.prepare(`SELECT * FROM courses WHERE status = 'published' ORDER BY sort`).all()).results
    .filter((c) => (ent.has("*") || ent.has(c.id)) && !myCourses.some((m) => m.slug === c.slug) && !(env.ENVIRONMENT === "production" && c.is_demo));
  for (const c of entitledRows) {
    const lessons = await courseLessons(env, c.id, false);
    myCourses.push({ slug: c.slug, title: c.title, subtitle: c.subtitle, cover_url: c.cover_url, access: "full", progress: summarise(lessons, {}), last_lesson: null,
      next: lessons[0] ? { slug: lessons[0].slug, title: lessons[0].title } : null, last_accessed_at: null });
  }
  const since = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const days = (await env.DB.prepare(`SELECT day, SUM(engaged_sec) AS sec, SUM(kind = 'completed') AS completed, COUNT(DISTINCT lesson_id) AS lessons
    FROM learning_events WHERE user_id = ? AND day >= ? GROUP BY day ORDER BY day`).bind(user.id, since).all()).results;
  const totals = await env.DB.prepare(`SELECT SUM(status = 'completed') AS completed, SUM(engaged_sec) AS engaged FROM lesson_progress WHERE user_id = ?`).bind(user.id).first();
  const practice = await env.DB.prepare(`SELECT COUNT(*) AS attempts, SUM(score) AS score, SUM(max_score) AS max FROM quiz_attempts WHERE user_id = ?`).bind(user.id).first();
  const recent = (await env.DB.prepare(`SELECT lp.updated_at, lp.status, l.slug AS lesson_slug, l.title AS lesson_title, c.slug AS course_slug, c.title AS course_title
    FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id JOIN courses c ON c.id = lp.course_id WHERE lp.user_id = ? ORDER BY lp.updated_at DESC LIMIT 5`).bind(user.id).all()).results;
  return json({
    courses: myCourses,
    continue: myCourses.find((m) => m.last_lesson) || null,
    stats: { lessons_completed: totals?.completed || 0, engaged_sec: totals?.engaged || 0, quiz_attempts: practice?.attempts || 0,
      practice_percent: practice?.max ? Math.round((practice.score / practice.max) * 100) : null },
    week: days, recent,
    onboarding: parseJson(user.onboarding, {}),
  });
}

export async function progressOverview(req, env, url, user) {
  requireUser(user);
  const attempts = (await env.DB.prepare(`SELECT qa.score, qa.max_score, qa.submitted_at, a.title AS activity_title, l.slug AS lesson_slug, l.title AS lesson_title, c.slug AS course_slug
    FROM quiz_attempts qa JOIN activities a ON a.id = qa.activity_id JOIN lessons l ON l.id = a.lesson_id JOIN courses c ON c.id = l.course_id
    WHERE qa.user_id = ? ORDER BY qa.submitted_at DESC LIMIT 50`).bind(user.id).all()).results;
  const courses = [];
  for (const e of (await env.DB.prepare("SELECT course_id FROM enrolments WHERE user_id = ?").bind(user.id).all()).results) {
    const c = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(e.course_id).first();
    if (!c || (c.status !== "published" && !isAdmin(user))) continue;
    const lessons = await courseLessons(env, c.id, false);
    const prog = await progressMap(env, user.id, c.id);
    courses.push({ slug: c.slug, title: c.title, progress: summarise(lessons, prog),
      lessons: lessons.map((l) => ({ slug: l.slug, title: l.title, status: prog[l.id]?.status || null, engaged_sec: prog[l.id]?.engaged_sec || 0 })) });
  }
  return json({ courses, attempts });
}

// ---------- resources & media ----------
export async function listResources(req, env, url, user) {
  const admin = isAdmin(user);
  const rows = (await env.DB.prepare(`SELECT r.id, r.slug, r.title, r.description, r.kind, r.access, r.mime, r.size, r.status, r.course_id, c.title AS course_title, c.slug AS course_slug,
    c.is_demo, l.title AS lesson_title FROM resources r LEFT JOIN courses c ON c.id = r.course_id LEFT JOIN lessons l ON l.id = r.lesson_id
    WHERE ${admin ? "1=1" : "r.status = 'published' AND (c.id IS NULL OR c.status = 'published')"} ORDER BY c.sort, r.title`).all()).results
    .filter((r) => !(env.ENVIRONMENT === "production" && r.is_demo));
  const out = [];
  for (const r of rows) out.push({ ...r, can_download: await resourceAccess(env, user, r) });
  return json({ resources: out });
}

export async function downloadResource(req, env, url, user, p) {
  const r = await env.DB.prepare("SELECT * FROM resources WHERE id = ?").bind(p.id).first();
  if (!r || !(await resourceAccess(env, user, r))) fail(user ? 403 : 401, "locked", "You don't have access to this file.");
  if (!r.file_key || !env.FILES) fail(404, "no_file", "This file has not been uploaded yet.");
  const obj = await env.FILES.get(r.file_key);
  if (!obj) fail(404, "no_file", "This file has not been uploaded yet.");
  let body = obj.body;
  if (r.watermark && user && (r.mime === "application/pdf")) {
    // Fails closed: if the watermark can't be added, the student gets a clear, retryable error, never the unmarked original.
    try {
      const src = await obj.arrayBuffer(), t0 = Date.now();
      body = await watermarkPdf(src, watermarkText(user));
      // One log line per watermarked copy (account id only, no email) so staging and production logs show it worked.
      console.log(JSON.stringify({ event: "resource.watermarked", resource: r.id, account: user.id, original_bytes: src.byteLength, served_bytes: body.byteLength, ms: Date.now() - t0 }));
    }
    catch {
      await audit(env, user.id, "resource.watermark_failed", "resource", r.id);
      fail(503, "watermark_failed", "We couldn't prepare your personal copy of this file just now. Please try again in a minute. If it keeps happening, contact us.");
    }
  }
  const filename = `${r.slug}${r.mime === "application/pdf" ? ".pdf" : ""}`;
  return new Response(body, { headers: { "Content-Type": r.mime || "application/octet-stream", "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

// The standard PDF font only covers Latin-1, so other characters become "?" (a non-Latin email must not break the mark).
// The account id is added so the copy identifies the student even if they later change their email address.
export function watermarkText(user, day = today()) {
  const safe = (t) => String(t).replace(/[^\x20-\x7E]/g, "?");
  return `Licensed to ${safe(user.email)} (account ${safe(user.id)}) - DaveNab Academy - ${day}`;
}

export async function watermarkPdf(bytes, text) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const pg of doc.getPages()) pg.drawText(text, { x: 24, y: 14, size: 8, font, color: rgb(0.45, 0.45, 0.45) });
  // Skipping object-stream repacking roughly halves the CPU for short files (measured 19 -> 11 ms for 2 pages).
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}

// Private media (video, audio, captions, slide images) streamed from R2 with byte-range support.
export async function media(req, env, url, user, p) {
  const m = await env.DB.prepare("SELECT * FROM media WHERE id = ?").bind(p.id).first();
  if (!m) fail(404, "not_found");
  const c = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(m.course_id).first();
  // Authorisation never relies on the media id being hard to guess. Staff with full course access can preview any
  // file; a student only gets a file that a lesson they can open actually uses: a published lesson in a published
  // module (any such lesson with full access, free-preview lessons otherwise). Files used only by draft lessons,
  // draft modules or nothing at all stay locked.
  const level = await courseAccess(env, user, c);
  let ok = level === "full" && isAdmin(user);
  if (!ok && level !== "none") {
    const used = await env.DB.prepare(`SELECT MAX(l.is_preview) AS preview FROM activities a JOIN lessons l ON l.id = a.lesson_id
      JOIN modules mo ON mo.id = l.module_id WHERE l.course_id = ? AND l.status = 'published' AND mo.status = 'published'
      AND instr(a.data, ?) > 0`).bind(c.id, `"${m.id}"`).first();
    ok = !!used && used.preview !== null && (level === "full" || Number(used.preview) === 1);
  }
  if (!ok) fail(user ? 403 : 401, "locked");
  if (!env.FILES) fail(404, "no_file");
  const range = req.headers.get("Range");
  let opts = {};
  let start, end;
  if (range) {
    const mt = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (mt && m.size) {
      start = mt[1] ? Number(mt[1]) : Math.max(0, m.size - Number(mt[2]));
      end = mt[1] && mt[2] ? Math.min(Number(mt[2]), m.size - 1) : m.size - 1;
      if (start > end || start >= m.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${m.size}` } });
      opts = { range: { offset: start, length: end - start + 1 } };
    }
  }
  const obj = await env.FILES.get(m.file_key, opts);
  if (!obj) fail(404, "no_file");
  const headers = { "Content-Type": m.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" };
  if (opts.range) return new Response(obj.body, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${m.size}`, "Content-Length": String(end - start + 1) } });
  return new Response(obj.body, { headers: { ...headers, ...(m.size ? { "Content-Length": String(m.size) } : {}) } });
}

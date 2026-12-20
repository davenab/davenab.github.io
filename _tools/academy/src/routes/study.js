// Student study tools: dashboard extras, Mistake Review Centre, question-type performance, vocabulary notebook,
// study planner, learning preferences, learning search and lesson issue reports.
// Every read is limited to the signed-in student's own rows, and course content goes through the same access
// rules as the lesson pages (published, entitled, never demo content in production).
import { json, fail, now, today, newId, readJson, str, parseJson, rateLimit } from "../lib/core.js";
import { requireUser, requirePerm, isAdmin } from "../lib/auth.js";
import { entitledCourseIds, courseAccess, lessonAccess } from "../lib/access.js";
import { CATEGORIES, MIN_ANSWERS, performanceLevel, mistakesFromAttempt, categoryPoints, buildPlan, cleanPlanSettings } from "../lib/practice.js";

const hideDemo = (env, c) => env.ENVIRONMENT === "production" && c.is_demo;

// Latest attempt per activity, with the lesson, module and course it belongs to. Attempts on an earlier version
// of an activity, or in lessons the student can no longer open, are left out (counted as `skipped`).
async function latestAttempts(env, user) {
  const rows = (await env.DB.prepare(
    `SELECT qa.activity_id, qa.activity_version, qa.answers, qa.submitted_at, a.version, a.type, a.title AS activity_title, a.data, a.lesson_id,
       l.slug AS lesson_slug, l.title AS lesson_title, l.status AS lesson_status, l.is_preview, m.id AS module_id, m.title AS module_title, m.status AS module_status,
       c.id AS course_id, c.slug AS course_slug, c.title AS course_title, c.status AS course_status, c.is_free, c.is_demo
     FROM quiz_attempts qa JOIN activities a ON a.id = qa.activity_id JOIN lessons l ON l.id = a.lesson_id JOIN modules m ON m.id = l.module_id
     JOIN courses c ON c.id = l.course_id WHERE qa.user_id = ? ORDER BY qa.submitted_at DESC LIMIT 1000`
  ).bind(user.id).all()).results;
  const ent = await entitledCourseIds(env, user.id);
  const admin = isAdmin(user);
  const seen = new Set(), out = [];
  let skipped = 0;
  const accessCache = {};
  for (const r of rows) {
    if (seen.has(r.activity_id)) continue;
    seen.add(r.activity_id);
    if (r.activity_version !== r.version || hideDemo(env, r)) { skipped++; continue; }
    if (!admin && (r.course_status !== "published" || r.module_status !== "published" || r.lesson_status !== "published")) { skipped++; continue; }
    accessCache[r.course_id] = accessCache[r.course_id] || await courseAccess(env, user, { id: r.course_id, status: r.course_status, is_free: r.is_free }, ent);
    const level = accessCache[r.course_id];
    if (!(level === "full" || (level === "preview" && r.is_preview))) { skipped++; continue; }
    out.push({ ...r, answers: parseJson(r.answers, {}), act: { data: r.data } });
  }
  return { attempts: out, skipped };
}

async function collectMistakes(env, user) {
  const { attempts, skipped } = await latestAttempts(env, user);
  const marks = Object.fromEntries((await env.DB.prepare("SELECT activity_id, question_id, status FROM mistake_status WHERE user_id = ?").bind(user.id).all())
    .results.map((m) => [`${m.activity_id}:${m.question_id}`, m.status]));
  const mistakes = [], perf = {};
  for (const at of attempts) {
    for (const m of mistakesFromAttempt(at.act, at.answers)) {
      mistakes.push({ ...m, key: `${at.activity_id}:${m.question_id}`, activity_id: at.activity_id, activity_title: at.activity_title,
        status: marks[`${at.activity_id}:${m.question_id}`] || "open", submitted_at: at.submitted_at,
        course: { slug: at.course_slug, title: at.course_title }, module: { id: at.module_id, title: at.module_title },
        lesson: { slug: at.lesson_slug, title: at.lesson_title } });
    }
    for (const [cat, v] of Object.entries(categoryPoints(at.act, at.answers))) {
      perf[cat] = perf[cat] || { got: 0, points: 0, lessons: {} };
      perf[cat].got += v.got; perf[cat].points += v.points;
      perf[cat].lessons[`${at.course_slug}/${at.lesson_slug}`] = at.lesson_title;
    }
  }
  const performance = Object.keys(CATEGORIES).map((cat) => {
    const p = perf[cat] || { got: 0, points: 0, lessons: {} };
    return { category: cat, label: CATEGORIES[cat], got: p.got, answers: p.points, percent: p.points ? Math.round((p.got / p.points) * 100) : null,
      level: performanceLevel(p.got, p.points), lessons: Object.entries(p.lessons).slice(0, 4).map(([path, title]) => ({ path, title })) };
  });
  return { mistakes, performance, skipped, attempts: attempts.length };
}

export async function practice(req, env, url, user) {
  requireUser(user);
  const r = await collectMistakes(env, user);
  return json({ ...r, min_answers: MIN_ANSWERS, categories: CATEGORIES });
}

export async function setMistakeStatus(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `mst:${user.id}`, 300, 600);
  const b = await readJson(req);
  const status = ["open", "reviewed", "mastered"].includes(b.status) ? b.status : fail(400, "invalid", "Status must be open, reviewed or mastered.");
  const actId = String(b.activity_id || "").slice(0, 40), qId = String(b.question_id || "").slice(0, 40);
  // Only questions from the student's own submitted attempts can be marked.
  const owned = await env.DB.prepare("SELECT 1 FROM quiz_attempts WHERE user_id = ? AND activity_id = ? LIMIT 1").bind(user.id, actId).first();
  if (!owned || !qId) fail(404, "not_found");
  await env.DB.prepare(`INSERT INTO mistake_status (user_id, activity_id, question_id, status, updated_at) VALUES (?,?,?,?,?)
    ON CONFLICT(user_id, activity_id, question_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`).bind(user.id, actId, qId, status, now()).run();
  return json({ ok: true });
}

// ---------- vocabulary ----------
const VSTATUS = ["new", "learning", "known"];
export async function listVocab(req, env, url, user) {
  requireUser(user);
  const q = url.searchParams.get("q");
  const args = [user.id]; let cond = "";
  if (q) { cond = " AND (v.term LIKE ? ESCAPE '\\' OR v.meaning LIKE ? ESCAPE '\\' OR v.note LIKE ? ESCAPE '\\')"; const like = `%${q.slice(0, 80).replace(/[\\%_]/g, (m) => "\\" + m)}%`; args.push(like, like, like); }
  const rows = (await env.DB.prepare(`SELECT v.id, v.term, v.meaning, v.example, v.note, v.status, v.created_at, v.updated_at, l.slug AS lesson_slug, l.title AS lesson_title, c.slug AS course_slug
    FROM vocab v LEFT JOIN lessons l ON l.id = v.lesson_id LEFT JOIN courses c ON c.id = v.course_id WHERE v.user_id = ?${cond} ORDER BY v.updated_at DESC LIMIT 1000`).bind(...args).all()).results;
  return json({ words: rows });
}
async function lessonForVocab(env, user, lessonId) {
  if (!lessonId) return { c: null, l: null };
  const l = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(String(lessonId).slice(0, 40)).first();
  if (!l) fail(404, "not_found");
  const c = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(l.course_id).first();
  if (!(await lessonAccess(env, user, c, l))) fail(403, "locked");
  return { c, l };
}
const vocabFields = (b) => ({
  term: str(b.term, { min: 1, max: 120, field: "Word or phrase" }), meaning: str(b.meaning, { max: 500, field: "Meaning" }),
  example: str(b.example, { max: 500, field: "Example" }), note: str(b.note, { max: 1000, field: "Note" }),
});
export async function createVocab(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `voc:${user.id}`, 120, 600);
  const b = await readJson(req, 10_000);
  const f = vocabFields(b);
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM vocab WHERE user_id = ?").bind(user.id).first();
  if ((count?.n || 0) >= 3000) fail(400, "limit", "Your notebook is full (3,000 entries). Remove some words first.");
  const { c, l } = await lessonForVocab(env, user, b.lesson_id);
  const id = newId("voc"), t = now();
  await env.DB.prepare("INSERT INTO vocab (id, user_id, term, meaning, example, note, course_id, lesson_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,'new',?,?)")
    .bind(id, user.id, f.term, f.meaning, f.example, f.note, c?.id || null, l?.id || null, t, t).run();
  return json({ ok: true, id });
}
export async function updateVocab(req, env, url, user, p) {
  requireUser(user);
  const b = await readJson(req, 10_000);
  const row = await env.DB.prepare("SELECT * FROM vocab WHERE id = ? AND user_id = ?").bind(p.id, user.id).first();
  if (!row) fail(404, "not_found"); // another student's word looks exactly like a missing one
  const f = { term: row.term, meaning: row.meaning, example: row.example, note: row.note };
  for (const k of Object.keys(f)) if (b[k] !== undefined) f[k] = vocabFields({ ...f, [k]: b[k] })[k];
  const status = b.status === undefined ? row.status : VSTATUS.includes(b.status) ? b.status : fail(400, "invalid", "Status must be new, learning or known.");
  await env.DB.prepare("UPDATE vocab SET term = ?, meaning = ?, example = ?, note = ?, status = ?, updated_at = ? WHERE id = ? AND user_id = ?")
    .bind(f.term, f.meaning, f.example, f.note, status, now(), p.id, user.id).run();
  return json({ ok: true });
}
export async function deleteVocab(req, env, url, user, p) {
  requireUser(user);
  const r = await env.DB.prepare("DELETE FROM vocab WHERE id = ? AND user_id = ?").bind(p.id, user.id).run();
  if (!r.meta.changes) fail(404, "not_found");
  return json({ ok: true });
}

// ---------- study plan & preferences ----------
async function settingsRow(env, user) {
  const r = await env.DB.prepare("SELECT plan, prefs FROM study_settings WHERE user_id = ?").bind(user.id).first();
  return { plan: parseJson(r?.plan, null), prefs: parseJson(r?.prefs, {}) };
}
// Remaining lessons the student can open, in course order (most recently used course first).
async function remainingLessons(env, user) {
  const ent = await entitledCourseIds(env, user.id);
  const courses = (await env.DB.prepare(`SELECT c.* FROM enrolments e JOIN courses c ON c.id = e.course_id WHERE e.user_id = ? AND c.status = 'published'
    ORDER BY e.last_accessed_at DESC`).bind(user.id).all()).results.filter((c) => !hideDemo(env, c));
  const out = [];
  for (const c of courses) {
    const access = await courseAccess(env, user, c, ent);
    const rows = (await env.DB.prepare(`SELECT l.id, l.slug, l.title, l.est_minutes, l.is_preview, m.title AS module_title,
      (SELECT status FROM lesson_progress lp WHERE lp.user_id = ? AND lp.lesson_id = l.id) AS progress
      FROM lessons l JOIN modules m ON m.id = l.module_id WHERE l.course_id = ? AND l.status = 'published' AND m.status = 'published' ORDER BY m.sort, l.sort`)
      .bind(user.id, c.id).all()).results;
    for (const l of rows) {
      if (l.progress === "completed" || !(access === "full" || (access === "preview" && l.is_preview))) continue;
      out.push({ course_slug: c.slug, course_title: c.title, slug: l.slug, title: l.title, module_title: l.module_title, minutes: l.est_minutes || 15, estimated: !l.est_minutes });
    }
  }
  return out;
}
export async function getPlan(req, env, url, user) {
  requireUser(user);
  const { plan } = await settingsRow(env, user);
  const onb = parseJson(user.onboarding, {});
  const settings = plan || cleanPlanSettings({ exam_date: onb.exam_date, target_band: onb.target_band });
  return json({ saved: !!plan, ...buildPlan(settings, await remainingLessons(env, user), today()) });
}
export async function savePlan(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `plan:${user.id}`, 60, 600);
  const s = cleanPlanSettings(await readJson(req, 10_000));
  await env.DB.prepare(`INSERT INTO study_settings (user_id, plan, prefs, updated_at) VALUES (?,?, '{}', ?)
    ON CONFLICT(user_id) DO UPDATE SET plan = excluded.plan, updated_at = excluded.updated_at`).bind(user.id, JSON.stringify(s), now()).run();
  return json({ ok: true, ...buildPlan(s, await remainingLessons(env, user), today()) });
}
const PREF_RULES = {
  reading_size: (v) => (["s", "m", "l", "xl"].includes(v) ? v : undefined),
  playback_rate: (v) => ([0.75, 1, 1.25, 1.5, 1.75, 2].includes(Number(v)) ? Number(v) : undefined),
  weekly_minutes: (v) => (Number(v) >= 30 && Number(v) <= 1500 ? Math.round(Number(v)) : undefined),
  reminders: (v) => (["off", "weekly", "study_days"].includes(v) ? v : undefined), // stored only: no reminder emails are sent yet
  reduce_motion: (v) => !!v,
  captions_default: (v) => !!v,
};
export async function getPrefs(req, env, url, user) {
  requireUser(user);
  return json({ prefs: (await settingsRow(env, user)).prefs });
}
export async function savePrefs(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `prefs:${user.id}`, 60, 600);
  const b = await readJson(req, 5000);
  const prefs = (await settingsRow(env, user)).prefs;
  for (const [k, rule] of Object.entries(PREF_RULES)) if (k in b) { const v = rule(b[k]); if (v !== undefined) prefs[k] = v; }
  await env.DB.prepare(`INSERT INTO study_settings (user_id, plan, prefs, updated_at) VALUES (?, '{}', ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET prefs = excluded.prefs, updated_at = excluded.updated_at`).bind(user.id, JSON.stringify(prefs), now()).run();
  return json({ ok: true, prefs });
}

// ---------- dashboard extras (one request) ----------
export async function home(req, env, url, user) {
  requireUser(user);
  const enr = await env.DB.prepare(`SELECT e.course_id, e.last_lesson_id FROM enrolments e JOIN courses c ON c.id = e.course_id
    WHERE e.user_id = ? AND c.status = 'published' AND e.last_lesson_id IS NOT NULL ORDER BY e.last_accessed_at DESC LIMIT 1`).bind(user.id).first();
  let outline = null;
  if (enr) {
    const rows = (await env.DB.prepare(`SELECT l.id, l.est_minutes, m.title AS module_title, m.sort AS msort,
      (SELECT status FROM lesson_progress lp WHERE lp.user_id = ? AND lp.lesson_id = l.id) AS progress
      FROM lessons l JOIN modules m ON m.id = l.module_id WHERE l.course_id = ? AND l.status = 'published' AND m.status = 'published' ORDER BY m.sort, l.sort`)
      .bind(user.id, enr.course_id).all()).results;
    const last = rows.find((r) => r.id === enr.last_lesson_id);
    const left = rows.filter((r) => r.progress !== "completed");
    outline = { module_title: last?.module_title || null, lesson_minutes: last?.est_minutes || null,
      remaining_minutes: left.reduce((t, r) => t + (r.est_minutes || 0), 0), remaining_lessons: left.length, minutes_known: left.every((r) => r.est_minutes) };
  }
  const { mistakes } = await collectMistakes(env, user);
  const { plan } = await settingsRow(env, user);
  const onb = parseJson(user.onboarding, {});
  const built = buildPlan(plan || cleanPlanSettings({ exam_date: onb.exam_date, target_band: onb.target_band }), await remainingLessons(env, user), today());
  const monday = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
  const [vocab, weekSec, weekDone, notes, bms] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS total, SUM(status != 'known') AS to_review FROM vocab WHERE user_id = ?").bind(user.id),
    env.DB.prepare("SELECT COALESCE(SUM(engaged_sec), 0) AS sec FROM learning_events WHERE user_id = ? AND day >= ?").bind(user.id, monday),
    env.DB.prepare("SELECT COUNT(*) AS n FROM learning_events WHERE user_id = ? AND day >= ? AND kind = 'completed'").bind(user.id, monday),
    env.DB.prepare(`SELECT n.id, n.body, n.updated_at, l.slug AS lesson_slug, l.title AS lesson_title, c.slug AS course_slug FROM notes n JOIN lessons l ON l.id = n.lesson_id
      JOIN courses c ON c.id = n.course_id WHERE n.user_id = ? ORDER BY n.updated_at DESC LIMIT 3`).bind(user.id),
    env.DB.prepare(`SELECT b.id, b.label, b.video_ts, b.created_at, l.slug AS lesson_slug, l.title AS lesson_title, c.slug AS course_slug FROM bookmarks b JOIN lessons l ON l.id = b.lesson_id
      JOIN courses c ON c.id = b.course_id WHERE b.user_id = ? ORDER BY b.created_at DESC LIMIT 3`).bind(user.id),
  ]);
  return json({
    outline,
    mistakes_open: mistakes.filter((m) => m.status !== "mastered").length,
    vocab: { total: vocab.results[0]?.total || 0, to_review: vocab.results[0]?.to_review || 0 },
    week: { since: monday, engaged_sec: weekSec.results[0]?.sec || 0, lessons_completed: weekDone.results[0]?.n || 0, target_minutes: built.settings.weekly_minutes },
    plan: { saved: !!plan, settings: built.settings, this_week: built.weeks[0] || null, exam_days_left: built.exam_days_left, fits_before_exam: built.fits_before_exam, finish_date: built.finish_date },
    recent_notes: notes.results, recent_bookmarks: bms.results,
  });
}

// ---------- learning search ----------
export async function search(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `srch:${user.id}`, 120, 600);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
  if (q.length < 2) return json({ q, results: {} });
  const like = `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
  const ent = await entitledCourseIds(env, user.id);
  // Students only ever search published content in published courses; titles of premium lessons are already
  // public in course outlines, so they are listed with a lock, and their content is never searched.
  const courses = (await env.DB.prepare(`SELECT id, slug, title, subtitle, is_free, is_demo, status FROM courses WHERE status = 'published'
    AND (title LIKE ?1 ESCAPE '\\' OR subtitle LIKE ?1 ESCAPE '\\' OR description LIKE ?1 ESCAPE '\\') ORDER BY sort LIMIT 8`).bind(like).all()).results.filter((c) => !hideDemo(env, c));
  const lessonRows = (await env.DB.prepare(`SELECT l.slug, l.title, l.summary, l.is_preview, m.title AS module_title, c.id AS course_id, c.slug AS course_slug, c.title AS course_title, c.is_free, c.is_demo, c.status
    FROM lessons l JOIN modules m ON m.id = l.module_id JOIN courses c ON c.id = l.course_id
    WHERE l.status = 'published' AND m.status = 'published' AND c.status = 'published' AND (l.title LIKE ?1 ESCAPE '\\' OR m.title LIKE ?1 ESCAPE '\\' OR l.summary LIKE ?1 ESCAPE '\\')
    ORDER BY c.sort, m.sort, l.sort LIMIT 12`).bind(like).all()).results.filter((c) => !hideDemo(env, c));
  const lessons = [];
  for (const l of lessonRows) {
    const access = await courseAccess(env, user, { id: l.course_id, status: l.status, is_free: l.is_free }, ent);
    lessons.push({ slug: l.slug, title: l.title, module_title: l.module_title, course_slug: l.course_slug, course_title: l.course_title,
      locked: !(access === "full" || (access === "preview" && l.is_preview)), summary: access === "full" || l.is_preview ? l.summary : "" });
  }
  const [notes, bms, vocab, res] = await env.DB.batch([
    env.DB.prepare(`SELECT n.id, n.body, l.slug AS lesson_slug, l.title AS lesson_title, c.slug AS course_slug FROM notes n JOIN lessons l ON l.id = n.lesson_id JOIN courses c ON c.id = n.course_id
      WHERE n.user_id = ?2 AND n.body LIKE ?1 ESCAPE '\\' ORDER BY n.updated_at DESC LIMIT 8`).bind(like, user.id),
    env.DB.prepare(`SELECT b.id, b.label, b.video_ts, l.slug AS lesson_slug, l.title AS lesson_title, c.slug AS course_slug FROM bookmarks b JOIN lessons l ON l.id = b.lesson_id JOIN courses c ON c.id = b.course_id
      WHERE b.user_id = ?2 AND (b.label LIKE ?1 ESCAPE '\\' OR l.title LIKE ?1 ESCAPE '\\') ORDER BY b.created_at DESC LIMIT 8`).bind(like, user.id),
    env.DB.prepare(`SELECT id, term, meaning, status FROM vocab WHERE user_id = ?2 AND (term LIKE ?1 ESCAPE '\\' OR meaning LIKE ?1 ESCAPE '\\' OR note LIKE ?1 ESCAPE '\\') ORDER BY updated_at DESC LIMIT 8`).bind(like, user.id),
    env.DB.prepare(`SELECT r.id, r.title, r.description, c.title AS course_title, c.is_demo FROM resources r LEFT JOIN courses c ON c.id = r.course_id
      WHERE r.status = 'published' AND (c.id IS NULL OR c.status = 'published') AND (r.title LIKE ?1 ESCAPE '\\' OR r.description LIKE ?1 ESCAPE '\\') LIMIT 8`).bind(like),
  ]);
  return json({ q, results: { courses: courses.map(({ id, is_free, is_demo, status, ...c }) => c), lessons, notes: notes.results, bookmarks: bms.results,
    vocab: vocab.results, resources: res.results.filter((r) => !hideDemo(env, r)).map(({ is_demo, ...r }) => r) } });
}

// ---------- support ----------
export async function reportIssue(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `rep:${user.id}`, 10, 3600);
  const b = await readJson(req, 10_000);
  const kind = ["lesson", "account", "other"].includes(b.kind) ? b.kind : "other";
  const message = str(b.message, { min: 5, max: 3000, field: "Message" });
  let courseId = null, lessonId = null;
  if (b.course && b.lesson) { // only linked when the student can see that lesson; otherwise saved without a link
    const c = await env.DB.prepare("SELECT id, status FROM courses WHERE slug = ?").bind(String(b.course).slice(0, 80)).first();
    const l = c ? await env.DB.prepare("SELECT id FROM lessons WHERE course_id = ? AND slug = ? AND status = 'published'").bind(c.id, String(b.lesson).slice(0, 80)).first() : null;
    if (c && l && (c.status === "published" || isAdmin(user))) { courseId = c.id; lessonId = l.id; }
  }
  await env.DB.prepare("INSERT INTO support_reports (id, user_id, kind, course_id, lesson_id, message, status, created_at) VALUES (?,?,?,?,?,?, 'open', ?)")
    .bind(newId("rep"), user.id, kind, courseId, lessonId, message, now()).run();
  return json({ ok: true, linked: !!lessonId });
}

// Staff view of lesson issue reports (same permission as the student list; staff need two-step sign-in).
export async function adminReports(req, env, url, user) {
  requirePerm(user, "students.read");
  const rows = (await env.DB.prepare(`SELECT r.id, r.kind, r.message, r.status, r.created_at, u.name AS student_name, c.title AS course_title, c.slug AS course_slug,
    l.title AS lesson_title, l.slug AS lesson_slug FROM support_reports r LEFT JOIN users u ON u.id = r.user_id LEFT JOIN courses c ON c.id = r.course_id
    LEFT JOIN lessons l ON l.id = r.lesson_id ORDER BY r.created_at DESC LIMIT 200`).all()).results;
  return json({ reports: rows });
}

// Administrator API. Every route checks a permission on the server; every change is written to audit_log.
import { json, fail, now, newId, readJson, str, slug, bool, page, audit, parseJson, sha256 } from "../lib/core.js";
import { requirePerm } from "../lib/auth.js";
import { importManifest, validateManifest, ACTIVITY_TYPES, passageHash } from "../lib/content.js";

const STATUSES = ["draft", "published", "archived"];

export async function stats(req, env, url, user) {
  requirePerm(user, "students.read");
  const one = (sql, ...a) => env.DB.prepare(sql).bind(...a).first();
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const since7d = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const t = now();
  return json({
    students: (await one("SELECT COUNT(*) AS n FROM users WHERE is_demo = 0 AND status = 'active'")).n,
    demo_accounts: (await one("SELECT COUNT(*) AS n FROM users WHERE is_demo = 1")).n,
    registrations_30d: (await one("SELECT COUNT(*) AS n FROM users WHERE created_at >= ? AND is_demo = 0", since30)).n,
    active_7d: (await one("SELECT COUNT(DISTINCT user_id) AS n FROM learning_events WHERE day >= ?", since7d)).n,
    entitled_students: (await one("SELECT COUNT(DISTINCT user_id) AS n FROM entitlements WHERE status = 'active' AND starts_at <= ? AND (ends_at IS NULL OR ends_at > ?)", t, t)).n,
    subscriptions: (await env.DB.prepare("SELECT status, COUNT(*) AS n FROM subscriptions GROUP BY status").all()).results,
    revenue_paid: (await env.DB.prepare("SELECT currency, SUM(amount) AS cents, COUNT(*) AS n FROM payments WHERE status = 'paid' GROUP BY currency").all()).results,
    lessons_completed: (await one("SELECT COUNT(*) AS n FROM lesson_progress WHERE status = 'completed'")).n,
    practice: await one("SELECT COUNT(*) AS attempts, ROUND(100.0 * SUM(score) / NULLIF(SUM(max_score), 0)) AS percent FROM quiz_attempts"),
    courses: (await env.DB.prepare(`SELECT c.slug, c.title, c.status, (SELECT COUNT(*) FROM enrolments e WHERE e.course_id = c.id) AS enrolled,
      (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'published') AS lessons,
      (SELECT COUNT(*) FROM lesson_progress lp WHERE lp.course_id = c.id AND lp.status = 'completed') AS completions FROM courses c ORDER BY c.sort`).all()).results,
    recent_registrations: (await env.DB.prepare("SELECT id, name, email, created_at, is_demo FROM users ORDER BY created_at DESC LIMIT 8").all()).results,
  });
}

export async function listStudents(req, env, url, user) {
  requirePerm(user, "students.read");
  const { limit, offset } = page(url);
  const q = (url.searchParams.get("q") || "").slice(0, 100);
  const like = `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
  const rows = (await env.DB.prepare(`SELECT u.id, u.email, u.name, u.status, u.email_verified_at, u.created_at, u.last_login_at, u.is_demo,
    (SELECT GROUP_CONCAT(role) FROM user_roles r WHERE r.user_id = u.id) AS roles,
    (SELECT COUNT(*) FROM entitlements e WHERE e.user_id = u.id AND e.status = 'active') AS active_access
    FROM users u WHERE (u.email LIKE ?1 ESCAPE '\\' OR u.name LIKE ?1 ESCAPE '\\') ORDER BY u.created_at DESC LIMIT ?2 OFFSET ?3`).bind(like, limit, offset).all()).results;
  return json({ students: rows, limit, offset });
}

export async function getStudent(req, env, url, user, p) {
  requirePerm(user, "students.read");
  const u = await env.DB.prepare("SELECT id, email, name, status, email_verified_at, created_at, last_login_at, is_demo, onboarding FROM users WHERE id = ?").bind(p.id).first();
  if (!u) fail(404, "not_found");
  const q = (sql) => env.DB.prepare(sql).bind(p.id).all().then((r) => r.results);
  await audit(env, user.id, "admin.view_student", "user", p.id);
  return json({
    student: { ...u, onboarding: parseJson(u.onboarding, {}) },
    roles: (await q("SELECT role FROM user_roles WHERE user_id = ?")).map((r) => r.role),
    entitlements: await q(`SELECT e.*, c.title AS course_title, pr.title AS product_title FROM entitlements e LEFT JOIN courses c ON c.id = e.course_id
      LEFT JOIN products pr ON pr.id = e.product_id WHERE e.user_id = ? ORDER BY e.created_at DESC`),
    subscriptions: await q("SELECT * FROM subscriptions WHERE user_id = ?"),
    // Progress summary only. Private notes, bookmarks and highlights are not shown to administrators.
    progress: await q(`SELECT c.title AS course_title, COUNT(*) AS lessons_opened, SUM(lp.status = 'completed') AS completed, SUM(lp.engaged_sec) AS engaged_sec,
      MAX(lp.updated_at) AS last_activity FROM lesson_progress lp JOIN courses c ON c.id = lp.course_id WHERE lp.user_id = ? GROUP BY lp.course_id`),
    practice: await q(`SELECT COUNT(*) AS attempts, SUM(score) AS score, SUM(max_score) AS max FROM quiz_attempts WHERE user_id = ?`),
  });
}

export async function grantAccess(req, env, url, user, p) {
  requirePerm(user, "access.write");
  const b = await readJson(req);
  const u = await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(p.id).first();
  if (!u) fail(404, "not_found");
  const scope = ["course", "academy"].includes(b.scope) ? b.scope : fail(400, "invalid", "scope must be course or academy");
  let courseId = null;
  if (scope === "course") {
    const c = await env.DB.prepare("SELECT id FROM courses WHERE id = ? OR slug = ?").bind(String(b.course || ""), String(b.course || "")).first();
    if (!c) fail(400, "invalid", "Unknown course");
    courseId = c.id;
  }
  const source = ["manual", "complimentary", "promotional"].includes(b.source) ? b.source : "manual";
  const endsAt = b.ends_at ? new Date(b.ends_at) : null;
  if (endsAt && isNaN(endsAt)) fail(400, "invalid", "ends_at must be a date");
  const id = newId("ent"), t = now();
  await env.DB.prepare(`INSERT INTO entitlements (id, user_id, scope, course_id, source, status, starts_at, ends_at, granted_by, note, created_at, updated_at)
    VALUES (?,?,?,?,?, 'active', ?,?,?,?,?,?)`).bind(id, u.id, scope, courseId, source, t, endsAt ? endsAt.toISOString() : null, user.id, str(b.note, { max: 300, field: "Note" }), t, t).run();
  await audit(env, user.id, "access.grant", "user", u.id, { entitlement: id, scope, course_id: courseId, source, ends_at: endsAt });
  return json({ ok: true, id });
}

export async function revokeAccess(req, env, url, user, p) {
  requirePerm(user, "access.write");
  const r = await env.DB.prepare("UPDATE entitlements SET status = 'revoked', updated_at = ? WHERE id = ? AND status = 'active'").bind(now(), p.id).run();
  if (!r.meta.changes) fail(404, "not_found");
  await audit(env, user.id, "access.revoke", "entitlement", p.id);
  return json({ ok: true });
}

export async function setStudentStatus(req, env, url, user, p) {
  requirePerm(user, "students.write");
  const b = await readJson(req);
  if (!["active", "disabled"].includes(b.status)) fail(400, "invalid");
  if (p.id === user.id) fail(400, "invalid", "You can't change your own status.");
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET status = ?, updated_at = ? WHERE id = ?").bind(b.status, now(), p.id),
    ...(b.status === "disabled" ? [env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(p.id)] : []),
  ]);
  await audit(env, user.id, "student.status", "user", p.id, { status: b.status });
  return json({ ok: true });
}

// ---------- content ----------
export async function listCoursesAdmin(req, env, url, user) {
  requirePerm(user, "content.read");
  return json({ courses: (await env.DB.prepare(`SELECT c.*, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lesson_count FROM courses c ORDER BY c.sort, c.title`).all()).results });
}

export async function getCourseAdmin(req, env, url, user, p) {
  requirePerm(user, "content.read");
  const c = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(p.id).first();
  if (!c) fail(404, "not_found");
  const modules = (await env.DB.prepare("SELECT * FROM modules WHERE course_id = ? ORDER BY sort").bind(c.id).all()).results;
  const lessons = (await env.DB.prepare("SELECT * FROM lessons WHERE course_id = ? ORDER BY sort").bind(c.id).all()).results;
  const acts = (await env.DB.prepare("SELECT a.id, a.lesson_id, a.slug, a.type, a.title, a.sort, a.version, a.required, a.data FROM activities a JOIN lessons l ON l.id = a.lesson_id WHERE l.course_id = ? ORDER BY a.sort").bind(c.id).all()).results;
  const resources = (await env.DB.prepare("SELECT * FROM resources WHERE course_id = ? ORDER BY title").bind(c.id).all()).results;
  return json({ course: c, resources, modules: modules.map((m) => ({ ...m, lessons: lessons.filter((l) => l.module_id === m.id)
    .map((l) => ({ ...l, activities: acts.filter((a) => a.lesson_id === l.id).map((a) => ({ ...a, data: parseJson(a.data, {}) })) })) })) });
}

const courseFields = (b, c = {}) => ({
  title: b.title !== undefined ? str(b.title, { min: 1, max: 150, field: "Title" }) : c.title,
  subtitle: b.subtitle !== undefined ? str(b.subtitle, { max: 200, field: "Subtitle" }) : c.subtitle ?? "",
  description: b.description !== undefined ? str(b.description, { max: 5000, field: "Description" }) : c.description ?? "",
  category: b.category !== undefined ? str(b.category, { max: 40, field: "Category" }) : c.category ?? "general",
  level: b.level !== undefined ? str(b.level, { max: 40, field: "Level" }) : c.level ?? "",
  is_free: b.is_free !== undefined ? (bool(b.is_free) ? 1 : 0) : c.is_free ?? 0,
  cover_url: b.cover_url !== undefined ? (str(b.cover_url, { max: 500, field: "Cover" }) || null) : c.cover_url ?? null,
});

export async function createCourse(req, env, url, user) {
  requirePerm(user, "content.write");
  const b = await readJson(req);
  const s = slug(b.slug);
  if (await env.DB.prepare("SELECT 1 FROM courses WHERE slug = ?").bind(s).first()) fail(409, "exists", "A course with that slug exists.");
  const f = courseFields(b), id = newId("crs"), t = now();
  await env.DB.prepare(`INSERT INTO courses (id, slug, title, subtitle, description, category, level, is_free, cover_url, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?, 'draft', ?,?)`)
    .bind(id, s, f.title, f.subtitle, f.description, f.category, f.level, f.is_free, f.cover_url, t, t).run();
  await audit(env, user.id, "course.create", "course", id, { slug: s });
  return json({ ok: true, id });
}

export async function updateCourse(req, env, url, user, p) {
  requirePerm(user, "content.write");
  const c = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(p.id).first();
  if (!c) fail(404, "not_found");
  const b = await readJson(req);
  const f = courseFields(b, c);
  let status = c.status;
  if (b.status !== undefined) { if (!STATUSES.includes(b.status)) fail(400, "invalid"); status = b.status; }
  if (status === "published" && c.is_demo && env.ENVIRONMENT === "production") fail(400, "demo_in_production", "Demo courses can't be published in production.");
  await env.DB.prepare(`UPDATE courses SET title=?, subtitle=?, description=?, category=?, level=?, is_free=?, cover_url=?, status=?, updated_at=?,
    published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, ?) ELSE published_at END WHERE id = ?`)
    .bind(f.title, f.subtitle, f.description, f.category, f.level, f.is_free, f.cover_url, status, now(), status, now(), c.id).run();
  await audit(env, user.id, "course.update", "course", c.id, { status_from: c.status, status_to: status });
  return json({ ok: true });
}

export async function createModule(req, env, url, user, p) {
  requirePerm(user, "content.write");
  const b = await readJson(req);
  const c = await env.DB.prepare("SELECT id FROM courses WHERE id = ?").bind(p.id).first();
  if (!c) fail(404, "not_found");
  const s = slug(b.slug);
  const sort = (await env.DB.prepare("SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM modules WHERE course_id = ?").bind(c.id).first()).n;
  const id = newId("mod");
  await env.DB.prepare("INSERT INTO modules (id, course_id, slug, title, summary, sort, status) VALUES (?,?,?,?,?,?, 'draft')")
    .bind(id, c.id, s, str(b.title, { min: 1, max: 150, field: "Title" }), str(b.summary, { max: 1000, field: "Summary" }), sort).run();
  await audit(env, user.id, "module.create", "module", id);
  return json({ ok: true, id });
}

export async function updateModule(req, env, url, user, p) {
  requirePerm(user, "content.write");
  const m = await env.DB.prepare("SELECT * FROM modules WHERE id = ?").bind(p.id).first();
  if (!m) fail(404, "not_found");
  const b = await readJson(req);
  const status = b.status !== undefined ? (STATUSES.includes(b.status) ? b.status : fail(400, "invalid")) : m.status;
  await env.DB.prepare("UPDATE modules SET title=?, summary=?, status=? WHERE id=?").bind(
    b.title !== undefined ? str(b.title, { min: 1, max: 150, field: "Title" }) : m.title,
    b.summary !== undefined ? str(b.summary, { max: 1000, field: "Summary" }) : m.summary, status, m.id).run();
  await audit(env, user.id, "module.update", "module", m.id, { status });
  return json({ ok: true });
}

export async function createLesson(req, env, url, user, p) {
  requirePerm(user, "content.write");
  const m = await env.DB.prepare("SELECT * FROM modules WHERE id = ?").bind(p.id).first();
  if (!m) fail(404, "not_found");
  const b = await readJson(req);
  const s = slug(b.slug);
  if (await env.DB.prepare("SELECT 1 FROM lessons WHERE course_id = ? AND slug = ?").bind(m.course_id, s).first()) fail(409, "exists", "That lesson slug is used in this course.");
  const sort = (await env.DB.prepare("SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM lessons WHERE module_id = ?").bind(m.id).first()).n;
  const id = newId("les");
  await env.DB.prepare("INSERT INTO lessons (id, course_id, module_id, slug, title, summary, sort, is_preview, est_minutes, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?, 'draft', ?)")
    .bind(id, m.course_id, m.id, s, str(b.title, { min: 1, max: 150, field: "Title" }), str(b.summary, { max: 1000, field: "Summary" }), sort,
      bool(b.is_preview) ? 1 : 0, Math.max(0, Math.min(600, Number(b.est_minutes) || 0)), now()).run();
  await audit(env, user.id, "lesson.create", "lesson", id);
  return json({ ok: true, id });
}

export async function updateLesson(req, env, url, user, p) {
  requirePerm(user, "content.write");
  const l = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(p.id).first();
  if (!l) fail(404, "not_found");
  const b = await readJson(req);
  const status = b.status !== undefined ? (STATUSES.includes(b.status) ? b.status : fail(400, "invalid")) : l.status;
  await env.DB.prepare("UPDATE lessons SET title=?, summary=?, is_preview=?, est_minutes=?, status=?, updated_at=? WHERE id=?").bind(
    b.title !== undefined ? str(b.title, { min: 1, max: 150, field: "Title" }) : l.title,
    b.summary !== undefined ? str(b.summary, { max: 1000, field: "Summary" }) : l.summary,
    b.is_preview !== undefined ? (bool(b.is_preview) ? 1 : 0) : l.is_preview,
    b.est_minutes !== undefined ? Math.max(0, Math.min(600, Number(b.est_minutes) || 0)) : l.est_minutes, status, now(), l.id).run();
  await audit(env, user.id, "lesson.update", "lesson", l.id, { status });
  return json({ ok: true });
}

export async function reorder(req, env, url, user) {
  requirePerm(user, "content.write");
  const b = await readJson(req);
  const table = { modules: "modules", lessons: "lessons", activities: "activities" }[b.type] || fail(400, "invalid");
  const ids = Array.isArray(b.ids) ? b.ids.slice(0, 500).map(String) : fail(400, "invalid");
  await env.DB.batch(ids.map((id, i) => env.DB.prepare(`UPDATE ${table} SET sort = ? WHERE id = ?`).bind(i, id)));
  await audit(env, user.id, "content.reorder", b.type, null, { count: ids.length });
  return json({ ok: true });
}

export async function upsertActivity(req, env, url, user, p) {
  requirePerm(user, "content.write");
  const b = await readJson(req, 500_000);
  const errors = validateManifest({ manifest_version: 1, course: { slug: "x", title: "x" }, modules: [{ slug: "m", title: "m", lessons: [{ slug: "l", title: "l", activities: [b] }] }] });
  if (errors.length) fail(400, "invalid", errors.join("; ").replace(/module 1 \(m\) lesson 1 \(l\) /g, ""));
  const l = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(p.id).first();
  if (!l) fail(404, "not_found");
  const existing = await env.DB.prepare("SELECT * FROM activities WHERE lesson_id = ? AND slug = ?").bind(l.id, b.slug).first();
  const data = JSON.stringify(b.data || {});
  const hash = (await passageHash(b.data)) || (await sha256(data));
  if (existing) {
    await env.DB.prepare("UPDATE activities SET type=?, title=?, data=?, content_hash=?, required=?, version = version + 1 WHERE id = ?")
      .bind(b.type, str(b.title, { max: 150, field: "Title" }), data, hash, b.required ? 1 : 0, existing.id).run();
  } else {
    const sort = (await env.DB.prepare("SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM activities WHERE lesson_id = ?").bind(l.id).first()).n;
    await env.DB.prepare("INSERT INTO activities (id, lesson_id, slug, type, title, sort, data, content_hash, required) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(newId("act"), l.id, b.slug, b.type, str(b.title, { max: 150, field: "Title" }), sort, data, hash, b.required ? 1 : 0).run();
  }
  await env.DB.prepare("UPDATE lessons SET content_version = content_version + 1, updated_at = ? WHERE id = ?").bind(now(), l.id).run();
  await audit(env, user.id, existing ? "activity.update" : "activity.create", "lesson", l.id, { slug: b.slug, type: b.type });
  return json({ ok: true });
}

export async function deleteActivity(req, env, url, user, p) {
  requirePerm(user, "content.write");
  const a = await env.DB.prepare("SELECT * FROM activities WHERE id = ?").bind(p.id).first();
  if (!a) fail(404, "not_found");
  const used = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM quiz_attempts WHERE activity_id = ?1) + (SELECT COUNT(*) FROM highlights WHERE activity_id = ?1) AS n").bind(a.id).first();
  if (used.n && !bool(url.searchParams.get("force"))) fail(409, "in_use", `Students have ${used.n} answers or highlights on this activity. Add ?force=1 to delete them too.`);
  await env.DB.prepare("DELETE FROM activities WHERE id = ?").bind(a.id).run();
  await audit(env, user.id, "activity.delete", "activity", a.id, { slug: a.slug, student_items: used.n });
  return json({ ok: true });
}

export async function importContent(req, env, url, user) {
  requirePerm(user, "content.import");
  const m = await readJson(req, 5_000_000);
  const dryRun = url.searchParams.get("dry_run") !== "0";  // dry-run unless explicitly applied
  const result = await importManifest(env, m, { dryRun, actorId: user.id });
  await audit(env, user.id, dryRun ? "import.dry_run" : "import.apply", "course", result.course_id || null, { ok: result.ok, plan: result.plan, errors: result.errors?.length });
  return json(result, result.ok ? 200 : 422);
}

export async function uploadFile(req, env, url, user) {
  requirePerm(user, "content.write");
  if (!env.FILES) fail(503, "no_storage", "File storage is not connected.");
  const form = await req.formData();
  const file = form.get("file");
  if (!file || typeof file === "string") fail(400, "invalid", "Choose a file.");
  if (file.size > 95 * 1024 * 1024) fail(413, "too_large", "Files over 95 MB must be uploaded with the import script (see docs/CONTENT_IMPORT.md).");
  const kind = form.get("kind") === "resource" ? "resource" : "media";
  const allowed = ["application/pdf", "video/mp4", "audio/mpeg", "audio/mp4", "text/vtt", "image/png", "image/jpeg", "image/webp"];
  if (!allowed.includes(file.type)) fail(400, "invalid_type", `Allowed types: ${allowed.join(", ")}`);
  const course = await env.DB.prepare("SELECT id, slug FROM courses WHERE id = ?").bind(String(form.get("course_id") || "")).first();
  if (!course) fail(400, "invalid", "Choose a course.");
  const ext = { "application/pdf": "pdf", "video/mp4": "mp4", "audio/mpeg": "mp3", "audio/mp4": "m4a", "text/vtt": "vtt", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[file.type];
  const key = `${course.slug}/${kind}/${newId("f")}.${ext}`;
  await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
  const t = now();
  if (kind === "media") {
    const id = newId("med");
    await env.DB.prepare("INSERT INTO media (id, file_key, mime, size, course_id, created_at) VALUES (?,?,?,?,?,?)").bind(id, key, file.type, file.size, course.id, t).run();
    await audit(env, user.id, "media.upload", "media", id, { key, size: file.size });
    return json({ ok: true, media_id: id, file_key: key });
  }
  const s = slug(form.get("slug") || `res-${Date.now()}`);
  const id = newId("res");
  await env.DB.prepare(`INSERT INTO resources (id, slug, title, description, course_id, kind, file_key, mime, size, access, watermark, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?, 'draft', ?)
    ON CONFLICT(slug) DO UPDATE SET file_key = excluded.file_key, mime = excluded.mime, size = excluded.size`)
    .bind(id, s, str(form.get("title") || s, { max: 150, field: "Title" }), "", course.id, "worksheet", key, file.type, file.size,
      ["free", "registered", "entitled"].includes(form.get("access")) ? form.get("access") : "entitled", bool(form.get("watermark")) ? 1 : 0, t).run();
  await audit(env, user.id, "resource.upload", "resource", s, { key, size: file.size });
  return json({ ok: true, resource_slug: s, file_key: key });
}

export async function updateResource(req, env, url, user, p) {
  requirePerm(user, "content.write");
  const r = await env.DB.prepare("SELECT * FROM resources WHERE id = ?").bind(p.id).first();
  if (!r) fail(404, "not_found");
  const b = await readJson(req);
  await env.DB.prepare("UPDATE resources SET title=?, access=?, status=?, watermark=? WHERE id=?").bind(
    b.title !== undefined ? str(b.title, { min: 1, max: 150, field: "Title" }) : r.title,
    ["free", "registered", "entitled"].includes(b.access) ? b.access : r.access,
    STATUSES.includes(b.status) ? b.status : r.status, b.watermark !== undefined ? (bool(b.watermark) ? 1 : 0) : r.watermark, r.id).run();
  await audit(env, user.id, "resource.update", "resource", r.id);
  return json({ ok: true });
}

export async function products(req, env, url, user) {
  requirePerm(user, "billing.read");
  return json({ products: (await env.DB.prepare("SELECT p.*, (SELECT GROUP_CONCAT(c.slug) FROM product_courses pc JOIN courses c ON c.id = pc.course_id WHERE pc.product_id = p.id) AS courses FROM products p").all()).results });
}

export async function outbox(req, env, url, user) {
  requirePerm(user, "*");
  if (env.ENVIRONMENT === "production") fail(404, "not_found");
  return json({ emails: (await env.DB.prepare("SELECT * FROM email_outbox ORDER BY created_at DESC LIMIT 50").all()).results });
}

export async function auditLog(req, env, url, user) {
  requirePerm(user, "*");
  const { limit, offset } = page(url, 200);
  return json({ entries: (await env.DB.prepare("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(limit, offset).all()).results });
}

export async function dataRequests(req, env, url, user) {
  requirePerm(user, "*");
  return json({ requests: (await env.DB.prepare("SELECT d.*, u.email FROM data_requests d LEFT JOIN users u ON u.id = d.user_id ORDER BY d.created_at DESC").all()).results });
}

// Completes a deletion request: removes the account and everything linked to it (cascade), keeping only
// anonymous payment rows (user_id set to NULL) for accounting.
export async function completeDeletion(req, env, url, user, p) {
  requirePerm(user, "*");
  const d = await env.DB.prepare("SELECT * FROM data_requests WHERE id = ? AND kind = 'deletion' AND status = 'open'").bind(p.id).first();
  if (!d) fail(404, "not_found");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(d.user_id),
    env.DB.prepare("UPDATE data_requests SET status = 'done', resolved_at = ? WHERE id = ?").bind(now(), d.id),
  ]);
  await audit(env, user.id, "account.deleted", "user", d.user_id);
  return json({ ok: true });
}

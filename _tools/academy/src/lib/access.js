// Entitlements: who may open which course, lesson and resource. Every check runs on the server.
import { now } from "./core.js";
import { isAdmin } from "./auth.js";

// Active entitlements for a user, already filtered by status and dates.
export async function activeEntitlements(env, userId) {
  if (!userId) return [];
  const t = now();
  const rows = (await env.DB.prepare(
    `SELECT e.*, p.kind AS product_kind FROM entitlements e LEFT JOIN products p ON p.id = e.product_id
     WHERE e.user_id = ? AND e.status = 'active' AND e.starts_at <= ? AND (e.ends_at IS NULL OR e.ends_at > ?)`
  ).bind(userId, t, t).all()).results;
  return rows;
}

// Set of course ids (or "*" for academy-wide) the user is entitled to.
export async function entitledCourseIds(env, userId) {
  const ents = await activeEntitlements(env, userId);
  const ids = new Set();
  const productIds = [];
  for (const e of ents) {
    if (e.scope === "academy" || e.product_kind === "academy") ids.add("*");
    else if (e.scope === "course" && e.course_id) ids.add(e.course_id);
    else if (e.product_id) productIds.push(e.product_id);
  }
  if (productIds.length) {
    const q = `SELECT course_id FROM product_courses WHERE product_id IN (${productIds.map(() => "?").join(",")})`;
    for (const r of (await env.DB.prepare(q).bind(...productIds).all()).results) ids.add(r.course_id);
  }
  return ids;
}

export function courseVisible(user, course) {
  return course && (course.status === "published" || isAdmin(user));
}

// Access level for a course: "full" (all lessons), "preview" (free previews only), or "none".
export async function courseAccess(env, user, course, entitled) {
  if (!courseVisible(user, course)) return "none";
  if (isAdmin(user)) return "full";
  if (course.is_free && user) return "full";
  const ids = entitled || (user ? await entitledCourseIds(env, user.id) : new Set());
  if (ids.has("*") || ids.has(course.id)) return "full";
  return "preview";
}

export async function lessonAccess(env, user, course, lesson, entitled) {
  if (!lesson) return false;
  if (!isAdmin(user)) {
    if (lesson.status !== "published") return false;
    // A published lesson inside a draft or archived module stays hidden, as it is in the course outline.
    const mod = await env.DB.prepare("SELECT status FROM modules WHERE id = ?").bind(lesson.module_id).first();
    if (!mod || mod.status !== "published") return false;
  }
  const level = await courseAccess(env, user, course, entitled);
  if (level === "full") return true;
  if (level === "preview" && lesson.is_preview) return true;
  return false;
}

export async function resourceAccess(env, user, res) {
  if (!res) return false;
  if (isAdmin(user)) return true;
  if (res.status !== "published") return false;
  if (res.access === "free") return true;
  if (!user) return false;
  if (res.access === "registered") return true;
  const ids = await entitledCourseIds(env, user.id);
  if (ids.has("*")) return true;
  if (res.course_id && ids.has(res.course_id)) return true;
  if (res.course_id) {
    const c = await env.DB.prepare("SELECT is_free FROM courses WHERE id = ?").bind(res.course_id).first();
    if (c && c.is_free) return true;
  }
  return false;
}

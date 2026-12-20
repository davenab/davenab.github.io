// Development / staging seed. Refused in production. On staging it also needs the DEV_SEED_KEY secret.
import { json, fail, now, newId, readJson, timingSafeEqual } from "../lib/core.js";
import { importManifest } from "../lib/content.js";

const PERSONAS = [
  { email: "free.student@demo.davenab.invalid", name: "Fran (free)", roles: ["student"] },
  { email: "subscribed.student@demo.davenab.invalid", name: "Sam (subscribed)", roles: ["student"], access: "subscription" },
  { email: "expired.student@demo.davenab.invalid", name: "Eli (expired)", roles: ["student"], access: "expired" },
  { email: "granted.student@demo.davenab.invalid", name: "Grace (manual access)", roles: ["student"], access: "manual" },
  { email: "admin@demo.davenab.invalid", name: "Demo Admin", roles: ["student", "admin"] },
];

export async function seed(req, env) {
  if (env.ENVIRONMENT === "production") fail(404, "not_found");
  if (env.ENVIRONMENT !== "development") {
    if (!env.DEV_SEED_KEY || !timingSafeEqual(req.headers.get("X-Seed-Key") || "", env.DEV_SEED_KEY)) fail(403, "forbidden");
  }
  const b = await readJson(req, 5_000_000);
  const t = now();
  const results = [];
  for (const [i, m] of (b.manifests || []).entries()) {
    m.demo = true;
    const r = await importManifest(env, m, { dryRun: false });
    if (!r.ok) return json({ ok: false, errors: r.errors }, 422);
    results.push(r);
    if (b.publish?.[i]) {
      await env.DB.batch([
        env.DB.prepare("UPDATE courses SET status = 'published', published_at = COALESCE(published_at, ?) WHERE id = ?").bind(t, r.course_id),
        env.DB.prepare("UPDATE modules SET status = 'published' WHERE course_id = ?").bind(r.course_id),
        env.DB.prepare("UPDATE lessons SET status = 'published' WHERE course_id = ? AND slug NOT IN (SELECT value FROM json_each(?))").bind(r.course_id, JSON.stringify(m.keep_draft || [])),
        env.DB.prepare("UPDATE resources SET status = 'published' WHERE course_id = ?").bind(r.course_id),
      ]);
    }
  }
  const courseId = results[0]?.course_id;
  // Demo product (no Stripe price, so it can't be bought until a test price is attached).
  await env.DB.prepare(`INSERT OR IGNORE INTO products (id, slug, title, description, kind, billing, status, created_at) VALUES (?, 'demo-course-subscription', 'Demo course subscription (sample)', 'Sample product for testing only.', 'course', 'subscription', 'draft', ?)`).bind(newId("prd"), t).run();
  const prod = await env.DB.prepare("SELECT id FROM products WHERE slug = 'demo-course-subscription'").first();
  if (courseId) await env.DB.prepare("INSERT OR IGNORE INTO product_courses (product_id, course_id) VALUES (?,?)").bind(prod.id, courseId).run();
  for (const p of PERSONAS) {
    let u = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(p.email).first();
    if (!u) {
      u = { id: newId("usr") };
      // "!" is not a valid hash, so demo accounts can never sign in with a password, only through demo sign-in.
      await env.DB.prepare(`INSERT INTO users (id, email, name, password_hash, email_verified_at, is_demo, terms_version, terms_accepted_at, created_at, updated_at) VALUES (?,?,?, '!', ?, 1, 'demo', ?, ?, ?)`)
        .bind(u.id, p.email, p.name, t, t, t, t).run();
      for (const r of p.roles) await env.DB.prepare("INSERT OR IGNORE INTO user_roles (user_id, role) VALUES (?,?)").bind(u.id, r).run();
    }
    if (p.access && courseId) {
      await env.DB.prepare("DELETE FROM entitlements WHERE user_id = ?").bind(u.id).run();
      const past = new Date(Date.now() - 10 * 86400000).toISOString(), future = new Date(Date.now() + 30 * 86400000).toISOString();
      const row = p.access === "subscription" ? ["product", null, prod.id, "subscription", "active", past, future]
        : p.access === "expired" ? ["product", null, prod.id, "subscription", "expired", past, new Date(Date.now() - 86400000).toISOString()]
        : ["course", courseId, null, "manual", "active", past, null];
      await env.DB.prepare(`INSERT INTO entitlements (id, user_id, scope, course_id, product_id, source, status, starts_at, ends_at, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?, 'demo', ?, ?)`)
        .bind(newId("ent"), u.id, ...row, t, t).run();
    }
  }
  return json({ ok: true, courses: results.map((r) => r.course_id), personas: PERSONAS.map((p) => p.email) });
}

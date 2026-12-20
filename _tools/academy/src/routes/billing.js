import { json, fail, readJson, slug, now } from "../lib/core.js";
import { requireUser } from "../lib/auth.js";
import { billingEnabled, createCheckout, createPortal, verifyStripeSignature, handleStripeEvent } from "../lib/billing.js";

export async function billingSummary(req, env, url, user) {
  requireUser(user);
  const q = (sql) => env.DB.prepare(sql).bind(user.id).all().then((r) => r.results);
  return json({
    enabled: billingEnabled(env),
    mode: (env.STRIPE_SECRET_KEY || "").startsWith("sk_live_") ? "live" : "test",
    subscriptions: await q(`SELECT s.status, s.current_period_end, s.cancel_at_period_end, p.title AS product_title FROM subscriptions s LEFT JOIN products p ON p.id = s.product_id WHERE s.user_id = ? ORDER BY s.updated_at DESC`),
    payments: await q("SELECT amount, currency, status, description, created_at FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 50"),
    access: await q(`SELECT e.id, e.scope, e.source, e.status, e.starts_at, e.ends_at, c.title AS course_title, p.title AS product_title FROM entitlements e
      LEFT JOIN courses c ON c.id = e.course_id LEFT JOIN products p ON p.id = e.product_id WHERE e.user_id = ? ORDER BY e.created_at DESC`),
    products: (await env.DB.prepare("SELECT slug, title, description, kind, billing FROM products WHERE status = 'active' ORDER BY title").all()).results,
    now: now(),
  });
}
export async function checkout(req, env, url, user) {
  requireUser(user);
  const b = await readJson(req);
  const p = await env.DB.prepare("SELECT * FROM products WHERE slug = ?").bind(slug(b.product, "product")).first();
  if (!p) fail(404, "not_found");
  return json({ url: await createCheckout(env, user, p, url.origin) });
}
export async function portal(req, env, url, user) {
  requireUser(user);
  return json({ url: await createPortal(env, user, url.origin) });
}
export async function stripeWebhook(req, env) {
  const body = await req.text();
  if (body.length > 1_000_000) fail(413, "too_large");
  await verifyStripeSignature(env, req.headers.get("Stripe-Signature"), body);
  let event;
  try { event = JSON.parse(body); } catch { fail(400, "bad_json"); }
  if (!event?.id || !event?.type) fail(400, "bad_event");
  if (event.livemode && env.BILLING_LIVE !== "approved") return json({ ignored: "livemode" }); // live events ignored until approved
  return json(await handleStripeEvent(env, event));
}

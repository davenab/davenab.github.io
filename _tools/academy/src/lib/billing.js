// Stripe (test mode only until the owner approves live billing). No card details ever reach this Worker:
// students pay on Stripe's own Checkout page, and Stripe tells us the result through signed webhooks.
import { fail, now, newId, hmacHex, timingSafeEqual, audit, addDays } from "./core.js";

export function billingEnabled(env) {
  const k = env.STRIPE_SECRET_KEY || "";
  if (!k) return false;
  if (k.startsWith("sk_live_") && env.BILLING_LIVE !== "approved") return false; // live keys refused unless explicitly approved
  return true;
}

async function stripe(env, path, params) {
  const body = new URLSearchParams();
  const add = (prefix, v) => {
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) add(prefix ? `${prefix}[${k}]` : k, x);
    else if (v !== undefined && v !== null) body.append(prefix, String(v));
  };
  add("", params);
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await r.json();
  if (!r.ok) fail(502, "stripe_error", data?.error?.message || "Payment provider error");
  return data;
}

export async function createCheckout(env, user, product, origin) {
  if (!billingEnabled(env)) fail(503, "billing_off", "Payments are not switched on yet.");
  if (!product.stripe_price_id || product.status !== "active") fail(400, "not_for_sale", "This option is not on sale yet.");
  const cust = await env.DB.prepare("SELECT stripe_customer_id FROM billing_customers WHERE user_id = ?").bind(user.id).first();
  const session = await stripe(env, "checkout/sessions", {
    mode: product.billing === "one_time" ? "payment" : "subscription",
    line_items: { 0: { price: product.stripe_price_id, quantity: 1 } },
    client_reference_id: user.id,
    ...(cust ? { customer: cust.stripe_customer_id } : { customer_email: user.email }),
    metadata: { user_id: user.id, product_id: product.id },
    ...(product.billing === "one_time" ? {} : { subscription_data: { metadata: { user_id: user.id, product_id: product.id } } }),
    success_url: `${origin}/#/billing?checkout=success`,
    cancel_url: `${origin}/#/billing?checkout=cancelled`,
  });
  return session.url;
}

export async function createPortal(env, user, origin) {
  if (!billingEnabled(env)) fail(503, "billing_off", "Payments are not switched on yet.");
  const cust = await env.DB.prepare("SELECT stripe_customer_id FROM billing_customers WHERE user_id = ?").bind(user.id).first();
  if (!cust) fail(404, "no_customer", "There is no billing account yet.");
  const s = await stripe(env, "billing_portal/sessions", { customer: cust.stripe_customer_id, return_url: `${origin}/#/billing` });
  return s.url;
}

// Stripe-Signature: t=timestamp,v1=hex(HMAC_SHA256(secret, `${t}.${body}`)). Tolerance 5 minutes.
export async function verifyStripeSignature(env, header, body) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) fail(503, "webhook_off");
  const parts = Object.fromEntries((header || "").split(",").map((p) => p.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v]));
  const sigs = (header || "").split(",").filter((p) => p.trim().startsWith("v1=")).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length) fail(400, "bad_signature");
  if (Math.abs(Date.now() / 1000 - t) > 300) fail(400, "stale_signature");
  const expected = await hmacHex(secret, `${t}.${body}`);
  if (!sigs.some((s) => timingSafeEqual(s, expected))) fail(400, "bad_signature");
}

const GRACE_DAYS = 3; // payment retries: access continues this long past the period end
const ACTIVE = ["active", "trialing", "past_due"];

export async function handleStripeEvent(env, event) {
  // Idempotency: each Stripe event id is processed once, however often Stripe re-sends it.
  const ins = await env.DB.prepare("INSERT OR IGNORE INTO stripe_events (id, type, received_at, status) VALUES (?,?,?, 'processing')")
    .bind(event.id, event.type, now()).run();
  if (!ins.meta.changes) return { duplicate: true };
  const o = event.data?.object || {};
  try {
    if (event.type === "checkout.session.completed") {
      const userId = o.client_reference_id || o.metadata?.user_id;
      if (userId && o.customer) await env.DB.prepare("INSERT OR IGNORE INTO billing_customers (user_id, stripe_customer_id) VALUES (?,?)").bind(userId, o.customer).run();
      if (o.mode === "payment" && userId && o.metadata?.product_id && o.payment_status === "paid") {
        const p = await env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(o.metadata.product_id).first();
        if (p) await grantProduct(env, userId, p, "purchase", p.access_days ? addDays(now(), p.access_days) : null, null);
        await recordPayment(env, userId, o.payment_intent || o.id, o.amount_total, o.currency, "paid", p ? p.title : "Purchase");
      }
    } else if (event.type.startsWith("customer.subscription.")) {
      await syncSubscription(env, o, event.type === "customer.subscription.deleted", Number(event.created) || 0);
    } else if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
      const userId = await userForCustomer(env, o.customer);
      await recordPayment(env, userId, o.id, o.amount_paid ?? o.amount_due, o.currency, event.type === "invoice.paid" ? "paid" : "failed", o.lines?.data?.[0]?.description || "Subscription");
    }
    await env.DB.prepare("UPDATE stripe_events SET status = 'done' WHERE id = ?").bind(event.id).run();
    return { ok: true };
  } catch (e) {
    // Let Stripe retry: forget the event so the next delivery is processed again.
    await env.DB.prepare("DELETE FROM stripe_events WHERE id = ?").bind(event.id).run();
    throw e;
  }
}

async function userForCustomer(env, customerId) {
  const r = await env.DB.prepare("SELECT user_id FROM billing_customers WHERE stripe_customer_id = ?").bind(customerId).first();
  return r ? r.user_id : null;
}
async function recordPayment(env, userId, objId, amount, currency, status, description) {
  await env.DB.prepare(`INSERT INTO payments (id, user_id, stripe_object_id, amount, currency, status, description, created_at) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(stripe_object_id) DO UPDATE SET status = excluded.status`)
    .bind(newId("pay"), userId, objId, amount ?? null, currency || null, status, description || "", now()).run();
}

async function grantProduct(env, userId, product, source, endsAt, subId) {
  const t = now();
  const scope = product.kind === "academy" ? "academy" : "product";
  const existing = subId ? await env.DB.prepare("SELECT id FROM entitlements WHERE stripe_subscription_id = ?").bind(subId).first() : null;
  if (existing) {
    await env.DB.prepare("UPDATE entitlements SET status = 'active', ends_at = ?, updated_at = ? WHERE id = ?").bind(endsAt, t, existing.id).run();
  } else {
    await env.DB.prepare(`INSERT INTO entitlements (id, user_id, scope, product_id, source, status, starts_at, ends_at, stripe_subscription_id, note, created_at, updated_at)
      VALUES (?,?,?,?,?, 'active', ?,?,?, '', ?,?)`).bind(newId("ent"), userId, scope, product.id, source, t, endsAt, subId, t, t).run();
  }
}

export async function syncSubscription(env, sub, deleted, eventCreated = 0) {
  const userId = sub.metadata?.user_id || (await userForCustomer(env, sub.customer));
  if (!userId) return;
  // Stripe does not promise delivery order. Ignore an event older than the last one applied, and never let a
  // late "updated" event bring a cancelled subscription back (Stripe can't reactivate a cancelled one).
  const prev = await env.DB.prepare("SELECT status, last_event_created FROM subscriptions WHERE stripe_subscription_id = ?").bind(sub.id).first();
  if (prev && (eventCreated && eventCreated < (prev.last_event_created || 0) || (prev.status === "canceled" && !deleted))) {
    await audit(env, null, "billing.event_ignored_out_of_order", "subscription", sub.id, { status: sub.status, event_created: eventCreated });
    return;
  }
  if (sub.customer) await env.DB.prepare("INSERT OR IGNORE INTO billing_customers (user_id, stripe_customer_id) VALUES (?,?)").bind(userId, sub.customer).run();
  const productId = sub.metadata?.product_id || null;
  const periodEnd = sub.current_period_end || sub.items?.data?.[0]?.current_period_end;
  const periodEndIso = periodEnd ? new Date(periodEnd * 1000).toISOString() : null;
  const status = deleted ? "canceled" : sub.status;
  await env.DB.prepare(`INSERT INTO subscriptions (stripe_subscription_id, user_id, product_id, status, current_period_end, cancel_at_period_end, updated_at, last_event_created)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(stripe_subscription_id) DO UPDATE SET status=excluded.status, current_period_end=excluded.current_period_end,
    cancel_at_period_end=excluded.cancel_at_period_end, product_id=COALESCE(excluded.product_id, subscriptions.product_id), updated_at=excluded.updated_at,
    last_event_created=MAX(subscriptions.last_event_created, excluded.last_event_created)`)
    .bind(sub.id, userId, productId, status, periodEndIso, sub.cancel_at_period_end ? 1 : 0, now(), eventCreated).run();
  const product = productId ? await env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(productId).first() : null;
  if (ACTIVE.includes(status) && product) {
    await grantProduct(env, userId, product, "subscription", periodEndIso ? addDays(periodEndIso, GRACE_DAYS) : null, sub.id);
  } else if (!ACTIVE.includes(status)) {
    // Access ends; learning history (progress, notes, highlights, attempts) is never touched.
    await env.DB.prepare("UPDATE entitlements SET status = 'expired', updated_at = ? WHERE stripe_subscription_id = ? AND status = 'active'").bind(now(), sub.id).run();
  }
  await audit(env, null, "billing.subscription_sync", "subscription", sub.id, { status, user_id: userId });
}

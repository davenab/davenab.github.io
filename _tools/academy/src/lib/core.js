// Shared helpers: HTTP responses, errors, ids, hashing, validation, rate limits, audit log.

export class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
export const fail = (status, code, message) => { throw new HttpError(status, code, message); };

const SEC_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SEC_HEADERS, ...extra },
  });
}
export function withSecurity(res, env) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(SEC_HEADERS)) if (!h.has(k)) h.set(k, v);
  if (env.ENVIRONMENT !== "production") h.set("X-Robots-Tag", "noindex, nofollow");
  if (isHttps(env)) h.set("Strict-Transport-Security", "max-age=31536000");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
export const isHttps = (env) => env.ENVIRONMENT !== "development";

export const now = () => new Date().toISOString();
export const addDays = (d, n) => new Date(new Date(d).getTime() + n * 86400000).toISOString();
export const today = () => new Date().toISOString().slice(0, 10);

export function randomToken(bytes = 32) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export const newId = (prefix) => `${prefix}_${randomToken(12)}`;

export const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
export async function sha256(text) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))); }
export function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
export async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

// ---------- validation ----------
export async function readJson(req, max = 200_000) {
  const len = Number(req.headers.get("Content-Length") || 0);
  if (len > max) fail(413, "too_large");
  const text = await req.text();
  if (text.length > max) fail(413, "too_large");
  if (!text) return {};
  try { const v = JSON.parse(text); if (v && typeof v === "object") return v; } catch {}
  fail(400, "bad_json");
}
export function str(v, { min = 0, max = 500, field = "value", trim = true } = {}) {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") fail(400, "invalid", `${field} must be text`);
  if (trim) v = v.trim();
  if (v.length < min) fail(400, "invalid", `${field} is too short`);
  if (v.length > max) fail(400, "invalid", `${field} is too long`);
  return v;
}
export const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
export function email(v) {
  const e = str(v, { max: 254, field: "Email" }).toLowerCase();
  if (!EMAIL_RE.test(e)) fail(400, "invalid_email", "Please enter a valid email address.");
  return e;
}
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
export function slug(v, field = "slug") {
  const s = str(v, { min: 1, max: 80, field });
  if (!SLUG_RE.test(s)) fail(400, "invalid_slug", `${field} must use lower-case letters, numbers and hyphens`);
  return s;
}
export const bool = (v) => v === true || v === 1 || v === "1" || v === "true";
export function parseJson(text, fallback) { try { return JSON.parse(text); } catch { return fallback; } }

// ---------- rate limiting (fixed window in D1) ----------
export async function rateLimit(env, key, limit, windowSec) {
  const nowSec = Math.floor(Date.now() / 1000);
  const win = nowSec - (nowSec % windowSec);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN window_start = ?2 THEN count + 1 ELSE 1 END,
       window_start = ?2
     RETURNING count`
  ).bind(key, win).first();
  if (row && row.count > limit) fail(429, "rate_limited", "Too many attempts. Please wait a few minutes and try again.");
}
export async function clientKey(req) {
  const ip = req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For") || "local";
  return (await sha256("ip:" + ip)).slice(0, 24); // never store raw IPs
}

export async function audit(env, actorId, action, targetType, targetId, detail = {}) {
  await env.DB.prepare("INSERT INTO audit_log (id, actor_id, action, target_type, target_id, detail, created_at) VALUES (?,?,?,?,?,?,?)")
    .bind(newId("aud"), actorId || null, action, targetType || null, targetId || null, JSON.stringify(detail), now()).run();
}

export function page(url, maxLimit = 100) {
  const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "50", 10) || 50, 1), maxLimit);
  const offset = Math.max(parseInt(url.searchParams.get("offset") || "0", 10) || 0, 0);
  return { limit, offset };
}

// Passwords, sessions, CSRF defence, roles and permissions.
import { fail, now, addDays, randomToken, sha256, hex, timingSafeEqual, isHttps } from "./core.js";

const ITER_DEFAULT = 100000; // PBKDF2-SHA256. Workers' WebCrypto caps PBKDF2 at 100k iterations.
const enc = new TextEncoder();

export async function hashPassword(password, env) {
  const iter = Number(env.PBKDF2_ITERATIONS || ITER_DEFAULT);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(password, salt, iter);
  return `pbkdf2-sha256$${iter}$${hex(salt)}$${hex(bits)}`;
}
async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
}
export async function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const salt = new Uint8Array(parts[2].match(/../g).map((h) => parseInt(h, 16)));
  const bits = hex(await pbkdf2(password, salt, Number(parts[1])));
  return timingSafeEqual(bits, parts[3]);
}
// Used when the email is unknown, so a login takes about as long either way (no account enumeration by timing).
export const DUMMY_HASH = "pbkdf2-sha256$100000$00000000000000000000000000000000$" + "0".repeat(64);

const COMMON = new Set(["password", "password1", "password123", "12345678", "123456789", "1234567890", "qwertyuiop", "iloveyou12", "ielts12345", "letmein123", "welcome123", "abcdefghij", "1111111111", "passw0rd12"]);
export function checkPassword(pw, emailAddr) {
  if (typeof pw !== "string" || pw.length < 10) fail(400, "weak_password", "Use at least 10 characters.");
  if (pw.length > 200) fail(400, "weak_password", "That password is too long.");
  const low = pw.toLowerCase();
  if (COMMON.has(low) || (emailAddr && low.includes(emailAddr.split("@")[0]) && emailAddr.split("@")[0].length > 3))
    fail(400, "weak_password", "Choose a less predictable password.");
  return pw;
}

// ---------- sessions ----------
const SESSION_DAYS = 14;
const SESSION_MAX_DAYS = 60; // absolute cap: a session is never extended past this, however active it is
export const cookieName = (env) => (isHttps(env) ? "__Host-dna_s" : "dna_s");

export async function createSession(env, userId, req, mfa = 0) {
  const token = randomToken(32);
  const t = now();
  await env.DB.prepare("INSERT INTO sessions (id_hash, user_id, created_at, expires_at, last_seen_at, ua, mfa) VALUES (?,?,?,?,?,?,?)")
    .bind(await sha256(token), userId, t, addDays(t, SESSION_DAYS), t, (req.headers.get("User-Agent") || "").slice(0, 200), mfa ? 1 : 0).run();
  return sessionCookie(env, token, SESSION_DAYS * 86400);
}
export function sessionCookie(env, token, maxAge) {
  const secure = isHttps(env) ? "; Secure" : "";
  return `${cookieName(env)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
export const clearCookie = (env) => sessionCookie(env, "", 0);

function readCookie(req, name) {
  const c = req.headers.get("Cookie") || "";
  for (const part of c.split(/;\s*/)) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1); }
  return null;
}

export async function loadUser(req, env) {
  const token = readCookie(req, cookieName(env));
  if (!token || token.length > 100) return null;
  const idHash = await sha256(token);
  const row = await env.DB.prepare(
    `SELECT s.id_hash, s.expires_at, s.last_seen_at, s.created_at AS session_created_at, s.mfa AS session_mfa, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?`
  ).bind(idHash).first();
  if (!row) return null;
  if (row.expires_at < now() || row.status !== "active" || Date.now() - Date.parse(row.session_created_at) > SESSION_MAX_DAYS * 86400000) {
    await env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?").bind(idHash).run();
    return null;
  }
  // Slide the expiry at most once an hour, so normal browsing costs no writes.
  if (Date.now() - Date.parse(row.last_seen_at) > 3600_000) {
    const t = now();
    await env.DB.prepare("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id_hash = ?").bind(t, addDays(t, SESSION_DAYS), idHash).run();
  }
  const roles = (await env.DB.prepare("SELECT role FROM user_roles WHERE user_id = ?").bind(row.id).all()).results.map((r) => r.role);
  const { password_hash, id_hash, expires_at, last_seen_at, session_created_at, session_mfa, totp_secret, ...user } = row;
  // Staff roles (admin, editor, teacher) work only in a session signed in with the second step, except in local
  // development or where REQUIRE_ADMIN_2FA is "off" (never in production). Until then the account acts as a student.
  const staff = roles.some((r) => r !== "student");
  const mfaRequired = env.ENVIRONMENT === "production" || (env.ENVIRONMENT !== "development" && env.REQUIRE_ADMIN_2FA !== "off");
  const staffLocked = staff && mfaRequired && !session_mfa;
  return { ...user, roles: staffLocked ? ["student"] : roles, staffLocked, mfa: !!session_mfa, sessionHash: idHash };
}

// ---------- CSRF ----------
// State-changing API calls must (1) carry the X-DNA header, which cross-site forms cannot set without a CORS
// pre-flight that this Worker never approves, and (2) if the browser sends Origin, come from this origin.
export function checkCsrf(req, url) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  if (url.pathname === "/api/stripe/webhook") return; // verified by signature instead
  if (req.headers.get("X-DNA") !== "1") fail(403, "csrf");
  const origin = req.headers.get("Origin");
  if (origin && origin !== url.origin) fail(403, "csrf");
}

// ---------- roles ----------
// Permissions per role. New roles (teacher, editor) only need a line here plus a row in user_roles.
export const ROLE_PERMS = {
  admin: ["*"],
  editor: ["content.read", "content.write", "content.import"],
  teacher: ["students.read", "progress.read"],
  student: [],
};
export function can(user, perm) {
  if (!user) return false;
  return user.roles.some((r) => (ROLE_PERMS[r] || []).some((p) => p === "*" || p === perm || (p.endsWith(".*") && perm.startsWith(p.slice(0, -1)))));
}
export function requireUser(user) { if (!user) fail(401, "auth_required", "Please sign in."); return user; }
export function requirePerm(user, perm) { requireUser(user); if (!can(user, perm)) fail(403, "forbidden"); return user; }
export const isAdmin = (user) => can(user, "*") || can(user, "content.read");

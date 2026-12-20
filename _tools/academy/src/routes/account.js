// Registration, sign-in, password reset, account settings, data export and deletion requests.
import { json, fail, now, addDays, newId, randomToken, sha256, readJson, str, email as emailField, bool, rateLimit, clientKey, audit, parseJson } from "../lib/core.js";
import { hashPassword, verifyPassword, checkPassword, DUMMY_HASH, createSession, clearCookie, requireUser } from "../lib/auth.js";
import { sendEmail, templates } from "../lib/email.js";
import { activeEntitlements } from "../lib/access.js";
import { newSecret, verifyTotp, otpauthUri } from "../lib/totp.js";

export const TERMS_VERSION = "2026-12-draft";
const GENERIC_REGISTER = { ok: true, message: "Check your email to confirm your account." };
const GENERIC_FORGOT = { ok: true, message: "If an account uses that email, we've sent a reset link." };

async function makeToken(env, userId, kind, hours, data = null) {
  const token = randomToken(32);
  await env.DB.prepare("INSERT INTO tokens (token_hash, user_id, kind, data, expires_at) VALUES (?,?,?,?,?)")
    .bind(await sha256(token), userId, kind, data, new Date(Date.now() + hours * 3600_000).toISOString()).run();
  return token;
}
async function useToken(env, token, kind) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) fail(400, "bad_token", "This link is not valid.");
  const h = await sha256(token);
  const row = await env.DB.prepare("SELECT * FROM tokens WHERE token_hash = ? AND kind = ?").bind(h, kind).first();
  if (!row || row.used_at || row.expires_at < now()) fail(400, "bad_token", "This link has expired or was already used.");
  const upd = await env.DB.prepare("UPDATE tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL").bind(now(), h).run();
  if (!upd.meta.changes) fail(400, "bad_token", "This link was already used.");
  return row;
}
const link = (url, path) => `${url.origin}/#${path}`;

async function turnstile(env, req, body) {
  if (!env.TURNSTILE_SECRET) return;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", String(body.turnstile || ""));
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  const d = await r.json().catch(() => ({}));
  if (!d.success) fail(400, "bot_check", "Please complete the check and try again.");
}

export async function register(req, env, url) {
  const ck = await clientKey(req);
  await rateLimit(env, `reg:${ck}`, 10, 3600);
  const b = await readJson(req);
  const em = emailField(b.email);
  const name = str(b.name, { min: 1, max: 80, field: "Name" });
  checkPassword(b.password, em);
  if (!bool(b.accept_terms)) fail(400, "terms_required", "Please accept the terms and privacy policy.");
  await turnstile(env, req, b);
  await rateLimit(env, `reg-email:${await sha256(em)}`, 3, 3600);
  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(em).first();
  if (existing) {
    // Same answer either way, so the form can't be used to find out who has an account.
    await sendEmail(env, em, ...templates.existing(link(url, "/login")));
    return json(GENERIC_REGISTER);
  }
  const id = newId("usr"), t = now();
  const prefs = { marketing_emails: bool(b.marketing_emails), progress_emails: true };
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO users (id, email, name, password_hash, terms_version, terms_accepted_at, prefs, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .bind(id, em, name, await hashPassword(b.password, env), TERMS_VERSION, t, JSON.stringify(prefs), t, t),
    env.DB.prepare("INSERT INTO user_roles (user_id, role) VALUES (?, 'student')").bind(id),
  ]);
  const token = await makeToken(env, id, "verify_email", 24);
  await sendEmail(env, em, ...templates.verify(link(url, `/verify?token=${token}`)));
  await audit(env, id, "account.register", "user", id);
  return json(GENERIC_REGISTER);
}

export async function resendVerification(req, env, url) {
  const ck = await clientKey(req);
  await rateLimit(env, `resend:${ck}`, 5, 3600);
  const b = await readJson(req);
  const em = emailField(b.email);
  const u = await env.DB.prepare("SELECT id, email_verified_at FROM users WHERE email = ? AND status = 'active'").bind(em).first();
  if (u && !u.email_verified_at) {
    const token = await makeToken(env, u.id, "verify_email", 24);
    await sendEmail(env, em, ...templates.verify(link(url, `/verify?token=${token}`)));
  }
  return json({ ok: true, message: "If that account still needs confirming, we've sent a new link." });
}

export async function verifyEmail(req, env) {
  const b = await readJson(req);
  const row = await useToken(env, b.token, "verify_email");
  await env.DB.prepare("UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?").bind(now(), now(), row.user_id).run();
  await audit(env, row.user_id, "account.verify_email", "user", row.user_id);
  return json({ ok: true });
}

export async function login(req, env) {
  const ck = await clientKey(req);
  await rateLimit(env, `login-ip:${ck}`, 30, 900);
  const b = await readJson(req);
  const em = emailField(b.email);
  const pw = typeof b.password === "string" ? b.password.slice(0, 200) : "";
  await rateLimit(env, `login-email:${await sha256(em)}`, 8, 900);
  const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(em).first();
  const ok = await verifyPassword(pw, u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok || u.status !== "active") fail(401, "bad_login", "That email and password don't match.");
  if (!u.email_verified_at) fail(403, "unverified", "Please confirm your email first. We can send a new link.");
  if (u.totp_enabled_at) {
    // Password accepted; the second step finishes the sign-in. The challenge lives 5 minutes and allows 5 tries.
    const challenge = randomToken(32);
    await env.DB.prepare("INSERT INTO login_challenges (id_hash, user_id, expires_at) VALUES (?,?,?)")
      .bind(await sha256(challenge), u.id, new Date(Date.now() + 300_000).toISOString()).run();
    return json({ ok: true, two_factor: true, challenge });
  }
  await env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(now(), u.id).run();
  const cookie = await createSession(env, u.id, req);
  await audit(env, u.id, "account.login", "user", u.id);
  return json({ ok: true }, 200, { "Set-Cookie": cookie });
}

// Second sign-in step: a 6-digit code from the authenticator app, or one unused recovery code.
export async function verifySecondStep(req, env) {
  const ck = await clientKey(req);
  await rateLimit(env, `2fa-ip:${ck}`, 20, 900);
  const b = await readJson(req);
  const h = await sha256(String(b.challenge || "").slice(0, 100));
  const ch = await env.DB.prepare("SELECT * FROM login_challenges WHERE id_hash = ?").bind(h).first();
  if (!ch || ch.expires_at < now() || ch.attempts >= 5) {
    if (ch) await env.DB.prepare("DELETE FROM login_challenges WHERE id_hash = ?").bind(h).run();
    fail(401, "challenge_expired", "Please sign in again.");
  }
  await env.DB.prepare("UPDATE login_challenges SET attempts = attempts + 1 WHERE id_hash = ?").bind(h).run();
  const u = await env.DB.prepare("SELECT id, status, totp_secret FROM users WHERE id = ?").bind(ch.user_id).first();
  if (!u || u.status !== "active") fail(401, "bad_code", "That code is not right.");
  let ok = await verifyTotp(u.totp_secret, b.code);
  let used = "totp";
  if (!ok && typeof b.recovery_code === "string" && b.recovery_code.trim()) {
    const rc = await env.DB.prepare("UPDATE recovery_codes SET used_at = ? WHERE code_hash = ? AND user_id = ? AND used_at IS NULL")
      .bind(now(), await sha256(b.recovery_code.trim().toUpperCase()), u.id).run();
    ok = !!rc.meta.changes; used = "recovery_code";
  }
  if (!ok) fail(401, "bad_code", "That code is not right.");
  await env.DB.prepare("DELETE FROM login_challenges WHERE id_hash = ?").bind(h).run();
  await env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(now(), u.id).run();
  const cookie = await createSession(env, u.id, req, 1);
  await audit(env, u.id, "account.login", "user", u.id, { second_step: used });
  return json({ ok: true }, 200, { "Set-Cookie": cookie });
}

// Two-factor setup: (1) setup gives a new secret after the password, (2) enable checks a code, turns it on,
// marks this session as two-factor and returns 10 one-time recovery codes (shown once, stored hashed).
export async function setupTwoFactor(req, env, url, user) {
  requireUser(user);
  const b = await readJson(req);
  await checkCurrentPassword(env, user, b.current_password);
  if (user.totp_enabled_at && !(await verifyTotp((await env.DB.prepare("SELECT totp_secret FROM users WHERE id = ?").bind(user.id).first())?.totp_secret, b.code)))
    fail(400, "bad_code", "Two-factor sign-in is already on. Enter a current code to set up a new phone.");
  const secret = newSecret();
  await env.DB.prepare("UPDATE users SET totp_secret = ?, totp_enabled_at = NULL, updated_at = ? WHERE id = ?").bind(secret, now(), user.id).run();
  await audit(env, user.id, "account.2fa_setup_started", "user", user.id);
  return json({ ok: true, secret, otpauth: otpauthUri(secret, user.email) });
}
export async function enableTwoFactor(req, env, url, user) {
  requireUser(user);
  await rateLimit(env, `2fa-enable:${user.id}`, 10, 900);
  const b = await readJson(req);
  const row = await env.DB.prepare("SELECT totp_secret FROM users WHERE id = ?").bind(user.id).first();
  if (!row?.totp_secret || !(await verifyTotp(row.totp_secret, b.code))) fail(400, "bad_code", "That code is not right. Check the time on your phone and try again.");
  const codes = Array.from({ length: 10 }, () => randomToken(8).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10));
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET totp_enabled_at = ?, updated_at = ? WHERE id = ?").bind(now(), now(), user.id),
    env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(user.id),
    ...(await Promise.all(codes.map(async (c) => env.DB.prepare("INSERT INTO recovery_codes (code_hash, user_id) VALUES (?,?)").bind(await sha256(c), user.id)))),
    env.DB.prepare("UPDATE sessions SET mfa = 1 WHERE id_hash = ?").bind(user.sessionHash),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND id_hash != ?").bind(user.id, user.sessionHash),
  ]);
  await audit(env, user.id, "account.2fa_enabled", "user", user.id);
  await sendEmail(env, user.email, ...templates.security("Two-factor sign-in was turned on"));
  return json({ ok: true, recovery_codes: codes });
}
export async function disableTwoFactor(req, env, url, user) {
  requireUser(user);
  const b = await readJson(req);
  await checkCurrentPassword(env, user, b.current_password);
  const row = await env.DB.prepare("SELECT totp_secret FROM users WHERE id = ?").bind(user.id).first();
  if (!(await verifyTotp(row?.totp_secret, b.code))) fail(400, "bad_code", "That code is not right.");
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, updated_at = ? WHERE id = ?").bind(now(), user.id),
    env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(user.id),
    env.DB.prepare("UPDATE sessions SET mfa = 0 WHERE user_id = ?").bind(user.id),
  ]);
  await audit(env, user.id, "account.2fa_disabled", "user", user.id);
  await sendEmail(env, user.email, ...templates.security("Two-factor sign-in was turned off"));
  return json({ ok: true });
}

// Public settings the page needs before sign-in (no secrets).
export async function config(req, env) {
  return json({ env: env.ENVIRONMENT, turnstile_site_key: env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY ? env.TURNSTILE_SITE_KEY : null });
}

export async function logout(req, env, url, user) {
  if (user) await env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?").bind(user.sessionHash).run();
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie(env) });
}

export async function forgot(req, env, url) {
  const ck = await clientKey(req);
  await rateLimit(env, `forgot:${ck}`, 10, 3600);
  const b = await readJson(req);
  const em = emailField(b.email);
  await turnstile(env, req, b);
  await rateLimit(env, `forgot-email:${await sha256(em)}`, 3, 3600);
  const u = await env.DB.prepare("SELECT id FROM users WHERE email = ? AND status = 'active'").bind(em).first();
  if (u) {
    const token = await makeToken(env, u.id, "reset_password", 1);
    await sendEmail(env, em, ...templates.reset(link(url, `/reset?token=${token}`)));
  }
  return json(GENERIC_FORGOT);
}

export async function resetPassword(req, env) {
  const ck = await clientKey(req);
  await rateLimit(env, `reset:${ck}`, 10, 3600);
  const b = await readJson(req);
  const u0 = await env.DB.prepare("SELECT u.email FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?").bind(await sha256(String(b.token || ""))).first();
  checkPassword(b.password, u0?.email);
  const row = await useToken(env, b.token, "reset_password");
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?")
      .bind(await hashPassword(b.password, env), now(), now(), row.user_id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id), // sign out everywhere
  ]);
  await audit(env, row.user_id, "account.reset_password", "user", row.user_id);
  if (u0?.email) await sendEmail(env, u0.email, ...templates.security("Your password was reset"));
  return json({ ok: true });
}

export function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, roles: u.roles, email_verified: !!u.email_verified_at,
    prefs: parseJson(u.prefs, {}), onboarding: parseJson(u.onboarding, {}), is_demo: !!u.is_demo, created_at: u.created_at,
    two_factor: !!u.totp_enabled_at, staff_needs_two_factor: !!u.staffLocked };
}

export async function me(req, env, url, user) {
  return json({ user: user ? publicUser(user) : null, env: env.ENVIRONMENT });
}

export async function updateProfile(req, env, url, user) {
  requireUser(user);
  const b = await readJson(req);
  const prefs = parseJson(user.prefs, {});
  if (b.prefs && typeof b.prefs === "object") {
    for (const k of ["marketing_emails", "progress_emails"]) if (k in b.prefs) prefs[k] = bool(b.prefs[k]);
  }
  const name = b.name !== undefined ? str(b.name, { min: 1, max: 80, field: "Name" }) : user.name;
  await env.DB.prepare("UPDATE users SET name = ?, prefs = ?, updated_at = ? WHERE id = ?").bind(name, JSON.stringify(prefs), now(), user.id).run();
  return json({ ok: true });
}

const ONBOARD = {
  purpose: ["ielts", "university", "work", "migration", "general", "other"],
  exam: ["ielts-academic", "ielts-general", "pte", "toefl", "none", "other"],
  skills: ["reading", "writing", "listening", "speaking", "grammar", "vocabulary"],
};
export async function saveOnboarding(req, env, url, user) {
  requireUser(user);
  const b = await readJson(req);
  const o = {};
  if (ONBOARD.purpose.includes(b.purpose)) o.purpose = b.purpose;
  if (ONBOARD.exam.includes(b.exam)) o.exam = b.exam;
  const band = Number(b.target_band);
  if (band >= 4 && band <= 9 && (band * 2) % 1 === 0) o.target_band = band;
  if (typeof b.exam_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.exam_date)) o.exam_date = b.exam_date;
  if (Array.isArray(b.skills)) o.skills = b.skills.filter((s) => ONBOARD.skills.includes(s)).slice(0, 6);
  o.completed_at = now();
  await env.DB.prepare("UPDATE users SET onboarding = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(o), now(), user.id).run();
  return json({ ok: true, onboarding: o });
}

async function checkCurrentPassword(env, user, pw) {
  await rateLimit(env, `pwcheck:${user.id}`, 8, 900);
  const row = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first();
  if (!(await verifyPassword(String(pw || "").slice(0, 200), row.password_hash))) fail(401, "bad_password", "Your current password is not right.");
}

export async function changePassword(req, env, url, user) {
  requireUser(user);
  const b = await readJson(req);
  await checkCurrentPassword(env, user, b.current_password);
  checkPassword(b.new_password, user.email);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").bind(await hashPassword(b.new_password, env), now(), user.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND id_hash != ?").bind(user.id, user.sessionHash), // other devices signed out
  ]);
  await audit(env, user.id, "account.change_password", "user", user.id);
  await sendEmail(env, user.email, ...templates.security("Your password was changed"));
  return json({ ok: true });
}

export async function changeEmail(req, env, url, user) {
  requireUser(user);
  const b = await readJson(req);
  await checkCurrentPassword(env, user, b.current_password);
  const em = emailField(b.new_email);
  if (em === user.email) fail(400, "same_email", "That is already your email.");
  const taken = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(em).first();
  // Don't reveal whether the address is taken; the confirmation simply fails later if it is.
  if (!taken) {
    const token = await makeToken(env, user.id, "change_email", 24, em);
    await sendEmail(env, em, ...templates.changeEmail(link(url, `/confirm-email?token=${token}`)));
  }
  return json({ ok: true, message: "Check the new inbox to confirm the change." });
}

export async function confirmEmailChange(req, env) {
  const b = await readJson(req);
  const row = await useToken(env, b.token, "change_email");
  const u = await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(row.user_id).first();
  const taken = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(row.data).first();
  if (taken) fail(409, "email_taken", "That email can't be used.");
  // The sign-in address changed: sign the account out everywhere and cancel any other open links (password reset,
  // verification, a second pending email change), since they were issued for the old address.
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET email = ?, updated_at = ? WHERE id = ?").bind(row.data, now(), row.user_id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id),
    env.DB.prepare("UPDATE tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL AND kind IN ('reset_password', 'verify_email', 'change_email')").bind(now(), row.user_id),
  ]);
  await sendEmail(env, u.email, ...templates.emailChanged(row.data));
  await audit(env, row.user_id, "account.change_email", "user", row.user_id);
  return json({ ok: true });
}

export async function requestDeletion(req, env, url, user) {
  requireUser(user);
  const b = await readJson(req);
  await checkCurrentPassword(env, user, b.current_password);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET status = 'deletion_requested', updated_at = ? WHERE id = ?").bind(now(), user.id),
    env.DB.prepare("INSERT INTO data_requests (id, user_id, kind, created_at) VALUES (?,?, 'deletion', ?)").bind(newId("dr"), user.id, now()),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
  ]);
  await audit(env, user.id, "account.deletion_requested", "user", user.id);
  return json({ ok: true, message: "Your account is closed and queued for deletion." }, 200, { "Set-Cookie": clearCookie(env) });
}

// Everything we hold about the signed-in student, as JSON (Australian Privacy Principle 12 style access).
export async function exportData(req, env, url, user) {
  requireUser(user);
  const q = (sql) => env.DB.prepare(sql).bind(user.id).all().then((r) => r.results);
  const data = {
    exported_at: now(),
    account: publicUser(user),
    entitlements: await q("SELECT scope, course_id, product_id, source, status, starts_at, ends_at, created_at FROM entitlements WHERE user_id = ?"),
    subscriptions: await q("SELECT status, current_period_end, cancel_at_period_end, updated_at FROM subscriptions WHERE user_id = ?"),
    payments: await q("SELECT amount, currency, status, description, created_at FROM payments WHERE user_id = ?"),
    enrolments: await q("SELECT course_id, enrolled_at, last_accessed_at FROM enrolments WHERE user_id = ?"),
    lesson_progress: await q("SELECT lesson_id, status, position_sec, engaged_sec, started_at, completed_at FROM lesson_progress WHERE user_id = ?"),
    quiz_attempts: await q("SELECT activity_id, answers, score, max_score, submitted_at FROM quiz_attempts WHERE user_id = ?"),
    notes: await q("SELECT lesson_id, video_ts, body, created_at, updated_at FROM notes WHERE user_id = ?"),
    bookmarks: await q("SELECT lesson_id, activity_id, video_ts, label, created_at FROM bookmarks WHERE user_id = ?"),
    highlights: await q("SELECT activity_id, quote, created_at FROM highlights WHERE user_id = ?"),
    vocabulary: await q(`SELECT id, term, meaning, example, note, part_of_speech, translation, source, lesson_id, status, step, reps, lapses, last_rating, due_at,
      last_reviewed_at, created_at, updated_at, CASE WHEN source = 'student' THEN context ELSE '' END AS my_sentence FROM vocab WHERE user_id = ?`),
    vocabulary_reviews: await q("SELECT vocab_id, rating, mode, step_before, step_after, due_after, reviewed_at FROM vocab_reviews WHERE user_id = ? ORDER BY reviewed_at LIMIT 20000"),
    learning_profile: await q("SELECT profile, completed_at, skipped_at, updated_at FROM learning_profiles WHERE user_id = ?"),
    study_plans: await q("SELECT id, status, reason, inputs, plan, created_at, decided_at FROM study_plans WHERE user_id = ? ORDER BY created_at"),
    mistake_review: await q("SELECT activity_id, question_id, status, updated_at FROM mistake_status WHERE user_id = ?"),
    study_settings: await q("SELECT plan, prefs, updated_at FROM study_settings WHERE user_id = ?"),
    support_reports: await q("SELECT kind, course_id, lesson_id, message, status, created_at FROM support_reports WHERE user_id = ?"),
  };
  await audit(env, user.id, "account.export", "user", user.id);
  return new Response(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store",
    "Content-Disposition": 'attachment; filename="davenab-academy-my-data.json"' } });
}

// Development/staging only: sign in as a demo persona without a password. Refused in production
// and for any account that is not marked is_demo.
export async function demoLogin(req, env) {
  if (env.ENVIRONMENT === "production" || env.DEMO_LOGIN !== "on") fail(404, "not_found");
  const b = await readJson(req);
  const u = await env.DB.prepare("SELECT id FROM users WHERE email = ? AND is_demo = 1 AND status = 'active'").bind(String(b.email || "")).first();
  if (!u) fail(404, "not_found");
  const cookie = await createSession(env, u.id, req, 1);
  await audit(env, u.id, "account.demo_login", "user", u.id);
  return json({ ok: true }, 200, { "Set-Cookie": cookie });
}
export async function demoList(req, env) {
  if (env.ENVIRONMENT === "production" || env.DEMO_LOGIN !== "on") return json({ demo: [] });
  const rows = (await env.DB.prepare("SELECT email, name FROM users WHERE is_demo = 1 AND status = 'active' ORDER BY email").all()).results;
  return json({ demo: rows });
}

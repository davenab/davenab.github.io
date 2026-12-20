// Unit tests that run the Worker code directly in Node (no server): staging/production guards, staff two-step
// lock, answer-key allow-list, TOTP. Findings C1, H3 and the production guarantees in the audit report.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { loadUser } from "../src/lib/auth.js";
import { publicActivity } from "../src/lib/content.js";
import { verifyTotp, totpAt, newSecret } from "../src/lib/totp.js";

const call = (env, path, init = {}, host = "davenab-academy-staging.example.workers.dev") =>
  worker.fetch(new Request(`https://${host}${path}`, { ...init, headers: { "X-DNA": "1", "Content-Type": "application/json", ...(init.headers || {}) } }), env);
const basic = (p) => ({ Authorization: "Basic " + Buffer.from("staging:" + p).toString("base64") });
const noDb = new Proxy({}, { get() { throw new Error("database must not be reached"); } });

test("C1: staging without STAGING_ACCESS is closed to everyone (503)", async () => {
  const env = { ENVIRONMENT: "staging", DEMO_LOGIN: "on", DB: noDb };
  for (const p of ["/", "/api/auth/demo", "/api/me"]) assert.equal((await call(env, p)).status, 503, p);
  assert.equal((await call({ ...env, STAGING_ACCESS: "short" }, "/")).status, 503, "too-short password counts as unset");
});

test("C1: staging asks for the password before any page, demo list or demo sign-in", async () => {
  const env = { ENVIRONMENT: "staging", DEMO_LOGIN: "on", STAGING_ACCESS: "a-long-staging-password", DB: noDb };
  for (const [p, m] of [["/", "GET"], ["/api/auth/demo", "GET"], ["/api/auth/demo", "POST"], ["/api/dev/seed", "POST"], ["/api/admin/stats", "GET"]]) {
    const r = await call(env, p, { method: m, body: m === "POST" ? "{}" : undefined });
    assert.equal(r.status, 401, `${m} ${p}`);
    assert.match(r.headers.get("www-authenticate"), /Basic/);
    assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow");
  }
  assert.equal((await call(env, "/api/auth/demo", { headers: basic("wrong-password-123") })).status, 401, "wrong password refused");
  // The right password lets the request through (here it reaches the database, which this test replaces).
  const through = await call(env, "/api/auth/demo", { headers: basic("a-long-staging-password") });
  assert.equal(through.status, 500, "past the gate (the fake database then throws)");
});

test("C1: Stripe's webhook still reaches staging without the password (it is signature-checked)", async () => {
  const env = { ENVIRONMENT: "staging", STAGING_ACCESS: "a-long-staging-password", DB: noDb };
  const r = await call(env, "/api/stripe/webhook", { method: "POST", body: "{}", headers: { "Stripe-Signature": "t=1,v1=bad" } });
  assert.equal(r.status, 503, "reaches the webhook handler, which is off without STRIPE_WEBHOOK_SECRET");
});

test("production: demo sign-in, demo list and seed are impossible, whatever DEMO_LOGIN says", async () => {
  const env = { ENVIRONMENT: "production", DEMO_LOGIN: "on", DEV_SEED_KEY: "x", DB: { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }) }) }) } };
  assert.equal((await call(env, "/api/auth/demo", { method: "POST", body: JSON.stringify({ email: "admin@demo.davenab.invalid" }) }, "academy.davenab.com")).status, 404);
  assert.deepEqual(await (await call(env, "/api/auth/demo", {}, "academy.davenab.com")).json(), { demo: [] });
  assert.equal((await call(env, "/api/dev/seed", { method: "POST", body: "{}", headers: { "X-Seed-Key": "x" } }, "academy.davenab.com")).status, 404);
  const page = await call(env, "/", {}, "academy.davenab.com");
  assert.equal(page.headers.get("x-robots-tag"), null, "production pages are indexable");
});

test("H3: development config only answers on localhost; unknown environments are refused", async () => {
  assert.equal((await call({ ENVIRONMENT: "development", DEMO_LOGIN: "on", DB: noDb }, "/api/auth/demo", {}, "davenab-academy-dev.x.workers.dev")).status, 404);
  assert.equal((await call({ DEMO_LOGIN: "on", DB: noDb }, "/api/auth/demo")).status, 503);
  assert.equal((await call({ ENVIRONMENT: "Production ", DB: noDb }, "/api/auth/demo")).status, 503);
});

// Fake D1 that returns one session row with the given roles.
function fakeDb(roles, mfa) {
  return { prepare: (sql) => ({ bind: () => ({
    first: async () => (sql.includes("FROM sessions") ? { id_hash: "h", expires_at: "2999-01-01", last_seen_at: new Date().toISOString(), session_created_at: new Date().toISOString(),
      session_mfa: mfa, id: "usr_1", email: "a@b.c", status: "active", password_hash: "x", totp_secret: "SECRET" } : null),
    all: async () => ({ results: roles.map((role) => ({ role })) }), run: async () => ({}) }) }) };
}
const req = new Request("https://x/", { headers: { Cookie: "__Host-dna_s=" + "t".repeat(43) } });

test("staff roles need a two-step session on staging and production", async () => {
  for (const ENVIRONMENT of ["staging", "production"]) {
    const u = await loadUser(req, { ENVIRONMENT, DB: fakeDb(["student", "admin"], 0) });
    assert.deepEqual(u.roles, ["student"], `${ENVIRONMENT}: admin locked without two-step`);
    assert.equal(u.staffLocked, true);
    assert.equal(u.totp_secret, undefined, "secret never on the user object");
    assert.equal(u.password_hash, undefined);
    const ok = await loadUser(req, { ENVIRONMENT, DB: fakeDb(["student", "admin"], 1) });
    assert.deepEqual(ok.roles, ["student", "admin"]);
  }
  assert.deepEqual((await loadUser(req, { ENVIRONMENT: "production", REQUIRE_ADMIN_2FA: "off", DB: fakeDb(["admin"], 0) })).roles, ["student"], "production ignores the switch");
  assert.deepEqual((await loadUser(req, { ENVIRONMENT: "staging", REQUIRE_ADMIN_2FA: "off", DB: fakeDb(["admin"], 0) })).roles, ["admin"]);
});

test("H2: publicActivity is an allow-list", () => {
  const a = { id: "a", slug: "s", type: "reading", title: "t", version: 1, required: 1, content_hash: "h", data: JSON.stringify({
    passage: "p", instructions: "i", answers: { q1: "x" }, teacher_notes: "n", solution: "s",
    questions: [{ id: "q1", type: "mcq", prompt: "?", options: ["a", "b"], answer: "a", explanation: "e", evidence: "ev", keywords: ["k"], max_words: 2 }] }) };
  const out = publicActivity(a);
  assert.deepEqual(Object.keys(out.data).sort(), ["instructions", "passage", "passage_hash", "questions"]);
  assert.deepEqual(out.data.questions[0], { id: "q1", type: "mcq", prompt: "?", options: ["a", "b"], max_words: 2 });
});

test("TOTP matches RFC 6238 test vector and accepts one step of drift only", async () => {
  // RFC 6238 SHA-1 secret "12345678901234567890" = base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ; T=59 s -> 94287082 (last 6: 287082).
  assert.equal(await totpAt("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59_000), "287082");
  const s = newSecret(), t = Date.now();
  assert.ok(await verifyTotp(s, await totpAt(s, t - 30_000), t));
  assert.ok(!(await verifyTotp(s, await totpAt(s, t - 90_000), t)));
  assert.ok(!(await verifyTotp(s, "12345", t)));
});

test("staging tester entry: wrong key refused; right key gives a signed cookie that opens staging; expired or forged cookies refused", async () => {
  const env = { ENVIRONMENT: "staging", STAGING_ACCESS: "a-long-staging-password", STAGING_TEST_KEY: "k".repeat(30), DB: noDb };
  assert.equal((await call(env, "/__staging?key=wrong")).status, 401);
  assert.equal((await call({ ...env, STAGING_TEST_KEY: undefined }, "/__staging?key=" + "k".repeat(30))).status, 401, "off without the secret");
  const r = await call(env, "/__staging?key=" + "k".repeat(30));
  assert.equal(r.status, 303);
  const cookie = r.headers.get("set-cookie").split(";")[0];
  assert.match(cookie, /^__Host-dna_stg=\d+\.[0-9a-f]{64}$/);
  assert.equal((await call(env, "/api/auth/demo", { headers: { Cookie: cookie } })).status, 200, "cookie lets the request past the gate");
  const [name, v] = cookie.split("="), [exp, sig] = v.split(".");
  assert.equal((await call(env, "/api/auth/demo", { headers: { Cookie: `${name}=${Number(exp) + 1}.${sig}` } })).status, 401, "tampered expiry refused");
  assert.equal((await call({ ...env, STAGING_ACCESS: "another-long-password" }, "/api/auth/demo", { headers: { Cookie: cookie } })).status, 401, "cookie dies when the password changes");
});

test("staging accepts a valid Cloudflare Access token and refuses forged, expired or wrong-audience ones", async () => {
  const { verifyAccessJwt } = await import("../src/lib/access-jwt.js");
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", kp.publicKey)), kid: "k1" };
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const sign = async (claims, kid = "k1") => { const h = enc({ alg: "RS256", kid }), p = enc(claims);
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(`${h}.${p}`)); return `${h}.${p}.${Buffer.from(sig).toString("base64url")}`; };
  const env = { ACCESS_AUD: "aud123", ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com" };
  const now = 1_800_000_000, good = { aud: ["aud123"], iss: "https://team.cloudflareaccess.com", exp: now + 600, email: "x@example.test" };
  assert.ok(await verifyAccessJwt(await sign(good), env, now, [jwk]));
  assert.equal(await verifyAccessJwt(await sign({ ...good, aud: ["other"] }), env, now, [jwk]), null, "wrong audience");
  assert.equal(await verifyAccessJwt(await sign({ ...good, exp: now - 1 }), env, now, [jwk]), null, "expired");
  assert.equal(await verifyAccessJwt(await sign({ ...good, iss: "https://evil.cloudflareaccess.com" }), env, now, [jwk]), null, "wrong issuer");
  assert.equal(await verifyAccessJwt(await sign(good, "k2"), env, now, [jwk]), null, "unknown key");
  const t = await sign(good), parts = t.split(".");
  assert.equal(await verifyAccessJwt(`${parts[0]}.${enc({ ...good, email: "attacker@example.test" })}.${parts[2]}`, env, now, [jwk]), null, "tampered claims");
  assert.equal(await verifyAccessJwt(t, { ...env, ACCESS_AUD: undefined }, now, [jwk]), null, "off without ACCESS_AUD");
});

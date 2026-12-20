// DaveNab Academy Worker: serves the student portal (static assets) and its JSON API on one origin.
import { json, HttpError, withSecurity, sha256, timingSafeEqual, hmacHex } from "./lib/core.js";
import { loadUser, checkCsrf } from "./lib/auth.js";
import * as account from "./routes/account.js";
import * as learn from "./routes/learn.js";
import * as billing from "./routes/billing.js";
import * as admin from "./routes/admin.js";
import * as dev from "./routes/dev.js";
import * as study from "./routes/study.js";
import * as learning from "./routes/learning.js";
import { ASSETS } from "./assets.generated.js";
import { verifyAccessJwt } from "./lib/access-jwt.js";

const routes = [];
const r = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$");
  routes.push({ method, re, keys, handler });
};
// account
r("POST", "/api/auth/register", account.register);
r("POST", "/api/auth/resend-verification", account.resendVerification);
r("POST", "/api/auth/verify", account.verifyEmail);
r("POST", "/api/auth/login", account.login);
r("POST", "/api/auth/logout", account.logout);
r("POST", "/api/auth/forgot", account.forgot);
r("POST", "/api/auth/reset", account.resetPassword);
r("POST", "/api/auth/confirm-email", account.confirmEmailChange);
r("POST", "/api/auth/2fa", account.verifySecondStep);
r("POST", "/api/me/2fa/setup", account.setupTwoFactor);
r("POST", "/api/me/2fa/enable", account.enableTwoFactor);
r("POST", "/api/me/2fa/disable", account.disableTwoFactor);
r("POST", "/api/auth/demo", account.demoLogin);
r("GET", "/api/auth/demo", account.demoList);
r("GET", "/api/me", account.me);
r("GET", "/api/config", account.config);
r("PATCH", "/api/me", account.updateProfile);
r("POST", "/api/me/onboarding", account.saveOnboarding);
r("POST", "/api/me/password", account.changePassword);
r("POST", "/api/me/email", account.changeEmail);
r("POST", "/api/me/delete", account.requestDeletion);
r("GET", "/api/me/export", account.exportData);
// learning
r("GET", "/api/catalogue", learn.catalogue);
r("GET", "/api/courses/:slug", learn.course);
r("GET", "/api/lessons/:course/:lesson", learn.lesson);
r("POST", "/api/lessons/:id/progress", learn.saveProgress);
r("POST", "/api/lessons/:id/complete", learn.completeLesson);
r("POST", "/api/activities/:id/done", learn.markActivityDone);
r("PUT", "/api/activities/:id/answers", learn.saveAnswers);
r("POST", "/api/activities/:id/attempts", learn.submitAttempt);
r("GET", "/api/notes", learn.listNotes);
r("POST", "/api/notes", learn.createNote);
r("PATCH", "/api/notes/:id", learn.updateNote);
r("DELETE", "/api/notes/:id", learn.deleteNote);
r("GET", "/api/bookmarks", learn.listBookmarks);
r("POST", "/api/bookmarks", learn.createBookmark);
r("DELETE", "/api/bookmarks/:id", learn.deleteBookmark);
r("POST", "/api/highlights", learn.createHighlight);
r("DELETE", "/api/highlights/:id", learn.deleteHighlight);
r("GET", "/api/dashboard", learn.dashboard);
r("GET", "/api/progress", learn.progressOverview);
r("GET", "/api/resources", learn.listResources);
r("GET", "/api/resources/:id/download", learn.downloadResource);
r("GET", "/api/media/:id", learn.media);
// billing
r("GET", "/api/billing", billing.billingSummary);
r("POST", "/api/billing/checkout", billing.checkout);
r("POST", "/api/billing/portal", billing.portal);
r("POST", "/api/stripe/webhook", billing.stripeWebhook);
// study tools (premium student experience, Dec 2026)
r("GET", "/api/home", study.home);
r("GET", "/api/practice", study.practice);
r("POST", "/api/mistakes/status", study.setMistakeStatus);
r("GET", "/api/vocab", learning.listVocabV2);
r("POST", "/api/vocab", learning.captureVocab);
r("GET", "/api/vocab/due", learning.dueCards);
r("GET", "/api/vocab/history", learning.vocabHistory);
r("GET", "/api/vocab/practice", learning.vocabPractice);
r("PATCH", "/api/vocab/:id", learning.updateVocabV2);
r("DELETE", "/api/vocab/:id", learning.deleteVocabV2);
r("POST", "/api/vocab/:id/review", learning.reviewCard);
r("GET", "/api/profile", learning.getProfile);
r("PUT", "/api/profile", learning.saveProfile);
r("GET", "/api/roadmap", learning.getRoadmap);
r("POST", "/api/roadmap/draft", learning.draftRoadmap);
r("POST", "/api/roadmap/:id/confirm", learning.confirmRoadmap);
r("POST", "/api/roadmap/:id/reject", learning.rejectRoadmap);
r("GET", "/api/plan", study.getPlan);
r("PUT", "/api/plan", study.savePlan);
r("GET", "/api/study/prefs", study.getPrefs);
r("PUT", "/api/study/prefs", study.savePrefs);
r("GET", "/api/search", study.search);
r("POST", "/api/support/report", study.reportIssue);
r("GET", "/api/admin/reports", study.adminReports);
// admin
r("GET", "/api/admin/stats", admin.stats);
r("GET", "/api/admin/students", admin.listStudents);
r("GET", "/api/admin/students/:id", admin.getStudent);
r("POST", "/api/admin/students/:id/access", admin.grantAccess);
r("POST", "/api/admin/students/:id/status", admin.setStudentStatus);
r("POST", "/api/admin/entitlements/:id/revoke", admin.revokeAccess);
r("GET", "/api/admin/courses", admin.listCoursesAdmin);
r("POST", "/api/admin/courses", admin.createCourse);
r("GET", "/api/admin/courses/:id", admin.getCourseAdmin);
r("PATCH", "/api/admin/courses/:id", admin.updateCourse);
r("POST", "/api/admin/courses/:id/modules", admin.createModule);
r("PATCH", "/api/admin/modules/:id", admin.updateModule);
r("POST", "/api/admin/modules/:id/lessons", admin.createLesson);
r("PATCH", "/api/admin/lessons/:id", admin.updateLesson);
r("PUT", "/api/admin/lessons/:id/activities", admin.upsertActivity);
r("DELETE", "/api/admin/activities/:id", admin.deleteActivity);
r("POST", "/api/admin/reorder", admin.reorder);
r("POST", "/api/admin/import", admin.importContent);
r("POST", "/api/admin/files", admin.uploadFile);
r("PATCH", "/api/admin/resources/:id", admin.updateResource);
r("GET", "/api/admin/products", admin.products);
r("GET", "/api/admin/outbox", admin.outbox);
r("GET", "/api/admin/audit", admin.auditLog);
r("GET", "/api/admin/data-requests", admin.dataRequests);
r("POST", "/api/admin/data-requests/:id/complete", admin.completeDeletion);
r("POST", "/api/dev/seed", dev.seed);

const CSP = "default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; script-src 'self' https://challenges.cloudflare.com; " +
  "style-src 'self' 'unsafe-inline'; frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com https://player.vimeo.com; connect-src 'self'; font-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", svg: "image/svg+xml" };
const ASSET_NAMES = ["/index.html", "/app.js", "/app.css", "/logo.svg"];
// Assets are bundled into the Worker. Staging can instead read them from a pinned commit (ASSET_BASE),
// which keeps the uploaded script small; production always bundles them.
async function serveAsset(path, env) {
  const p = path === "/" ? "/index.html" : path;
  let a = ASSETS[p];
  if (!a && env.ASSET_BASE && env.ENVIRONMENT !== "production" && ASSET_NAMES.includes(p)) {
    const r = await fetch(env.ASSET_BASE + p, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (r.ok) a = { type: TYPES[p.split(".").pop()], body: await r.text() };
  }
  if (!a) return null;
  const headers = { "Content-Type": a.type, "Cache-Control": p.endsWith(".html") ? "no-cache" : "public, max-age=300" };
  if (a.type.startsWith("text/html")) headers["Content-Security-Policy"] = CSP;
  return new Response(a.body, { headers });
}


// Tester entry page (staging only, shown only while STAGING_TEST_KEY is set). Holds no secret.
const STAGING_ENTRY_HTML = '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Staging tester entry</title>' +
  '<p id="m">Checking…</p><script src="/__staging.js"></script>';
const STAGING_ENTRY_JS = `(async () => {
  const m = document.getElementById("m"), k = new URLSearchParams(location.hash.slice(1)).get("k") || "";
  history.replaceState(null, "", "/__staging");
  if (!k) { m.textContent = "No tester key in this link."; return; }
  const r = await fetch("/__staging", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: k }), credentials: "same-origin" });
  if (r.status === 204) location.replace("/"); else m.textContent = "Tester key refused.";
})();`;

// Environment guard (fails closed):
// - development only answers on localhost, so an accidental `wrangler deploy` without --env serves nothing;
// - staging needs the STAGING_ACCESS secret and asks every visitor for it (HTTP Basic), except Stripe's webhook;
// - any other ENVIRONMENT value than development/staging/production is refused.
async function envGuard(req, env, url) {
  const e = env.ENVIRONMENT;
  if (e === "production") return null;
  if (e === "development") {
    return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ? null : new Response("Not found", { status: 404 });
  }
  if (e === "staging") {
    if (!env.STAGING_ACCESS || env.STAGING_ACCESS.length < 12) return new Response("Staging is locked until the STAGING_ACCESS secret is set.", { status: 503 });
    if (url.pathname === "/api/stripe/webhook") return null; // checked by Stripe signature
    // Cloudflare Access (email one-time PIN) in front of staging: accept its signed token, checked here too.
    if (await verifyAccessJwt(req.headers.get("Cf-Access-Jwt-Assertion"), env)) return null;
    // Optional tester entry (STAGING_TEST_KEY secret, removed after a test round). The key never travels in a URL
    // that the server sees, so it stays out of request logs: the tester opens /__staging#k=<key>; the page's script
    // reads the fragment (browsers don't send it), POSTs the key in the request body, then wipes the fragment.
    // The 8-hour HttpOnly cookie is signed with STAGING_ACCESS and tied to a fingerprint of the current key, so
    // deleting or changing STAGING_TEST_KEY ends every tester session at once.
    const testKey = env.STAGING_TEST_KEY && env.STAGING_TEST_KEY.length >= 24 ? env.STAGING_TEST_KEY : null;
    if (url.pathname === "/__staging" || url.pathname === "/__staging.js") {
      const nh = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
      if (!testKey) return new Response("Not found", { status: 404, headers: nh });
      if (req.method === "GET" && url.pathname === "/__staging.js") return new Response(STAGING_ENTRY_JS, { headers: { ...nh, "Content-Type": "text/javascript; charset=utf-8" } });
      if (req.method === "GET") return new Response(STAGING_ENTRY_HTML, { headers: { ...nh, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'" } });
      if (req.method === "POST" && url.pathname === "/__staging") {
        if (req.headers.get("Origin") !== url.origin) return new Response("Forbidden", { status: 403, headers: nh });
        let key = ""; try { key = String((await req.json()).key || ""); } catch {}
        if (!timingSafeEqual(await sha256(key), await sha256(testKey))) return new Response("Refused", { status: 401, headers: nh });
        const exp = Date.now() + 8 * 3600_000, kid = (await sha256(testKey)).slice(0, 16), sig = await hmacHex(env.STAGING_ACCESS, `stg:${exp}:${kid}`);
        return new Response(null, { status: 204, headers: { ...nh, "Set-Cookie": `__Host-dna_stg=${exp}.${kid}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800` } });
      }
      return new Response("Method not allowed", { status: 405, headers: nh });
    }
    const m = /(?:^|;\s*)__Host-dna_stg=(\d+)\.([0-9a-f]{16})\.([0-9a-f]{64})/.exec(req.headers.get("Cookie") || "");
    if (m && testKey && Number(m[1]) > Date.now() && m[2] === (await sha256(testKey)).slice(0, 16)
      && timingSafeEqual(m[3], await hmacHex(env.STAGING_ACCESS, `stg:${m[1]}:${m[2]}`))) return null;
    const h = req.headers.get("Authorization") || "";
    let pass = "";
    if (h.startsWith("Basic ")) { try { pass = atob(h.slice(6)).split(":").slice(1).join(":"); } catch {} }
    if (pass && timingSafeEqual(await sha256(pass), await sha256(env.STAGING_ACCESS))) return null;
    return new Response("DaveNab Academy staging: sign in with the staging password.", {
      status: 401, headers: { "WWW-Authenticate": 'Basic realm="DaveNab Academy staging", charset="UTF-8"', "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" } });
  }
  return new Response("Unknown environment", { status: 503 });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const blocked = await envGuard(req, env, url);
    if (blocked) return withSecurity(blocked, env);
    try {
      if (!url.pathname.startsWith("/api/")) {
        if (req.method !== "GET" && req.method !== "HEAD") return withSecurity(json({ error: "method" }, 405), env);
        return withSecurity((await serveAsset(url.pathname, env)) || (await serveAsset("/", env)) || json({ error: "not_found" }, 404), env);
      }
      checkCsrf(req, url);
      for (const rt of routes) {
        if (rt.method !== req.method) continue;
        const m = rt.re.exec(url.pathname);
        if (!m) continue;
        const params = Object.fromEntries(rt.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        const user = await loadUser(req, env);
        return withSecurity(await rt.handler(req, env, url, user, params), env);
      }
      return withSecurity(json({ error: "not_found" }, 404), env);
    } catch (e) {
      if (e instanceof HttpError) return withSecurity(json({ error: e.code, message: e.message !== e.code ? e.message : undefined }, e.status), env);
      console.error(e && e.stack ? e.stack : e);
      return withSecurity(json({ error: "server", message: "Something went wrong. Please try again." }, 500), env);
    }
  },
};

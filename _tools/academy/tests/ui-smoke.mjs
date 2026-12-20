// UI smoke test without a browser: loads the portal in jsdom against a running local Worker, signs in as
// each demo persona and opens every page, failing on JavaScript errors or error screens.
// Usage: BASE=http://127.0.0.1:8787 node tests/ui-smoke.mjs   (needs the dev dependency jsdom)
import { JSDOM } from "jsdom";
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const html = await (await fetch(BASE + "/")).text();
const appJs = await (await fetch(BASE + "/app.js")).text();
const failures = [];
async function session(persona, routes) {
  const dom = new JSDOM(html.replace('<script src="/app.js" defer></script>', ""), { url: BASE + "/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  let cookie = "";
  w.fetch = async (path, init = {}) => {
    const headers = { ...(init.headers || {}), ...(cookie ? { Cookie: cookie } : {}) };
    const r = await fetch(new URL(path, BASE), { ...init, headers });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    return r;
  };
  w.confirm = () => true; w.prompt = () => null; w.scrollTo = () => {};
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.HTMLMediaElement.prototype.load = () => {};
  w.CSS = { escape: (s) => s };
  const errors = [];
  w.addEventListener("error", (e) => errors.push(e.message));
  w.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.stack || e.reason)));
  if (persona) await w.fetch("/api/auth/demo", { method: "POST", headers: { "X-DNA": "1", "Content-Type": "application/json" }, body: JSON.stringify({ email: persona }) });
  w.eval(appJs);
  const settle = () => new Promise((r) => setTimeout(r, 400));
  await settle();
  if (persona?.startsWith("admin")) {
    const cs = await (await w.fetch("/api/admin/courses", { headers: { "X-DNA": "1" } })).json();
    const st = await (await w.fetch("/api/admin/students", { headers: { "X-DNA": "1" } })).json();
    routes = [...routes, `#/admin/courses/${cs.courses[0].id}`, `#/admin/students/${st.students[0].id}`];
  }
  if (persona?.startsWith("subscribed")) {
    // Words for the flashcard and practice screens (repeats are refused as duplicates, which is fine).
    for (const [term, meaning] of [["mitigate", "make less severe"], ["resilient", "able to recover quickly"], ["scarce", "in short supply"], ["robust", "strong and healthy"]])
      await w.fetch("/api/vocab", { method: "POST", headers: { "X-DNA": "1", "Content-Type": "application/json" }, body: JSON.stringify({ term, meaning, context: `Cities need a ${term} plan.` }) });
  }
  for (const r of routes) {
    if (r.startsWith("click:")) { const el = w.document.querySelector(r.slice(6)); if (!el) failures.push(`${persona}: nothing to click for ${r}`); else { el.click(); await settle(); } console.log(`${persona} ${r}`); continue; }
    w.location.hash = r; await settle();
    const main = w.document.querySelector("#main");
    const h1 = main.querySelector("h1")?.textContent || "(no h1)";
    const bad = /Something went wrong|Page not found/.test(main.textContent) && !r.includes("nope");
    console.log(`${persona || "visitor"} ${r} → ${h1}${bad ? "  ✗" : ""}`);
    if (bad) failures.push(`${persona} ${r}: ${main.textContent.slice(0, 160)}`);
  }
  if (errors.length) failures.push(`${persona}: JS errors: ${errors.join(" | ")}`);
  w.close();
}
const C = "demo-reading-sample";
await session(null, ["#/catalogue", `#/course/${C}`, `#/learn/${C}/welcome-sample`, "#/login", "#/register", "#/forgot", "#/help"]);
await session("subscribed.student@demo.davenab.invalid", ["#/", "#/courses", "#/catalogue", `#/course/${C}`, `#/learn/${C}/welcome-sample`, `#/learn/${C}/question-types-sample`,
  `#/learn/${C}/rooftop-gardens-sample`, "#/progress", "#/notes", "#/bookmarks", "#/resources", "#/billing", "#/account", "#/welcome", "#/help",
  "#/practice", "#/mistakes", "#/mistakes?status=all", "#/planner", "#/vocab", "#/search?q=sample", "#/search?q=a", "#/design", "#/catalogue?skill=reading", `#/help?course=${C}&lesson=welcome-sample`,
  "#/profile", "click:#wz button.btn-primary", "click:#wz button.btn-primary", "#/planner?make=1", "#/planner", "click:[data-rm=edit]", "click:[data-rm=confirm]", "#/planner", "#/",
  "#/vocab/review", "click:#show", "click:[data-r=good]", "#/vocab/review?mode=d2w", "#/vocab/review?mode=context", "#/vocab/practice?mode=mcq", "click:[data-o]",
  "#/vocab/practice?mode=context", "#/vocab?filter=difficult", "#/vocab?filter=mastered"]);
await session("free.student@demo.davenab.invalid", ["#/", `#/learn/${C}/rooftop-gardens-sample`, "#/billing", "#/mistakes", "#/planner", "#/vocab", "#/practice", "#/vocab/review", "#/vocab/practice?mode=mcq", "#/profile"]);
await session("admin@demo.davenab.invalid", ["#/admin", "#/admin/students", "#/admin/courses", "#/admin/import", "#/admin/log", "#/admin/outbox", "#/admin/requests", "#/admin/reports", `#/learn/${C}/draft-lesson-sample`]);
if (failures.length) { console.error("\nFAILURES:\n" + failures.join("\n")); process.exit(1); }
console.log("\nUI smoke test passed.");

// Runs assets/ga.js in a tiny fake browser (run: node _tools/test_ga.mjs). No network.
import { readFileSync } from "node:fs";
import vm from "node:vm";
const code = readFileSync(new URL("../assets/ga.js", import.meta.url), "utf8");
let pass = 0, fail = 0; const check = (n, ok, d = "") => { ok ? pass++ : (fail++, console.log("FAIL", n, d)); };
function run({ href, cookie = "", referrer = "", tz = "Australia/Sydney", flags = {} }) {
  const u = new URL(href), added = [], body = [];
  const el = (tag) => ({ tag, style: {}, attrs: {}, on: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, addEventListener(t, f) { this.on[t] = f; }, remove() {} });
  let jar = cookie;
  const document = { get cookie() { return jar; }, set cookie(v) { const [kv] = v.split(";"); const [k] = kv.split("="); jar = jar.split(/;\s*/).filter((c) => c && !c.startsWith(k + "=")).concat(/Max-Age=0/.test(v) ? [] : [kv]).join("; "); },
    referrer, readyState: "complete", getElementById: (id) => body.find((n) => n.id === id) || null, createElement: el,
    head: { appendChild: (n) => added.push(n) }, body: { appendChild: (n) => body.push(n) }, addEventListener() {} };
  const window = { ...flags };
  const ctx = { window, document, location: { hostname: u.hostname, pathname: u.pathname, href }, URL, URLSearchParams, Date,
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: tz }) }) } };
  vm.createContext(ctx); vm.runInContext(code, ctx);
  const press = (v) => body.find((n) => n.id === "dn-consent").on.click({ target: { getAttribute: () => v } });
  return { window, get dl() { return (window.dataLayer || []).map((a) => Array.from(a)); }, added, body, press, jar: () => jar };
}
let r = run({ href: "https://davenab.com/book/?utm_campaign=ig&email=a@b.c", referrer: "https://www.instagram.com/p/x?igsh=1" });
const cfg = r.dl.find((a) => a[0] === "config");
check("Davenab stream only", cfg[1] === "G-0YGGXE9JBB" && r.added[0].src.endsWith("id=G-0YGGXE9JBB") && !code.includes("G-P1GSZ8KGX2"));
check("consent defaults before config", r.dl.findIndex((a) => a[0] === "consent") < r.dl.findIndex((a) => a[0] === "config"));
check("ads denied, Europe/UK/CH analytics denied by default", r.dl.some((a) => a[0] === "consent" && a[2].ad_storage === "denied") && r.dl.some((a) => a[0] === "consent" && a[2].region && a[2].region.includes("GB")));
check("only utm kept", cfg[2].page_location === "https://davenab.com/book/?utm_campaign=ig" && cfg[2].page_referrer === "https://www.instagram.com/p/x");
check("later events get the cleaned address too", r.dl.some((a) => a[0] === "set" && a[1].page_location === "https://davenab.com/book/?utm_campaign=ig"));
check("signals off", cfg[2].allow_google_signals === false);
r.window.dnLead("speaking-mock"); r.window.dnLead("<b>Pat</b>");
const leads = r.window.dataLayer.map((a) => Array.from(a)).filter((a) => a[1] === "generate_lead");
check("booking lead: course only, unknown becomes other", leads.length === 2 && leads[0][2].service === "speaking-mock" && leads[1][2].service === "other" && leads[0][2].lead_source === "booking_form");
check("one page view: one config call, cleaned, no manual page_view on top of gtag's own", cfg[2].send_page_view !== false && r.dl.filter((a) => a[0] === "config").length === 1 && !r.dl.some((a) => a[1] === "page_view"));
let e = run({ href: "https://davenab.com/", tz: "Europe/Paris" });
check("Europe time zone: bar shown, nothing from Google before a choice", e.body.some((n) => n.id === "dn-consent") && e.added.length === 0 && e.dl.length === 0);
e.window.dnLead("speaking-mock"); check("no lead event before a choice", e.dl.length === 0);
e.press("granted"); check("Allow: script loads, one page view", e.added.length === 1 && e.dl.filter((a) => a[0] === "config").length === 1 && !e.dl.some((a) => a[1] === "page_view") && /dn_analytics=granted/.test(e.jar()));
e = run({ href: "https://davenab.com/", tz: "Europe/Paris", cookie: "_ga=GA1.1.1.1765400000; x=1" }); e.press("denied");
check("No thanks: nothing loads, GA cookie removed, choice saved", e.added.length === 0 && !/_ga=/.test(e.jar()) && /x=1/.test(e.jar()) && /dn_analytics=denied/.test(e.jar()));
e = run({ href: "https://davenab.com/", cookie: "dn_analytics=denied" });
check("earlier no: no Google script and nothing queued", e.added.length === 0 && e.dl.length === 0);
check("apps (DN_NO_BEACON) get nothing", run({ href: "https://davenab.com/dictogloss/", flags: { DN_NO_BEACON: true } }).dl.length === 0);
for (const href of ["https://bydave.au/", "https://davenab.github.io/", "http://localhost:8000/"]) check(`nothing on ${href}`, run({ href }).dl.length === 0);
r = run({ href: "https://davenab.com/grammar-hub/#/u/articles/ex/3?score=9" });
check("hub page: one page view, path only (no #/ route, no score)", r.dl.filter((a) => a[0] === "config").length === 1 && r.dl.find((a) => a[0] === "config")[2].page_location === "https://davenab.com/grammar-hub/");
check("hub page: no events at all (gtag sends the page view)", r.dl.filter((a) => a[0] === "event").length === 0);
// appbar.js loads ga.js for the apps, except where the app opts out
const bar = readFileSync(new URL("../assets/appbar.js", import.meta.url), "utf8");
function barRun(href, flags = {}) {
  const u = new URL(href), heads = [];
  const document = { head: { appendChild: (n) => heads.push(n) }, documentElement: { appendChild() {} }, body: null, querySelector: () => null,
    getElementById: () => null, createElement: (tag) => ({ tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }), addEventListener() {} };
  const ctx = { window: { ...flags }, document, location: { hostname: u.hostname, pathname: u.pathname, href } };
  vm.createContext(ctx); vm.runInContext(bar, ctx);
  return heads.map((n) => n.src || "").filter(Boolean);
}
check("apps load the GA tag on davenab.com", barRun("https://davenab.com/vocabulary-hub/").some((s) => s.startsWith("/assets/ga.js")));
check("DN_NO_BEACON app (Dictogloss) loads neither GA nor the beacon", barRun("https://davenab.com/dictogloss/", { DN_NO_BEACON: true }).length === 0);
check("apps load no GA off davenab.com", !barRun("https://davenab.github.io/grammar-hub/").some((s) => s.includes("ga.js")));
console.log(`ga.js tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

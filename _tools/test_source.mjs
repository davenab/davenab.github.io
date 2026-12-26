// The Academy links' labels in assets/app.js (run: node _tools/test_source.mjs). No network.
import { readFileSync } from "node:fs";
import vm from "node:vm";
const all = readFileSync(new URL("../assets/app.js", import.meta.url), "utf8"), code = all.slice(all.indexOf("// Links to Dave Academy say"));
let fail = 0; const is = (n, got, want) => { if (got !== want) { fail++; console.log("FAIL", n, got, "wanted", want); } };
const store = {};
function run(path, { cookie = "", tz = "Australia/Sydney" } = {}) {
  const u = new URL("https://davenab.com" + path); let href = "https://learn.davenab.com/#/billing?buy=x";
  const a = { getAttribute: () => href, setAttribute: (k, v) => { href = v; } };
  const ctx = { document: { cookie, querySelectorAll: () => [a] }, location: { search: u.search, pathname: u.pathname }, URLSearchParams, sessionStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } }, Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: tz }) }) } };
  ctx.window = ctx; vm.runInNewContext(code, ctx); return href.replace("https://learn.davenab.com/", "");
}
const plain = "#/billing?buy=x", label = (c) => `?utm_source=davenab&utm_medium=website&utm_campaign=${c}${plain}`;
is("page name", run("/academy/bundle/"), label("academy-bundle")); is("home", run("/"), label("home"));
is("no thanks", run("/?utm_source=instagram", { cookie: "x=1; dn_analytics=denied" }), plain); is("Europe, no choice", run("/", { tz: "Europe/Paris" }), plain); is("nothing kept so far", Object.keys(store).length, 0);
is("Europe, allowed", run("/", { tz: "Europe/Paris", cookie: "dn_analytics=granted" }), label("home"));
is("arrived by a label", run("/?utm_source=instagram&utm_campaign=bio&email=a"), `?utm_source=instagram&utm_campaign=bio${plain}`); is("next page keeps it", run("/academy/"), `?utm_source=instagram&utm_campaign=bio${plain}`);
console.log(fail ? `${fail} failed` : "Academy link labels: all passed"); process.exit(fail ? 1 : 0);

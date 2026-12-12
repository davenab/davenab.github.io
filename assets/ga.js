/* Davenab GA4 (property "Davenab", stream "Davenab Web", G-0YGGXE9JBB). davenab.com only; separate from ByDave.
 * Loaded by the site pages that _tools/build.py makes (on unless built with DAVENAB_GA4=off) and, through /assets/appbar.js,
 * by the public apps and hubs (owner approved 12 Dec 2026). Any page that sets window.DN_NO_BEACON (or DN_NO_ANALYTICS) gets
 * nothing. Apps send one page view per load and nothing else: no answers, scores, results or typed text, and no #/ routes.
 *  - Advertising storage, ad user data and ad personalisation denied everywhere. Google signals off.
 *  - Analytics denied by default in the EEA, UK and Switzerland until the visitor allows it. A device set to a European time
 *    zone loads nothing from Google until "Allow analytics" is pressed. After "No thanks" nothing loads and GA's cookies go.
 *  - Exactly one page_view per page load, sent by gtag from the config call with the cleaned address.
 *  - The choice is kept in the cookie dn_analytics (granted | denied) for 180 days. Footer link "Analytics choices".
 *  - Page addresses are cleaned: only utm_* parameters are kept.
 *  - The booking form reports only that a request was sent and which course was picked (window.dnLead), never what was typed.
 */
(function () {
  "use strict";
  var ID = "G-0YGGXE9JBB";
  if (!/^(www\.)?davenab\.com$/.test(location.hostname)) return;
  if (window.DN_NO_BEACON || window.DN_NO_ANALYTICS) return;

  var EEA_UK_CH = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT",
    "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "GB", "CH"];
  var SERVICES = ["ielts-live", "ielts-writing", "speaking-mock", "writing-mock", "speaking-fluency", "level-up"];

  function readChoice() {
    var m = document.cookie.match(/(?:^|;\s*)dn_analytics=(granted|denied)(?:;|$)/);
    return m ? m[1] : null;
  }
  function saveChoice(v) {
    document.cookie = "dn_analytics=" + v + "; Path=/; Max-Age=" + 180 * 86400 + "; SameSite=Lax; Secure";
  }
  function clean(u) {
    if (!u) return u;
    try {
      var x = new URL(u);
      if (!/(^|\.)davenab\.com$/.test(x.hostname)) return x.origin + x.pathname;
      var keep = new URLSearchParams();
      x.searchParams.forEach(function (v, k) { if (/^utm_(source|medium|campaign|term|content|id)$/.test(k)) keep.set(k, v); });
      var q = keep.toString();
      return x.origin + x.pathname + (q ? "?" + q : "");
    } catch (e) { return ""; }
  }

  function forget() { // a "no" also removes GA's own cookies from this browser
    ["_ga", "_ga_" + ID.slice(2)].forEach(function (n) {
      document.cookie = n + "=; Domain=davenab.com; Path=/; Max-Age=0; SameSite=Lax; Secure";
      document.cookie = n + "=; Path=/; Max-Age=0";
    });
  }

  // Google's script is loaded only by start(): never after a "no", and for a European time zone only after "Allow analytics".
  // Exactly one page view per page load: Google's tag sends it from the config call, with the cleaned address set there.
  // (No manual page_view: tests on 12 Dec 2026 showed Google's tag sends its own even with send_page_view off, which doubled every view.)
  var started = false;
  function gtag() { window.dataLayer.push(arguments); }
  function start() {
    if (started) return;
    started = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = gtag;
    gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
    gtag("consent", "default", { analytics_storage: "denied", region: EEA_UK_CH, wait_for_update: 500 });
    var choice = readChoice();
    if (choice) gtag("consent", "update", { analytics_storage: choice });
    gtag("js", new Date());
    // Cleaned address for every later event (scrolls, leads, items). Google's tag may still send its first page view with the full address.
    gtag("set", { page_location: clean(location.href), page_referrer: clean(document.referrer) });
    gtag("config", ID, { page_location: clean(location.href), page_referrer: clean(document.referrer), allow_google_signals: false, allow_ad_personalization_signals: false });
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
    document.head.appendChild(s);
  }

  // Booking form: only that a request was sent and which course was picked. Nothing while analytics is off.
  window.dnLead = function (service) {
    if (!started) return;
    gtag("event", "generate_lead", { lead_source: "booking_form", service: SERVICES.indexOf(service) >= 0 ? service : "other" });
  };

  var tz = "";
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* older browsers */ }
  var europe = /^Europe\//.test(tz);
  var first = readChoice();
  if (first === "granted" || (!first && !europe)) start();

  function bar() {
    if (document.getElementById("dn-consent")) return;
    var b = document.createElement("div");
    b.id = "dn-consent";
    b.setAttribute("role", "region");
    b.setAttribute("aria-label", "Analytics choices");
    b.className = "dn-consent";
    b.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:60;max-width:560px;margin:0 auto;padding:14px 16px;" +
      "background:var(--card,#fff);color:inherit;border:1px solid var(--line,#ddd);border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.14)";
    b.innerHTML = '<p style="margin:0 0 10px">This site uses Google Analytics to see which pages help learners. No advertising, and nothing ' +
      'that identifies you. <a href="/privacy/">Privacy</a></p>' +
      '<button type="button" data-v="granted" class="btn primary sm" style="font:inherit;padding:8px 14px;border-radius:999px;border:1px solid currentColor;cursor:pointer;margin:2px 6px 2px 0">Allow analytics</button> ' +
      '<button type="button" data-v="denied" class="btn sm" style="font:inherit;padding:8px 14px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;margin:2px 0">No thanks</button>';
    b.addEventListener("click", function (e) {
      var v = e.target && e.target.getAttribute("data-v");
      if (!v) return;
      saveChoice(v);
      if (v === "granted") { if (started) gtag("consent", "update", { analytics_storage: "granted" }); else start(); }
      else { if (started) gtag("consent", "update", { analytics_storage: "denied" }); forget(); }
      b.remove();
    });
    document.body.appendChild(b);
  }
  function ready() {
    if (!readChoice() && europe) bar();
    var link = document.getElementById("dn-choices");
    if (link) link.addEventListener("click", function (e) { e.preventDefault(); bar(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready); else ready();
})();

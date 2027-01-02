// English with Dave sign-up. Sends only what is typed here, to the DaveNab mail engine (_tools/mail/).
(function () {
  "use strict";
  var api = "https://news.davenab.com", ready;
  // The spam check (Cloudflare Turnstile) is only loaded once someone starts to use a form.
  function turnstile() {
    return ready || (ready = fetch(api + "/config", { credentials: "omit" }).then(function (r) { return r.json(); }).then(function (c) {
      if (!c.sitekey) return null;
      return new Promise(function (done, fail) {
        var s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.onload = function () { window.turnstile.ready(function () { done(c.sitekey); }); };
        s.onerror = fail; document.head.appendChild(s);
      });
    }).catch(function () { ready = null; return null; }));
  }
  document.querySelectorAll("form.nl-form").forEach(function (f) {
    var msg = f.querySelector(".nl-msg"), btn = f.querySelector("button"), widget = null, token = "", needed = false, box;
    function say(t) { msg.textContent = t; }
    function check() {
      return turnstile().then(function (key) {
        if (!key || widget !== null) return;
        needed = true; box = document.createElement("div"); f.insertBefore(box, msg);
        widget = window.turnstile.render(box, { sitekey: key, action: "newsletter", size: "flexible",
          callback: function (t) { token = t; say(""); }, "expired-callback": function () { token = ""; } });
      });
    }
    f.addEventListener("focusin", check);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = f.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say("Please enter a valid email address."); f.email.focus(); return; }
      btn.disabled = true; say("Sending…");
      check().then(send);
    });
    function send() {
      if (needed && !token) { btn.disabled = false; say("Please finish the quick spam check, then press the button again."); return; }
      fetch(api + "/subscribe", {
        method: "POST", credentials: "omit", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email, website: f.website.value, source: new URLSearchParams(location.search).get("from") || f.getAttribute("data-source"), turnstile: token, interests: Array.prototype.map.call(f.querySelectorAll("[name=interest]:checked"), function (x) { return x.value; }) })
      }).then(function (r) { if (!r.ok) throw r; f.reset(); say("Thanks! Please check your inbox (it can take up to a day at busy times) and click the confirmation link to start receiving English with Dave."); })
        .catch(function () { say("Something went wrong. Please try again in a minute."); })
        .then(function () { btn.disabled = false; token = ""; if (widget !== null) window.turnstile.reset(widget); });
    }
  });
})();

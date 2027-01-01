// English with Dave sign-up. Sends only what is typed here, to the DaveNab mail engine (_tools/mail/).
(function () {
  "use strict";
  document.querySelectorAll("form.nl-form").forEach(function (f) {
    var msg = f.querySelector(".nl-msg"), btn = f.querySelector("button");
    function say(t) { msg.textContent = t; }
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = f.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say("Please enter a valid email address."); f.email.focus(); return; }
      btn.disabled = true; say("Sending…");
      fetch("https://news.davenab.com/subscribe", {
        method: "POST", credentials: "omit", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email, website: f.website.value, source: f.getAttribute("data-source"), interests: Array.prototype.map.call(f.querySelectorAll("[name=interest]:checked"), function (x) { return x.value; }) })
      }).then(function (r) { if (!r.ok) throw r; f.reset(); say("Thanks! Please check your inbox and click the confirmation link to start receiving English with Dave."); })
        .catch(function () { say("Something went wrong. Please try again in a minute."); })
        .then(function () { btn.disabled = false; });
    });
  });
})();

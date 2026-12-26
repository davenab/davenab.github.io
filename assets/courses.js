// Course status on the home page comes from the Academy itself, so a course opens here when it opens there.
// The page is built with a saved copy of the same feed: if the request fails, that copy simply stays.
(function () {
  "use strict";
  var grid = document.querySelector("[data-courses]");
  if (!grid || !window.fetch) return;
  fetch(grid.getAttribute("data-courses"), { credentials: "omit" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d || !Array.isArray(d.categories)) return;
    d.categories.forEach(function (c) {
      var card = grid.querySelector('[data-key="' + c.key + '"]');
      if (!card || !Array.isArray(c.courses)) return;
      var open = c.courses.filter(function (x) { return x.open && x.price > 0; });
      var st = card.querySelector(".pc-st");
      var low = open.length ? Math.min.apply(null, open.map(function (x) { return x.price; })) : 0;
      st.textContent = open.length ? (open.length > 1 ? "From A$" : "A$") + low : "Coming soon";
      st.classList.toggle("soon", !open.length);
    });
    var b = (d.bundles || [])[0], bl = document.querySelector("[data-bundle]");
    if (bl) { if (b && b.price > 0) bl.querySelector("b").textContent = "A$" + b.price; else bl.hidden = true; }
  }).catch(function () { /* the saved copy stays */ });
})();

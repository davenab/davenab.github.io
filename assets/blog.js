// Blog: audience filter + "Show more" on /blog/, copy buttons on prompt boxes in posts. No tracking, no network.
(function () {
  var PAGE = 12;
  var grid = document.getElementById("bposts");
  if (grid) {
    var cards = [].slice.call(grid.querySelectorAll(".card[data-cat]"));
    var more = document.querySelector(".bmore");
    var btns = [].slice.call(document.querySelectorAll(".bfilters button"));
    var f = "all", shown = PAGE;
    var render = function () {
      var match = cards.filter(function (c) { return f === "all" || c.dataset.cat === f; });
      cards.forEach(function (c) { c.hidden = true; });
      match.slice(0, shown).forEach(function (c) { c.hidden = false; });
      if (more) {
        more.hidden = match.length <= shown;
        more.textContent = "Show more posts (" + (match.length - shown) + " more)";
      }
    };
    btns.forEach(function (b) {
      b.addEventListener("click", function () {
        btns.forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
        f = b.dataset.f; shown = PAGE; render();
      });
    });
    if (more) more.addEventListener("click", function () { shown += PAGE; render(); });
    var h = location.hash.replace("#", "");
    if (h === "teachers" || h === "students") {
      var t = btns.filter(function (b) { return b.dataset.f === h; })[0];
      if (t) t.click(); else render();
    } else render();
  }
  document.querySelectorAll(".pcopy").forEach(function (b) {
    b.addEventListener("click", function () {
      var code = b.closest(".pcode").querySelector("code").innerText;
      var done = function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, done);
      else {
        var ta = document.createElement("textarea"); ta.value = code; document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); } catch (e) {} document.body.removeChild(ta); done();
      }
    });
  });
})();

// davenab.com AI prompts: copy buttons, home-page prompt strip (auto-rotating carousel), category deep links.
(function () {
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- live region for screen readers
  var live = document.createElement("div");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap";
  document.body.appendChild(live);
  function say(t) { live.textContent = ""; setTimeout(function () { live.textContent = t; }, 30); }

  // ---- copy to clipboard (with a fallback for browsers or contexts without the Clipboard API)
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (ok, fail) {
      var ta = document.createElement("textarea");
      ta.value = t; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:-1000px;opacity:0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy") ? ok() : fail(); } catch (e) { fail(e); } finally { document.body.removeChild(ta); }
    });
  }
  function flash(btn, label, cls) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = label; if (cls) btn.classList.add(cls);
    clearTimeout(btn._t);
    btn._t = setTimeout(function () { btn.textContent = btn.dataset.label; btn.classList.remove("done"); }, 2200);
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest(".copy-btn"); if (!b) return;
    var src = document.getElementById(b.dataset.copy); if (!src) return;
    var text = src.textContent.replace(/\s+/g, " ").trim();
    copyText(text).then(function () {
      flash(b, "Copied ✓", "done"); say("Prompt copied. Paste it into your AI tool and replace the words in brackets.");
    }, function () {
      var r = document.createRange(); r.selectNodeContents(src);
      var s = getSelection(); s.removeAllRanges(); s.addRange(r);
      flash(b, "Press Ctrl+C", ""); say("The prompt is selected. Press Ctrl+C or Cmd+C to copy it.");
    });
  });

  // ---- home-page prompt strip: 2 prompts per page on wide screens, 1 on phones.
  // Rotates by itself every data-interval ms, but stops while hovered, keyboard-focused, touched, off-screen or in a background tab,
  // has a Pause button, and never rotates for visitors who prefer reduced motion.
  document.querySelectorAll("[data-pstrip]").forEach(function (root) {
    var track = root.querySelector(".pstrip-track"), prev = root.querySelector("[data-pprev]"), next = root.querySelector("[data-pnext]"), dotsBox = root.querySelector(".pdots");
    if (!track || !prev || !next) return;
    // a different starting pair each day, so returning visitors see new prompts
    var n0 = track.children.length, d = new Date();
    var day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
    if (n0 > 2) {
      track.style.scrollSnapType = "none";  // otherwise the browser re-snaps to the moved card
      for (var k = 0, shift = (day % Math.floor(n0 / 2)) * 2; k < shift; k++) track.appendChild(track.firstElementChild);
      track.scrollLeft = 0;
      requestAnimationFrame(function () { track.style.scrollSnapType = ""; });
    }

    var dots = [], pages = 1;
    function gap() { return parseFloat(getComputedStyle(track).columnGap) || 16; }
    function step() { return track.clientWidth + gap(); }
    function perView() { var c = track.firstElementChild; return c ? Math.max(1, Math.round((track.clientWidth + gap()) / (c.getBoundingClientRect().width + gap()))) : 1; }
    function build() {
      pages = Math.max(1, Math.ceil(track.children.length / perView()));
      dotsBox.innerHTML = ""; dots = [];
      for (var i = 0; i < pages; i++) (function (i) {
        var b = document.createElement("button"); b.type = "button";
        b.setAttribute("aria-label", "Show prompts " + (i + 1) + " of " + pages);
        b.addEventListener("click", function () { go(i); });
        dotsBox.appendChild(b); dots.push(b);
      })(i);
      update();
    }
    function index() { return Math.min(pages - 1, Math.round(track.scrollLeft / step())); }
    function update() { var c = index(); dots.forEach(function (b, i) { if (i === c) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); }); }
    function go(i) { track.scrollTo({ left: i * step(), behavior: reduce ? "auto" : "smooth" }); }
    prev.addEventListener("click", function () { var c = index(); go(c === 0 ? pages - 1 : c - 1); });
    next.addEventListener("click", function () { var c = index(); go(c >= pages - 1 ? 0 : c + 1); });
    var ticking = false;
    track.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { update(); ticking = false; }); } }, { passive: true });
    var rt; addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(build, 150); });
    build();

    // ---- automatic rotation
    var interval = parseInt(root.dataset.interval, 10) || 0, pauseBtn = root.querySelector("[data-ppause]");
    if (!interval || reduce) { if (pauseBtn) pauseBtn.hidden = true; return; }
    var userPaused = false, hovering = false, kbFocus = false, onScreen = false, holdUntil = 0;
    function running() { return !userPaused && !hovering && !kbFocus && onScreen && !document.hidden && Date.now() >= holdUntil; }
    function advance() {
      var c = index();
      if (c >= pages - 1) track.scrollTo({ left: 0, behavior: "auto" });   // back to the start without a long rewind
      else go(c + 1);
    }
    setInterval(function () { if (running()) advance(); }, interval);
    function touched() { holdUntil = Date.now() + 8000; }               // after any interaction, leave it alone for 8 s
    root.addEventListener("mouseenter", function () { hovering = true; });
    root.addEventListener("mouseleave", function () { hovering = false; });
    root.addEventListener("focusin", function (e) { try { if (e.target.matches(":focus-visible")) kbFocus = true; } catch (x) {} });
    root.addEventListener("focusout", function () { kbFocus = false; });
    ["pointerdown", "touchstart", "keydown", "wheel"].forEach(function (t) { root.addEventListener(t, touched, { passive: true }); });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { onScreen = es[0].isIntersecting; }, { threshold: 0.4 }).observe(root);
    else onScreen = true;
    if (pauseBtn) pauseBtn.addEventListener("click", function () {
      userPaused = !userPaused;
      if (!userPaused) holdUntil = 0;   // pressing Start should not be followed by a long wait
      pauseBtn.classList.toggle("is-paused", userPaused);
      pauseBtn.setAttribute("aria-label", userPaused ? "Start automatic rotation" : "Pause automatic rotation");
      pauseBtn.title = pauseBtn.getAttribute("aria-label");
      say(userPaused ? "Automatic rotation paused." : "Automatic rotation started.");
    });
  });

  // ---- prompts page: open a category from the link, e.g. /ai-prompts/#writing
  function openFromHash() {
    var h = location.hash.slice(1).replace(/[^a-z]/g, "");
    if (!h) return;
    var btn = document.querySelector('.filters [data-f="' + h + '"]');
    if (!btn) return;
    btn.click();
    var top = document.getElementById("prompts"); if (top) setTimeout(function () { top.scrollIntoView(); }, 60);
  }
  openFromHash();
  addEventListener("hashchange", openFromHash);
})();

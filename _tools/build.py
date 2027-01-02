#!/usr/bin/env python3
"""Generates the site pages (shared nav, footer, page content) as static HTML. Run from the repo root: python3 _tools/build.py ."""
import os, sys, html, re
OUT = sys.argv[1]

EMAIL = "info@davenab.com"
LINKEDIN = "https://www.linkedin.com/in/dave-nab/"
INSTA = "https://www.instagram.com/ieltsdave/"
FORM = "https://forms.gle/1BSwoCTL5CjwVJJi6"
PAY_HEDGING = "https://www.paypal.com/ncp/payment/TYYAE8VP9CW2U"
SITE = "https://davenab.com/"
import hashlib
import ai_prompts as AP   # sample AI prompts (page /ai-prompts/ and the home strip)
import academy_site as AC # Dave Academy pages (/academy/...)
import portfolio as PF   # portfolio pages: home, AI & Education, AI Learning Lab, About, coaching, private lessons
import blog as BL         # blog engine: Markdown posts in _tools/blog/posts/ -> /blog/ (see _tools/blog.py)
PROMPTS_V = hashlib.md5(open("assets/prompts.js","rb").read()).hexdigest()[:8]
PROMPTS_JS = f'\n<script src="{{P}}assets/prompts.js?v={PROMPTS_V}"></script>'
PROMPT_INTERVAL_MS = 0   # 0 = the home prompt strip never auto-rotates (Dave asked to remove its play/pause button, Dec 2026; set e.g. 3000 to rotate again and add the button back)
PROMPT_STRIP = True   # False = hide the two-prompt strip under the home hero (the /ai-prompts/ page stays)
ASSET_V = hashlib.md5((open("assets/style.css","rb").read()+open("assets/app.js","rb").read())).hexdigest()[:8]  # cache-busting
# Cloudflare Web Analytics (cookieless page views; the token is public by design). Set "" to turn off.
CF_BEACON = "618c9d602257483795361f11fc6b1a08"
BEACON = (f'<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{{"token": "{CF_BEACON}"}}\'></script>\n' if CF_BEACON else "")
# Google Analytics 4 (property "Davenab", stream "Davenab Web"; separate from ByDave). Live since the owner approved it on
# 12 Dec 2026. Build with DAVENAB_GA4=off to remove the tag, footer links and privacy page. The public apps and hubs load
# the same tag through /assets/appbar.js (page views only); apps that set DN_NO_BEACON get nothing.
GA4_ID = "G-0YGGXE9JBB"
GA4_ON = os.environ.get("DAVENAB_GA4", "on").strip().lower() != "off"
GA_TAG = (f'<script src="{{P}}assets/ga.js?v={hashlib.md5(open("assets/ga.js","rb").read()).hexdigest()[:8]}" defer></script>\n' if GA4_ON else "")
COACH_ON = True   # Feedback-to-Mastery Coach: listed in the apps; the app itself is assembled into /feedback-coach/ (see assemble_coach)
COACH_BAND = False  # True = big featured Coach band on the home page after the hero
COACH_URL = "https://claude.ai/artifact/U8aWTwYD84iMXthwhTXHYg"  # Feedback-to-Mastery Coach (Claude artifact; source in _tools/feedback-coach/)

I = {
 "chev": '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
 "moon": '<svg class="moon-i" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
 "sun": '<svg class="sun-i" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
 "menu": '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg>',
 "x": '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
 "in": '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg>',
 "ig": '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>',
 "mail": '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>',
 "left": '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
 "right": '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
}
ARR = '<span class="arr" aria-hidden="true">→</span>'
EXT = '<span aria-hidden="true">↗</span>'
FAV = ("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23FFFF00'/%3E"
       "%3Ctext x='32' y='42' font-family='Inter,Arial,sans-serif' font-size='27' font-weight='800' letter-spacing='-1.5' text-anchor='middle' fill='%2314181f'%3EDN%3C/text%3E%3C/svg%3E")

ACADEMY = [
 ("academy/", "Dave Academy", "Self-paced courses: start here"),
 ("academy/grammar-for-ielts/", "Grammar for IELTS", "64 lessons, A2 to C1"),
 ("academy/vocabulary-for-ielts/", "Vocabulary for IELTS", "40 units and 936 words and phrases"),
 ("academy/bundle/", "Grammar and Vocabulary Bundle", "Both courses, one price"),
]
SERVICES = [
 ("ielts-mock-test/", "IELTS Writing Correction", "Marked by Dave, with feedback"),
 ("ielts-courses/", "IELTS Coaching", "One-to-one online lessons"),
 ("ielts-mock-test/#speaking", "IELTS Speaking Mock Test", "An interview with a band estimate"),
 ("general-english/", "Private English Lessons", "Speaking or all skills, A1 to C2"),
]  # only services that can be booked today
AIED = [
 ("ai-education/", "Projects and case studies", "How the tools were designed"),
 ("apps/", "AI Learning Lab", "All free apps, no sign-in"),
 ("ai-prompts/", "AI prompts", "Prompts that make you do the work"),
]
RES = [
 ("resources/students/", "For students", "Self-study packs and free practice"),
 ("resources/teachers/", "For teachers", "Lesson kits, courses and free slides"),
 ("blog/", "Articles", "Practical ideas for study and teaching"),
]
ABOUT = [("about/", "About Dave", "Experience and qualifications"), ("testimonials/", "Student results", "IELTS results and testimonials"), ("gallery/", "Gallery", "Photos with students and colleagues")]
GROUPS = [("AI &amp; Education", AIED), ("Resources", RES), ("Services", SERVICES), ("About", ABOUT)]

def words(text):
    """Wrap words for the hero rise animation; keeps inline markup tokens intact (|...| = highlight)."""
    out = []; i = 0
    for tok in text.split(" "):
        hl = tok.startswith("|"); end = tok.endswith("|")
        t = tok.strip("|")
        inner = f'<span>{t}</span>'
        w = f'<span class="w" style="--i:{i}">{inner}</span>'
        out.append((w, hl, end)); i += 1
    s = ""; open_ = False
    for w, hl, end in out:
        if hl: s += '<span class="hl">'; open_ = True
        s += w
        if end and open_: s += '</span>'; open_ = False
        s += " "
    return s.strip()


OG_IMG = SITE + "assets/og/davenab-share.png"
OG = (f'<meta property="og:image" content="{OG_IMG}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n'
      f'<meta property="og:image:alt" content="Dave Nab: AI learning apps, resources and IELTS courses">\n<meta property="og:site_name" content="Dave Nab">\n'
      f'<meta name="twitter:card" content="summary_large_image">\n')

# Useful outside links (open in a new tab). Chosen for students and teachers, not for ranking tricks.
X = {
 "ielts":   ("IELTS: official test information", "https://ielts.org/"),
 "bc":      ("British Council: free IELTS preparation", "https://takeielts.britishcouncil.org/take-ielts/prepare"),
 "idp":     ("IDP: IELTS practice and tips", "https://ielts.idp.com/prepare"),
 "phrase":  ("Academic Phrasebank (University of Manchester)", "https://www.phrasebank.manchester.ac.uk/"),
 "owl":     ("Purdue OWL: academic writing guides", "https://owl.purdue.edu/owl/purdue_owl.html"),
 "apa":     ("APA Style: referencing", "https://apastyle.apa.org/"),
 "camb":    ("Cambridge Dictionary", "https://dictionary.cambridge.org/"),
 "oxf":     ("Oxford Learner’s Dictionaries", "https://www.oxfordlearnersdictionaries.com/"),
 "ted":     ("TED Talks", "https://www.ted.com/talks"),
 "bne":     ("Breaking News English", "https://breakingnewsenglish.com/"),
 "quizlet": ("Quizlet", "https://quizlet.com/"),
 "eapf":    ("EAP Foundation: Academic Word List", "https://www.eapfoundation.com/vocab/academic/awllists/"),
 "cefr":    ("CEFR levels (Council of Europe)", "https://www.coe.int/en/web/common-european-framework-reference-languages/table-1-cefr-3.3-common-reference-levels-global-scale"),
}
# path -> ([(site path, label), ...], [outside link keys])
RELATED = {
 "index.html": ([], []),
 "apps/index.html": ([], []),
 "ai-prompts/index.html": ([("apps/", "Free AI apps"), ("resources/students/", "Resources for students"), ("book/", "Book a class")], ["phrase", "owl", "camb"]),
 "ielts-courses/index.html": ([], ["ielts", "bc", "idp"]),
 "ielts-mock-test/index.html": ([("ielts-courses/", "IELTS Coaching"), ("book/?service=speaking-mock", "Book a mock test"), ("testimonials/", "Testimonials")], ["ielts", "bc", "idp"]),
 "general-english/index.html": ([], ["cefr", "camb", "bne"]),
 "testimonials/index.html": ([("ielts-courses/", "IELTS Coaching"), ("ielts-mock-test/", "IELTS Writing Correction"), ("book/", "Book a class")], ["ielts", "bc"]),
 "gallery/index.html": ([("about/", "About Dave"), ("testimonials/", "Testimonials"), ("book/", "Book a class")], []),
 "about/index.html": ([], []),
 "book/index.html": ([("ielts-courses/", "IELTS Coaching"), ("ielts-mock-test/", "Writing Correction and mock tests"), ("testimonials/", "Testimonials")], []),
 "resources/index.html": ([("apps/", "AI apps"), ("ielts-courses/", "IELTS Coaching"), ("book/", "Book a class")], ["quizlet", "phrase", "eapf"]),
 "resources/students/index.html": ([("apps/", "AI apps"), ("ielts-courses/", "IELTS Coaching"), ("ielts-mock-test/", "IELTS Writing Correction")], ["phrase", "owl", "camb", "eapf"]),
 "resources/teachers/index.html": ([("apps/", "AI apps for your class"), ("resources/hedging-in-academic-writing/", "Hedging lesson"), ("resources/students/", "Resources for students")], ["phrase", "apa", "eapf", "cefr"]),
 "feedback-coach/index.html": ([("apps/", "More AI apps"), ("resources/students/", "Resources for students"), ("grammar-self-correction/", "Grammar Self-Correction Trainer")], ["phrase", "owl", "eapf"]),
 "resources/hedging-in-academic-writing/index.html": ([("resources/teachers/", "More teacher resources"), ("nominalisation-hedging-trainer/", "Nominalisation and Hedging Trainer (app)"), ("apps/", "AI apps")], ["phrase", "owl"]),
}

def related_strip(L, spec):
    if not spec: return ""
    inner, outer = spec
    if not inner and not outer: return ""
    a = "".join(f'<a class="rel-link" href="{L(h)}">{t} {ARR}</a>' for h, t in inner)
    b = "".join(f'<li><a href="{X[k][1]}" target="_blank" rel="noopener">{X[k][0]} {EXT}</a></li>' for k in outer)
    ext = f'<div class="rel-ext"><h3>Useful links</h3><ul>{b}</ul></div>' if b else ""
    return f'<section class="related" aria-label="Related pages"><div class="wrap"><div class="rel-in">{f'<div class="rel-main"><h2>Keep exploring</h2><div class="rel-links">{a}</div></div>' if a else ""}{ext}</div></div></section>'

# ---------- English with Dave sign-up (copy: the approved content package; sent by _tools/mail/worker.js) ----------
NL_V = hashlib.md5(open("assets/newsletter.js","rb").read()).hexdigest()[:8]
NL_INTERESTS = [("general-english", "General English"), ("ielts-academic", "IELTS Academic"), ("ielts-general", "IELTS General Training"), ("academic-english", "Academic English"), ("grammar-vocabulary", "Grammar and Vocabulary")]
NL_INVITE = {  # page: (source, heading, text, button)
    "index.html": ("homepage", "A little English. Every week.", "Join English with Dave and receive free English tips, useful vocabulary and quick practice activities. One short email a week, about 3–5 minutes to read.", "Subscribe for free"),
    "resources/students/index.html": ("resource", "Want a little more practice each week?", "If these resources help, you’ll like English with Dave: one free email a week with a tip, a common mistake, useful vocabulary and a quick challenge.", "Get the weekly email"),
    "apps/index.html": ("app", "Keep practising between sessions", "Each app helps you practise one skill. English with Dave gives you a short, free lesson every week to keep the rest of your English moving forward.", "Join English with Dave"),
}
def nl_form(L, source, button, interests=False):
    boxes = ('<fieldset><legend>What are you interested in? (optional)</legend>' + "".join(f'<label><input type="checkbox" name="interest" value="{v}"> {t}</label>' for v, t in NL_INTERESTS) + '</fieldset>') if interests else ''
    return (f'<form class="nl-form" data-source="{source}" novalidate><label class="nl-l" for="nl-{source}">Your email address</label>'
            f'<div class="nl-row"><input id="nl-{source}" name="email" type="email" autocomplete="email" placeholder="you@example.com" required><button class="btn primary" type="submit">{button}</button></div>'
            f'<input class="nl-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">{boxes}'
            f'<p class="nl-note">By subscribing, you agree to receive English with Dave, a free weekly email from Dave Nab. You can unsubscribe at any time. See the <a href="{L("privacy/")}">Privacy Policy</a>.</p>'
            f'<p class="nl-msg" role="status" aria-live="polite"></p></form>')
def nl_section(L, path):
    if path not in NL_INVITE: return ""
    source, h, text, button = NL_INVITE[path]
    return f'<section id="newsletter"><div class="wrap"><div class="nl-card"><span class="eyebrow">Free weekly newsletter</span><h2>{h}</h2><p>{text}</p>{nl_form(L, source, button, path == "index.html")}</div></div></section>'

def page(path, title, desc, body, cur="", canonical=None, extra_head="", extra_foot="", og_type="website"):
    depth = path.count("/")
    P = "../" * depth
    def L(p): return P + p if p else (P or "./")
    if path == "404.html":  # served at any URL depth, so it needs root-absolute links
        P = "/"
        def L(p): return "/" + p
    if "og:image" not in extra_head:
        extra_head = OG + extra_head
    rel_html = related_strip(L, RELATED.get(path))
    def in_group(items): return any(cur == h or (h != "resources/" and cur and cur.startswith(h)) for h, t, d in items) or (cur == "resources/" and items is RES)
    menu = "".join(f'<li class="has-sub{" cur" if in_group(items) else ""}"><button class="drop" aria-expanded="false" aria-haspopup="true">{name} {I["chev"]}</button><ul class="sub">'
                   + "".join(f'<li><a href="{L(h)}"{" aria-current=\"page\"" if cur == h else ""}>{t}<small>{d}</small></a></li>' for h, t, d in items) + '</ul></li>' for name, items in GROUPS)
    menu += f'<li class="nav-direct"><a href="{L("academy/")}"{" aria-current=\"page\"" if cur.startswith("academy/") else ""}>Courses</a></li>'
    sheet = f'<li class="label">Courses</li><li class="sub-l"><a href="{L("academy/")}">Dave Academy</a></li>' + "".join(f'<li class="label">{name}</li>' + "".join(f'<li class="sub-l"><a href="{L(h)}">{t}</a></li>' for h, t, d in items) for name, items in GROUPS)
    canon = canonical if canonical is not None else SITE + path.replace("index.html", "")
    doc = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{html.escape(desc)}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:type" content="{og_type}">
<meta property="og:url" content="{canon}">
<meta name="theme-color" content="#faf8f4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1319" media="(prefers-color-scheme: dark)">
<link rel="canonical" href="{canon}">
<link rel="icon" href="{FAV}">
<script>(function(d){{d.classList.add("js");try{{var t=localStorage.getItem("theme");if(t)d.dataset.theme=t}}catch(e){{}}}})(document.documentElement)</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@1,9..144,500&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{P}assets/style.css?v={ASSET_V}">
{extra_head}{GA_TAG.replace("{P}", P)}{BEACON}</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="progress" aria-hidden="true"><span></span></div>
<header class="site-nav">
  <div class="wrap nav-in">
    <a class="brand" href="{L('')}" aria-label="Dave Nab, home"><span class="mark">DN</span><span>Dave Nab<span class="dot">.</span></span></a>
    <nav aria-label="Main">
      <ul class="menu">
        {menu}
      </ul>
    </nav>
    <div class="nav-actions">
      <button class="icon-btn theme" aria-label="Switch light or dark mode" title="Light / dark mode">{I['moon']}{I['sun']}</button>
      <a class="btn sm nav-acad" href="{L('book/')}">Book a class</a>
      <a class="btn primary sm nav-cta" href="https://learn.davenab.com/#/">Dave Academy</a>
      <a class="btn primary sm nav-book" href="https://learn.davenab.com/#/">Academy</a>
      <button class="icon-btn burger" aria-label="Open menu" aria-expanded="false" aria-controls="sheet">{I['menu']}</button>
    </div>
  </div>
</header>
<div class="sheet" id="sheet" aria-hidden="true">
  <div class="sheet-top"><a class="brand" href="{L('')}"><span class="mark">DN</span><span>Dave Nab<span class="dot">.</span></span></a><button class="icon-btn sheet-close" aria-label="Close menu">{I['x']}</button></div>
  <ul>
    <li><a href="{L('')}">Home</a></li>
    <li><a class="btn primary" href="https://learn.davenab.com/#/">Dave Academy</a></li>
    {sheet}
    <li><a href="{L('book/')}">Book a class</a></li>
  </ul>
</div>
<main id="main">
{body(L)}
{nl_section(L, path)}
{rel_html}
</main>
<footer class="site-foot">
  <div class="wrap">
    <div class="foot-grid">
      <div>
        <a class="brand" href="{L('')}"><span class="mark">DN</span><span>Dave Nab<span class="dot">.</span></span></a>
        <p style="margin-top:14px;max-width:34ch">CELTA and DELTA qualified English language educator. Academic English, IELTS, and AI in education.</p>
        <div class="social">
          <a href="{LINKEDIN}" target="_blank" rel="noopener" aria-label="LinkedIn">{I['in']}</a>
          <a href="{INSTA}" target="_blank" rel="noopener" aria-label="Instagram">{I['ig']}</a>
          <a href="mailto:{EMAIL}" aria-label="Email {EMAIL}">{I['mail']}</a>
        </div>
      </div>
      <div><h4>Learn</h4><ul>{''.join(f'<li><a href="{L(h)}">{t}</a></li>' for h,t in [("academy/","Dave Academy courses"),("apps/","AI Learning Lab"),("resources/students/","For students"),("resources/teachers/","For teachers"),("blog/","Articles")])}</ul></div>
      <div><h4>Work with Dave</h4><ul>{''.join(f'<li><a href="{L(h)}">{t}</a></li>' for h,t in [("ai-education/","AI and education projects")]+[(h,t) for h,t,d in SERVICES+ABOUT])}</ul></div>
      <div><h4>Contact</h4><ul><li><a href="mailto:{EMAIL}">{EMAIL}</a></li><li><a href="{L('book/')}">Book a class</a></li><li><a href="{LINKEDIN}" target="_blank" rel="noopener">LinkedIn {EXT}</a></li><li><a href="{INSTA}" target="_blank" rel="noopener">Instagram {EXT}</a></li></ul></div>
    </div>
    {"" if path == "newsletter/index.html" or path in NL_INVITE else f'<div class="nl-foot"><h4>English with Dave</h4><p>A little English. Every week. Free tips, vocabulary and practice in your inbox.</p>{nl_form(L, "footer", "Subscribe")}</div>'}
    <div class="foot-bottom">
      <span>© <span id="yr">2026</span> Dave Nab. All rights reserved.</span>
      <span>This site is not affiliated with, endorsed by, or representing any institution mentioned.</span>{chr(10) + '      <span><a href="' + L("privacy/") + '">Privacy</a> · <a href="' + L("academy/terms/") + '">Academy terms</a> · <a href="#" id="dn-choices">Analytics choices</a></span>' if GA4_ON else ''}
    </div>
  </div>
</footer>
<script src="{P}assets/app.js?v={ASSET_V}"></script>
<script src="{P}assets/newsletter.js?v={NL_V}" defer></script>{extra_foot.replace("{P}",P)}
</body>
</html>
'''
    fp = os.path.join(OUT, path)
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    open(fp, "w").write(doc)

def img(L, name, alt, w=None, h=None, cls="", lazy=True, extra=""):
    wh = f' width="{w}" height="{h}"' if w else ""
    return f'<img src="{L("assets/img/"+name)}" alt="{html.escape(alt)}"{wh}{" loading=\"lazy\"" if lazy else ""} decoding="async"{(" class=\""+cls+"\"") if cls else ""}{extra}>'

def quote(L, text, name, photo, sub="IELTS student", d=0):
    return f'''<figure class="quote reveal" style="--d:{d}s"><blockquote>{text}</blockquote><figcaption class="who">{img(L, photo, name, 48, 48)}<div><b>{name}</b><span>{sub}</span></div></figcaption></figure>'''

def contact_band(L, h="Interested in collaboration, courses, or assessment work? Let’s connect.", p="Send me your details, preferred date and time, and I’ll get back to you within 24 hours."):
    return f'''<section><div class="wrap"><div class="contact reveal-scale">
  <div class="sun-blob" data-parallax aria-hidden="true"></div>
  <div style="position:relative">
    <span class="eyebrow" style="color:inherit;opacity:.85">Get in touch</span>
    <h2 style="margin-top:16px">{h}</h2>
    <p>{p}</p>
    <div class="email-line"><span>Email</span><code>{EMAIL}</code></div>
    <div class="cta"><a class="btn" href="{L('book/')}">Book a class {ARR}</a><a class="btn ghost" href="mailto:{EMAIL}">{I['mail']} Email</a><a class="btn ghost" href="{LINKEDIN}" target="_blank" rel="noopener">{I['in']} LinkedIn</a><a class="btn ghost" href="{INSTA}" target="_blank" rel="noopener">{I['ig']} Instagram</a></div>
  </div></div></div></section>'''

def crumb(L, *items):
    parts = [f'<a href="{L("")}">Home</a>']
    for it in items[:-1]: parts.append(f'<a href="{L(it[0])}">{it[1]}</a>')
    parts.append(f'<span aria-current="page">{items[-1]}</span>')
    return '<nav class="crumb fade-up" style="--d:0s" aria-label="Breadcrumb">' + ' <span aria-hidden="true">/</span> '.join(parts) + '</nav>'

# ------------------------------------------------------------------ data
T_HOME = [
 ("From the very beginning, the classes were run with precise planning and sharp attention to detail. I learned how to critique my own work and what an examiner looks for in Writing and Speaking. Even very minor mistakes, which I never thought were mistakes, were pointed out clearly. The constant encouragement motivated me to keep practicing. A truly excellent mentor and teacher, with rare kindness, who could calm my stress completely with their guidance.", "Marjan", "t-marjan.webp"),
 ("Well, to be honest, I am not a big fan of tutoring but Dave is special to me because he is a master of turning complex things into simple stuff. He changed my way of thinking about English and took me to higher levels. I have learned a lot of new things in just 45 days and he has helped me to increase my exam IELTS score hugely.", "Amin", "tt-amin.webp"),
 ("I scored an overall band 7 in IELTS, higher than my university required, thanks to the amazing support I received. The classes were enjoyable, the materials were clear and comprehensive, and the feedback was spot on. I highly recommend these classes to anyone aiming for a strong IELTS result.", "Mahsa", "t-mahsa.webp"),
]
T_ALL = [
 ("Well, to be honest, I am not a big fan of tutoring but Dave is special to me because he is a master of turning complex things into simple stuff. He changed my way of thinking about English and took me to higher levels. I have learned a lot of new things in just 45 days and he has helped me to increase my exam IELTS score hugely. Actually, in my eyes, the best advantage of Dave over others is that I feel comfortable with him. Also, his patience is great. Sometimes I have lost control of myself because I have made a lot of mistakes in my lessons, but he has been always patient and helped me to fix them.", "Amin", "tt-amin.webp"),
 ("Although my placement test score was 5.5, I knew with your help I would definitely reach band 7. If that unexpected event hadn’t happened and I hadn’t gone nearly 20 days without studying right before the exam, I’m sure I would have achieved a higher score. But even getting 6.5 shows how deep and effective your teaching method is — it really sticks in the mind, and even without intensive study, it’s possible to achieve a solid result.", "Maryam", "tt-maryam.webp"),
 ("Your class had so many positive points, but if I want to give short and useful feedback:<br><br>First, I was never really a fan of private classes before. I always thought they would feel dry and formal. But your class was nothing like that — it had such a warm and friendly atmosphere.<br><br>Second, the tips you give in class are truly practical! For example, Listening Part 4, which used to be very difficult for me at first, became the ‘tea break part,’ as you call it 😂. And Speaking used to be a real struggle — I couldn’t say more than two sentences — but on exam day, I spoke like a nightingale 😎.<br><br>Third, everything in class moved forward smoothly and in a relaxed but well-structured way. That made me feel confident that nothing was being left out. Even on days when I was completely fed up with English, you didn’t create any stress and very coolly told me to take a week off from studying!<br><br>In short, everything was perfect, and without exaggeration, you make the best possible results happen in the shortest time.", "Sara", "tt-sara.webp"),
 ("Before your classes, I had gone to several institutes, but they only taught general test-taking tips and I couldn’t fix my weaknesses there. I’m really glad that, despite all the stress I had to meet my university deadline, my friend introduced me to you. The detailed points you gave me in every skill felt like you knew my exact problems, and you gave me a very precise plan to fix them. It was excellent.", "Tooraj", "tt-tooraj.webp"),
 ("I received my IELTS score and my overall band is 7. I wanted to thank you for all your help, guidance, and everything I learned from you. My scores matched exactly what you predicted about me in our last session.<br><br>I truly enjoyed your classes and learned so many useful things. The materials you used were visually engaging and very complete and comprehensive, to the point that I hardly needed to study other resources. I’m very happy that I achieved a higher score than what my university required, and this was only possible thanks to your incredible support.<br><br>I confidently recommend your classes to anyone who needs a strong IELTS score. Whenever someone has asked me about an IELTS teacher, I’ve introduced you because I personally experienced the results and I’m sure it will be the same for all your students.<br><br>Sorry for the long message — I just had a lot to say about you and your excellent classes. Once again, thank you for everything Dave!", "Mahsa", "tt-mahsa-2.webp"),
 ("From the very beginning, the classes were run with precise planning and sharp attention to detail. I learned how to critique my own work and what an examiner looks for in Writing and Speaking. Even very minor mistakes, which I never thought were mistakes, were pointed out clearly. The constant encouragement motivated me to keep practicing. A truly excellent mentor and teacher, with rare kindness, who could calm my stress completely with their guidance.", "Marjan", "tt-marjan.webp"),
]
GALLERY = [
 ("gallery-01.webp","IH Team",1280,796),("gallery-02.webp","Macquarie University College - DE5",1124,699),("gallery-03.webp","IH - UPPER INT 3",1024,637),
 ("gallery-04.webp","CELTA with Carlos Souza",665,886),("gallery-05.webp","UTS College",768,1024),("gallery-06.webp","IH SYDNEY",734,979),
 ("gallery-07.webp","IH Team",902,678),("gallery-08.webp","IH - UPPER INT 3",1024,768),("gallery-09.webp","IH - UPPER INT 3",868,651),
 ("gallery-10.webp","Ben's Graduation - MQC",1004,1339),("gallery-11.webp","Carolina's Graduation - IH SYDNEY",605,806),("gallery-12.webp","Kamal's Graduation - IH SYDNEY",640,853),
 ("gallery-13.webp","Macquarie University College - DE8",1187,893),("gallery-14.webp","PD Festival with Jarrad Merlo",1225,922),("gallery-15.webp","IH - UPPER INT 3",883,662),
]
MOMENTS = [("moment-1.webp",768,577),("moment-2.webp",900,675),("moment-3.webp",900,677),("moment-4.webp",900,676),("moment-5.webp",525,700),("moment-6.webp",900,506),("moment-7.webp",900,506),("moment-8.webp",900,506)]
LIVE = {**({"Feedback-to-Mastery Coach": "feedback-coach/"} if COACH_ON else {}), "Notetaking Trainer": "note-taking-trainer-ted/", "Grammar Self-Correction Trainer": "grammar-self-correction/", "Nominalisation and Hedging Trainer": "nominalisation-hedging-trainer/", "APA Trainer": "apa-citation-trainer/", "APA Reference Guide": "apa-reference-guide/", "Grammar Hub": "grammar-hub/", "Vocabulary Hub": "vocabulary-hub/", "Dictogloss": "dictogloss/", "Level Check": "level-check/", "Vocabulary Level Check": "level-check/vocabulary/"}
# Featured on the home page: shown first, side by side, as wide horizontal cards. title -> (icon, short text, button)
FEATURE = {
 "Feedback-to-Mastery Coach": ("F", "Paste your teacher’s feedback: the coach explains it, teaches the skill and checks your practice.", "Start coaching"),
 "Level Check": ("L", "An 18-minute test with three short academic texts, B1 to C1: your estimated level and what to study next.", "Check my level"),
 "Vocabulary Level Check": ("Vl", "A 5-minute test, B1 to C1: say which words you know, check a few meanings, get your vocabulary level and words to study.", "Check my vocabulary"),
 "Grammar Hub": ("G", "B1–C1 grammar for essay writing: clear explanations and examples, with optional exercises and a writing task.", "Open the lessons"),
 "Vocabulary Hub": ("V", "IELTS Writing Task 2 vocabulary for 20 essay topics, B1–C1, with essay language and a searchable word bank.", "Learn words"),
 "Dictogloss": ("Dg", "Listen to a short talk twice, write key words, then write it again in your own sentences.", "Start listening"),
 "Notetaking Trainer": ("N", "Take notes on a short TED talk or news story, then check them against the key ideas.", "Take notes"),
 "Grammar Self-Correction Trainer": ("Gc", "Find and fix grammar errors yourself, with correction codes and step-by-step hints.", "Fix errors"),
 "Nominalisation and Hedging Trainer": ("Nh", "Sound more academic: turn verbs into nouns, and match claims to the evidence.", "Practise"),
 "APA Trainer": ("“ ”", "Short lessons on APA in-text citations, then practice: build and fix citations and choose reporting verbs.", "Start learning"),
 "APA Reference Guide": ("R", "Find your source type and see the APA 7th pattern, an example and the in-text citation.", "Find a source"),
}
APPS = [
 *([("write","Writing","Feedback-to-Mastery Coach","Paste your teacher’s feedback. The coach explains it, teaches you the skill in small steps, then gives you a new task to try alone.",["Cohesion","Paraphrasing","Paragraph development"])] if COACH_ON else []),
 ("gram","Grammar","Level Check","An 18-minute test: complete three short academic texts, then answer 12 quick questions, B1 to C1. You get your estimated level and the units to study next.",["Placement","B1–C1","Class results"]),
 ("vocab","Vocabulary","Vocabulary Level Check","A 5-minute test: say which words you know, then answer a few meaning questions, B1 to C1. You get an estimate of your vocabulary level and a list of words to study.",["Quick test","B1–C1","Class results"]),
 ("gram","Grammar","Grammar Hub","Short grammar lessons for essay writing. Each lesson starts with the rule and examples. Exercises and a writing task are optional.",["Essay writing","Optional exercises","B1–C1"]),
 ("vocab","Vocabulary","Vocabulary Hub","Word partners for 20 IELTS Task 2 topics, with model paragraphs and exercises. Plus useful essay language and a word bank.",["Topic vocabulary","Collocations","B1–C1"]),
 ("listen","Listening","Dictogloss","Listen to a short talk twice and write key words. Then write it again in your own sentences and get hints.",["Listening for meaning","Grammar in context","AI hints"]),
 ("listen","Listening","Notetaking Trainer","Watch a short talk or news story and take notes your way. Then check your notes against the key ideas.",["Key ideas","Signposting","Self-checking"]),
 ("gram","Grammar","Grammar Self-Correction Trainer","Learn what each error code means (like <b>art</b> for articles). Then find and fix the errors yourself, with hints if you need them.",["Self-correction","Error codes","Step-by-step hints"]),
 ("gram","Grammar","Nominalisation and Hedging Trainer","A short lesson for each skill, then 5 steps of practice. Turn verbs into nouns (“analyse” → “analysis”) and make claims careful (“may suggest”).",["Nominalisation","Hedging","Academic style"]),
 ("write","Writing","APA Trainer","A short lesson for each topic, then practice step by step. Build and fix citations, use “as cited in” and choose good reporting verbs.",["In-text citation","Secondary sources","Reporting verbs"]),
 ("write","Writing","APA Reference Guide","Search for your source type (article, book, web page, YouTube, AI and more). See the APA pattern, an example and the in-text citation.",["Reference list","Source types","Free guide"]),
 ("read","Reading","Skim &amp; Scan Timer","Timed skimming and scanning tasks with a main-idea check. Watch your reading speed improve.",["Skimming","Scanning","Progress tracking"]),
 ("write","Writing","Paragraph X-Ray","Paste a paragraph and see its parts: topic sentence, evidence, analysis and link. See what is missing.",["Paragraph structure","Self-review"]),
 ("write","Writing","Synthesis Builder","Combine two short sources in your writing. Get feedback on how well you join and cite the ideas.",["Source integration","Citation","Paraphrasing"]),
 ("vocab","Vocabulary","Register Swapper","Turn informal words into academic words (“a lot of” → “a considerable number of”) and learn why.",["Academic register","Word choice"]),
]

# Level and session time shown on each live app card (/apps/). Times are estimates for one sitting.
META = {
 "Feedback-to-Mastery Coach": ("B1–C1", "15–20 min a lesson"), "Level Check": ("B1–C1", "18 min"), "Vocabulary Level Check": ("B1–C1", "5 min"),
 "Grammar Hub": ("B1–C1", "10–20 min a lesson"), "Vocabulary Hub": ("A2–C1", "10–15 min a unit"),
 "Dictogloss": ("B1–C1", "about 15 min"), "Notetaking Trainer": ("B1–C1", "15–25 min"),
 "Grammar Self-Correction Trainer": ("B1–C1", "10–15 min a text"), "Nominalisation and Hedging Trainer": ("B1–C1", "4 min lesson, 5 min a step"),
 "APA Trainer": ("B1–C1", "3–4 min lesson, 5–8 min a step"), "APA Reference Guide": ("All levels", "use any time"),
}
def meta(t):
    if t not in META or t not in LIVE: return ""
    lv, tm = META[t]
    return f'<p class="meta"><span>{lv}</span><span>{tm}</span></p>'

# Order of app cards (home page and /apps/): PINNED first, always, in this order;
# then every other live app, newest first by LAUNCHED date (add the date when an app goes live);
# then apps still in development, in APPS order.
PINNED = ["APA Trainer", "APA Reference Guide", "Grammar Hub", "Vocabulary Hub"]
LAUNCHED = {
 "Vocabulary Level Check": "2026-12-16", "Level Check": "2026-11-23", "Dictogloss": "2026-11-22", "Grammar Hub": "2026-11-22", "Vocabulary Hub": "2026-11-22",
 "APA Reference Guide": "2026-11-21", "Feedback-to-Mastery Coach": "2026-11-18", "APA Trainer": "2026-11-17",
 "Nominalisation and Hedging Trainer": "2026-11-15T10", "Grammar Self-Correction Trainer": "2026-11-15T04", "Notetaking Trainer": "2026-11-15T03",
}
def _launched(title):
    if title in LAUNCHED: return LAUNCHED[title]
    try:  # fallback: first commit that added the app's folder
        import subprocess
        out = subprocess.run(["git", "log", "--diff-filter=A", "--format=%aI", "--", LIVE[title]], capture_output=True, text=True, cwd=os.path.dirname(os.path.abspath(__file__)) + "/..").stdout.split()
        return out[-1] if out else "0000"
    except Exception:
        return "0000"
# Name shown on an app card when it differs from the app's title (Dave, 16 Dec 2026: the vocabulary card is called
# "Level Check" like the grammar one, because the Grammar / Vocabulary labels above the names tell them apart).
CARD_NAME = {"Vocabulary Level Check": "Level Check"}

# Apps that always sit straight after another app's card (Dave, Dec 2026: the Vocabulary Level Check card goes next to Level Check).
COMPANIONS = {"Level Check": "Vocabulary Level Check"}

def ordered_apps():
    pinned = [a for t in PINNED for a in APPS if a[2] == t and t in LIVE]
    rest = sorted([a for a in APPS if a[2] in LIVE and a[2] not in PINNED], key=lambda a: _launched(a[2]), reverse=True)
    dev = [a for a in APPS if a[2] not in LIVE]
    out = pinned + rest + dev
    for first, second in COMPANIONS.items():
        a = next((x for x in out if x[2] == first), None); b = next((x for x in out if x[2] == second), None)
        if a and b:
            out.remove(b); out.insert(out.index(a) + 1, b)
    return out


# ------------------------------------------------------------------ IELTS RESULTS (typed scores only)
# This repository is PUBLIC. Never add a student's name, photo, exact test date, certificate image or anything that
# links a row to a person. The private index and the original certificates are kept offline by Dave.
# (module A/G/?, year, L, R, W, S, overall), newest first.
RESULTS = [
("A",2023,7.5,5.5,5.5,6.5,6.5),("A",2023,7.5,6.0,6.5,6.5,6.5),("A",2023,8.0,7.0,6.0,6.5,7.0),("A",2023,7.0,6.5,6.5,7.0,7.0),
("A",2022,7.0,5.0,6.0,7.0,6.5),("A",2022,6.5,6.5,6.0,6.5,6.5),("A",2022,7.5,6.5,6.5,7.0,7.0),("A",2022,6.5,6.5,6.5,6.5,6.5),
("A",2022,7.5,7.0,6.5,6.5,7.0),("G",2022,7.5,9.0,6.5,6.5,7.5),("G",2022,4.5,4.5,5.5,6.0,5.0),("A",2022,6.5,7.5,6.5,7.0,7.0),
("A",2022,7.0,7.0,5.5,6.0,6.5),("G",2022,5.5,4.0,6.0,6.5,5.5),("A",2022,7.5,7.0,6.5,7.0,7.0),("A",2022,6.5,7.0,6.5,7.0,7.0),
("A",2022,7.5,6.0,6.0,7.0,6.5),("A",2022,8.0,6.5,6.0,8.0,7.0),("G",2022,5.0,7.0,6.0,6.0,6.0),("A",2022,6.0,6.5,6.0,6.5,6.5),
("G",2022,5.0,4.5,5.0,5.5,5.0),("A",2021,6.5,7.0,6.5,7.0,7.0),("G",2021,6.5,7.0,6.5,7.5,7.0),("G",2021,5.0,4.0,5.0,6.0,5.0),
("A",2021,8.0,8.0,7.5,7.0,7.5),("G",2021,5.0,4.0,5.5,5.0,5.0),("A",2021,8.5,7.0,6.0,8.0,7.5),("G",2021,6.0,5.0,5.5,6.0,5.5),
("G",2021,4.0,4.0,6.0,6.0,5.0),("A",2021,6.5,6.5,6.0,7.0,6.5),("A",2020,8.5,7.5,6.5,7.0,7.5),("?",2019,5.0,4.5,5.5,5.5,5.0),
("A",2017,8.0,7.0,6.5,6.0,7.0),("A",2017,6.5,6.0,6.0,6.5,6.5),("A",2017,7.5,8.0,7.0,7.5,7.5),("G",2016,5.0,4.5,5.0,6.0,5.0),
("G",2016,6.0,6.0,7.5,7.0,6.5),("A",2016,8.0,7.0,6.5,6.5,7.0),("G",2016,6.0,6.5,7.0,6.5,6.5),("G",2015,5.0,5.0,6.0,6.0,5.5),
("A",2015,7.0,6.0,6.0,7.5,6.5),("G",2015,7.5,7.0,6.0,6.5,7.0),("A",2014,7.0,6.5,7.0,7.5,7.0),("A",2013,6.5,6.0,5.0,6.0,6.0),
("G",2013,6.5,7.0,7.0,6.0,6.5),("A",2013,6.0,6.0,6.0,6.0,6.0),("G",2013,6.0,5.5,5.5,6.0,6.0),("G",2012,7.0,5.5,7.5,6.0,6.5),
("G",2012,8.5,6.5,7.0,6.0,7.0),
]

RES_N = len(RESULTS)
RES_65 = sum(r[6] >= 6.5 for r in RESULTS)
RES_7 = sum(r[6] >= 7 for r in RESULTS)
RES_TOP = max(max(r[2:6]) for r in RESULTS)

def fmt(b): return f"{b:.1f}"
RES_NOTE = "These are results of students I taught before the Dave Academy courses existed. They are not outcomes of those courses, and results vary from person to person."
def res_mod(m): return {"A": "Academic", "G": "General Training"}.get(m, "IELTS")
# Test reports, shown with each student's consent (Dave, 2 Jan 2027). They are shown from the Academy's address and are NEVER stored in this public repository.
# Row number: report. Rows without a report stay typed only.
REPORTS = {0: "w01", 1: "w02", 2: "w03", 3: "w08", 4: "w05", 5: "w07", 6: "w09", 7: "w10", 8: "w11", 9: "w04", 10: "w06", 11: "w12", 12: "w22", 13: "w24", 14: "w30", 15: "w34", 16: "w43", 17: "w47", 18: "w33", 19: "w25", 20: "w36", 21: "w14", 22: "w21", 23: "w23", 24: "w35", 25: "w13", 26: "w16", 27: "w31", 28: "w39", 29: "w49", 30: "w17", 31: "w37", 32: "w18", 33: "w19", 34: "w41", 35: "w26", 36: "w42", 37: "w32", 38: "w27", 39: "w15", 40: "w29", 41: "w28", 42: "w40", 44: "w46", 47: "w44", 48: "w48"}
REPORT_DIALOG = """<dialog id="resDlg" class="res-dlg" aria-labelledby="resDlgT"><div class="res-dlg-top"><h2 id="resDlgT">IELTS test report</h2><button type="button" class="btn" data-close>Close</button></div><p id="resDlgM" role="status"></p><img alt="IELTS test report" width="800" height="1100"></dialog>
<script>(function(){var d=document.getElementById("resDlg"),i=d.querySelector("img"),m=document.getElementById("resDlgM");document.getElementById("resGrid").addEventListener("click",function(e){var b=e.target.closest("[data-report]");if(!b)return;m.textContent="Loading…";i.hidden=true;i.src="https://learn.davenab.com/site/media/test-report-"+b.dataset.report+".webp";d.showModal()});i.addEventListener("load",function(){m.textContent="";i.hidden=false});i.addEventListener("error",function(){m.textContent="This report can’t be shown right now."});d.addEventListener("click",function(e){if(e.target===d||e.target.closest("[data-close]"))d.close()})})()</script>"""
def res_card(r, i):
    mod, y, l, rd, w, sp, ov = r
    cat = {"A": "acad", "G": "gt"}.get(mod, "other")
    tier = "b7" if ov >= 7 else ("b65" if ov >= 6.5 else "b6")
    bars = "".join(f'<li><span aria-hidden="true">{k[0]}</span><span class="sr-only">{k}</span><i style="--v:{v/9:.3f}"></i><b>{fmt(v)}</b></li>' for k, v in (("Listening", l), ("Reading", rd), ("Writing", w), ("Speaking", sp)))
    hidden = " res-more" if i >= 12 else ""
    return (f'<div class="res-card {tier}{hidden}" role="listitem" data-cat="{cat}" data-band="{ov}">'
            f'<div class="res-top"><span class="res-band"><span class="sr-only">Overall band </span>{fmt(ov)}</span><span class="res-meta"><b>{res_mod(mod)}</b><small>{y}</small></span></div>'
            f'<ul class="res-bars">{bars}</ul>' + (f'<button type="button" class="res-view" data-report="{REPORTS[i]}">View test report</button>' if i in REPORTS else "") + "</div>")

def results_section(L):
    cards = "".join(res_card(r, i) for i, r in enumerate(RESULTS))
    return f"""
<section id="results" class="results-sec"><div class="wrap">
  <div class="sec-head"><div><span class="eyebrow reveal">IELTS results</span><h2 class="reveal">{RES_N} real IELTS results.</h2><p class="reveal">Scores from my previous students, from Band 5 to Band 7.5. Test reports are shown with permission. Family names, candidate numbers and dates of birth are covered.</p></div></div>
  <div class="stats res-stats reveal">
    <div><div class="n" data-count="{RES_N}">{RES_N}</div><div class="l">IELTS results shared</div></div>
    <div><div class="n" data-count="{RES_65}">{RES_65}</div><div class="l">scored Band 6.5 or higher</div></div>
    <div><div class="n" data-count="{RES_7}">{RES_7}</div><div class="l">scored Band 7 or higher</div></div>
    <div><div class="n">{fmt(RES_TOP)}</div><div class="l">highest skill score (Reading)</div></div>
  </div>
  <div class="filters res-filters reveal" role="group" aria-label="Filter results">
    <button aria-pressed="true" data-rf="all">All {RES_N}</button><button aria-pressed="false" data-rf="b7">Band 7+</button><button aria-pressed="false" data-rf="acad">Academic</button><button aria-pressed="false" data-rf="gt">General Training</button>
  </div>
  <div class="res-grid" id="resGrid" role="list">{cards}</div>
  <div class="cta res-more-row" style="justify-content:center;margin-top:24px"><button type="button" class="btn" id="resMore">Show all {RES_N} results</button></div>
  <p class="note" style="margin-top:18px;text-align:center">{RES_NOTE} This site is not affiliated with IELTS, the British Council, IDP or Cambridge.</p>
</div></section>
""" + REPORT_DIALOG

def results_strip(L):
    chips = "".join(f'<span class="rchip {"b7" if r[6]>=7 else ""}"><b>{fmt(r[6])}</b>{res_mod(r[0])}</span>' for r in RESULTS)
    return f"""
  <div class="res-strip reveal">
    <div class="res-strip-head"><div><span class="res-strip-n"><b data-count="{RES_N}">{RES_N}</b> IELTS results</span><span class="res-strip-sub">{RES_65} at Band 6.5+ · {RES_7} at Band 7+</span></div><a class="link" href="{L('testimonials/')}#results">See all {RES_N} results {ARR}</a></div>
    <div class="marquee res-marquee" aria-hidden="true"><div class="marquee-track">{chips}{chips}</div></div>
  </div>"""

# ------------------------------------------------------------------ HOME
COACH_STEPS = [("Paste the comment","Your teacher’s feedback, with your name removed."),("Understand it","A plain-English explanation of what it means."),("Find the skill","Recognise it from examples, not jargon."),("Learn and practise","A short lesson, a worked example and hints."),("Do it alone","A new task, no hints: proof you can do it.")]
def coach_band(L, full=False):
    steps = "".join(f'<li class="cs-step"><span class="cs-n">{i+1}</span><span class="cs-t">{t}</span><span class="cs-d">{d}</span></li>' for i,(t, d) in enumerate(COACH_STEPS))
    more = ""
    return f'''<section class="coach-band" id="coach"><div class="wrap">
  <div class="coach-grid">
    <div class="coach-copy">
      <span class="eyebrow reveal">New · Free AI tutor</span>
      <h2 class="reveal">Got feedback you don’t understand? <em>Turn it into a skill.</em></h2>
      <p class="reveal">Paste a comment like “improve cohesion”. The coach explains it, finds the exact skill behind it and teaches it step by step. It never fixes your essay for you, so next time you can do it yourself.</p>
      <div class="cta reveal"><a class="btn primary" href="{L('feedback-coach/')}">Open the coach {ARR}</a>{more}</div>
    </div>
    <div class="cv reveal" aria-hidden="true">
      <div class="cv-note"><span class="cv-lab">Teacher’s comment</span><span class="cv-q">Improve <u>cohesion</u> in this paragraph.</span></div>
      <div class="cv-arrow"></div>
      <div class="cv-card">
        <span class="cv-lab">Which looks like your writing?</span>
        <div class="cv-opts"><span>Linking words</span><span class="on">Reference words</span><span>Repetition</span><span>Logical order</span></div>
        <div class="cv-lesson"><span class="cv-lab">Lesson · Referring back clearly</span><div class="cv-bar"><i></i></div>
          <div class="cv-steps"><b class="d">Learn</b><b class="d">Check</b><b class="d">Example</b><b class="d">Practise</b><b class="n">On your own</b></div></div>
        <div class="cv-result"><span class="cv-tick">✓</span><span><b>Demonstrated independently</b><small>New task, no hints</small></span></div>
      </div>
    </div>
  </div>
  <ol class="cs reveal" aria-label="How the coach works">{steps}</ol>
</div></section>'''


# ------------------------------------------------------------------ AI PROMPT CARDS (page /ai-prompts/ and home strip)
PCAT = {c[0]: c for c in AP.CATS}
def ph(text):
    """Escape a prompt for HTML and highlight the [placeholders] the student must replace."""
    return re.sub(r"\[([^\]]+)\]", lambda m: f'<span class="ph">[{m.group(1)}]</span>', html.escape(text, quote=False))

def pcard(L, p, compact=False):
    cat = PCAT[p["cat"]]
    cid = f'p-{p["id"]}{"-s" if compact else ""}'
    voice = '<span class="chip">Voice mode</span>' if p.get("voice") else ""
    tag = f'<span class="chip"><i class="pdot" style="--c:{cat[3]}"></i>{html.escape(cat[1])}</span>'
    title = html.escape(p["title"])
    btn = f'<button type="button" class="btn primary sm copy-btn" data-copy="{cid}-t" aria-label="Copy prompt: {title}">Copy prompt</button>'
    if compact:
        more = f'<a class="link" href="{L("ai-prompts/")}#{p["cat"]}">More {html.escape(cat[1].lower())} {ARR}</a>'
        return f'<article class="pcard compact" id="{cid}"><div class="p-top">{tag}{voice}</div><h3>{title}</h3><p class="p-text" id="{cid}-t">{ph(p["text"])}</p><div class="p-foot">{btn}{more}</div></article>'
    pair = ""
    if p.get("pair"):
        pair = f'<span class="p-pair">Pairs with <a class="link" href="{L(p["pair"][1])}">{html.escape(p["pair"][0])} {ARR}</a></span>'
    return (f'<article class="pcard reveal" id="{cid}"><div class="p-top">{tag}{voice}</div><h3>{title}</h3><p class="p-text" id="{cid}-t">{ph(p["text"])}</p>'
            f'<p class="p-tip"><b>Tip:</b> {html.escape(p["tip"])}</p><div class="p-foot">{btn}{pair}</div></article>')

def prompt_strip(L):
    if not PROMPT_STRIP: return ""
    byid = {p["id"]: p for p in AP.PROMPTS}
    cards = "".join(pcard(L, byid[i], compact=True) for i in AP.FEATURED)
    return f"""
<section class="prompt-strip" aria-labelledby="ps-h"><div class="wrap">
  <div class="ps-head"><div><span class="eyebrow reveal">Free AI prompts</span><h2 id="ps-h" class="reveal">Copy a prompt. Paste it into any AI tool.</h2></div><a class="link reveal" href="{L('ai-prompts/')}">All {len(AP.PROMPTS)} prompts {ARR}</a></div>
  <div class="pstrip" data-pstrip data-interval="{PROMPT_INTERVAL_MS}">
    <div class="pstrip-track" tabindex="0" role="region" aria-label="Sample AI prompts. Scroll sideways for more.">{cards}</div>
    <div class="pctl"><button type="button" class="pbtn" data-pprev aria-label="Previous prompts">{I['left']}</button><div class="pdots" role="group" aria-label="Choose a page of prompts"></div><button type="button" class="pbtn" data-pnext aria-label="Next prompts">{I['right']}</button></div>
  </div>
  <p class="ps-note">Replace the highlighted [brackets] with your own text. These prompts ask AI for feedback, not finished work.</p>
</div></section>
"""

# ------------------------------------------------------------------ IELTS COURSES
# ------------------------------------------------------------------ MOCK TEST
writing_compare = PF.writing_compare
# IELTS Writing Correction and the Speaking mock test: _tools/writing_service.py
import writing_service
writing_service.build(globals())

# ------------------------------------------------------------------ GENERAL ENGLISH
LEVELS = [
 ("A1","Beginner","60 hours (3 terms × 20 sessions) aligned to CEFR A1 standards.","Focuses on building essential communication skills for everyday life. Students learn basic grammar, high-frequency vocabulary, and practise listening and speaking in familiar situations. They begin to read short texts and write simple sentences.","<em>Speakout Starter</em> (Pearson), <em>Oxford Word Skills – Basic</em>, <em>Real Listening &amp; Speaking 1</em> (Cambridge).","Highly interactive, with role-plays and visual aids to boost confidence. Suitable for learners starting English for the first time."),
 ("A2","Elementary / Pre-Intermediate","60 hours (3 terms × 20 sessions) aligned to CEFR A2 standards.","Expands vocabulary and grammar for everyday contexts. Students develop the ability to understand short spoken and written texts, give basic descriptions, and handle predictable social and work situations.","<em>Speakout Elementary</em> (Pearson), <em>Oxford Word Skills – Basic</em>, <em>Real Listening &amp; Speaking 1–2</em> (Cambridge).","Includes practical English for travel, shopping, and personal communication, with increased focus on connected speech."),
 ("B1","Intermediate","70 hours (3 terms × ~23–24 sessions) aligned to CEFR B1 standards.","Builds independence in English, enabling learners to handle most everyday situations and workplace conversations. Students improve comprehension of longer texts, write connected paragraphs, and discuss familiar topics with confidence.","<em>Outcomes Intermediate</em> (National Geographic Learning), <em>Oxford Word Skills – Intermediate</em>, <em>Real Listening &amp; Speaking 2</em> (Cambridge).","Includes project work, presentations, and role-plays to strengthen real-world communication skills."),
 ("B2","Upper-Intermediate","80 hours (3 terms × ~26–27 sessions) aligned to CEFR B2 standards.","Enables confident, fluent communication with native and non-native speakers. Students learn to discuss abstract ideas, produce well-structured arguments, and understand complex reading and listening materials.","<em>Outcomes Upper-Intermediate</em> (National Geographic Learning), <em>Oxford Word Skills – Upper-Intermediate</em>, <em>Real Listening &amp; Speaking 3</em> (Cambridge).","Strong focus on debate, critical thinking, and professional communication, preparing learners for academic and workplace success."),
 ("C1","Advanced","90 hours (3 terms × 30 sessions) aligned to CEFR C1 standards.","Refines mastery of English for academic, professional, and social contexts. Students learn to interpret subtle meanings, adapt register for different audiences, and write/speak with precision and style.","<em>Outcomes Advanced</em> (National Geographic Learning), <em>Oxford Word Skills – Advanced</em>, <em>Real Listening &amp; Speaking 4</em> (Cambridge).","Includes analysis of academic texts, high-level presentations, and training in persuasive and diplomatic communication."),
 ("C2","Proficiency","100 hours (3 terms × 33–34 sessions) aligned to CEFR C2 standards.","Develops near-native fluency for high-stakes professional, academic, or diplomatic use. Focus on nuance, idiomatic expression, and mastery of tone in both speech and writing.","<em>Outcomes Advanced</em> (National Geographic Learning, C2-adapted), <em>Oxford Word Skills – Advanced</em>, <em>Real Listening &amp; Speaking 4</em> (Cambridge).","Ideal for professional negotiations, advanced research, and public speaking at the highest level of proficiency."),
]
# Level UP is retired (Dave, 26 Dec 2026): its page now sends visitors to private lessons (portfolio.py).

# ------------------------------------------------------------------ TESTIMONIALS
def testi(L):
    q = "".join(quote(L, t, n, p, d=(i%3)*.06) for i,(t,n,p) in enumerate(T_ALL))
    return f'''
<header class="page-hero"><div class="wrap">
  {crumb(L, "Testimonials")}
  <span class="eyebrow fade-up" style="--d:.05s">Results &amp; testimonials</span>
  <h1 class="rise" style="margin-top:20px">{words("Real students, |real results.|")}</h1>
  <p class="lead fade-up" style="--d:.6s">{RES_N} IELTS results from my previous students, and what students said about their classes.</p>
  <div class="cta fade-up" style="--d:.75s"><a class="btn primary" href="#results">See the results {ARR}</a><a class="btn" href="#words">Read testimonials</a></div>
</div></header>
{results_section(L)}
<section id="words" class="band"><div class="wrap"><div class="sec-head"><div><span class="eyebrow reveal">Testimonials</span><h2 class="reveal">In my students’ words.</h2></div></div><div class="wall">{q}</div></div></section>
{contact_band(L, "Your result could be next.", "Tell me your target band and deadline, and we’ll make a plan.")}
'''
page("testimonials/index.html", "IELTS Results & Testimonials · Dave Nab", "49 real IELTS results from Dave Nab’s previous students, with scores for each skill, plus what students say about his classes.", testi, cur="testimonials/")

# ------------------------------------------------------------------ GALLERY
def gallery(L):
    g = "".join(f'<figure class="reveal" style="--d:{(i%3)*.06:.2f}s">{img(L,f,c,w,h)}<figcaption>{c}</figcaption></figure>' for i,(f,c,w,h) in enumerate(GALLERY))
    return f'''
<header class="page-hero"><div class="wrap">
  {crumb(L, "Gallery")}
  <span class="eyebrow fade-up" style="--d:.05s">Gallery</span>
  <h1 class="rise" style="margin-top:20px">{words("Moments from the |classroom.|")}</h1>
  <p class="lead fade-up" style="--d:.6s">Teams, classes, graduations and professional development at International House Sydney, Macquarie University College and UTS College.</p>
</div></header>
<section style="padding-top:clamp(24px,4vw,48px)"><div class="wrap"><div class="gallery">{g}</div></div></section>
<dialog class="lightbox" id="lightbox" aria-label="Photo"><button class="x" aria-label="Close">×</button><img src="" alt=""><p></p></dialog>
'''
page("gallery/index.html", "Gallery · Dave Nab", "Photos of Dave Nab with students and colleagues at IH Sydney, Macquarie University College and UTS College.", gallery, cur="gallery/")

# ------------------------------------------------------------------ ABOUT: qualifications
# Certificate images in assets/img/quals/ (private details blurred, legal first name covered).
# (file, title, issuer and year, width, height)
QUALS = [
    ("celta.webp", "CELTA, Pass A", "Cambridge English · 2023", 1011, 1400),
    ("fhea.webp", "Fellow of the Higher Education Academy (FHEA)", "Advance HE · 2026", 991, 1400),
    ("ih-dos.webp", "IH Director of Studies Certificate", "International House · 2024", 1400, 990),
]
PD_AWARDS = [
    ("action-research.webp", "Action Research Project award", "Macquarie University College", 988, 1400),
    ("emi.webp", "Teaching English as a Medium of Instruction (EMI)", "Macquarie University microcredential · 2025", 1400, 1039),
    ("open-mooc.webp", "OPEN Professional Development for Teacher Trainers", "OPEN, U.S. Department of State · 2025", 1400, 1076),
    ("practicum.webp", "Practicum in TESOL mentoring and supervision", "Macquarie University · 2024", 1400, 990),
]

def qual_cards(L, items, alt_prefix):
    # One row per certificate, like a CV entry: small image left, name and issuer beside it.
    return "".join(
        f'<figure class="q-row reveal" style="--d:{(i%4)*.05:.2f}s" aria-label="{html.escape(t)}. View certificate">'
        f'<div class="q-img">{img(L, "quals/"+f, alt_prefix+": "+t, w, h)}</div>'
        f'<figcaption><b>{html.escape(t)}</b><span>{html.escape(m)}</span></figcaption>'
        f'<span class="q-view" aria-hidden="true">View</span></figure>'
        for i, (f, t, m, w, h) in enumerate(items))

# ------------------------------------------------------------------ ABOUT
# ------------------------------------------------------------------ RESOURCES
# ---------- resources data
# Each item: (class, tag, title, description, focus tags, status "live"|"soon", price "Free"|"$2"|None, link)
# link: "@path/" = page on this site, "https://..." = external. Paid items need their OWN PayPal link from Dave.
STUDENT_PACKS = [
 ("pack","Self-study pack","University-Ready Research Essay","Plan, research and write a source-based essay step by step: question analysis, annotated bibliography, outline, paragraphing, integrating sources and referencing, with model texts and checklists.",["B2–C1","Writing","Research"],"soon",None,None),
 ("pack","Self-study pack","Seminar &amp; Presentation Toolkit","Prepare and deliver an academic presentation, then handle questions: structure, signposting, slides, delivery and Q&amp;A language, with model scripts and audio.",["B2–C1","Speaking"],"soon",None,None),
 ("pack","Self-study pack","IELTS Writing Band 7 Toolkit","Marked sample answers at Bands 5–8 with criterion-by-criterion comments, plus the checklist I use when I give feedback.",["IELTS","Writing"],"soon",None,None),
 ("course","Self-paced course","Get Ready for Uni English","A short course on the skills first-year units expect: reading critically, taking notes from lectures, paraphrasing and summarising, and academic integrity.",["B2","All skills"],"soon",None,None),
]
STUDENT_FREE = [
 ("write","Guide · Free","AI Prompts for Students","Copy-and-paste prompts for feedback on writing, reading, vocabulary, grammar, listening, speaking and IELTS. They ask AI for feedback and questions, not finished work.",["Prompts","Free"],"live","Free","@ai-prompts/"),
 ("wordlist","Word list · Quizlet","A1 – Academic Word List","Flashcards for Academic Word List vocabulary. Study online, or play Quizlet’s games and tests.",["Vocabulary","AWL"],"live","Free","https://quizlet.com/au/1143969156/a1-flash-cards/?i=oj7gk&amp;x=1qqt"),
 ("wordlist","Word list · Quizlet","A4 Week 1 Flash Cards","A Quizlet flashcard set for weekly vocabulary practice.",["Vocabulary","Week 1"],"live","Free","https://quizlet.com/au/1216144633/a4-week-1-flash-cards/"),
 ("gram","Test · Free","Level Check (B1–C1)","Find your level in about 18 minutes with three short academic texts, plus the units to study next.",["Placement","Free test"],"live","Free","@level-check/"),
 ("vocab","Test · Free","Vocabulary Level Check (B1–C1)","A 5-minute estimate of your vocabulary level, plus a list of words to study.",["Vocabulary","Free test"],"live","Free","@level-check/vocabulary/"),
 ("gram","App · Grammar","Grammar Hub","Grammar lessons for essay writing, B1–C1: explanations and examples, optional exercises and progress.",["Grammar","Free app"],"live","Free","@grammar-hub/"),
 ("vocab","App · Vocabulary","Vocabulary Hub","Academic words and collocations, A2–C1, with a searchable word bank.",["Vocabulary","Free app"],"live","Free","@vocabulary-hub/"),
 ("listen","App · Listening","Dictogloss Trainer","Hear a short academic talk, take notes, rebuild it in your own sentences and get hints on meaning and grammar.",["Listening","Free app"],"live","Free","@dictogloss/"),
 ("listen","App · Listening","Notetaking Trainer","Watch a short TED talk or news story, take notes your way, then check them against the key ideas.",["Note-taking","Free app"],"live","Free","@note-taking-trainer-ted/"),
 ("gram","App · Grammar","Grammar Self-Correction Trainer","Find and fix your own errors with correction codes and small hints.",["Self-correction","Free app"],"live","Free","@grammar-self-correction/"),
 ("write","App · Writing","APA Trainer","Build and fix APA 7th in-text citations, use “as cited in” correctly and choose better reporting verbs.",["Referencing","Free app"],"live","Free","@apa-citation-trainer/"),
 ("write","Guide · Writing","APA Reference Guide","Search for your source type and see the APA 7th pattern, an example and the in-text citation.",["Referencing","Free guide"],"live","Free","@apa-reference-guide/"),
]
TEACHER_KITS = [
 ("kit","Lesson kit","Paraphrasing &amp; Summarising","One complete lesson: slides, student worksheet, answer key, Quizlet set and teacher notes, with an integrity focus on avoiding patchwriting.",["B2–C1","Writing","Zero prep"],"soon",None,None),
 ("kit","Lesson kit","Integrating Sources &amp; Referencing","Reporting verbs, quoting versus paraphrasing, and in-text citation, with a source-integration task and a model paragraph.",["B2–C1","Writing","Zero prep"],"soon",None,None),
 ("kit","Lesson kit","Critical Reading: Evaluating Sources","Students judge the reliability and relevance of academic texts using clear criteria, then justify their choice.",["B2–C1","Reading","Zero prep"],"soon",None,None),
 ("kit","Lesson kit","Lecture Listening &amp; Note-Taking","Signposting, abbreviations and note formats, linked to the Notetaking Trainer app for follow-up practice.",["B1–C1","Listening","Zero prep"],"soon",None,None),
]
TEACHER_COURSES = [
 ("course","Course · 10 weeks","Academic Literacy Foundations","A ten-week sequence built around the research-project format used in Australian direct-entry programs: topic and question, annotated bibliography, presentation with Q&amp;A, integrated writing and a final research essay. Weekly slides, tasks, rubrics and model texts.",["B2–C1","Direct entry","EAP"],"soon",None,None),
 ("course","Course · 8 weeks","From Paragraph to Essay","Topic sentences and paragraph structure through to cohesion, argument and the full academic essay, with coded feedback practice.",["B1–B2","Writing"],"soon",None,None),
]
TEACHER_FREE = [
 ("gram","Test · Free","Level Check for your first lesson","An 18-minute B1–C1 placement test. Students send you a result code; paste the codes into the pilot sheet to see every level in one table and help set the cut-off scores.",["B1–C1","Placement","Class summary"],"live","Free","@level-check/#/teacher"),
 ("vocab","Test · Free","Vocabulary Level Check","A 5-minute B1–C1 vocabulary estimate. Students send you a result code; paste the codes into the pilot sheet to see every result in one table and help set the cut-off scores.",["B1–C1","Vocabulary","Class summary"],"live","Free","@level-check/vocabulary/#/teacher"),
 ("slides","Slides · PPTX","Hedging in Academic Writing","A 13-slide lesson: notice, categorise and use hedging language, then avoid over-hedging.",["B2–C1","Writing","13 slides"],"live","$2","@resources/hedging-in-academic-writing/"),
 ("wordlist","Word list · Quizlet","A1 – Academic Word List","Use in class with Quizlet Live, or set it as homework.",["Vocabulary","AWL"],"live","Free","https://quizlet.com/au/1143969156/a1-flash-cards/?i=oj7gk&amp;x=1qqt"),
 ("wordlist","Word list · Quizlet","A4 Week 1 Flash Cards","A ready-made weekly vocabulary set for class or homework.",["Vocabulary","Week 1"],"live","Free","https://quizlet.com/au/1216144633/a4-week-1-flash-cards/"),
]
KIND = {"pack": ("var(--write)", "var(--write-bg)"), "course": ("var(--ink)", "var(--surface-2)"), "kit": ("var(--accent)", "var(--accent-soft)")}

def rcard(L, item, i=0):
    cls, tag, title, desc, focus, status, price, link = item
    href = (L(link[1:]) if link.startswith("@") else link) if link else None
    ext = bool(href) and href.startswith("http")
    style = f"--d:{(i % 3) * .06:.2f}s"
    if cls in KIND:
        style += f";--c:{KIND[cls][0]};--cbg:{KIND[cls][1]}"
    if status == "live" and price:
        right = f'<span class="price{" free" if price == "Free" else ""}">{price}</span>'
    else:
        right = '<span class="status">Coming soon</span>'
    go = ""
    if status == "live" and href:
        label = "Open on Quizlet" if "quizlet" in href else ("Open the app" if cls in ("listen", "gram") else "View &amp; preview")
        tgt = ' target="_blank" rel="noopener"' if ext else ""
        go = f'<div class="go"><a class="btn-card stretch" href="{href}"{tgt}>{label} {EXT if ext else ARR}</a></div>'
    tags = "".join(f"<span>{x}</span>" for x in focus)
    return f'<article class="card {cls} reveal" style="{style}"><div class="top"><span class="tag">{tag}</span>{right}</div><h3>{title}</h3><p>{desc}</p><div class="focus">{tags}</div>{go}</article>'

def shelf(L, hid, title, intro, items):
    cards = "".join(rcard(L, it, i) for i, it in enumerate(items))
    return f'<div class="shelf" id="{hid}"><div class="shelf-head"><h2 class="subhead">{title}</h2><p class="note">{intro}</p></div><div class="grid{' two' if len(items) % 2 == 0 else ''}">{cards}</div></div>'

def resources(L):
    return f"""
<header class="page-hero"><div class="wrap">
  {crumb(L, "Resources")}
  <span class="eyebrow fade-up" style="--d:.05s">Resources</span>
  <h1 class="rise" style="margin-top:20px">{words("Who are the resources |for?|")}</h1>
  <p class="lead fade-up" style="--d:.6s">Pick your shelf. Students find self-study packs and free practice. Teachers find zero-prep lesson kits, full courses and free slides.</p>
</div></header>
<section style="padding-top:clamp(16px,3vw,32px)"><div class="wrap">
  <div class="aud-grid">
    <a class="aud big reveal" href="{L('resources/students/')}"><span class="chip">For students</span><h3>I’m preparing for university or IELTS</h3><p>Self-study packs with model answers and checklists, plus free Quizlet sets and practice apps.</p><span class="more">Student resources {ARR}</span></a>
    <a class="aud big reveal" style="--d:.08s" href="{L('resources/teachers/')}"><span class="chip">For teachers</span><h3>I teach EAP or academic English</h3><p>Zero-prep lesson kits, whole course sequences, and free single slides and worksheets.</p><span class="more">Teacher resources {ARR}</span></a>
  </div>
  <div class="notebox reveal" style="margin-top:40px"><h3>Licence</h3>Free materials may be used and shared for educational purposes. Keep the copyright in place and list <strong>davenab.com</strong> as the source. Paid materials are for the buyer’s own use or classes; please don’t re-upload or resell them.</div>
</div></section>
"""
page("resources/index.html", "Resources for Students and Teachers · Dave Nab", "Academic English resources in two places: self-study packs and free practice for students, and zero-prep lesson kits, courses and free slides for EAP teachers.", resources, cur="resources/")

def res_students(L):
    soon = f'Coming soon. Want one first? <a class="link" href="mailto:{EMAIL}">Email me</a> and I’ll tell you when it’s ready.'
    return f"""
<header class="page-hero"><div class="wrap">
  {crumb(L, ("resources/","Resources"), "For students")}
  <span class="eyebrow fade-up" style="--d:.05s">Resources for students</span>
  <h1 class="rise" style="margin-top:20px">{words("Study packs that do the |heavy lifting.|")}</h1>
  <p class="lead fade-up" style="--d:.6s">For students heading into an Australian university, a direct-entry program or IELTS. Each pack walks you through one big task with models, checklists and the feedback I would give you in class.</p>
  <div class="cta fade-up" style="--d:.75s"><a class="btn primary" href="#packs">Self-study packs {ARR}</a><a class="btn" href="#free">Free practice</a></div>
</div></header>
<section style="padding-top:clamp(16px,3vw,32px)"><div class="wrap">
  {shelf(L, "packs", "Self-study packs &amp; courses", soon, STUDENT_PACKS)}
  {shelf(L, "free", "Free practice", "Quizlet sets and practice apps. No sign-in.", STUDENT_FREE)}
</div></section>
"""
page("resources/students/index.html", "Resources for Students · Dave Nab", "Self-study packs for academic English and IELTS, plus free Quizlet sets and practice apps for students preparing for university.", res_students, cur="resources/students/")

def res_teachers(L):
    return f"""
<header class="page-hero"><div class="wrap">
  {crumb(L, ("resources/","Resources"), "For teachers")}
  <span class="eyebrow fade-up" style="--d:.05s">Resources for teachers</span>
  <h1 class="rise" style="margin-top:20px">{words("Open it, teach it. |Zero prep.|")}</h1>
  <p class="lead fade-up" style="--d:.6s">Lesson kits and full course sequences for EAP and academic English, built from my own classroom-tested materials. Single slides, worksheets and Quizlet sets stay free.</p>
  <div class="cta fade-up" style="--d:.75s"><a class="btn primary" href="#kits">Lesson kits {ARR}</a><a class="btn" href="#courses">Courses</a><a class="btn" href="#free">Single resources</a></div>
</div></header>
<section style="padding-top:clamp(16px,3vw,32px)"><div class="wrap">
  <div class="kit-strip reveal"><b>Every lesson kit includes</b><span>Slides</span><span>Student worksheet</span><span>Answer key</span><span>Quizlet set</span><span>Teacher notes</span><span>App follow-up</span></div>
  {shelf(L, "kits", "Zero-prep lesson kits", "One complete lesson each. Coming soon.", TEACHER_KITS)}
  {shelf(L, "courses", "Whole courses", "Week-by-week sequences with progression, rubrics and model texts. Coming soon.", TEACHER_COURSES)}
  {shelf(L, "free", "Single resources", "Free and low-cost slides, worksheets and Quizlet sets.", TEACHER_FREE)}
  <!-- HOW TO ADD A RESOURCE: add an item to the lists in _tools/build.py (status "live", price, link); for its own page copy resources/_template/; add the page to /sitemap.xml. -->
</div></section>
"""
page("resources/teachers/index.html", "Resources for EAP Teachers · Dave Nab", "Zero-prep academic English lesson kits, full EAP course sequences, and free slides, worksheets and Quizlet sets for teachers.", res_teachers, cur="resources/teachers/")

def hedging(L):
    return f'''
<header class="page-hero"><div class="wrap">
  {crumb(L, ("resources/","Resources"), "Hedging in Academic Writing")}
  <span class="eyebrow fade-up" style="--d:.05s">Slides · PPTX · B2–C1</span>
  <h1 class="rise" style="margin-top:20px">{words("Hedging in |Academic Writing|")}</h1>
  <p class="lead fade-up" style="--d:.6s">A ready-to-teach lesson that helps students notice, categorise and use hedging language, so their claims sound cautious, credible and academic. It starts with discovery tasks and moves through to a short writing task.</p>
  <div class="cta fade-up" style="--d:.75s"><a class="btn primary" href="{PAY_HEDGING}" target="_blank" rel="noopener">Buy for $2 with PayPal {EXT}</a></div>
  <p class="note fade-up" style="--d:.8s;margin-top:14px">Secure checkout with PayPal (card or PayPal account). Your download opens straight after payment. If it doesn’t, the file is emailed to your PayPal address within 24 hours.</p>
</div></header>
<section style="padding-top:clamp(24px,4vw,48px)"><div class="wrap">
  <div class="principles">
    <div class="pr reveal" style="background:var(--surface-2)"><h3>What’s included</h3><p>13 editable PowerPoint slides with pair and group tasks, a categorisation activity, suggested answers and a final writing task.</p></div>
    <div class="pr reveal" style="--d:.06s;background:var(--surface-2)"><h3>Level &amp; time</h3><p>B2–C1 (upper-intermediate to advanced) · about one lesson, depending on discussion time.</p></div>
    <div class="pr reveal" style="--d:.12s;background:var(--surface-2)"><h3>Skills</h3><p>Hedging devices (modal verbs, tentative verbs, adverbs, phrases), avoiding over-hedging, academic tone.</p></div>
  </div>
  <h2 class="subhead reveal" style="margin-top:64px">Preview</h2>
  <div class="previews">
    <img class="reveal" src="preview-1.jpg" alt="Title slide: Hedging in Academic Writing – Expressing Certainty and Uncertainty" loading="lazy" width="1000" height="563">
    <img class="reveal" style="--d:.06s" src="preview-2.jpg" alt="Warm-up slide comparing two statements about social media and depression" loading="lazy" width="1000" height="563">
    <img class="reveal" src="preview-3.jpg" alt="Slide showing four types of hedging: modal verbs, tentative verbs, adverbs and phrases, with examples" loading="lazy" width="1000" height="563">
    <img class="reveal" style="--d:.06s" src="preview-4.jpg" alt="Slide warning against over-hedging, with a too-much example and a better example" loading="lazy" width="1000" height="563">
  </div>
  <h2 class="subhead reveal" style="margin-top:64px">Lesson outline</h2>
  <ol class="outline reveal">
    <li>Warm-up: which statement sounds more academic?</li>
    <li>Noticing: spot the hedging language in four research sentences</li>
    <li>Concept: what hedging is and why academics use it</li>
    <li>Discovery: sort hedging devices into categories</li>
    <li>Input: modal verbs, tentative verbs, adverbs and phrases, with examples</li>
    <li>Practice: rewrite strong claims with appropriate hedging, then compare versions</li>
    <li>Accuracy: the problem of over-hedging</li>
    <li>Application: write and peer-review a short hedged paragraph</li>
  </ol>
  <div class="notebox reveal" style="margin-top:48px"><h3>Licence</h3>For use by the buyer in their own classes. Please don’t re-upload, share or resell the file.</div>
</div></section>
'''
LD = '''<meta property="og:image" content="https://davenab.com/resources/hedging-in-academic-writing/preview-1.jpg">
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"Product","name":"Hedging in Academic Writing – EAP Lesson Slides","description":"A 13-slide editable PowerPoint lesson on hedging in academic writing for B2–C1 learners.","image":"https://davenab.com/resources/hedging-in-academic-writing/preview-1.jpg","brand":{"@type":"Person","name":"Dave Nab"},"offers":{"@type":"Offer","price":"2.00","priceCurrency":"USD","availability":"https://schema.org/InStock","url":"https://davenab.com/resources/hedging-in-academic-writing/"}}
</script>
'''
page("resources/hedging-in-academic-writing/index.html", "Hedging in Academic Writing – EAP Lesson Slides (B2–C1, PPTX) · Dave Nab", "A ready-to-teach 13-slide PowerPoint lesson on hedging in academic writing for B2–C1 EAP students: discovery tasks, modal verbs, tentative verbs, adverbs and phrases, over-hedging, and a writing task. Editable PPTX.", hedging, cur="resources/", extra_head=LD)

# ------------------------------------------------------------------ AI PROMPTS PAGE
def ai_prompts(L):
    n = len(AP.PROMPTS)
    filters = f'<button aria-pressed="true" data-f="all">All {n}</button>' + "".join(f'<button aria-pressed="false" data-f="{c[0]}">{html.escape(c[1])}</button>' for c in AP.CATS)
    groups = ""
    for slug, label, desc, col in AP.CATS:
        items = [p for p in AP.PROMPTS if p["cat"] == slug]
        if not items: continue
        cards = "".join(pcard(L, p) for p in items)
        groups += (f'<div class="pgroup" id="{slug}" data-cat="{slug}" role="region" aria-labelledby="{slug}-h"><div class="pgroup-head">'
                   f'<h2 id="{slug}-h"><i class="pdot" style="--c:{col}"></i>{html.escape(label)}</h2><p class="note">{html.escape(desc)}</p></div><div class="pgrid">{cards}</div></div>')
    steps = [("Give it a role", "Start with “Act as a university EAP writing tutor.”"), ("Paste your own work", "Replace the highlighted [brackets] with your text."),
             ("Set the limits", "Say “Do not rewrite it” and ask for questions first."), ("Ask for a format", "A table, bullet points, or one question at a time."),
             ("Reply and revise", "Answer back, fix your work and send the new version.")]
    stephtml = "".join(f'<div class="pw-step reveal" style="--d:{i*.05:.2f}s"><div class="n">{i+1}</div><b>{t}</b><span>{d}</span></div>' for i, (t, d) in enumerate(steps))
    return f"""
<header class="page-hero"><div class="wrap">
  {crumb(L, ("apps/","Apps"), "AI prompts")}
  <span class="eyebrow fade-up" style="--d:.05s">Free · Copy and paste</span>
  <h1 class="rise" style="margin-top:20px">{words("AI prompts that make you |think.|")}</h1>
  <p class="lead fade-up" style="--d:.6s">{n} ready-to-use prompts for academic writing, reading, vocabulary, grammar, listening, speaking and IELTS. They ask AI for feedback and questions, not finished answers, so the learning stays yours.</p>
  <div class="cta fade-up" style="--d:.75s"><a class="btn primary" href="#prompts">Browse the prompts {ARR}</a><a class="btn" href="{L('apps/')}">Try the free apps</a></div>
</div></header>
<section style="padding-top:clamp(16px,3vw,32px);padding-bottom:clamp(24px,4vw,48px)"><div class="wrap">
  <h2 class="subhead reveal">Five habits of a good prompt</h2>
  <div class="pw-steps">{stephtml}</div>
</div></section>
<section id="prompts" style="padding-top:0"><div class="wrap">
  <div class="sec-head" style="margin-bottom:20px"><div><h2 class="subhead" style="margin:0">Browse {n} prompts</h2><p class="note" style="margin-top:8px">They work in any AI chat tool, for example ChatGPT, Claude, Gemini or Copilot. Voice prompts need the voice mode of the app you use.</p></div></div>
  <div class="filters" role="group" aria-label="Filter prompts by skill" style="margin-bottom:28px">{filters}</div>
  {groups}
  <div class="notebox integrity reveal"><h3>Use AI honestly and safely</h3>
    <ul>
      <li>Check your course or university rules on AI first. Some assessments do not allow it.</li>
      <li>Ask for feedback, questions and explanations. Keep the thinking and the writing yours.</li>
      <li>AI can be wrong and can invent sources. Check facts, rules and references against your course materials and the <a class="link" href="{L('apa-reference-guide/')}">APA Reference Guide</a>.</li>
      <li>Do not paste private or confidential information, or other people's work without permission.</li>
      <li>If your university asks you to say how you used AI, do it.</li>
    </ul></div>
</div></section>
"""
page("ai-prompts/index.html", "AI Prompts for Academic English Students · Dave Nab", f"{len(AP.PROMPTS)} free copy-and-paste AI prompts for academic writing, reading, vocabulary, grammar, listening, speaking and IELTS. They ask for feedback and questions, not finished work.", ai_prompts, cur="ai-prompts/", extra_foot=PROMPTS_JS)

# ------------------------------------------------------------------ APPS
# ------------------------------------------------------------------ FEEDBACK COACH
def coach_page(L):
    mods = [("Cohesion and coherence","Linking words, reference words (it, this, they), substitution, ellipsis, word links, sentence flow and logical order.",["Conjunction","Reference","Lexical cohesion","Coherence"]),
            ("Paraphrasing","Understanding the source, key information, synonyms, word forms, restructuring, avoiding patchwriting, keeping certainty and citing.",["Patchwriting","Restructuring","Hedging","Citation"]),
            ("Paragraph development","Topic sentences, explanation, elaboration, evidence, examples, interpreting evidence, linking to the argument and unity.",["Topic sentence","Evidence","Interpretation","Unity"])]
    mh = "".join(f'<div class="pr reveal" style="--d:{i*.06:.2f}s"><h3>{t}</h3><p>{d}</p><div class="focus">{"".join(f"<span>{x}</span>" for x in f)}</div></div>' for i,(t,d,f) in enumerate(mods))
    return f'''
<header class="page-hero"><div class="wrap">
  {crumb(L, ("apps/", "Apps"), "Feedback-to-Mastery Coach")}
  <span class="eyebrow fade-up" style="--d:.05s">Free AI tutor for EAP and university students</span>
  <h1 class="rise" style="margin-top:20px">{words("From “improve cohesion” to |I can do this myself.|")}</h1>
  <p class="lead fade-up" style="--d:.7s">Teacher feedback often names a problem without showing how to fix it. This coach explains what the comment means, helps you find the exact skill behind it, and teaches it step by step until you can use it on your own.</p>
  <div class="cta fade-up" style="--d:.85s"><a class="btn primary" href="{COACH_URL}" target="_blank" rel="noopener">Open the coach {EXT}</a><a class="btn" href="#how">How it works</a></div>
</div></header>
{coach_band(L, full=True)}
<section id="how"><div class="wrap">
  <div class="sec-head"><div><span class="eyebrow reveal">What it covers</span><h2 class="reveal">Three skills that come up in feedback all the time.</h2><p class="reveal">Each skill is broken into small parts, and every part has its own lesson, worked example, guided practice and independent task. The core lessons were written and checked by Dave. For other areas (grammar, academic style, critical analysis, referencing), the AI builds a lesson with the same steps and marks it clearly.</p></div></div>
  <div class="principles">{mh}</div>
</div></section>
<section class="band"><div class="wrap">
  <div class="sec-head"><div><span class="eyebrow reveal">Designed for learning</span><h2 class="reveal">A tutor, not an essay writer.</h2></div></div>
  <div class="principles">
    <div class="pr reveal"><h3>It teaches, then checks</h3><p>Hints come before answers. You only see “demonstrated independently” after you complete a new task without help, not just because you finished a lesson.</p></div>
    <div class="pr reveal" style="--d:.06s"><h3>It won’t rewrite your work</h3><p>Ask it to rewrite your essay and it will bring you back to the skill. You can practise on a short extract from your own writing and make the changes yourself.</p></div>
    <div class="pr reveal" style="--d:.12s"><h3>Your data stays yours</h3><p>Progress is saved only in your browser. Text you submit for feedback goes to Claude through your own account. Dave can’t see it. Remove names and student numbers first.</p></div>
  </div>
</div></section>
<section><div class="wrap narrow">
  <div class="sec-head"><div><span class="eyebrow reveal">Getting started</span><h2 class="reveal">How to open it</h2></div></div>
  <ol class="coach-steps reveal" style="margin-bottom:28px"><li><b>Open the coach</b><span>It runs on claude.ai, so it opens in a new tab.</span></li><li><b>Sign in to Claude</b><span>Use any email: personal, Gmail or university. A free account is enough.</span></li><li><b>Allow it to use Claude</b><span>The first time you ask for feedback, Claude asks for permission. The feedback uses your own free Claude allowance.</span></li></ol>
  <div class="cta reveal"><a class="btn primary" href="{COACH_URL}" target="_blank" rel="noopener">Open the coach {EXT}</a></div>
  <p class="coach-note reveal" style="margin-top:18px">Teachers: share this page with your students. The coach supports, but doesn’t replace, your feedback and your university’s learning support.</p>
</div></section>
'''
# ------------------------------------------------------------------ Feedback-to-Mastery Coach app (/feedback-coach/)
# Built from _tools/feedback-coach/app.html + curriculum.js (the same source as the Claude artifact),
# in website mode: AI requests go to the davenab-api Worker (COACH_API); no sign-in.
COACH_API = "https://api.davenab.com"
def assemble_coach():
    src = open("_tools/feedback-coach/app.html", encoding="utf-8").read()
    cur = open("_tools/feedback-coach/curriculum.js", encoding="utf-8").read()
    src = src.replace("/*CURRICULUM*/", cur, 1)
    k = src.index("</style>") + len("</style>")
    head, body = src[:k], src[k:]
    head = re.sub(r"<title>.*?</title>\n?", "", head, count=1)
    head = head.replace('<meta name="claude:viewport-fit-sides" content="cover">\n', "")
    body = body.replace('<a class="brand" href="https://davenab.com/" target="_blank" rel="noopener"><span class="dn">DN</span>', '<a class="brand" href="/feedback-coach/">')  # the site bar above already shows the DN logo
    body = body.replace('href="https://davenab.com/apps/" target="_blank" rel="noopener">More free apps ↗', 'href="/apps/">More free apps')
    body = body.replace('href="https://davenab.com/resources/students/" target="_blank" rel="noopener">Student resources ↗', 'href="/resources/students/">Student resources')
    body = body.replace("<script>\n" + cur, f'<script>window.COACH_API = "{COACH_API}";</script>\n<script>\n' + cur, 1)
    desc = "Free AI tutor for academic English: paste your teacher’s feedback, and the coach explains what it means, teaches the skill with examples and checks your practice. No sign-in."
    doc = f'''<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Feedback-to-Mastery Coach · Free AI Tutor for Academic English · Dave Nab</title>
<meta name="description" content="{html.escape(desc)}">
<link rel="canonical" href="{SITE}feedback-coach/">
<meta property="og:title" content="Feedback-to-Mastery Coach by Dave Nab">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:image" content="{OG_IMG}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{FAV}">
<script>try{{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t;}}catch(e){{}}</script>
{head}
</head>
<body>
<script src="/assets/appbar.js"></script>
{body}
</body>
</html>
'''
    os.makedirs(os.path.join(OUT, "feedback-coach"), exist_ok=True)
    open(os.path.join(OUT, "feedback-coach", "index.html"), "w", encoding="utf-8").write(doc)
if COACH_ON: assemble_coach()

# ------------------------------------------------------------------ BOOKING
GF = "https://docs.google.com/forms/d/e/1FAIpQLSda5OD0a74n93Vw6FKQF-HaWF5spCccaGKzCvCje4vWa11yKA"
def book(L):
    svc = [("ielts-live","IELTS Coaching","One-to-one, blocks of 5 lessons"),
           ("speaking-mock","IELTS Speaking Mock Test","A$30 · 11–14 min interview"),("writing-mock","IELTS Writing Correction","A$25 / A$35 · Task 1 + Task 2, marked by Dave"),
           ("speaking-fluency","Private lessons: Speaking","1 or 5 lessons"),("level-up","Private lessons: all skills","General English, A1 to C2")]
    svch = "".join(f'<label class="opt"><input type="radio" name="service" value="{v}" required><span><b>{t}</b><small>{d}</small></span></label>' for v,t,d in svc)
    days = "".join(f'<label class="pill"><input type="checkbox" name="days" value="{d}"><span>{d[:3]}</span></label>' for d in ["Monday","Tuesday","Wednesday","Thursday","Friday"])
    lv = "".join(f'<label class="pill"><input type="radio" name="level" value="{v}" required><span>{v}</span></label>' for v in ["Elementary","Pre Intermediate","Intermediate","Upper Intermediate","Advanced"])
    sc = "".join(f'<label class="pill"><input type="radio" name="score" value="{v}"><span>{v}</span></label>' for v in ["4.0","5.0","6.0","6.5","7.0"])
    return f'''
<header class="page-hero"><div class="wrap narrow">
  {crumb(L, "Book a class")}
  <span class="eyebrow fade-up" style="--d:.05s">Booking</span>
  <h1 class="rise" style="margin-top:20px">{words("Let’s find your |starting point.|")}</h1>
  <p class="lead fade-up" style="--d:.6s">Tell me what you need and when you’re free. It takes about two minutes, and I’ll get back to you within 24 hours.</p>
</div></header>
<section style="padding-top:clamp(16px,3vw,32px)"><div class="wrap narrow">
  <form class="book" id="book" action="{GF}/formResponse" novalidate>
    <div class="steps" aria-hidden="true"><span class="on"></span><span></span><span></span><span></span></div>

    <fieldset class="fs reveal"><legend><span class="num">1</span> What are you looking for?</legend>
      <div class="opts">{svch}</div>
      <p class="err" data-for="service">Choose a course or test.</p>
    </fieldset>

    <fieldset class="fs reveal"><legend><span class="num">2</span> About you</legend>
      <div class="row2">
        <div class="field"><label for="f-name">Full name</label><input id="f-name" name="name" autocomplete="name" required><p class="err">Enter your full name.</p></div>
        <div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" autocomplete="email" required><p class="err">Enter a valid email address.</p></div>
        <div class="field"><label for="f-phone">Phone / WhatsApp</label><input id="f-phone" name="phone" type="tel" autocomplete="tel" placeholder="+61 4xx xxx xxx" required><p class="err">Enter a phone number, with country code.</p></div>
        <div class="field"><label for="f-city">City you live in</label><input id="f-city" name="city" autocomplete="address-level2" required><p class="err">Enter your city.</p></div>
      </div>
    </fieldset>

    <fieldset class="fs reveal"><legend><span class="num">3</span> When suits you?</legend>
      <div class="field"><span class="lbl">Preferred class days</span><div class="pills">{days}</div><p class="err" data-for="days">Choose at least one day.</p></div>
      <div class="field"><span class="lbl">Preferred time (Sydney time)</span>
        <div class="opts two">
          <label class="opt"><input type="radio" name="time" value="Mornings between 8:00 am to 1:00 pm (Sydney time)" required><span><b>Mornings</b><small>8:00 am – 1:00 pm</small></span></label>
          <label class="opt"><input type="radio" name="time" value="Afternoons between 1:00 pm to 6:00 pm (Sydney time)"><span><b>Afternoons</b><small>1:00 pm – 6:00 pm</small></span></label>
        </div><p class="err" data-for="time">Choose a time of day.</p><p class="hint" id="tz-hint"></p></div>
      <div class="field" style="max-width:280px"><label for="f-date">Preferred start date <small>(optional)</small></label><input id="f-date" name="date" type="date"></div>
    </fieldset>

    <fieldset class="fs reveal"><legend><span class="num">4</span> Your English and your goal</legend>
      <div class="field"><span class="lbl">Current level <small>(choose the nearest if unsure)</small></span><div class="pills">{lv}</div><p class="err" data-for="level">Choose your current level.</p></div>
      <div class="field"><span class="lbl">Have you taken the IELTS test before?</span><div class="pills"><label class="pill"><input type="radio" name="taken" value="Yes" required><span>Yes</span></label><label class="pill"><input type="radio" name="taken" value="No"><span>No</span></label></div><p class="err" data-for="taken">Choose yes or no.</p></div>
      <div class="field reveal-if" id="score-wrap" hidden><span class="lbl">Your overall IELTS score</span><div class="pills">{sc}</div><p class="err" data-for="score">Choose your overall score.</p></div>
      <div class="field"><label for="f-goal">What do you want to improve? What is your target?</label><textarea id="f-goal" name="goal" rows="4" required placeholder="e.g. I need band 7 in Writing for my university application in March."></textarea><p class="err">Tell me a little about your goal.</p></div>
      <div class="field"><label for="f-heard">How did you hear about me?</label><input id="f-heard" name="heard" list="heard-list" required><datalist id="heard-list"><option value="Instagram"><option value="LinkedIn"><option value="A friend or classmate"><option value="Google search"><option value="Macquarie University College"><option value="UTS College"></datalist><p class="err">Let me know how you found me.</p></div>
    </fieldset>

    <div class="submit-row reveal">
      <button class="btn primary" type="submit" id="send">Send booking request <span class="arr" aria-hidden="true">→</span></button>
    </div>
    <p class="form-error" id="form-error" role="alert" hidden></p>
  </form>

  <div class="done" id="done" hidden tabindex="-1">
    <svg class="tick" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-15"/></svg>
    <h2>Thanks, <span id="done-name">your request is in</span>.</h2>
    <p>I’ll get back to you within 24 hours by email or WhatsApp. If it’s urgent, email <b>{EMAIL}</b>.</p>
    <div class="cta" style="justify-content:center;margin-top:24px"><a class="btn" href="{L('')}">Back to home</a><a class="btn primary" href="{L('testimonials/')}">Read testimonials {ARR}</a></div>
  </div>

</div></section>
'''
page("book/index.html", "Book a Class · Dave Nab", "Book IELTS lessons, an IELTS mock test or private English lessons with Dave Nab. Takes two minutes; replies within 24 hours.", book, cur="book/", extra_foot='<script src="{P}assets/book.js"></script>')

# ------------------------------------------------------------------ RESOURCE PAGE TEMPLATE (noindex)
def template(L):
    return f'''
<!-- TEMPLATE: copy this folder to /resources/<short-name>/, replace every [BRACKETED] part, delete the robots noindex line in <head>, fix the canonical URL, add a card on /resources/ and the URL to /sitemap.xml. -->
<header class="page-hero"><div class="wrap">
  {crumb(L, ("resources/","Resources"), "[Resource title]")}
  <span class="eyebrow fade-up" style="--d:.05s">[Slides · PPTX] · [B2–C1]</span>
  <h1 class="rise" style="margin-top:20px">{words("[Resource |title]|")}</h1>
  <p class="lead fade-up" style="--d:.6s">[What it is, who it’s for, and what students will be able to do after the lesson.]</p>
  <div class="cta fade-up" style="--d:.75s">
    <!-- Paid: this item's OWN PayPal payment link (ask Dave; one link per item; its Auto-return points to the file on Google Drive). Free: link to the file, e.g. files/name.pdf -->
    <a class="btn primary" href="[PAYPAL-LINK-FOR-THIS-ITEM]" target="_blank" rel="noopener">[Buy for $2 with PayPal ↗ / Download free ↓]</a>
  </div>
</div></header>
<section style="padding-top:clamp(24px,4vw,48px)"><div class="wrap">
  <div class="principles">
    <div class="pr reveal" style="background:var(--surface-2)"><h3>What’s included</h3><p>[e.g. 25 editable slides, teacher notes, answer key]</p></div>
    <div class="pr reveal" style="background:var(--surface-2)"><h3>Level &amp; time</h3><p>[e.g. B2–C1 · one 60-minute lesson]</p></div>
    <div class="pr reveal" style="background:var(--surface-2)"><h3>Skills</h3><p>[e.g. hedging, academic tone, sentence transformation]</p></div>
  </div>
  <h2 class="subhead reveal" style="margin-top:64px">Preview</h2>
  <!-- Add 2–4 preview images saved in this folder: <img class="reveal" src="preview-1.jpg" alt="[describe slide]" width="1000" height="563" loading="lazy"> -->
  <div class="previews"><p class="note">[Preview images go here.]</p></div>
  <div class="notebox reveal" style="margin-top:48px"><h3>Licence</h3>For use by the buyer in their own classes. Please don’t re-upload, share or resell the file.</div>
</div></section>
'''
page("resources/_template/index.html", "[Resource title] – EAP [Slides / Word List / Worksheet] ([Level]) · Dave Nab", "[One or two sentences a teacher would search for: topic, level, format, what’s included.]", template, cur="resources/", canonical="https://davenab.com/resources/[short-name]/", extra_head='<meta name="robots" content="noindex">\n')

# ------------------------------------------------------------------ BLOG (posts are Markdown files in _tools/blog/posts/, written daily by the blog agent; see _tools/blog.py)
import shutil, json
try:
    BLOG_POSTS = BL.load_posts((".", OUT))
except BL.BlogError as err:
    print("BLOG ERRORS (fix the post, then rebuild):\n" + str(err)); sys.exit(1)
BLOG_V = hashlib.md5(open("assets/blog.js","rb").read()).hexdigest()[:8]
BLOG_JS = f'\n<script src="{{P}}assets/blog.js?v={BLOG_V}"></script>'
BLOG_FEED = '<link rel="alternate" type="application/rss+xml" title="Dave Nab: blog" href="https://davenab.com/blog/feed.xml">\n'
CAT_STYLE = {"teachers": "--c:var(--accent);--cbg:var(--accent-soft)", "students": "--c:var(--listen);--cbg:var(--listen-bg)"}
RELATED["blog/index.html"] = ([("ai-prompts/", "AI prompts for students"), ("apps/", "Free AI apps"), ("resources/teachers/", "Resources for teachers"), ("book/", "Book a class")], ["ielts", "phrase", "bc"])

def blog_card(L, p, i):
    return (f'<article class="card reveal" style="{CAT_STYLE[p["cslug"]]};--d:{(i%3)*.06:.2f}s" data-cat="{p["cslug"]}">'
            f'<div class="top"><span class="tag">{p["category"]}</span><span class="note">{BL.fmt_date(p["date"])}</span></div>'
            f'<h3>{html.escape(p["title"])}</h3><p>{html.escape(p["desc"])}</p>'
            f'<div class="focus"><span>{p["plabel"]}</span><span>{p["minutes"]} min read</span></div>'
            f'<div class="go"><a class="btn-card stretch" href="{L("blog/"+p["slug"]+"/")}">Read the post {ARR}</a></div></article>')

def blog_index(L):
    n = len(BLOG_POSTS)
    nt = sum(1 for p in BLOG_POSTS if p["cslug"] == "teachers"); ns = n - nt
    if n:
        filters = (f'<div class="bfilters" role="group" aria-label="Filter posts by audience"><button aria-pressed="true" data-f="all">All {n}</button>'
                   f'<button aria-pressed="false" data-f="teachers">For teachers {nt}</button><button aria-pressed="false" data-f="students">For students {ns}</button></div>')
        grid = f'<div class="grid" id="bposts">{"".join(blog_card(L, p, i) for i, p in enumerate(BLOG_POSTS))}</div><p class="bmore-wrap"><button type="button" class="btn bmore" hidden>Show more posts</button></p>'
    else:
        filters = ""
        grid = f'<div class="notebox"><h3>The first posts are on their way</h3>New posts will appear here. In the meantime, try the <a class="link" href="{L("ai-prompts/")}">free AI prompts</a> or the <a class="link" href="{L("apps/")}">practice apps</a>.</div>'
    return f"""
<header class="page-hero"><div class="wrap">
  {crumb(L, "Blog")}
  <span class="eyebrow fade-up" style="--d:.05s">IELTS · English · AI in education</span>
  <h1 class="rise" style="margin-top:20px">{words("Practical English teaching and learning, |one post at a time.|")}</h1>
  <p class="lead fade-up" style="--d:.6s">New posts on IELTS, General English, Academic English and academic literacy, including ways to use AI that keep the thinking with the learner. Each post is written for teachers or for students.</p>
  <div class="cta fade-up" style="--d:.75s"><a class="btn" href="{L('blog/feed.xml')}">RSS feed</a></div>
</div></header>
<section style="padding-top:clamp(16px,3vw,32px)"><div class="wrap">
  {filters}
  <div style="margin-top:24px">{grid}</div>
</div></section>
"""
page("blog/index.html", "Blog: IELTS, English and AI in Education · Dave Nab",
     "Practical posts on IELTS, General English, Academic English and academic literacy, with ethical ways to use AI. Written for teachers and for students.",
     blog_index, cur="blog/", extra_head=BLOG_FEED, extra_foot=BLOG_JS)

def blog_cta(L, p):
    if p["cslug"] == "teachers":
        t, d = "Use this in your classroom", "Find ready-made lesson kits, free slides and worksheets, and AI-supported practice apps your students can use without signing in."
        a = f'<a class="btn primary" href="{L("resources/teachers/")}">Resources for teachers {ARR}</a><a class="btn" href="{L("apps/")}">Free AI apps</a>'
    else:
        t, d = "Practise this skill", "Use the free apps and copy-and-paste AI prompts to practise, or book a class if you want live feedback from Dave."
        a = f'<a class="btn primary" href="{L("apps/")}">Free practice apps {ARR}</a><a class="btn" href="{L("ai-prompts/")}">AI prompts</a><a class="btn" href="{L("book/")}">Book a class</a>'
    return f'<aside class="notebox post-cta"><h3>{t}</h3><p>{d}</p><div class="cta" style="margin-top:16px">{a}</div></aside>'

def blog_note(p):
    who = "By Dave Nab. This post was researched and drafted with AI help." if not p["own"] else "By Dave Nab, written with AI help." if p["aihelp"] else "Written by Dave Nab."
    exam = " Exam rules change, so check the official IELTS website before you rely on a detail." if not p["own"] or p["pillar"] == "ielts" else ""
    return who + exam

def writing_line(L, p):
    """Student posts about IELTS Writing end with a link to Dave's marking."""
    if p["category"] != "For Students" or "ielts" not in p["slug"] or "writing" not in p["slug"]: return ""
    return f'<p>Want a person to read your essay? <a class="link" href="{L("ielts-mock-test/")}">See IELTS Writing Correction</a></p>'

def blog_post(p):
    def body(L):
        content = BL.render(p["body"], lambda u: L(u.lstrip("/")))
        return f"""
<header class="page-hero post-head"><div class="wrap">
  {crumb(L, ("blog/","Blog"), html.escape(p["plabel"]))}
  <div class="post-meta fade-up" style="--d:.05s"><span class="tag" style="{CAT_STYLE[p["cslug"]]}">{p["category"]}</span><span>{html.escape(p["plabel"])}</span><time datetime="{p["date"].isoformat()}">{BL.fmt_date(p["date"])}</time><span>{p["minutes"]} min read</span></div>
  <h1 class="fade-up" style="--d:.1s">{html.escape(p["title"])}</h1>
  <p class="lead fade-up" style="--d:.2s">{html.escape(p["desc"])}</p>
</div></header>
<section style="padding-top:clamp(8px,2vw,24px)"><div class="wrap">
  <article class="post-body">
{content}
  </article>
  <div class="post-end">
    {blog_cta(L, p)}
    {writing_line(L, p)}<p class="note post-note">{blog_note(p)} <a class="link" href="{L("blog/")}">More posts</a></p>
  </div>
</div></section>
"""
    return body

for p in BLOG_POSTS:
    url = f'https://davenab.com/blog/{p["slug"]}/'
    pics = BL.images(p["body"])  # the first picture is also the share image
    og = ""
    if pics:
        size = BL.image_size(pics[0][1])
        og = (f'<meta property="og:image" content="{SITE}{pics[0][1].lstrip("/")}">\n' + (f'<meta property="og:image:width" content="{size[0]}">\n<meta property="og:image:height" content="{size[1]}">\n' if size else "")
              + f'<meta property="og:image:alt" content="{html.escape(pics[0][0], quote=True)}">\n<meta property="og:site_name" content="Dave Nab">\n<meta name="twitter:card" content="summary_large_image">\n')
    ld = json.dumps({"@context": "https://schema.org", "@type": "BlogPosting", "headline": p["title"], "description": p["desc"],
                     "datePublished": p["date"].isoformat(), "dateModified": p["date"].isoformat(), "mainEntityOfPage": url, "url": url,
                     "image": SITE + pics[0][1].lstrip("/") if pics else OG_IMG, "articleSection": p["category"], "keywords": ", ".join(p["tags"]) or p["plabel"],
                     "author": {"@type": "Person", "name": "Dave Nab", "url": "https://davenab.com/about/"},
                     "publisher": {"@type": "Person", "name": "Dave Nab"}}, ensure_ascii=False).replace("</", "<\\/")
    if p["cslug"] == "teachers":
        RELATED[f'blog/{p["slug"]}/index.html'] = ([("resources/teachers/", "Resources for teachers"), ("apps/", "AI apps for your class"), ("blog/", "More posts")], ["cefr", "phrase"])
    else:
        RELATED[f'blog/{p["slug"]}/index.html'] = ([("ai-prompts/", "AI prompts for students"), ("apps/", "Free practice apps"), ("blog/", "More posts")], ["ielts", "phrase"])
    page(f'blog/{p["slug"]}/index.html', f'{html.escape(p["title"])} · Dave Nab', p["desc"], blog_post(p), cur="blog/",
         extra_head=BLOG_FEED + og + f'<meta name="post-version" content="{p["version"]}">\n<meta property="article:published_time" content="{p["date"].isoformat()}">\n<script type="application/ld+json">{ld}</script>\n', extra_foot=BLOG_JS, og_type="article")

# remove pages of posts that no longer exist, then write the feed and the blog lines of the sitemap
_slugs = {p["slug"] for p in BLOG_POSTS}
if os.path.isdir(os.path.join(OUT, "blog")):
    for d in os.listdir(os.path.join(OUT, "blog")):
        if os.path.isdir(os.path.join(OUT, "blog", d)) and d not in _slugs:
            shutil.rmtree(os.path.join(OUT, "blog", d))
BL.write_feed(OUT, BLOG_POSTS)
BL.write_index(OUT, BLOG_POSTS)
BL.update_sitemap(OUT, BLOG_POSTS)
BL.write_pages(OUT)

# ------------------------------------------------------------------ 404 (GitHub Pages serves /404.html for any missing address)
def notfound(L):
    picks = [("apps/", "AI apps", "Free practice apps for academic English"), ("resources/students/", "Resources for students", "Self-study packs and Quizlet sets"),
             ("resources/teachers/", "Resources for teachers", "Lesson kits, courses and slides"), ("ielts-courses/", "IELTS Courses", "Live coaching and a self-paced Writing course"),
             ("ielts-mock-test/", "IELTS Writing Correction", "Marked by Dave, from A$25"), ("book/", "Book a class", "Takes about two minutes")]
    cards = "".join(f'<a class="who-opt" href="{L(h)}"><b>{t}</b><span>{d}</span><i aria-hidden="true">→</i></a>' for h, t, d in picks)
    return f"""
<header class="page-hero"><div class="wrap">
  <span class="eyebrow fade-up" style="--d:.05s">Error 404</span>
  <h1 class="rise" style="margin-top:20px">{words("This page |isn’t here.|")}</h1>
  <p class="lead fade-up" style="--d:.6s">The address may have a typo, or the page has moved. <span id="nf-guess"></span></p>
  <div class="cta fade-up" style="--d:.75s"><a class="btn primary" href="{L('')}">Go to the home page {ARR}</a></div>
</div></header>
<section style="padding-top:clamp(16px,3vw,32px)"><div class="wrap">
  <h2 class="subhead">Popular pages</h2>
  <nav class="who nf-grid" aria-label="Popular pages">{cards}</nav>
</div></section>
<script>(function(){{var p=location.pathname.toLowerCase(),m=[["note","/note-taking-trainer-ted/","the Notetaking Trainer"],["referenc","/apa-reference-guide/","the APA Reference Guide"],["apa","/apa-citation-trainer/","APA Trainer"],["citation","/apa-citation-trainer/","APA Trainer"],["grammar","/grammar-self-correction/","the Grammar Self-Correction Trainer"],["hedg","/nominalisation-hedging-trainer/","the Nominalisation and Hedging Trainer"],["nominal","/nominalisation-hedging-trainer/","the Nominalisation and Hedging Trainer"],["mock","/ielts-mock-test/","IELTS Mock Test"],["ielts","/ielts-courses/","IELTS Courses"],["teacher","/resources/teachers/","Resources for teachers"],["student","/resources/students/","Resources for students"],["resource","/resources/","Resources"],["download","/resources/","Resources"],["app","/apps/","AI apps"],["book","/book/","Book a class"],["contact","/about/#contact","Contact"],["about","/about/","About"],["galler","/gallery/","Gallery"],["testimon","/testimonials/","Testimonials"],["general","/general-english/","General English"],["service","/ielts-courses/","Courses"]];for(var i=0;i<m.length;i++)if(p.indexOf(m[i][0])>-1){{var a=document.createElement("a");a.className="link";a.href=m[i][1];a.textContent="Were you looking for "+m[i][2]+"?";document.getElementById("nf-guess").appendChild(a);break;}}}})()</script>
"""
def privacy(L):
    return f"""
<header class="page-hero"><div class="wrap">
  <span class="eyebrow">Privacy</span>
  <h1 style="margin-top:20px">Privacy and analytics</h1>
  <p class="lead">Last updated: {AC.UPDATED}</p>
</div></header>
<style>.legal h2{{font-size:1.45rem;margin:36px 0 10px}}</style>
<section><div class="wrap prose legal" style="max-width:70ch">
  <h2>Booking requests</h2>
  <p>When you book a class, the details you enter go to a Google Form that only Dave reads. They are used to reply to you and arrange lessons, and are never sold or shared for marketing.</p>
  <h2>Apps and practice tools</h2>
  <p>The apps, hubs and trainers keep your work on your own device. Google Analytics records only that an app page was opened (one page view, the same as the main pages below). It never receives your answers, scores, results or anything you type.</p>
  <h2>Emails from Dave (English with Dave)</h2>
  <p><strong>Who we email.</strong> Two groups: people who agreed earlier to receive emails about Dave's teaching, who get one introduction email; and people who subscribe to English with Dave, a weekly email. Being on the earlier list, or buying a course, does not subscribe you to the weekly email.</p>
  <p><strong>Subscribing.</strong> We first send one confirmation email. The weekly email and the welcome email start only after you press the button on the page it links to. If you never confirm, the sign-up is removed after 30 days (if you were on the earlier list, your address stays on that list).</p>
  <p><strong>What we keep.</strong> Your email address; whether you were on the earlier list; the interests you tick and your course announcement choice (both optional); the form you used; when we sent the confirmation and when you confirmed; and which emails we have sent you. A spam check by Cloudflare Turnstile runs on the sign-up form and sees your IP address and browser details.</p>
  <p><strong>Who processes it.</strong> Our database is with Cloudflare. Emails are sent by Brevo, which holds your address and records delivery, bounces, opens, clicks, unsubscribes and spam complaints. These providers may process data outside Australia.</p>
  <p><strong>Which email led to what.</strong> Links in our emails carry a label naming the email. If you then create a Dave Academy account or buy a course, the label can be saved with that account or payment, and we look at totals for each email.</p>
  <p><strong>Unsubscribing.</strong> Every email has an unsubscribe link. Unsubscribing stops the emails but does not delete your record: we keep it, marked as unsubscribed, so that we do not email you again. Our emails share a Brevo account with ByDave, another business of ours, so using the unsubscribe link or your email app's unsubscribe button in some of our emails may also stop ByDave marketing emails. Subscribing again does not undo a block in that shared account.</p>
  <p><strong>Deleting your data.</strong> Email <a href="mailto:{EMAIL}">{EMAIL}</a>. We delete your record from our email database and from Brevo where we can. We keep a scrambled (hashed) copy of your address so that it is not emailed again, and Brevo may keep a block or sending record, including where the address is also used by ByDave or has unsubscribed. Until you ask, records are kept while we run these emails.</p>
  <h2>Analytics</h2>
  <p>davenab.com uses Google Analytics 4 to see which pages help learners and which lead to booking requests. It sets first-party cookies (_ga and _ga_0YGGXE9JBB) and records the pages you view, the site that sent you, your device and browser, your approximate location (worked out by Google from your IP address, which Google does not store) and when a booking request is sent (only the course you picked, never what you typed). Google signals and advertising features are switched off, and this data is not used for advertising. Google processes it for us, mostly outside Australia. It is kept for 14 months.</p>
  <p>The site also uses Cloudflare Web Analytics, which counts page views without cookies.</p>
{AC.PRIVACY.format(EMAIL=EMAIL)}  <h2>Your choices</h2>
  <p>To switch Google Analytics off, choose <a href="#" id="dn-choices-2" onclick="document.getElementById('dn-choices').click();return false">Analytics choices</a> at the bottom of any page and select <strong>No thanks</strong>. The choice is remembered for 180 days in a cookie called dn_analytics. You can also use Google's opt-out browser add-on. If you are in the European Economic Area, the United Kingdom or Switzerland, analytics stays off unless you allow it.</p>
  <p>To see, correct or delete your booking details, email <a href="mailto:{EMAIL}">{EMAIL}</a>.</p>
</div></section>
"""
if GA4_ON:
    page("privacy/index.html", "Privacy and analytics · Dave Nab", "How davenab.com and Dave Academy handle booking requests, accounts, payments and analytics.", privacy, cur="privacy/")
elif os.path.exists(os.path.join(OUT, "privacy", "index.html")):  # a build with GA4 off never leaves the page behind
    os.remove(os.path.join(OUT, "privacy", "index.html"))

def newsletter(L):
    return f'''
<header class="page-hero"><div class="wrap">
  <span class="eyebrow">Free weekly newsletter</span>
  <h1 style="margin-top:20px">A little English. Every week.</h1>
  <p class="lead">Join English with Dave and receive free English tips, useful vocabulary and quick practice activities. One short email a week, about 3–5 minutes to read.</p>
</div></header>
<section><div class="wrap"><div class="nl-card">
  <ul><li>An English tip and a common mistake to avoid</li><li>A vocabulary boost with natural examples</li><li>A quick challenge, with the answer explained</li></ul>
  {nl_form(L, "newsletter", "Subscribe for free", True)}
  <p class="nl-note">From Dave Nab, English teacher. No spam.</p>
</div></div></section>
'''
page("newsletter/index.html", "English with Dave: free weekly English email · Dave Nab", "A free weekly email from Dave Nab for General English, IELTS and Academic English learners: a tip, a common mistake, vocabulary and a quick challenge.", newsletter, cur="newsletter/")

AC.build(globals())
PF.build(globals())
page("404.html", "Page not found · Dave Nab", "This page could not be found on davenab.com.", notfound, canonical="https://davenab.com/", extra_head='<meta name="robots" content="noindex">\n')

print("built")

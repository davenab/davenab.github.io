"""Portfolio pages of davenab.com (Dec 2026 redesign): home, AI & Education, AI Learning Lab, About, coaching, private lessons.
Called from build.py, which owns the shared nav, footer and page(). Facts about the apps come from each app's README and
the Worker's limits: change them there first. Never list an app here that isn't live."""
import glob, html, json, os

QUAL = "CELTA and DELTA qualified"   # Dave's wording, settled 26 Dec 2026
FEED = "https://learn.davenab.com/api/public/courses"
PASS = [json.load(open(f, encoding="utf-8")).get("verified") is True for f in glob.glob("dictogloss/data/passages/*.json")]   # Dave marks a passage verified when he has checked it
DATA = json.load(open("assets/academy-courses.json", encoding="utf-8"))
COURSE_TEXT = {"vocabulary": "40 units, 936 words and phrases. B1 to C1", "grammar": "64 lessons in two levels. A2 to C1", "listening": "For the IELTS Listening test",
               "reading": "Academic and General Training", "speaking": "For the IELTS Speaking test", "writing": "Academic Task 1, General Training Task 1 and Task 2"}
COURSE_LINK = {"vocabulary": "academy/vocabulary-for-ielts/", "grammar": "academy/grammar-for-ielts/", "reading": "academy/reading-for-ielts/"}

# key, folder, name, what it does, purpose, who for, time, uses AI, case study id
LAB = [
 ("Find your level", [
  ("level-check", "level-check/", "Level Check", "Complete three short academic texts and 12 quick questions. You get an estimated level and the units to study next.", "Choose the right starting point", "Students and class teachers, B1 to C1", "18 min", False, "level-check"),
  ("vocab-check", "level-check/vocabulary/", "Vocabulary Level Check", "Say which words you know, then answer a few meaning questions. You get an estimate and a list of words to study.", "See how much vocabulary you have", "Students and class teachers, B1 to C1", "5 min", False, ""),
 ]),
 ("Turn feedback into skills", [
  ("feedback-coach", "feedback-coach/", "Feedback-to-Mastery Coach", "Paste a comment from your teacher. The coach explains it, teaches the skill in small steps, then gives you a new task to try alone.", "Understand and use teacher feedback", "University and EAP students, B1 to C1", "15 to 20 min", True, "feedback-coach"),
  ("grammar-self-correction", "grammar-self-correction/", "Grammar Self-Correction Trainer", "The app shows where an error is and what type it is. You do the fixing, with hints only when you ask.", "Learn to edit your own writing", "EAP students, B2 to C1", "10 to 15 min", True, "self-correction"),
 ]),
 ("Build grammar and vocabulary", [
  ("grammar-hub", "grammar-hub/", "Grammar Hub", "Short lessons on the grammar that matters in essays: the rule, clear examples, then optional exercises and a writing task.", "Use grammar well in essays", "IELTS and university writers, B1 to C1", "10 to 20 min", True, ""),
  ("vocabulary-hub", "vocabulary-hub/", "Vocabulary Hub", "Word partners for 20 IELTS Writing Task 2 topics, with model paragraphs, exercises and review.", "Write about common topics precisely", "IELTS and university writers, B1 to C1", "10 to 15 min", True, ""),
 ]),
 ("Listen and take notes", [
  ("dictogloss", "dictogloss/", "Dictogloss Trainer", "Listen to a short talk twice and note key words. Then write it again in your own sentences and compare.", "Listen for meaning, then rebuild it", "EAP students, B1 to C1", "15 min", True, "dictogloss"),
  ("notetaking", "note-taking-trainer-ted/", "Notetaking Trainer", "Watch a short TED talk or listen to a news story, take notes your way, then check them against the key ideas.", "Prepare for lectures", "University students, B1 to C1", "10 to 15 min", True, ""),
 ]),
 ("Write and reference", [
  ("nominalisation-hedging", "nominalisation-hedging-trainer/", "Nominalisation and Hedging Trainer", "Turn verbs into nouns, and match the strength of a claim to its evidence. One short lesson and five steps for each skill.", "Sound academic without overclaiming", "University and EAP students, B1 to C1", "10 to 15 min", True, ""),
  ("apa-trainer", "apa-citation-trainer/", "APA Trainer", "Build and fix in-text citations, use “as cited in” correctly and choose good reporting verbs.", "Cite sources correctly", "University students", "10 to 15 min", True, ""),
  ("apa-guide", "apa-reference-guide/", "APA Reference Guide", "Find your source type and see the APA 7th pattern, an example and the in-text citation.", "Check a reference quickly", "University students and teachers", "2 min", False, ""),
 ]),
]
N_APPS = sum(len(a) for _, a in LAB)

CASES = [
 ("feedback-coach", "feedback-coach", "Feedback-to-Mastery Coach", "feedback-coach/", "An AI coach that teaches the skill behind a teacher’s comment.", [
  ("The problem", "Comments such as “improve cohesion” name a weakness but don’t teach the skill. Students often fix the sentence and make the same mistake in the next essay."),
  ("Why it is taught this way", "The coach moves from explanation to a worked example, then practice with hints, then a new task with no hints. Support is taken away as the student improves, so the last step shows what they can do alone."),
  ("How AI is used", "I wrote and checked the core lessons on cohesion, paraphrasing and paragraph development. An open model running on Cloudflare reads the comment, finds the matching skill and checks answers. It is told to be strict and never to write the assignment."),
  ("Limits", "Lessons for other skills are built by the AI and labelled that way. AI can misjudge an answer, so students are told to check with their teacher."),
  ("What students should be able to do", "Explain a comment in their own words, and use the skill in a new paragraph without help.")]),
 ("self-correction", "grammar-self-correction", "Grammar Self-Correction Trainer", "grammar-self-correction/", "Practice in finding and fixing errors, using the codes teachers write on essays.", [
  ("The problem", "When a teacher or an AI tool fixes every error, students copy the correction and learn little from it."),
  ("Why it is taught this way", "Each error has a correction code, as it would on a marked essay. The student does the fixing. Hints go from the rule, to an example, to the answer, and only when the student asks."),
  ("How AI is used", "Students can practise without AI. The 22 practice texts were drafted with AI, then I checked them. AI is offered only in “My own writing”, where it marks possible errors with the same codes and leaves the fixing to the student."),
  ("Limits", "It covers the error types in the code key, at B2 and C1. AI marking of a student’s own text can miss errors or mark something that is correct."),
  ("What students should be able to do", "Recognise their most frequent errors and correct them before they submit.")]),
 ("dictogloss", "dictogloss", "Dictogloss Trainer", "dictogloss/", "A classroom listening activity, rebuilt so students can do it alone.", [
  ("The problem", "Dictogloss works well in class, but it needs a teacher to read the text and respond to every version."),
  ("Why it is taught this way", "Students listen twice, note key words only, and rebuild the talk in full sentences. Comparing their version with the original makes them notice the grammar they avoided."),
  ("How AI is used", "The student can ask for AI hints twice in a session, once before revising and once after. The hints point to meaning and grammar and don’t give the answer."),
  ("Limits", f"There are {len(PASS)} passages from B1 to C1. I have checked {sum(PASS)} of them so far and am still reviewing the rest."),
  ("What students should be able to do", "Follow the main ideas of a short talk and report them accurately in their own sentences.")]),
 ("level-check", "level-check", "Level Check", "level-check/", "A short placement check, designed as an assessment project. It uses no AI.", [
  ("The problem", "Students often start with material that is too easy or too hard, and long placement tests are hard to fit into a class."),
  ("Why it is designed this way", "The level comes from three academic texts with missing word endings, a format known as a C-test. It samples vocabulary, grammar and reading together in about 12 minutes."),
  ("Technical approach", "The test runs entirely in the browser, scores itself and gives teachers a class summary from result codes. Nothing is sent to a server."),
  ("Limits", "The cut-off scores are provisional until enough students with known levels have tried it. The result is an estimate, not a certificate or an IELTS score."),
  ("What it should help with", "A sensible first choice of units, and a quick picture of a class at the start of a course.")]),
]

def shot(L, k, alt="", lazy=True, sizes="(max-width:760px) 92vw, 520px"):
    return (f'<img src="{L(f"assets/img/apps/{k}-960.webp")}" srcset="{L(f"assets/img/apps/{k}-480.webp")} 480w, {L(f"assets/img/apps/{k}-960.webp")} 960w" sizes="{sizes}" '
            f'width="960" height="640" alt="{html.escape(alt)}" decoding="async"{" loading=\"lazy\"" if lazy else ""}>')

def portrait(L, tall=False, cls="", lazy=True, sizes="(max-width:860px) 92vw, 440px"):
    """Dave’s 2026 portrait. Cropped and resized only: never regenerate or retouch it."""
    k, ws, h = ("dave-nab-tall", (480, 960), 1200) if tall else ("dave-nab", (240, 480, 900), 900)
    ss = ", ".join(f'{L(f"assets/img/{k}-{w}.webp")} {w}w' for w in ws)
    return (f'<img src="{L(f"assets/img/{k}-{ws[-1]}.webp")}" srcset="{ss}" sizes="{sizes}" alt="Portrait of Dave Nab" width="{ws[-1]}" height="{h}" decoding="async"'
            + (' loading="lazy"' if lazy else ' fetchpriority="high"') + (f' class="{cls}"' if cls else "") + ">")

APP_LIST = json.load(open("_tools/app_inventory.json", encoding="utf-8"))   # every app and prompt that must stay on the site

def check_inventory(g):
    """Stops the build if an app, its address or a prompt has gone. Only Dave decides to remove one (26 Dec 2026)."""
    have = {(a[2], a[0], g["LIVE"].get(a[2], "")) for a in g["APPS"]}
    lost = [a["name"] for a in APP_LIST["apps"] if (a["name"], a["category"], a["url"]) not in have or (a["url"] and not os.path.exists(a["url"] + "index.html"))]
    ids = {p["id"] for p in g["AP"].PROMPTS}
    lost += [f"prompt {i}" for i in APP_LIST["prompts"] if i not in ids]
    if lost: raise SystemExit("Missing from the site: " + ", ".join(lost) + ". See _tools/app_inventory.json.")

DEV_ICON = {"Skim &amp; Scan Timer": "Sk", "Paragraph X-Ray": "¶", "Synthesis Builder": "Sy", "Register Swapper": "Rs"}
USES_AI = {a[1]: a[7] for _, xs in LAB for a in xs}   # by folder

def app_cards(L, g, only=None, full=False):
    """The compact app card Dave wants kept (26 Dec 2026): icon, category colour, status, name, description and its own button.
    Everything comes from APPS, FEATURE, META and LIVE in build.py. Don't replace it with large picture cards. full=True is the directory."""
    F, META, LIVE, NAME, ARR = g["FEATURE"], g["META"], g["LIVE"], g["CARD_NAME"], g["ARR"]
    out = ""
    for i, (c, s, t, d, fo) in enumerate(x for x in g["ordered_apps"]() if (only is None or x[2] in only) and (full or x[2] in LIVE)):
        live = t in LIVE
        icon, short, act = F[t] if live else (DEV_ICON.get(t, t[0]), d, "")
        extra = ""
        if full and live:
            lv, tm = META[t]; h = LIVE[t]
            ai = "AI coach" if t.startswith("Feedback") else "optional AI feedback" if USES_AI[h] else "no AI"
            extra = f'<p class="a-meta">{lv} · {tm} · {ai}</p>'
        go = f'<a class="btn-card stretch" href="{L(LIVE[t])}">{act} {ARR}</a>' if live else '<span class="soon">Coming soon</span>'
        st = '<span class="status live">Live</span>' if live else '<span class="status">In development</span>'
        out += (f'<article class="card feature {c} reveal" style="--d:{(i % 2) * .06:.2f}s" data-cat="{c}"><span class="f-icon" aria-hidden="true">{icon}</span><div class="f-main"><div class="top"><span class="tag">{s}</span>{st}</div>'
                f'<h3>{NAME.get(t, t)}</h3>{extra}<p>{short}</p></div><div class="go">{go}</div></article>')
    return f'<div class="grid ai-feature">{out}</div>'

FILTERS = ('<div class="filters" role="group" aria-label="Filter apps by skill"><button aria-pressed="true" data-f="all">All</button>'
           + "".join(f'<button aria-pressed="false" data-f="{k}">{n}</button>' for k, n in (("listen", "Listening"), ("read", "Reading"), ("write", "Writing"), ("gram", "Grammar"), ("vocab", "Vocabulary"))) + "</div>")
HOME_APPS = ["APA Trainer", "Grammar Hub", "Vocabulary Hub", "Level Check", "Dictogloss", "Feedback-to-Mastery Coach"]

def courses(L, cover):
    out = ""
    for c in DATA["categories"]:
        k = c["key"]; op = [x for x in c["courses"] if x["open"] and x["price"] > 0]
        st = ("From " if len(op) > 1 else "") + f"A${min(x['price'] for x in op)}" if op else "Coming soon"
        nm = f'<a href="{L(COURSE_LINK[k])}">{c["name"]}</a>' if k in COURSE_LINK else c["name"]
        out += (f'<article class="pc" data-key="{k}">{cover(L, k, "(max-width:760px) 46vw, 360px")}<div class="pc-h"><h3>{nm}</h3><span class="pc-st{"" if op else " soon"}">{st}</span></div><p>{COURSE_TEXT[k]}</p></article>')
    b = DATA["bundles"][0]
    return (f'<div class="pc-grid" data-courses="{FEED}">{out}</div><p class="pc-bundle" data-bundle><span>Grammar and Vocabulary together are <b>A${b["price"]}</b>. One payment, no subscription.</span>'
            f'<a class="link" href="{L("academy/bundle/")}">See the bundle</a></p>')

def rows(L, items):
    return '<ul class="p-rows">' + "".join(f'<li><a href="{L(h)}"><span class="p-k">{k}</span><span class="p-t">{t}</span></a></li>' for k, t, h in items) + "</ul>"

def writing_compare(L):
    """Keeps three different things apart: Dave’s marking, free AI hints and the self-paced courses."""
    return f'''<section class="p-sec p-warm" id="writing-help"><div class="wrap p-two"><div class="p-head"><h2>Three kinds of help with IELTS Writing</h2><p>They do different jobs, and you can use one without the others.</p></div>
  <dl class="p-dl"><div><dt>Marked by Dave</dt><dd>You write both tasks. Dave reads them, estimates your band scores and, if you choose, adds detailed comments and an audio file. $25 or $35. <a class="link" href="{L("ielts-mock-test/")}">IELTS Writing Correction</a></dd></div>
  <div><dt>Free AI practice</dt><dd>Automatic hints on grammar, vocabulary and teacher comments. Quick and free, but it can be wrong and gives no score. <a class="link" href="{L("apps/")}">AI Learning Lab</a></dd></div>
  <div><dt>A self-paced course</dt><dd>Lessons and practice in order, with no personal marking. The Academy’s Writing courses are not open yet. <a class="link" href="{L("academy/")}">Dave Academy</a></dd></div></dl></div></section>'''

def build(g):
    check_inventory(g)
    page, crumb, ARR, SITE, EMAIL, LINKEDIN, img, I = (g[k] for k in ("page", "crumb", "ARR", "SITE", "EMAIL", "LINKEDIN", "img", "I"))
    cover = g["AC"].cover
    ld = lambda *d: "".join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False).replace("</", "<\\/") + "</script>\n" for x in d)
    person = {"@context": "https://schema.org", "@type": "Person", "@id": SITE + "#dave", "name": "Dave Nab", "url": SITE + "about/", "image": SITE + "assets/img/dave-nab-900.webp",
              "jobTitle": "English language educator and educational technology developer", "sameAs": [LINKEDIN], "knowsAbout": ["English for academic purposes", "IELTS preparation", "Language assessment", "AI in education", "Educational technology"]}
    posts = json.load(open("blog/posts.json", encoding="utf-8"))
    pick = lambda cat, n: [p for p in posts if p["category"] == cat][:n]

    # ---------------------------------------------------------------- home
    def home(L):
        art = rows(L, [("Students", html.escape(p["title"]), f'blog/{p["slug"]}/') for p in pick("For Students", 3)] + [("Teachers", html.escape(p["title"]), f'blog/{p["slug"]}/') for p in pick("For Teachers", 2)]
                   + [("Teachers", "Lesson kits, worksheets and free slides", "resources/teachers/")])
        return f'''
<section class="hero"><div class="wrap hero-grid">
  <div>
    <span class="eyebrow fade-up" style="--d:.05s">Education, leadership and AI</span>
    <h1 class="rise" style="margin-top:22px">{g["words"]("English language education. |Enhanced by technology.|")}</h1>
    <p class="motto fade-up" style="--d:.6s">Don’t train AI. <em>Use AI to train you.</em></p>
    <p class="lead fade-up" style="--d:.7s">I’m Dave Nab, an English language educator and former Head Teacher in Sydney. I teach academic English and IELTS, and build online courses and AI learning tools that keep the thinking with the student.</p>
    <div class="cta fade-up" style="--d:.85s"><a class="btn primary" href="{L("academy/")}">Explore Dave Academy {ARR}</a><a class="btn" href="#free">Free tools and resources</a></div>
    <p class="hero-alt fade-up" style="--d:.9s">Or see my <a href="{L("ai-education/")}">AI and education work</a> or <a href="{L("about/")}">professional experience</a>.</p>
    <dl class="hero-stats fade-up" style="--d:.95s"><div><dt>Years of teaching</dt><dd>15+</dd></div><div><dt>Free learning apps</dt><dd>{N_APPS}</dd></div><div><dt>Academy lessons and units</dt><dd>{sum(x["lessons"] for c in DATA["categories"] for x in c["courses"] if x["open"])}</dd></div></dl>
  </div>
  <div class="portrait fade-up" style="--d:.3s">
    <div class="ring" aria-hidden="true"></div>
    {portrait(L, lazy=False)}
    <div class="float f1"><b>CELTA</b>&nbsp;&amp;&nbsp;<b>DELTA</b></div>
    <div class="float f2"><b>15+</b>&nbsp;years teaching</div>
    <div class="float f3">Speaking examiner</div>
    <div class="float f4"><b>FHEA</b>&nbsp;Fellow</div>
  </div>
</div>
<div class="wrap"><nav class="who fade-up" style="--d:1s" aria-label="Who are you?"><span class="who-q">Who are you?</span>
  <a class="who-opt" href="{L("resources/students/")}"><b>I’m a student</b><span>Self-study packs, free practice and apps</span><i aria-hidden="true">→</i></a>
  <a class="who-opt" href="{L("resources/teachers/")}"><b>I’m a teacher</b><span>Zero-prep lesson kits, courses and free slides</span><i aria-hidden="true">→</i></a>
  <a class="who-opt" href="{L("book/")}"><b>Book a class</b><span>IELTS, General English or a mock test</span><i aria-hidden="true">→</i></a>
</nav></div></section>

<section class="p-sec p-first" id="ai"><div class="wrap p-two">
  <div class="p-head"><h2>AI and education projects</h2><p>I design and build learning tools and online courses. Each one starts with a teaching problem, and AI is used only where it helps a student practise, notice or revise.</p><a class="link" href="{L("ai-education/")}">See how they were designed</a></div>
  {rows(L, [("Platform", "Dave Academy: an online learning platform with self-paced IELTS courses", "ai-education/#dave-academy")] + [("Case study", f"{c[2]}: {c[4][0].lower() + c[4][1:].rstrip('.')}", f"ai-education/#{c[0]}") for c in CASES])}
</div></section>

<section class="p-sec p-warm" id="free"><div class="wrap">
  <div class="sec-head"><div class="p-head"><h2>Free apps for academic English and IELTS</h2><p>Small tools that help students think, not just get answers. {N_APPS} apps, free, with no account.</p></div><a class="btn primary" href="{L("apps/")}">See all {N_APPS} apps</a></div>
  {app_cards(L, g, HOME_APPS)}
</div></section>

{g["prompt_strip"](L)}

<section class="p-sec" id="courses"><div class="wrap">
  <div class="p-head"><h2>Courses at Dave Academy</h2><p>Self-paced IELTS courses, with exercises marked and explained straight away. The others open as they are finished.</p></div>
  {courses(L, cover)}
</div></section>

<section class="p-sec p-rule"><div class="wrap p-two">
  <div class="p-head"><h2>Articles and teaching resources</h2><p>Practical ideas for students and teachers, many with a safe way to use AI.</p><a class="link" href="{L("blog/")}">Read all articles</a></div>
  {art}
</div></section>

<section class="p-sec p-warm" id="about"><div class="wrap p-exp">
  {img(L, "dave-ih-sydney.webp", "Dave Nab beside the International House Sydney City sign, holding a notebook", 734, 1070, cls="p-tall")}
  <div class="p-head"><h2>Teaching, assessment and academic leadership</h2>
    <p>I have taught English for more than 15 years. I currently teach at Macquarie University College and UTS College, and I’m a former Head Teacher and a CEFR-aligned speaking examiner.</p>
    <ul class="p-list"><li>{QUAL}</li><li>Fellow of the Higher Education Academy (FHEA)</li><li>International House Director of Studies Certificate</li></ul>
    <p><a class="link" href="{L("about/")}">My experience and qualifications</a></p>
    <h3 class="p-svc-h">Work with me</h3>
    {rows(L, [("Coaching", "One-to-one IELTS coaching, online", "ielts-courses/"), ("Writing", "IELTS Writing Correction, marked by Dave", "ielts-mock-test/"), ("Lessons", "Private English lessons", "general-english/")])}
  </div>
</div></section>
'''
    page("index.html", "Dave Nab · English Language Education, AI in Education and IELTS", "English language educator in Sydney. Free AI learning apps, case studies in educational technology, IELTS courses at Dave Academy and resources for teachers.",
         home, cur="", extra_head=ld(person, {"@context": "https://schema.org", "@type": "WebSite", "name": "Dave Nab", "url": SITE}), extra_foot='\n<script src="{P}assets/courses.js" defer></script>' + g["PROMPTS_JS"])

    # ---------------------------------------------------------------- AI & Education
    def aied(L):
        cs = "".join(f'''<article class="p-case" id="{i}"><div class="p-case-top"><div><h2>{t}</h2><p class="p-lead">{d}</p><div class="cta"><a class="btn primary" href="{L(h)}">Launch app</a></div></div>
  <div class="p-shot">{shot(L, k, f"{t}, start page")}</div></div><dl>{"".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a, b in pts)}</dl></article>''' for i, k, t, h, d, pts in CASES)
        return f'''
<header class="p-page"><div class="wrap">{crumb(L, "AI and Education")}
  <h1>AI in education, <span class="p-hl">led by teaching.</span></h1>
  <p class="p-lead">I design learning tools from the classroom problem outwards. These case studies explain the teaching reason for each tool, what the technology does, and where its limits are.</p>
  <nav class="p-jump" aria-label="Case studies"><a href="#dave-academy">Dave Academy</a>{"".join(f'<a href="#{c[0]}">{c[2]}</a>' for c in CASES)}</nav></div></header>
<div class="wrap p-cases"><article class="p-case" id="dave-academy"><div class="p-case-top"><div><h2>Dave Academy</h2><p class="p-lead">My online learning platform for IELTS: self-paced courses in one place, with a study plan and practice that explains itself.</p><div class="cta"><a class="btn primary" href="{L("academy/")}">See Dave Academy</a></div></div>
  <div class="p-shot"><img src="{L("assets/img/academy/dashboard.webp")}" alt="Dave Academy, the student overview page" width="1200" height="800" decoding="async" loading="lazy"></div></div>
  <dl><div><dt>The problem</dt><dd>Many students do test after test without finding out why an answer is wrong or what to study next.</dd></div>
  <div><dt>Why it is designed this way</dt><dd>Each lesson moves from understanding a point to practising it, using it in an IELTS answer and reviewing it later. Mistakes come back for review.</dd></div>
  <div><dt>How technology is used</dt><dd>Exercises are marked and explained straight away, and the study plan follows the test date. Writing tasks come with a model answer and a checklist, not an automatic score.</dd></div>
  <div><dt>Limits</dt><dd>Grammar and Vocabulary come first, and the other subjects open as they are finished. A course can’t promise a band score.</dd></div></dl></article>{cs}</div>
<section class="p-sec p-warm" id="principles"><div class="wrap p-two"><div class="p-head"><h2>How I use AI with students</h2><p>These are the rules I build the apps by.</p></div>
  <dl class="p-dl"><div><dt>The student does the work</dt><dd>AI gives hints, questions and checks. It is told not to write assignments.</dd></div>
  <div><dt>AI is optional</dt><dd>It runs only when a student asks for it. Apart from the Feedback-to-Mastery Coach, which is an AI tutor, the apps work without it.</dd></div>
  <div><dt>Writing stays private</dt><dd>Text sent for AI feedback goes to an AI model on Cloudflare. I don’t store or log it. Progress is saved only in the student’s own browser.</dd></div>
  <div><dt>Use is limited</dt><dd>Each device can ask for AI feedback ten times an hour in an app, and each app has a daily limit. This keeps the apps free.</dd></div>
  <div><dt>Limits are stated</dt><dd>Each case study says what a tool can’t do and what is still being checked. An AI comment is never presented as an official grade or IELTS score.</dd></div></dl></div></section>
<section class="p-sec"><div class="wrap p-two"><div class="p-head"><h2>For teachers and institutions</h2><p>I’m happy to talk about assessment, academic English and practical uses of AI in teaching.</p><div class="cta"><a class="btn primary" href="mailto:{EMAIL}">Email Dave</a><a class="btn" href="{LINKEDIN}" target="_blank" rel="noopener">LinkedIn</a></div></div>
  {rows(L, [("Article", html.escape(p["title"]), f'blog/{p["slug"]}/') for p in posts if p["slug"] in ("lateral-reading-lesson-eap-ai-summary", "ai-fake-citations-verification-lesson", "dictogloss-ai-text-generator-teachers")] + [("Apps", "All free apps in the AI Learning Lab", "apps/"), ("About", "My teaching and leadership experience", "about/")])}</div></section>
'''
    page("ai-education/index.html", "AI in Education: Projects and Case Studies · Dave Nab", "How Dave Nab designs AI learning tools for academic English: the teaching problem, the approach, the limits and the intended learning outcomes.", aied, cur="ai-education/", extra_head=ld(person))

    # ---------------------------------------------------------------- AI Learning Lab
    def lab(L):
        return f'''
<header class="p-page"><div class="wrap">{crumb(L, "AI Learning Lab")}
  <h1>AI Learning Lab</h1>
  <p class="p-lead">{N_APPS} free apps for academic English and IELTS. Learn a skill, practise it, and get feedback that keeps you thinking. There is no account to create.</p>
  <p class="p-lead">I design each app around one skill my students find hard. Some use AI for feedback and some don’t, and each card says which.</p></div></header>
<section class="p-sec p-first" id="apps"><div class="wrap">
  <div class="sec-head" style="margin-bottom:28px"><div><h2 class="subhead" style="margin:0">The apps</h2><p class="start-here" style="margin-top:8px">Not sure where to start? <a href="{L("level-check/")}">Take Level Check</a> It takes about 18 minutes and tells you which units to study next.</p></div>{FILTERS}</div>
  {app_cards(L, g, full=True)}
  <p class="p-more"><a class="link" href="{L("ai-education/")}">Read the case studies behind four of these apps</a></p>
</div></section>
<section class="p-sec p-warm"><div class="wrap p-two"><div class="p-head"><h2>Using AI well</h2><p><a class="link" href="{L("ai-education/")}#principles">How AI is used in these apps</a></p></div>
  <ul class="p-list big"><li>Take out names, student numbers and other personal details before you paste any text.</li><li>Check AI feedback against the rule or with your teacher. It can be wrong.</li><li>Follow your college or university’s rules on AI, and make the changes yourself.</li><li>AI feedback is limited to ten requests an hour for each app on your device. The rest of the app keeps working.</li><li>Google Analytics counts that an app was opened. It never receives your answers or writing.</li></ul></div></section>
<section class="p-sec"><div class="wrap p-two"><div class="p-head"><h2>When you want a full course</h2><p>The apps practise one skill at a time. Dave Academy courses take you through a subject in order.</p></div>
  {rows(L, [("Course", "Grammar for IELTS, 64 lessons", "academy/grammar-for-ielts/"), ("Course", "Vocabulary for IELTS, 40 units", "academy/vocabulary-for-ielts/"), ("Feedback", "Have Dave mark your IELTS Writing", "ielts-mock-test/"), ("Prompts", f"{len(g['AP'].PROMPTS)} prompts to use in your own AI tool", "ai-prompts/")])}</div></section>
'''
    page("apps/index.html", "AI Learning Lab: Free Apps for Academic English and IELTS · Dave Nab", f"{N_APPS} free apps for academic English and IELTS: level checks, grammar, vocabulary, listening, note-taking, feedback and APA referencing. No sign-in.", lab, cur="apps/",
         extra_head=ld({"@context": "https://schema.org", "@type": "ItemList", "name": "AI Learning Lab", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": a[2], "url": SITE + a[1]} for i, a in enumerate(x for _, xs in LAB for x in xs)]}))

    # ---------------------------------------------------------------- About
    def about(L):
        areas = [("Teaching", "I teach academic English, English for academic purposes (EAP) and IELTS. My focus is academic writing, speaking, and helping students understand and use feedback. I currently teach at Macquarie University College and UTS College."),
                 ("Academic leadership", "As a former Head Teacher I led a teaching team, observed lessons and contributed to quality assurance and compliance. I have also supported semester preparation, staff onboarding and student progression."),
                 ("Assessment", "I have long experience in marking and moderation. I also work as a calibrated, CEFR-aligned speaking examiner for an international English test, applying set criteria and standardisation procedures. That test is not IELTS."),
                 ("Educational technology and AI", f'I develop free learning apps for academic English, and Dave Academy, an online platform for self-paced IELTS courses. <a class="link" href="{L("ai-education/")}">Read the case studies</a>'),
                 ("Professional development", "Recent work includes an Action Research Project award at Macquarie University College, a microcredential in teaching English as a medium of instruction, and training in mentoring TESOL practicum teachers.")]
        return f'''
<header class="p-page"><div class="wrap p-about">
  <div>{crumb(L, "About")}<h1>Teacher, academic leader and <span class="p-hl">learning designer.</span></h1>
  <p class="p-lead">I’m Dave Nab. For more than 15 years I have taught English in higher education and English language colleges. I now combine that work with designing courses and AI learning tools.</p>
  <div class="cta"><a class="btn primary" href="{LINKEDIN}" target="_blank" rel="noopener">LinkedIn</a><a class="btn" href="mailto:{EMAIL}">Email Dave</a></div></div>
  {portrait(L, tall=True, cls="p-tall p-new", lazy=False, sizes="(max-width:760px) 260px, 380px")}
</div></header>
<section class="p-sec p-warm"><div class="wrap p-two"><div class="p-head"><h2>What I do</h2></div><dl class="p-dl">{"".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a, b in areas)}</dl></div></section>
<section class="p-sec" id="qualifications"><div class="wrap"><div class="p-head"><h2>Qualifications</h2><p>CELTA and DELTA qualified, with recent professional development in assessment, mentoring and teaching practice.</p></div>
  <div class="quals">{g["qual_cards"](L, g["QUALS"], "Certificate")}</div>
  <h3 class="quals-sub">Professional development and awards</h3><div class="quals quals-sm">{g["qual_cards"](L, g["PD_AWARDS"], "Certificate")}</div>
  <p class="quals-note">Select a certificate to see it larger. ID numbers, signatures and other private details are hidden.</p></div></section>
<section class="p-sec p-rule"><div class="wrap p-two"><div class="p-head"><h2>See more</h2><p>This is my personal site. It isn’t endorsed by any employer or institution named here.</p></div>
  {rows(L, [("Projects", "AI and education case studies", "ai-education/"), ("Results", "IELTS results from previous students", "testimonials/"), ("Gallery", "Photos with students and colleagues", "gallery/"), ("Contact", "Book coaching or a lesson", "book/")])}</div></section>
<dialog class="lightbox" id="lightbox" aria-label="Certificate"><button class="x" aria-label="Close">×</button><img src="" alt=""><p></p></dialog>
'''
    page("about/index.html", "About Dave Nab · English Educator and Academic Leader", "Dave Nab has taught English for 15+ years. Teaching, academic leadership, assessment, educational technology and AI projects, CELTA and DELTA qualified.", about, cur="about/", extra_head=ld(person))

    # ---------------------------------------------------------------- services
    compare = writing_compare

    def coaching(L):
        return f'''
<header class="p-page"><div class="wrap">{crumb(L, "IELTS Coaching")}<h1>One-to-one <span class="p-hl">IELTS coaching</span></h1>
  <p class="p-lead">Live online lessons with Dave, planned around your level, your test date and the skill that needs most work.</p>
  <div class="cta"><a class="btn primary" href="{L("book/?service=ielts-live")}">Request a time</a><a class="btn" href="{L("testimonials/")}#results">See previous results</a></div></div></header>
<section class="p-sec p-first" id="live"><div class="wrap p-two"><div class="p-head"><h2>How it works</h2><p>Lessons are 60 minutes, usually booked in blocks of five so there is time to practise and return to the same skill.</p></div>
  <dl class="p-dl"><div><dt>Start from your work</dt><dd>We look at your level, target and deadline, then decide what to work on first.</dd></div><div><dt>Practise the test skills</dt><dd>Listening, Reading, Writing Task 1 and Task 2, and Speaking, including timing and how to read each task.</dd></div><div><dt>Get direct feedback</dt><dd>You hear what is working, which mistakes keep coming back and what to do about them before the next lesson.</dd></div></dl></div></section>
{compare(L)}
<section class="p-sec" id="independent"><div class="wrap p-two"><div class="p-head"><h2>Prefer to study alone?</h2><p>Self-paced courses are now at Dave Academy. Grammar and Vocabulary are open.</p><a class="btn primary" href="{L("academy/")}">Go to Dave Academy</a></div>
  <div><p class="p-note"><b>Already bought the Canvas Writing course?</b> Your access hasn’t changed. Keep using your Canvas link, or email <a class="link" href="mailto:{EMAIL}">{EMAIL}</a> if you need help.</p></div></div></section>
'''
    page("ielts-courses/index.html", "IELTS Coaching: One-to-One Online Lessons · Dave Nab", "One-to-one online IELTS coaching with Dave Nab: 60-minute lessons in blocks of five, covering Listening, Reading, Writing and Speaking.", coaching, cur="ielts-courses/")

    def private(L):
        return f'''
<header class="p-page"><div class="wrap">{crumb(L, "Private English Lessons")}<h1>Private <span class="p-hl">English lessons</span></h1>
  <p class="p-lead">Live lessons for general English: speak with more confidence, or build all your skills level by level.</p>
  <div class="cta"><a class="btn primary" href="{L("book/?service=speaking-fluency")}">Request a time</a></div></div></header>
<section class="p-sec p-first"><div class="wrap p-two"><div class="p-head"><h2>Choose your focus</h2></div>
  <dl class="p-dl"><div id="speaking"><dt>Speaking</dt><dd>For A2 and above. Practise conversation for everyday and work situations, with help on hesitation, vocabulary, rhythm and pronunciation. Book one 60-minute lesson or a block of five, one-to-one or in a small group. <a class="link" href="{L("book/?service=speaking-fluency")}">Ask about speaking lessons</a></dd></div>
  <div id="all-skills"><dt>All skills, A1 to C2</dt><dd>Reading, writing, listening, speaking, grammar and vocabulary, planned around your level. <a class="link" href="{L("book/?service=level-up")}">Ask about lessons</a></dd></div></dl></div>
  <div class="wrap"><p class="p-note"><b>Already bought the Level UP course?</b> It is no longer on sale, but nothing changes for you. Email <a class="link" href="mailto:{EMAIL}">{EMAIL}</a> if you need help.</p></div></section>
<section class="p-sec p-warm"><div class="wrap p-two"><div class="p-head"><h2>Practise between lessons</h2><p>Free, with no account.</p></div>{rows(L, [("Level", "Find your level first", "level-check/"), ("Vocabulary", "Test your vocabulary in five minutes", "level-check/vocabulary/"), ("Grammar", "Grammar Hub, B1 to C1", "grammar-hub/"), ("Course", "Grammar for IELTS at Dave Academy", "academy/grammar-for-ielts/")])}</div></section>
'''
    page("general-english/index.html", "Private English Lessons Online · Dave Nab", "Private online English lessons with Dave Nab: speaking lessons from A2, or all-skills lessons from A1 to C2.", private, cur="general-english/")

    # Archived pages keep their address and send visitors to the closest live page (GitHub Pages has no server redirects).
    for old, new, name, at in (("general-english/speaking-fluency/", "general-english/", "Private English lessons", "speaking"), ("general-english/level-up/", "general-english/", "Private English lessons", "all-skills")):
        os.makedirs(old, exist_ok=True)
        open(old + "index.html", "w", encoding="utf-8").write(f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{name} · Dave Nab</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="canonical" href="{SITE}{new}"><meta http-equiv="refresh" content="0; url=/{new}#{at}"></head><body><p>This page has moved to <a href="/{new}#{at}">{name}</a>.</p></body></html>\n')

"""Dave Academy pages: /academy/, /academy/courses/, Grammar, Vocabulary, Bundle, Reading (coming soon), FAQ and Terms.
Prices, inventories and links live here. build.py calls build(globals()) once its own helpers exist."""
import html, json

LEARN = "https://learn.davenab.com/"
UPDATED = "24 December 2026"
G_SLUG, V_SLUG, B_SLUG = "grammar-for-ielts-course", "vocabulary-for-ielts-course", "grammar-vocabulary-bundle"
def app(route=""): return LEARN + ("#/" + route if route else "")
def buy(slug): return app("billing?buy=" + slug)
def free(course, lesson): return app(f"learn/{course}/{lesson}")

FREE_G = [("gf-11", "Present perfect or past simple?", "Foundations", "Choose between finished past events and past events that still matter now, one of the most common tense problems in IELTS Speaking."),
          ("gm-18", "Hedging and degrees of certainty", "Mastery", "Make careful claims with modals, adverbs and reporting verbs, the way academic writers do in Task 2.")]
FREE_V = [("vt-01", "Education and learning", "Topic unit", "Words and phrases for one of the most common IELTS topics, practised in context and saved to your own review list."),
          ("vs-01", "Collocation basics: adjective + noun", "Word skills unit", "Learn which adjectives and nouns naturally go together, so your sentences sound natural.")]

G_MODULES = [("Foundations", "32 lessons", [("Sentence foundations", "Sentence parts, agreement, complete sentences, questions and negatives"), ("Nouns and noun phrases", "Countability, articles, plurals and possessives, pronouns and reference"),
  ("Present and past", "Present and past tenses, present perfect, past habits"), ("Future, modals and verb patterns", "Future forms, ability, obligation, advice, possibility, -ing or to"),
  ("Describing, comparing and linking", "Adjectives and adverbs, comparison, prepositions, basic linking"), ("Building longer sentences", "Relative clauses, conditionals, time and reason clauses"),
  ("Grammar for IELTS Speaking", "Habits and preferences, stories, opinions, plans and predictions"), ("Grammar for IELTS Writing", "The passive, numbers and changes, clear paragraphs, editing")]),
 ("Mastery", "32 lessons", [("Sentence architecture", "Combining clauses, difficult agreement, punctuation, information order"), ("Complex noun phrases", "Abstract nouns, modifiers, nominalisation, quantifiers and proportions"),
  ("Tense and aspect for meaning", "Perfect and continuous forms, narrative order, projections, tense shifts"), ("Complex clauses", "Non-defining and reduced clauses, participles, noun clauses, contrast"),
  ("Grammar for expressing meaning", "Mixed conditionals, hedging, impersonal structures, cause and effect"), ("Grammar for IELTS Writing", "Comparison, processes and maps, counter-arguments, cohesion"),
  ("Grammar for IELTS Speaking", "Speculating, emphasis, natural spoken grammar, inversion"), ("Accuracy and editing", "Error clinics, parallel structure, editing your own work")])]
V_TOPICS = ["Education and learning", "Technology", "Environment and climate", "Health and medicine", "Work and employment", "Crime, law and justice", "Family and social change", "Culture, arts and heritage", "Transport and travel", "Cities and housing",
 "Economy, business and money", "Media, news and advertising", "Science and research", "Globalisation", "Tourism", "Food, diet and agriculture", "Energy and resources", "Government and public services", "Sport and leisure", "Population and ageing",
 "Communication and language", "Shopping and consumers", "Wildlife and conservation", "Everyday life and services"]
V_SKILLS = ["Adjective + noun collocations", "Verb + noun collocations", "Adverb collocations", "Word families and suffixes", "Prefixes and opposites", "Dependent prepositions", "Phrasal verbs", "Formal and informal register", "Replacing vague words", "Paraphrasing",
 "Graphs, trends and data", "Stance and opinion", "Cautious language", "Linking words", "Natural spoken English", "Confusable words"]

FAQ = [("What do I get when I buy a course?", "Every lesson, unit, test and check in that course, with your progress, saved answers and review tools, in your own Dave Academy account. The bundle opens both courses."),
 ("Is this a subscription?", "No. You pay once. There are no renewals, enrolment fees or extra charges."),
 ("What does lifetime access mean?", 'Your access has no expiry date. It lasts for as long as Dave Academy runs the course, including updates to that course. If the academy ever had to close, you would get at least 60 days’ notice by email. The <a class="link" href="{terms}">terms</a> explain this in full.'),
 ("Can I try before I buy?", "Yes. Two full Grammar lessons and two full Vocabulary units are free. You can read them without an account. With a free account you can also do the exercises, save your progress and keep words for review, and all of it stays if you buy later."),
 ("What level do I need?", "Grammar runs from about A2 to C1. Vocabulary runs from about B1 to C1. Each course has a check that suggests where to start, and no unit in a course you own is locked, so you can begin anywhere."),
 ("I bought one course. Can I add the other?", "Yes. If you bought one course at full price, sign in and open Purchases. You can get the bundle for A$20 more, so you pay A$59 in total."),
 ("Are the courses for Academic or General Training?", "Both. The grammar and vocabulary are useful for either test. A few parts are about one of them, such as describing graphs for Academic Task 1, and they say so."),
 ("Will a course raise my band score?", "Nobody can promise that. The courses help you use grammar and vocabulary more accurately. Your result also depends on your starting level, your practice and the test itself. Results inside the academy are practice results, not IELTS band scores."),
 ("Will a teacher mark my writing?", 'No. Exercises are marked automatically, and writing and speaking tasks come with a model answer and a checklist. For personal feedback, <a class="link" href="{book}">book a class with Dave</a>. Classes are separate.'),
 ("Do I need to install anything?", "No. The academy works in an up-to-date browser on a phone, tablet or computer. You need an internet connection and an email address."),
 ("How do I pay?", "By card on a secure Stripe page. The price is in Australian dollars and is the total you pay to Dave Academy. If your card uses another currency, your bank sets the exchange rate and may add a fee."),
 ("Can I get a refund?", 'If something is wrong with a course, email us. You have rights under the Australian Consumer Law, and our <a class="link" href="{terms}#refunds">refund section</a> explains what we do.'),
 ("Is Dave Academy connected to IELTS?", "No. Dave Academy is independent. It is not affiliated with, or endorsed by, the organisations that own and run IELTS.")]

# Course Cover Collection v1.0: the approved artwork, always whole (16:9) and never redrawn. The originals and the tool that
# makes these sizes are in the private academy repository (brand/course-covers-v1.0, scripts/make-covers.py --site).
COVERS = {"writing": "Writing for IELTS", "grammar": "Grammar for IELTS", "vocabulary": "Vocabulary for IELTS", "grammar-vocabulary-bundle": "Grammar and Vocabulary Bundle",
          "reading": "Reading for IELTS", "listening": "Listening for IELTS", "writing-task-1-gt": "Writing Task 1 General Training",
          "writing-task-1-academic": "Writing Task 1 Academic", "writing-task-2": "Writing Task 2", "speaking": "Speaking for IELTS"}
UPCOMING = ["reading", "listening", "writing-task-1-gt", "writing-task-2", "speaking"]
def cover(L, key, sizes="(max-width:960px) 92vw, 600px", lazy=True):
    """Decorative (empty alt): the course name is always next to the picture as text."""
    assert key in COVERS, key
    u = lambda w: L(f"assets/img/covers/{key}-{w}.webp")
    return (f'<img src="{u(800)}" srcset="{u(480)} 480w, {u(800)} 800w, {u(1280)} 1280w" sizes="{sizes}" alt="" width="1280" height="720" decoding="async"'
            + (' loading="lazy">' if lazy else ' fetchpriority="high">'))
def course_card(L, ARR, key, d=0):
    lv, facts, href = {"grammar": ("A2 to C1", ["64 lessons", "10 tests and checks", "Approx. 72 study hours"], "academy/grammar-for-ielts/"),
                       "vocabulary": ("B1 to C1", ["40 units, 936 words and phrases", "8 tests and checks", "Approx. 54 study hours"], "academy/vocabulary-for-ielts/")}[key]
    return (f'<article class="ac-card reveal" data-course="{key}" style="--d:{d}s"><div class="ac-cov">{cover(L, key)}</div><div class="ac-in"><div class="ac-top"><h3><a href="{L(href)}">{COVERS[key]}</a></h3><span class="chip">{lv}</span></div>'
            f'<ul class="ac-facts">{"".join(f"<li>{x}</li>" for x in facts)}</ul><p class="ac-price"><b>A$39</b> <span>one payment, lifetime access</span></p><span class="btn" aria-hidden="true">See the course {ARR}</span></div></article>')
def bundle_band(L, ARR, inside=True):
    return (f'<article class="ac-band reveal"><div class="ac-cov">{cover(L, "grammar-vocabulary-bundle")}</div><div class="ac-in"><span class="ac-best">Best value</span><h3>Grammar and Vocabulary Bundle</h3>'
            f'<p>Both complete courses in one account: 104 lessons and units, 18 tests and checks, and one study plan for the two.</p>'
            f'<p class="ac-price"><b>A$59</b> <span class="ac-save">Save A$19</span> <span>One payment, lifetime access. A$78 separately.</span></p>'
            f'<div class="cta"><a class="btn ac-on" href="{buy(B_SLUG)}">Get the bundle {ARR}</a>' + (f'<a class="btn ac-line" href="{L("academy/bundle/")}">See what’s inside</a>' if inside else "") + '</div></div></article>')
def writing_card(L, ARR, d=0):
    """Academic Writing Task 1 has no page on this site yet, so its card goes straight to the academy."""
    return (f'<article class="ac-card reveal" data-course="writing-task-1-academic" style="--d:{d}s"><div class="ac-cov">{cover(L, "writing-task-1-academic")}</div><div class="ac-in"><div class="ac-top"><h3><a href="https://learn.davenab.com/">{COVERS["writing-task-1-academic"]}</a></h3><span class="chip">Academic</span></div>'
            f'<ul class="ac-facts"><li>48 lessons</li><li>Writing Studio</li><li>Personal Writing Correction sold separately</li></ul><p class="ac-price"><b>A$49</b> <span>one payment, lifetime access</span></p><span class="btn" aria-hidden="true">See it in the academy {ARR}</span></div></article>')
def course_cards(L, ARR):
    """What is open now: the three courses side by side, then the bundle as one wide offer."""
    return f'<div class="ac-cards ac-three">{course_card(L, ARR, "grammar")}{course_card(L, ARR, "vocabulary", .06)}{writing_card(L, ARR, .12)}</div>{bundle_band(L, ARR)}'
def upcoming(L, ARR, skip=()):
    """Full artwork and a clear label. No price and nothing to press, except the Reading page's one-time email."""
    def card(k, i):
        rd = k == "reading"; name = f'<a href="{L("academy/reading-for-ielts/")}">{COVERS[k]}</a>' if rd else COVERS[k]
        return f'<article class="ac-card ac-next reveal" style="--d:{i % 3 * .06:.2f}s"><div class="ac-cov">{cover(L, k, "(max-width:640px) 92vw, (max-width:960px) 46vw, 400px")}</div><div class="ac-in"><div class="ac-top"><h3>{name}</h3><span class="chip">{"Coming soon" if rd else "Upcoming"}</span></div></div></article>'
    ks = [k for k in UPCOMING if k not in skip]
    return f'''<section class="ac-up"><div class="wrap"><h2 class="h2 reveal">{"Upcoming courses" if not skip else "Also on the way"}</h2><p class="reveal ac-sub">The next courses in the collection. They aren’t open yet, so there is nothing to pay. <a class="link" href="{L("academy/reading-for-ielts/")}">Get an email when Reading opens</a></p>
  <div class="ac-cards ac-three">{"".join(card(k, i) for i, k in enumerate(ks))}</div></div></section>'''
def promo(L, ARR):
    """The open courses on the IELTS Courses page."""
    return f'''<section class="ac-home" aria-labelledby="ac-promo-h"><div class="wrap"><span class="eyebrow reveal">Dave Academy</span><h2 id="ac-promo-h" class="h2 reveal" style="margin-top:14px">Prepare for IELTS in your own time</h2>
  <p class="reveal ac-sub">Self-paced courses with practice that is marked and explained straight away. <a class="link" href="{L("academy/")}#free">Try four lessons free</a></p>
  {course_cards(L, ARR)}</div></section>'''
def home_strip(L, ARR):
    """Home page: the courses that are open now, with a free way in."""
    return f'''<section class="ac-home" aria-labelledby="ac-home-h"><div class="wrap">
  <div class="sec-head"><div><span class="eyebrow reveal">Dave Academy</span><h2 id="ac-home-h" class="reveal">Grammar and Vocabulary for IELTS, in your own time.</h2><p class="reveal">Short sections, practice that is marked and explained straight away, and a study plan that fits your test date. Pay once and keep your access.</p></div><a class="btn reveal" href="{L("academy/")}#free">Try four lessons free {ARR}</a></div>
  {course_cards(L, ARR)}
</div></section>'''

def build(g):
    page, words, crumb, ARR, SITE, EMAIL, RELATED = (g[k] for k in ("page", "words", "crumb", "ARR", "SITE", "EMAIL", "RELATED"))
    def faq_items(L, idx=None):
        f = {"terms": L("academy/terms/"), "book": L("book/")}
        return "".join(f'<details class="ac-q"><summary>{q}</summary><p>{a.format(**f)}</p></details>' for i, (q, a) in enumerate(FAQ) if idx is None or i in idx)
    def head(img=None, alt="", ld=None):
        x = ""
        if img:
            u = f"{SITE}assets/og/{img}"
            x += (f'<meta property="og:image" content="{u}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="{html.escape(alt)}">\n'
                  f'<meta property="og:site_name" content="Dave Nab">\n<meta name="twitter:card" content="summary_large_image">\n')
        for d in ld or []:
            x += '<script type="application/ld+json">' + json.dumps(d, ensure_ascii=False).replace("</", "<\\/") + "</script>\n"
        return x
    def crumbs(*items):
        return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + p} for i, (n, p) in enumerate((("Home", ""), ("Dave Academy", "academy/")) + items)]}
    def product(name, desc, path, price, img):
        return {"@context": "https://schema.org", "@type": "Product", "name": name, "description": desc, "image": f"{SITE}assets/og/{img}", "url": SITE + path, "brand": {"@type": "Brand", "name": "Dave Academy"},
                "offers": {"@type": "Offer", "price": f"{price}.00", "priceCurrency": "AUD", "availability": "https://schema.org/InStock", "url": SITE + path, "seller": {"@type": "Person", "name": "Dave Nab"}}}
    def course(name, desc, path):
        return {"@context": "https://schema.org", "@type": "Course", "name": name, "description": desc, "url": SITE + path, "inLanguage": "en", "provider": {"@type": "Person", "name": "Dave Nab", "url": SITE + "about/"}}
    def previews(course_slug, items):
        return '<div class="ac-free">' + "".join(f'<a class="card reveal ac-free-card" href="{free(course_slug, s)}"><span class="chip">Free · {k}</span><h3>{t}</h3><p>{d}</p><span class="link">Open the lesson {ARR}</span></a>' for s, t, k, d in items) + "</div>"
    def buy_panel(L, name, price, slug, lines, alt=""):
        return f'''<aside class="panel ac-buy reveal" style="--d:.1s" aria-label="Price"><h2 class="ac-h3">{name[0].upper() + name[1:]}</h2><div class="amt">A${price}</div><p class="note">One payment in Australian dollars. Lifetime access. No subscription.</p>
      <ul class="ticks">{"".join(f"<li><span>{x}</span></li>" for x in lines)}</ul><div class="cta" style="margin-top:22px"><a class="btn primary" href="{buy(slug)}">Buy {name} {ARR}</a></div>{alt}
      <p class="note" style="margin-top:14px">Secure payment by Stripe. <a class="link" href="{L('academy/terms/')}">Terms and refunds</a></p></aside>'''
    def hero(L, trail, eyebrow, h1, lead, cta, covers=()):
        art = f'<div class="ac-art n{len(covers)} fade-up" style="--d:.3s" aria-hidden="true">{"".join(cover(L, c, "(max-width:960px) 92vw, 560px", lazy=False) for c in covers)}</div>' if covers else ""
        return f'''<header class="page-hero"><div class="wrap{" ac-hero" if covers else ""}"><div>
  {crumb(L, *trail) if len(trail) == 1 else f'<nav class="crumb" aria-label="Breadcrumb"><a href="{L("")}">Home</a> / <a href="{L("academy/")}">Dave Academy</a> / <span>{trail[-1]}</span></nav>'}
  <span class="eyebrow fade-up" style="--d:.05s">{eyebrow}</span>
  <h1 class="rise" style="margin-top:20px">{words(h1)}</h1>
  <p class="lead fade-up" style="--d:.6s">{lead}</p>
  <div class="cta fade-up" style="--d:.75s">{cta}</div></div>{art}
</div></header>'''
    INSIDE = lambda L: f'''<section><div class="wrap"><div class="sec-head"><div><h2 class="h2 reveal">Inside the academy</h2><p class="reveal">Open it, and it shows you the next thing to do. Your target band, test date and free time shape the study plan.</p></div></div>
  <div class="ac-shots"><figure class="reveal"><img src="{L("assets/img/academy/dashboard.webp")}" alt="The academy overview: the lesson to continue, study time this week, lessons finished, target band and days until the test." width="1200" height="800" loading="lazy" decoding="async"><figcaption>Your overview: carry on, see today’s plan and follow your progress. (Example account)</figcaption></figure>
  <figure class="reveal" style="--d:.08s"><img src="{L("assets/img/academy/lesson.webp")}" alt="A grammar lesson with four stages, Learn, Practise, Use it and Review, and the form shown as a coloured pattern." width="1200" height="800" loading="lazy" decoding="async"><figcaption>A lesson: learn, practise, use it, then check yourself. (From a free lesson)</figcaption></figure></div>
  <ul class="ac-does">{"".join(f'<li class="reveal"><b>{t}</b><span>{d}</span></li>' for t, d in (("A plan for your test date", "Tell the academy your target and free time. It suggests what to study each day."), ("Every answer explained", "See why an answer is right or wrong as soon as you check it."), ("Mistakes come back", "Wrong answers go to a review list, so you can try them again."), ("Words you keep", "Save words to Vocabulary Studio and review them with timed cards.")))}</ul></div></section>'''
    HOW = '''<ol class="ac-steps">
      <li class="reveal"><b>Find your start</b><p>Take the course check, or open any lesson. The check suggests what to study first.</p></li>
      <li class="reveal"><b>Learn in short sections</b><p>Clear explanations and examples, followed by practice that is marked straight away.</p></li>
      <li class="reveal"><b>Use it for IELTS</b><p>Apply the point in Speaking and Writing tasks, then compare with a model answer.</p></li>
      <li class="reveal"><b>Come back to mistakes</b><p>Wrong answers go to your review list, and a study plan fits your test date and free time.</p></li></ol>'''
    NOTE = '<p class="note">Dave Academy is independent and not affiliated with the organisations that own IELTS. Practice results are not IELTS band scores.</p>'

    # ---- landing
    def academy(L):
        return hero(L, ("Dave Academy",), "Dave Academy · Self-paced courses", "Build the English |behind your IELTS answers.|",
            "Courses in grammar, vocabulary and Academic Writing Task 1 for IELTS. Study in your own time, pay once, and keep your access.",
            f'<a class="btn primary" href="#courses">See the courses {ARR}</a><a class="btn" href="#free">Try four lessons free</a>', ("grammar-vocabulary-bundle",)) + f'''
<section id="courses" style="padding-top:clamp(24px,4vw,48px)"><div class="wrap">
  <h2 class="h2 reveal">Choose your course</h2>
  {course_cards(L, ARR)}
  <p class="note">One payment in Australian dollars. Lifetime access, no subscription. <a class="link" href="{L("academy/courses/")}">Compare the courses</a></p>
</div></section>
{INSIDE(L)}
<section class="band"><div class="wrap"><h2 class="h2 reveal">How you study</h2>{HOW}</div></section>
<section id="free"><div class="wrap"><h2 class="h2 reveal">Start with a full lesson, free</h2>
  <p class="reveal" style="max-width:64ch;margin:12px 0 24px">Read these without an account. Create a free account to do the exercises, save your progress and keep new words.</p>
  {previews("grammar-for-ielts", FREE_G)}{previews("vocabulary-for-ielts", FREE_V)}
  <div class="cta"><a class="btn primary" href="{app("register")}">Create a free account {ARR}</a></div></div></section>
{upcoming(L, ARR)}
<section class="band"><div class="wrap ac-narrow"><h2 class="h2 reveal">Made by a teacher</h2>
  <p class="reveal">Dave is a CELTA and DELTA qualified English teacher who prepares students for IELTS and academic English. Every lesson follows the same order: understand the point, practise it, then use it in an answer.</p>
  <p class="reveal"><a class="link" href="{L("about/")}">More about Dave</a></p></div></section>
<section><div class="wrap ac-narrow"><h2 class="h2 reveal">Common questions</h2>{faq_items(L, (1, 2, 5, 7))}<div class="cta"><a class="btn" href="{L("academy/faq/")}">All questions {ARR}</a></div>{NOTE}</div></section>'''
    page("academy/index.html", "Dave Academy · Grammar and Vocabulary for IELTS", "Self-paced Grammar and Vocabulary courses for IELTS by Dave Nab. Pay once, keep lifetime access, and try four full lessons free.", academy, cur="academy/",
         extra_head=head("cover-grammar-vocabulary-bundle.jpg", "Dave Academy: Grammar and Vocabulary for IELTS", [crumbs()]))

    def catalogue(L):
        return hero(L, ("Dave Academy", "Courses"), "Courses and prices", "Pay once. |Study for as long as you like.|", "All prices are in Australian dollars and are the full price. There is no subscription and nothing to renew.",
            f'<a class="btn primary" href="{buy(B_SLUG)}">Get both for A$59 {ARR}</a><a class="btn" href="{L("academy/")}#free">Try a free lesson</a>') + f'''
<section style="padding-top:clamp(24px,4vw,48px)"><div class="wrap">{course_cards(L, ARR)}
  <div class="tbl ac-tbl reveal" tabindex="0" role="region" aria-label="Compare the courses"><table><thead><tr><th scope="col">Compare</th><th scope="col">Grammar</th><th scope="col">Vocabulary</th><th scope="col">Bundle</th></tr></thead><tbody>
  <tr><th scope="row">Price, one payment</th><td>A$39</td><td>A$39</td><td>A$59</td></tr><tr><th scope="row">Lessons and units</th><td>64</td><td>40</td><td>104</td></tr><tr><th scope="row">Tests and checks</th><td>10</td><td>8</td><td>18</td></tr>
  <tr><th scope="row">Words and phrases</th><td>–</td><td>936</td><td>936</td></tr><tr><th scope="row">Level</th><td>A2 to C1</td><td>B1 to C1</td><td>A2 to C1</td></tr><tr><th scope="row">Access</th><td>Lifetime</td><td>Lifetime</td><td>Lifetime</td></tr></tbody></table></div>
  <p class="note">Already bought one course at full price? Sign in and open <a class="link" href="{app("billing")}">Purchases</a> to get the bundle for A$20 more.</p></div></section>
{upcoming(L, ARR)}'''
    page("academy/courses/index.html", "Courses and prices · Dave Academy", "Grammar for IELTS A$39, Vocabulary for IELTS A$39, or both for A$59. One payment, lifetime access, no subscription.", catalogue, cur="academy/courses/",
         extra_head=head("cover-grammar-vocabulary-bundle.jpg", "Dave Academy courses and prices", [crumbs(("Courses", "academy/courses/"))]))

    G_DESC = "A self-paced grammar course for IELTS Writing and Speaking: 64 lessons in two stages, Foundations and Mastery, with 10 tests and checks."
    def grammar(L):
        mods = "".join(f'<div class="ac-stage"><h3>{s} <span class="note">{n}</span></h3><ul>' + "".join(f"<li><b>{t}</b><span>{d}</span></li>" for t, d in ms) + "</ul></div>" for s, n, ms in G_MODULES)
        return hero(L, ("Dave Academy", "Grammar for IELTS"), "Grammar for IELTS · A2 to C1", "Say what you mean, |with fewer mistakes.|", "64 lessons that start with the sentence and finish with the grammar of confident academic writing. Each one ends with an IELTS-style task.",
            f'<a class="btn primary" href="{buy(G_SLUG)}">Buy for A$39 {ARR}</a><a class="btn" href="#free">Try two lessons free</a>', ("grammar",)) + f'''
<section style="padding-top:clamp(24px,4vw,48px)"><div class="wrap feature"><div class="prose"><h2 class="h2 reveal">Who it’s for</h2>
  <p class="reveal">You know the rules when you see them, but the same mistakes come back when you write or speak. Or you started English a while ago and want to rebuild it in a sensible order.</p>
  <h3 class="reveal">In each lesson</h3><ul class="ticks reveal"><li><span>A clear explanation with examples, in short sections</span></li><li><span>Practice that moves from choosing to correcting to writing</span></li><li><span>An answer and a reason for every question</span></li><li><span>A Speaking or Writing task with a model answer</span></li><li><span>Self-check tips for common mistakes, useful whatever your first language is</span></li></ul>
  <p class="reveal">Most lessons take about an hour. You can stop at any section and carry on later.</p></div>
  {buy_panel(L, "Grammar for IELTS", 39, G_SLUG, ["64 lessons: 32 Foundations, 32 Mastery", "10 tests and checks", "More than 3,300 practice questions", "Mistake review and a study plan"], f'<p style="margin-top:14px">Want vocabulary too? <a class="link" href="{L("academy/bundle/")}">Both courses are A$59.</a></p>')}</div></section>
<section class="band"><div class="wrap"><h2 class="h2 reveal">What you’ll study</h2><div class="ac-stages">{mods}</div><p class="note">The 10 tests and checks are a starting check, a shorter re-test, and eight review tests, one for every eight lessons.</p></div></section>
{INSIDE(L)}
<section id="free" class="band"><div class="wrap"><h2 class="h2 reveal">Try two full lessons free</h2>{previews("grammar-for-ielts", FREE_G)}</div></section>
<section><div class="wrap"><h2 class="h2 reveal">Goes well with</h2><div class="ac-pair">{course_card(L, ARR, "vocabulary")}{bundle_band(L, ARR)}</div></div></section>
<section><div class="wrap ac-narrow"><h2 class="h2">Questions</h2>{faq_items(L, (1, 2, 4, 5, 8, 11))}{NOTE}</div></section>'''
    page("academy/grammar-for-ielts/index.html", "Grammar for IELTS course · Dave Academy", G_DESC + " A$39 once.", grammar, cur="academy/grammar-for-ielts/",
         extra_head=head("cover-grammar.jpg", "Grammar for IELTS: 64 lessons, A$39", [crumbs(("Grammar for IELTS", "academy/grammar-for-ielts/")), product("Grammar for IELTS", G_DESC, "academy/grammar-for-ielts/", 39, "cover-grammar.jpg"), course("Grammar for IELTS", G_DESC, "academy/grammar-for-ielts/")]))

    V_DESC = "A self-paced vocabulary course for IELTS: 40 units and 936 words and phrases, with 8 tests and checks and spaced review."
    def vocab(L):
        ls = lambda xs: '<ul class="ac-chips">' + "".join(f"<li>{x}</li>" for x in xs) + "</ul>"
        return hero(L, ("Dave Academy", "Vocabulary for IELTS"), "Vocabulary for IELTS · B1 to C1", "Learn words you can |actually use.|", "936 words and phrases in 40 units, taught with the words they go with, then brought back for review before you forget them.",
            f'<a class="btn primary" href="{buy(V_SLUG)}">Buy for A$39 {ARR}</a><a class="btn" href="#free">Try two units free</a>', ("vocabulary",)) + f'''
<section style="padding-top:clamp(24px,4vw,48px)"><div class="wrap feature"><div class="prose"><h2 class="h2 reveal">More than a word list</h2>
  <p class="reveal">Knowing a word is not the same as using it well. Each unit shows meaning, common partners, grammar and register, and then asks you to use the words in IELTS-style sentences.</p>
  <ul class="ticks reveal"><li><span>Definitions, examples and common partners for each word</span></li><li><span>Practice with meaning, word form, collocation and paraphrase</span></li><li><span>Speaking and Writing tasks that use the unit’s words</span></li><li><span>Vocabulary Studio: save words and review them at spaced intervals</span></li></ul></div>
  {buy_panel(L, "Vocabulary for IELTS", 39, V_SLUG, ["40 units: 24 topics, 16 word skills", "936 words and phrases", "8 tests and checks", "More than 2,300 practice questions"], f'<p style="margin-top:14px">Want grammar too? <a class="link" href="{L("academy/bundle/")}">Both courses are A$59.</a></p>')}</div></section>
<section class="band"><div class="wrap"><h2 class="h2 reveal">24 IELTS topics</h2>{ls(V_TOPICS)}<h2 class="h2 reveal" style="margin-top:36px">16 word skills</h2>{ls(V_SKILLS)}</div></section>
{INSIDE(L)}
<section id="free" class="band"><div class="wrap"><h2 class="h2 reveal">Try two full units free</h2>{previews("vocabulary-for-ielts", FREE_V)}</div></section>
<section><div class="wrap"><h2 class="h2 reveal">Goes well with</h2><div class="ac-pair">{course_card(L, ARR, "grammar")}{bundle_band(L, ARR)}</div></div></section>
<section><div class="wrap ac-narrow"><h2 class="h2">Questions</h2>{faq_items(L, (1, 2, 4, 5, 6, 11))}{NOTE}</div></section>'''
    page("academy/vocabulary-for-ielts/index.html", "Vocabulary for IELTS course · Dave Academy", V_DESC + " A$39 once.", vocab, cur="academy/vocabulary-for-ielts/",
         extra_head=head("cover-vocabulary.jpg", "Vocabulary for IELTS: 40 units, A$39", [crumbs(("Vocabulary for IELTS", "academy/vocabulary-for-ielts/")), product("Vocabulary for IELTS", V_DESC, "academy/vocabulary-for-ielts/", 39, "cover-vocabulary.jpg"), course("Vocabulary for IELTS", V_DESC, "academy/vocabulary-for-ielts/")]))

    B_DESC = "Both complete Dave Academy courses, Grammar for IELTS and Vocabulary for IELTS: 104 lessons and units, and 18 tests and checks."
    def bundle(L):
        return hero(L, ("Dave Academy", "Bundle"), "Grammar and Vocabulary Bundle", "Better sentences. |Better words in them.|", "Both complete courses in one account, for A$59. Bought separately they cost A$78.",
            f'<a class="btn primary" href="{buy(B_SLUG)}">Get the bundle for A$59 {ARR}</a><a class="btn" href="{L("academy/")}#free">Try four free lessons</a>', ("grammar-vocabulary-bundle",)) + f'''
<section style="padding-top:clamp(24px,4vw,48px)"><div class="wrap feature"><div class="prose"><h2 class="h2 reveal">Why take them together</h2>
  <p class="reveal">Grammar and vocabulary are marked separately in IELTS Writing and Speaking, but you use them in the same sentence. With both courses, one study plan covers the two, and related lessons are suggested side by side.</p>
  <ul class="ticks reveal"><li><span>One study plan covers both courses and fits your test date</span></li><li><span>Mistakes from either course come back in one review list</span></li><li><span>Pay A$59 once, A$19 less than buying them separately</span></li></ul></div>
  {buy_panel(L, "the bundle", 59, B_SLUG, ["Both complete courses", "104 lessons and units", "18 tests and checks", "Save A$19, about 24%"])}</div></section>
<section><div class="wrap"><h2 class="h2 reveal">What’s in the bundle</h2><div class="ac-cards">{course_card(L, ARR, "grammar")}{course_card(L, ARR, "vocabulary", .06)}</div></div></section>
<section class="band"><div class="wrap ac-narrow"><h2 class="h2">Already have one course?</h2><p>If you bought Grammar or Vocabulary at full price, you can add the other for A$20. <a class="link" href="{app("billing")}">Sign in and open Purchases</a>. The price shows there when your account qualifies.</p>{faq_items(L, (1, 2, 3, 11))}{NOTE}</div></section>'''
    page("academy/bundle/index.html", "Grammar and Vocabulary Bundle · Dave Academy", B_DESC + " A$59 once, saving A$19.", bundle, cur="academy/bundle/",
         extra_head=head("cover-grammar-vocabulary-bundle.jpg", "Grammar and Vocabulary Bundle, A$59", [crumbs(("Bundle", "academy/bundle/")), product("Grammar and Vocabulary Bundle", B_DESC, "academy/bundle/", 59, "cover-grammar-vocabulary-bundle.jpg")]))

    def reading(L):
        return hero(L, ("Dave Academy", "Reading for IELTS"), "Coming soon", "Find the answer in the text, |and show why.|", "Reading for IELTS is a self-paced course with 48 structured lessons for Academic and General Training. It is not open yet, and there is nothing to pay now.", f'<a class="btn primary" href="#interest">Tell me when it opens {ARR}</a><a class="btn" href="{L("academy/courses/")}">See the courses you can start now</a>', ("reading",)) + f'''
<section id="interest"><div class="wrap ac-narrow"><h2 class="h2">Get one email when it opens</h2>
  <form class="ac-interest" id="ac-interest" novalidate><label for="ac-email">Your email</label><div class="ac-row"><input id="ac-email" name="email" type="email" autocomplete="email" required maxlength="200"><button class="btn primary" type="submit">Tell me</button></div>
  <p class="note">We’ll use your address only for news of this course. See <a class="link" href="{L("privacy/")}">Privacy</a>.</p><p id="ac-msg" role="status" aria-live="polite"></p></form>
  <noscript><p>To hear when it opens, email <a class="link" href="mailto:{EMAIL}">{EMAIL}</a>.</p></noscript></div></section>
<script>(function(){{var f=document.getElementById("ac-interest"),m=document.getElementById("ac-msg"),b=f.querySelector("button");f.addEventListener("submit",function(e){{e.preventDefault();var v=f.email.value.trim();if(!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(v)){{m.textContent="Please enter a full email address.";f.email.focus();return}}b.disabled=true;m.textContent="Saving…";
fetch("{LEARN}api/interest",{{method:"POST",headers:{{"Content-Type":"application/json"}},body:JSON.stringify({{email:v,topic:"ielts-reading"}})}}).then(function(r){{if(!r.ok)throw 0;m.textContent="Thank you. We’ll email you when the course opens.";f.email.value=""}}).catch(function(){{m.textContent="That didn’t work. Please try again, or email {EMAIL}."}}).then(function(){{b.disabled=false}})}})}})()</script>
<section class="p-sec"><div class="wrap p-two"><div class="p-head"><h2>Watch the introduction</h2><p>What the course is for and how it teaches Reading. 52 seconds, with captions.</p><p class="rd-ai">This video was made with AI, including the footage of Dave.</p></div><video class="rd-reel" controls playsinline preload="none" poster="{LEARN}site/reading-poster.webp" width="720" height="1280" aria-label="Introduction to Reading for IELTS, 52 seconds, with captions"><source src="{LEARN}site/media/reading-reel-v1.mp4" type="video/mp4"></video></div></section>
<section class="p-sec"><div class="wrap"><h2>See inside the course</h2><div class="rd-shots">{"".join(f'<figure><img src="{LEARN}site/reading-{n}-v2.webp" width="1200" height="600" loading="lazy" alt="Screenshot: {t.lower()}"><figcaption>{t}</figcaption></figure>' for n, t in ((1, "Highlight the words that give you the answer"), (2, "Practise one question type at a time"), (3, "Follow the lessons in order")))}</div></div></section>
<section class="p-sec p-warm"><div class="wrap p-two"><div class="p-head"><h2>What the 48 lessons cover</h2><p>Four of them are practice tests, from a first check to a final one.</p></div><dl class="p-dl">{"".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a, b in (("Foundations", "How the test works, and how to skim, scan and read closely"), ("Meaning", "Paraphrase, reference and how a text is organised"), ("Question types", "One type at a time, with guided and independent practice"), ("Difficult texts", "Precise meaning, long arguments and scientific passages"), ("Both tests", "Separate lessons for Academic and General Training texts"), ("Strategy", "Timing, review and full practice")))}</dl></div></section>
<section class="p-sec"><div class="wrap p-two"><div class="p-head"><h2>Start with a free guide</h2><p>A practical way to fix True, False, Not Given mistakes while you wait.</p><a class="btn primary" href="{L("blog/ielts-reading-true-false-not-given-error-log/")}">Read the guide</a></div>
  <div><h3 class="rd-h">Reading 8.0 and higher</h3><div class="ws-tw"><table class="ws-table"><thead><tr><th scope="col">Test</th><th scope="col">Reading</th><th scope="col">Listening</th><th scope="col">Writing</th><th scope="col">Speaking</th><th scope="col">Overall</th></tr></thead><tbody>{"".join(f'<tr><th scope="row">{g["res_mod"](m)}<small>{y}</small></th><td class="on">{ln[1]:.1f}</td><td>{ln[0]:.1f}</td><td>{ln[2]:.1f}</td><td>{ln[3]:.1f}</td><td><b>{o:.1f}</b></td></tr>' for m, y, *ln, o in g["RESULTS"] if ln[1] >= 8)}</tbody></table><p class="p-tip">{g["RES_NOTE"]}</p></div></div></div></section>
<section><div class="wrap"><h2 class="h2 reveal">Start with these now</h2>{course_cards(L, ARR)}</div></section>{upcoming(L, ARR, ("reading",))}'''
    page("academy/reading-for-ielts/index.html", "Reading for IELTS, coming soon · Dave Academy", "Reading for IELTS at Dave Academy: 48 self-paced lessons for Academic and General Training, coming soon. See what it covers and get one email when it opens.", reading, cur="academy/reading-for-ielts/",
         extra_head=head("cover-reading.jpg", "Reading for IELTS, coming soon", [crumbs(("Reading for IELTS", "academy/reading-for-ielts/"))]))

    def faq(L):
        return hero(L, ("Dave Academy", "Questions"), "Questions", "Before you |start.|", f'If your question isn’t here, email <a class="link" href="mailto:{EMAIL}">{EMAIL}</a>.', f'<a class="btn primary" href="{L("academy/courses/")}">Courses and prices {ARR}</a>') + f'<section style="padding-top:clamp(16px,3vw,32px)"><div class="wrap ac-narrow">{faq_items(L)}</div></section>'
    page("academy/faq/index.html", "Questions and answers · Dave Academy", "Answers about Dave Academy courses: prices, lifetime access, free lessons, levels, payment and refunds.", faq, cur="academy/faq/",
         extra_head=head("cover-grammar-vocabulary-bundle.jpg", "Dave Academy", [crumbs(("Questions", "academy/faq/"))]))

    def terms(L):
        return f'''<header class="page-hero"><div class="wrap"><span class="eyebrow">Dave Academy</span><h1 style="margin-top:20px">Purchase terms and refunds</h1><p class="lead">Last updated: {UPDATED}</p></div></header>
<style>.legal h2{{font-size:1.45rem;margin:36px 0 10px}}</style>
<section><div class="wrap prose legal" style="max-width:70ch">
  <p>These terms apply when you create a Dave Academy account or buy a course at learn.davenab.com. Dave Academy is run by {SELLER}, who sells the courses. Contact: <a href="mailto:{EMAIL}">{EMAIL}</a>.</p>
  <h2>What you buy</h2><p>You buy personal online access to the course named on the payment page. Grammar for IELTS has 64 lessons and 10 tests and checks. Vocabulary for IELTS has 40 units, 936 words and phrases, and 8 tests and checks. The bundle gives you both. Classes, marking by a teacher and official IELTS tests are not included.</p>
  <h2>Price and payment</h2><p>Grammar for IELTS is A$39, Vocabulary for IELTS is A$39 and the bundle is A$59. Prices are in Australian dollars and are the total you pay to us, including any tax that applies. You pay once. There is no subscription, renewal or enrolment fee. Payment is by card through Stripe. If your card uses another currency, your bank may add its own fee.</p>
  <p>If you bought one course at full price and have not been refunded, you can add the other for A$20 from the Purchases page in your account.</p>
  <h2>Lifetime access</h2><p>Your access has no end date. “Lifetime” means the life of the course: you can use it, with any updates we make to it, for as long as Dave Academy offers it to its students. It does not include new, separate courses.</p>
  <p>We plan to keep the courses running. If we ever have to close a course or the academy, we will email you at least 60 days before. This does not limit any right you have under the law, including a right to a refund.</p>
  <h2 id="refunds">Refunds</h2><p>Our courses come with guarantees that cannot be excluded under the Australian Consumer Law. If a course has a major problem, is not as described or does not do what we said it would, you can ask for a refund. For a smaller problem, we will fix it in a reasonable time, and if we can’t, you can ask for a refund.</p>
  <p>If you change your mind, the law does not always give you a refund, so please try the free lessons first. You can still write to us, and we will look at each request fairly.</p>
  <p>To ask for a refund, email <a href="mailto:{EMAIL}">{EMAIL}</a> from the address on your account and tell us what went wrong. We refund to the card you paid with. After a full refund, your access to that course ends, but your account and progress stay.</p>
  <h2>Your account</h2><p>Your account is for one person. Please keep your password private, and don’t share, copy, sell or publish the course materials. We may pause an account that is shared or used to copy the courses, after telling you why where we can. You can use the materials for your own study.</p>
  <h2>What you need</h2><p>You need an email address, an internet connection and an up-to-date browser, such as Chrome, Safari, Edge or Firefox, on a phone, tablet or computer.</p>
  <h2>What the courses can and can’t do</h2><p>The courses teach English grammar and vocabulary for people preparing for IELTS. We can’t promise a band score or a result in any test. Results inside the academy are practice results, not IELTS scores. Dave Academy is not affiliated with or endorsed by the organisations that own IELTS. Exam rules can change, so check the official IELTS website for test details.</p>
  <h2>Changes and problems</h2><p>We may correct and improve the courses. If we change these terms, the new version applies to later purchases and won’t reduce what you have already paid for. If you have a complaint, email us first and we’ll do our best to put it right. You can also contact your state or territory consumer protection agency. Australian law applies, along with any consumer rights you have where you live.</p>
  <p>How we use your information is on the <a href="{L("privacy/")}#academy">Privacy page</a>.</p></div></section>'''
    SELLER = "Dave Nab, in Australia"
    page("academy/terms/index.html", "Purchase terms and refunds · Dave Academy", "Dave Academy purchase terms: price, one payment, what lifetime access means, refunds and your consumer rights.", terms, cur="academy/terms/")

PRIVACY = """
  <h2 id="academy">Dave Academy accounts</h2>
  <p>If you create an account at learn.davenab.com, we keep your name, email address, study settings, answers, progress, saved words and notes, so the academy can work for you. Your password is stored only in a scrambled form that we cannot read. The academy does not use Google Analytics or advertising cookies. It uses one sign-in cookie.</p>
  <p>Payments are handled by <a class="link" href="https://stripe.com/au/privacy">Stripe</a>. We never see or store your card number. We keep a record of what you bought, the amount, the date and any refund, because the law requires business records. The academy runs on Cloudflare, which stores the data and sends our account emails. These companies may handle data outside Australia.</p>
  <p>If you ask to hear about a new course, we use your email only for that. We don’t sell your information. To see, correct or delete your account details, email <a href="mailto:{EMAIL}">{EMAIL}</a>.</p>
"""

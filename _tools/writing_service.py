"""IELTS Writing Correction & Feedback at /ielts-mock-test/ (Dave's decision, 26 Dec 2026).
The address, prices (A$25, A$35, A$30) and booking options are the existing ones, in Australian dollars (Dave, 27 Dec 2026). Add or change a price only when Dave says so.
The example report is invented, and says so on the page. Never put a real student's writing here."""

SCORES = [("Task Response", "6.0", "You answer both sides, but your own view only appears in the last sentence."),
          ("Coherence and Cohesion", "7.0", "Clear paragraphs. Each one has a single job."),
          ("Lexical Resource", "6.0", "Good topic words. “Benefit” and “beneficial” are mixed up."),
          ("Grammatical Range and Accuracy", "5.0", "Verb forms after nouns are the main problem. Fix these first.")]
CRITERIA = [("Task Achievement or Response", "Did you do what the task asks? In Task 1 this means the key features or all the bullet points. In Task 2 it means a clear, supported answer to the question."),
            ("Coherence and Cohesion", "Can a reader follow your ideas? This covers paragraphing, order and linking."),
            ("Lexical Resource", "Do you use enough vocabulary, and use it accurately? Word choice, collocation, word form and spelling count here."),
            ("Grammatical Range and Accuracy", "Do you use different sentence types, and how often are they correct?")]
FAQ = [("Is this an official IELTS score?", "No. It is my estimate for learning, based on the public IELTS band descriptors. Only an official test centre can give you an IELTS result."),
       ("Can I send one essay instead of a full test?", "The service with a fixed price covers Task 1 and Task 2 together. If you only need one task checked, ask me before you book."),
       ("Who marks my writing?", "I do. I read every script myself and decide the scores and comments."),
       ("Academic or General Training?", "Both. I confirm your test type with you after you book."),
       ("Why does it have to be handwritten and timed?", "It shows what you can do under test conditions, so the estimate is more useful."),
       ("How do I pay?", "This site doesn’t take payment for this service. I confirm the details with you after your booking request."),
       ("Will my score go up?", "I can’t promise that. You will know which problems cost you most and what to work on first.")]


def report():
    s = "".join(f'<div><dt>{a}</dt><dd><b>{b}</b><span>{c}</span></dd></div>' for a, b, c in SCORES)
    return f'''<figure class="ws-report"><figcaption>Example report. The writing and scores are invented.</figcaption>
  <div class="ws-paper"><div class="ws-rh"><div><b>Writing Task 2</b><span>Academic</span></div><p><span>Estimated band</span><strong>6.0</strong></p></div>
  <div class="ws-script"><p>In recent years, the number of people <mark>work<sup>1</sup></mark> from home has increased. Some people think this is a <mark>benefit<sup>2</sup></mark> change, while others worry about its effect on teams.</p>
  <ol><li><b>working</b> After a noun, use the -ing form: “people working from home”.</li><li><b>beneficial</b> You need the adjective before “change”.</li></ol></div>
  <dl class="ws-scores">{s}</dl>
  <p class="ws-next"><b>Work on this first</b> Write five sentences with “people + -ing” about your own city, then rewrite paragraph two.</p></div></figure>'''


def build(g):
    page, L_img, crumb, book = g["page"], g["img"], g["crumb"], "book/?service=writing-mock"
    fmt, EMAIL = g["fmt"], g["EMAIL"]
    top = sorted((r for r in g["RESULTS"] if r[4] >= 7), key=lambda r: (-r[4], -r[6], -r[1]))[:4]

    def service(L):
        res = "".join(f'<tr><th scope="row">{g["res_mod"](m)}<small>{y}</small></th><td class="on">{fmt(w)}</td><td>{fmt(l)}</td><td>{fmt(r)}</td><td>{fmt(s)}</td><td><b>{fmt(o)}</b></td></tr>' for m, y, l, r, w, s, o in top)
        return f'''
<header class="p-page ws-hero"><div class="wrap ws-hero-in"><div>{crumb(L, "IELTS Writing Correction")}
  <h1>Stop guessing your <span class="p-hl">IELTS Writing score.</span></h1>
  <p class="p-lead">Submit your writing and receive personalised feedback from an experienced IELTS educator.</p>
  <div class="cta"><a class="btn primary" href="{L(book)}">Book a Writing correction</a><a class="btn" href="#options">See prices</a></div>
  <div class="ws-by">{L_img(L, "dave-nab-240.webp", "Dave Nab", 240, 240, cls="ws-face", lazy=False)}<p><b>Marked by Dave Nab</b>CELTA and DELTA qualified. More than 15 years of teaching.</p></div></div>
  {report()}</div></header>

<section class="p-sec p-warm" id="options"><div class="wrap"><div class="p-head"><span id="writing"></span><h2>Choose your feedback</h2><p>Both options cover Task 1 and Task 2, Academic or General Training.</p></div>
  <div class="ws-opts">
   <article><h3>Scores</h3><p class="ws-price">A$25</p><p>For a clear estimate of where you are now.</p><ul><li>Both tasks marked by Dave</li><li>Marked against the public IELTS band descriptors</li><li>Results in 48 to 72 working hours</li></ul><a class="btn" href="{L(book)}" aria-label="Book Scores, A$25">Book for A$25</a></article>
   <article class="on"><h3>Scores and detailed comments</h3><p class="ws-price">A$35</p><p>For knowing what to change and how.</p><ul><li>Everything in the A$25 option</li><li>Detailed comments on both tasks</li><li>An audio file from Dave on your strengths, weaknesses and next steps</li></ul><a class="btn primary" href="{L(book)}" aria-label="Book Scores and detailed comments, A$35">Book for A$35</a></article>
  </div><p class="p-tip ws-tip">Band scores are Dave’s educational estimates. They are not official IELTS results. Dave Nab is independent and not affiliated with IELTS.</p></div></section>

<section class="p-sec"><div class="wrap p-two"><div class="p-head"><h2>How it works</h2><p>Allow one hour to write.</p></div><ol class="ws-steps">
  <li><h3>Book</h3><p>Send the short booking form. Dave contacts you within 24 working hours to confirm your test type.</p></li>
  <li><h3>Write</h3><p>Take 20 minutes for Task 1 and 40 minutes for Task 2, by hand and in one sitting. Send a clear photo or scan on WhatsApp.</p></li>
  <li><h3>Get your feedback</h3><p>Your results arrive 48 to 72 working hours after you send your writing.</p></li></ol></div></section>

<section class="p-sec p-rule"><div class="wrap p-two"><div class="p-head"><h2>What Dave looks for</h2><p>IELTS Writing is marked on four criteria. Each one counts equally, and Task 2 counts twice as much as Task 1.</p></div>
  <dl class="p-dl">{"".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a, b in CRITERIA)}</dl></div></section>

<section class="ws-quote"><div class="wrap"><blockquote>I learned how to critique my own work and what an examiner looks for in Writing and Speaking.</blockquote><p>Marjan, previous student</p></div></section>

<section class="p-sec"><div class="wrap p-two"><div class="p-head"><h2>Writing 7.0 and higher</h2><p>Results from students Dave has taught.</p><a class="link" href="{L("testimonials/")}#results">See all {g["RES_N"]} results</a></div>
  <div class="ws-tw"><table class="ws-table"><thead><tr><th scope="col">Test</th><th scope="col">Writing</th><th scope="col">Listening</th><th scope="col">Reading</th><th scope="col">Speaking</th><th scope="col">Overall</th></tr></thead><tbody>{res}</tbody></table><p class="p-tip">{g["RES_NOTE"]}</p></div></div></section>

<section class="p-sec p-warm" id="writing-help"><div class="wrap p-two"><div class="p-head"><h2>Which kind of help do you need?</h2><p>Here, a person reads your writing. The other options do different jobs.</p></div>
  <dl class="p-dl"><div><dt>Free AI feedback</dt><dd>Quick hints while you practise. It can be wrong and gives no score. <a class="link" href="{L("apps/")}">AI Learning Lab</a></dd></div>
  <div><dt>A self-paced course</dt><dd>Lessons and practice in order, with no personal marking. Writing courses are not open yet. <a class="link" href="{L("academy/")}">Dave Academy</a></dd></div>
  <div><dt>Personal coaching</dt><dd>Live lessons with Dave over several weeks, for any IELTS skill. <a class="link" href="{L("ielts-courses/")}">IELTS Coaching</a></dd></div></dl></div></section>

<section class="p-sec" id="speaking"><div class="wrap p-two"><div class="p-head"><h2>IELTS Speaking mock test</h2><p class="ws-price">A$30</p><a class="btn primary" href="{L("book/?service=speaking-mock")}">Book the Speaking test</a></div>
  <ul class="p-list big"><li>An 11 to 14 minute interview with Dave on Zoom or Google Meet</li><li>An estimated band score straight after the test</li><li>A 10-minute conversation about your strengths, weaknesses and next steps</li><li>A video recording of your interview</li><li>Dave contacts you within 24 working hours to set a time. The interview takes place within one week of booking.</li></ul></div></section>

<section class="p-sec p-rule"><div class="wrap p-two"><div class="p-head"><h2>Questions</h2><p>Something else? <a class="link" href="mailto:{EMAIL}">Email Dave</a></p></div><div class="ws-faq">{"".join(f"<details><summary>{q}</summary><p>{a}</p></details>" for q, a in FAQ)}</div></div></section>

<section class="ws-end"><div class="wrap"><h2>Find out what is holding your writing back.</h2><a class="btn" href="{L(book)}">Book a Writing correction</a></div></section>
'''
    page("ielts-mock-test/index.html", "IELTS Writing Correction and Mock Tests, Marked by Dave · Dave Nab", "Have your IELTS Writing Task 1 and Task 2 marked by Dave Nab. Estimated band scores (A$25) or scores with detailed comments and audio (A$35). Speaking mock test A$30.", service, cur="ielts-mock-test/")

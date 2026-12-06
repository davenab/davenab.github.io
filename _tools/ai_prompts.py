"""Sample AI prompts for students (page /ai-prompts/ and the home-page prompt strip).

Edit this file, then run `python3 _tools/build.py .` from the repo root.

Rules for every prompt (see _tools/APP-STYLE-GUIDE.md for the voice):
- Ask the AI for feedback, questions and explanations, NOT for finished writing. Say "Do not rewrite it" where it matters.
- Put anything the student must replace in [square brackets], e.g. [paste your paragraph]. The page highlights them.
- One paragraph, plain ASCII quotes. Numbered parts are written inline: (1) ... (2) ...
- Never ask the AI to invent sources, quotes or page numbers.
- IELTS: AI band estimates are not official; say so in the tip.
"""

# (slug, label, one-line description, dot colour)
CATS = [
    ("writing",   "Writing & feedback",            "Get diagnostic feedback, not a rewrite. The writing stays yours.", "var(--write)"),
    ("reading",   "Reading & critical thinking",   "Unpack dense texts, then test your own thinking.",                 "var(--read)"),
    ("vocab",     "Vocabulary & collocations",     "Learn how academic words really behave, not just what they mean.", "var(--vocab)"),
    ("grammar",   "Grammar in context",            "Find your patterns and understand why a structure is used.",       "var(--gram)"),
    ("listening", "Listening & note-taking",       "Use lecture transcripts to train your ear and your notes.",        "var(--listen)"),
    ("speaking",  "Speaking & seminars",           "Practise out loud before the real seminar or presentation.",       "var(--ink)"),
    ("sources",   "Sources & referencing",         "Paraphrase, cite and use sources honestly.",                       "var(--write)"),
    ("planning",  "Assignments & study planning",  "Understand the task and turn feedback into a plan.",               "var(--ink)"),
    ("ielts",     "IELTS practice",                "Practise for IELTS with feedback you can act on.",                 "var(--accent)"),
]

# Each prompt: id, cat, title, text, tip, pair=(label, path) or None, voice=True for voice-mode prompts.
PROMPTS = [
    # ---------------------------------------------------------------- writing
    dict(id="w1", cat="writing", title="Cohesion and flow",
         text="Act as a university EAP writing tutor. Read my body paragraph below. Do not rewrite it. Evaluate (1) how clear my topic sentence is, (2) how logically my sentences connect, and (3) how well my transitions work. Quote the sentence or phrase you are talking about each time. Give me three specific suggestions I can try myself, then ask me to revise one sentence and send it back for another round of feedback. My paragraph: [paste your paragraph]",
         tip="Send one paragraph at a time. After you revise, paste the new version and ask for a second round.",
         pair=("Feedback-to-Mastery Coach", "feedback-coach/")),
    dict(id="w2", cat="writing", title="Academic tone and hedging",
         text="Review my draft paragraph for academic tone. Find informal words, phrasal verbs, contractions and claims that sound too absolute. Put them in a table with four columns: my words | the problem | 2-3 more academic options | why they fit better. For hedging, include options such as 'appears to' or 'suggests'. Do not rewrite the whole paragraph. I will choose and apply the changes myself. My paragraph: [paste your paragraph]",
         tip="You decide which changes to make. Ask a follow-up if an option sounds too strong or too weak.",
         pair=("Nominalisation and Hedging Trainer", "nominalisation-hedging-trainer/")),
    dict(id="w3", cat="writing", title="Reverse outline (self-editing)",
         text="I will paste a draft of my essay. Make a reverse outline: summarise the main point of each paragraph in one sentence. Then tell me (1) whether any paragraphs repeat the same idea, (2) whether any paragraph drifts away from my thesis, and (3) whether the order of the paragraphs is logical. Do not rewrite anything. My thesis statement: [paste your thesis]. My draft: [paste your draft]",
         tip="Use it after your first full draft and before you ask anyone to proofread.",
         pair=None),
    dict(id="w4", cat="writing", title="Introduction and thesis check",
         text="Act as my EAP tutor. My essay question is: [paste the question]. My introduction is: [paste your introduction]. Do not rewrite it. Check whether it (1) answers the question, (2) gives a clear position or thesis, and (3) previews the structure of the essay. Mark each point 'clear', 'partly clear' or 'unclear', explain why, and ask me one question that will help me improve the weakest point.",
         tip="Paste the exact question so the AI can check that you answered it.",
         pair=None),

    # ---------------------------------------------------------------- reading
    dict(id="r1", cat="reading", title="Unpack a dense abstract",
         text="I am an undergraduate student. Break down the abstract below into four short bullet points: (1) the research gap or problem, (2) the method, (3) the key findings, and (4) the main conclusion. Keep the important subject terms and explain any hard ones in simple English underneath. Abstract: [paste the abstract]",
         tip="Read the abstract yourself first and note what you understood. Then compare.",
         pair=None),
    dict(id="r2", cat="reading", title="Critical evaluation practice",
         text="Read the excerpt below and write three critical-thinking questions that challenge the author's assumptions, method or evidence. Do not answer them. Wait for my answers, then give me feedback on my critical analysis: what is strong, what is missing, and one more question to push my thinking further. Excerpt: [paste the excerpt]",
         tip="Answer each question in three or four sentences. The feedback on your answers is the useful part.",
         pair=None),
    dict(id="r3", cat="reading", title="Test your comprehension",
         text="Write five multiple-choice questions about the passage below. Test implied meaning and the author's stance, not just facts. Do not show the answers until I reply with my choices. Then tell me which answers were right, and show the evidence in the text for each one. Passage: [paste the passage]",
         tip="Go back to the passage for every wrong answer and find the exact words that show the right one.",
         pair=None),
    dict(id="r4", cat="reading", title="Is this source reliable?",
         text="Help me decide whether a source is reliable enough for a university assignment. The source: [author, year, title, publisher or journal, type of source]. Ask me five questions, one at a time, about authority, evidence, currency, bias and relevance. After my answers, tell me whether you would use it and why, and what I should check next.",
         tip="Answer honestly and say 'I don't know' when you are not sure. Then go and check.",
         pair=None),

    # ---------------------------------------------------------------- vocab
    dict(id="v1", cat="vocab", title="Collocation and usage explorer",
         text="I want to use the academic word '[insert word]' accurately in an essay about [insert topic]. Show me (1) its most common collocations in academic English (verbs, nouns and adjectives that go with it), (2) three example sentences using different grammatical forms, (3) a common mistake learners make with this word, and (4) one simpler and one more formal word with a similar meaning. Then ask me to write my own sentence so you can check it.",
         tip="Check the collocations in a learner dictionary too. The AI can make mistakes.",
         pair=("Vocabulary Hub", "vocabulary-hub/")),
    dict(id="v2", cat="vocab", title="Subject vocabulary builder",
         text="From the text below, choose the 10 most important academic and subject-specific words. Put them in a table with four columns: word | part of speech | simple definition in this text | one common collocation. Then quiz me on five of the words, one at a time. Do not show the answers until I reply. Text: [paste the text]",
         tip="Use a text of 300-600 words from your own course. Add the words to your own flashcards.",
         pair=("Vocabulary Hub", "vocabulary-hub/")),
    dict(id="v3", cat="vocab", title="Word families and register",
         text="Give me the word family for '[insert word]' (noun, verb, adjective, adverb). Tell me which forms are common in academic writing and which sound informal. Then write four gap-fill sentences about [insert subject], one for each form, and wait for my answers before you check them.",
         tip="Notice which forms you usually avoid. Using the noun form is a quick way to sound more academic.",
         pair=("Nominalisation and Hedging Trainer", "nominalisation-hedging-trainer/")),

    # ---------------------------------------------------------------- grammar
    dict(id="g1", cat="grammar", title="Find my error patterns",
         text="Act as an English grammar coach. Read my text below and find my three most frequent grammar error patterns (for example articles, subject-verb agreement or tense shifts). Do not correct the text. For each pattern, name the rule, quote two of my sentences that show it, and let me try to fix them. Then check my corrections. My text: [paste your text]",
         tip="Paste 150-300 words of your own writing. Keep a list of your top three patterns and check it every week.",
         pair=("Grammar Self-Correction Trainer", "grammar-self-correction/")),
    dict(id="g2", cat="grammar", title="Sentence combining",
         text="Here are some short sentences from my essay: [paste your sentences]. Show me two different ways to combine them into one complex academic sentence (for example with a relative clause or a participle phrase). Explain the structure you used each time. Then give me three new short sentences and ask me to combine them myself.",
         tip="Try to combine the sentences yourself first, then compare with the AI's versions.",
         pair=("Grammar Hub", "grammar-hub/")),
    dict(id="g3", cat="grammar", title="Why this structure?",
         text="Explain why academic writers use [the passive / a relative clause / nominalisation] in the sentence below. Show how the meaning and the tone change if the idea is written another way. Tell me when I should not use this structure. Sentence: [paste the sentence]",
         tip="Use it when you meet a structure in a journal article that you understand but would never write yourself.",
         pair=("Grammar Hub", "grammar-hub/")),

    # ---------------------------------------------------------------- listening
    dict(id="l1", cat="listening", title="Signposting in a lecture",
         text="Below is the transcript of a university lecture. List the signposting language the lecturer uses to introduce a topic, give an example, add a point, contrast ideas and conclude. Group the phrases by function in a table so I can recognise them in future lectures. Transcript: [paste the transcript]",
         tip="Use a transcript from your university's recording tool or a captioned talk. Check your university's rules before sharing lecture material with an AI tool.",
         pair=("Notetaking Trainer", "note-taking-trainer-ted/")),
    dict(id="l2", cat="listening", title="Compare my notes with the lecture",
         text="Here are the notes I took in a lecture: [paste your notes]. Here is the lecture transcript: [paste the transcript]. Compare my notes with the transcript. Tell me which main ideas and supporting details I missed, which of my notes are inaccurate, and one note-taking tip for next time. Do not rewrite my notes.",
         tip="Take your own notes first and do not look at the transcript until you have finished.",
         pair=("Notetaking Trainer", "note-taking-trainer-ted/")),
    dict(id="l3", cat="listening", title="Quiz me on the lecture",
         text="Use the transcript below to ask me five questions about the main ideas and one about a detail, one at a time. Wait for my answer each time, then tell me what I got right and what I missed. Do not show the answers first. Transcript: [paste the transcript]",
         tip="Answer from memory before you look back at your notes.",
         pair=("Dictogloss Trainer", "dictogloss/")),

    # ---------------------------------------------------------------- speaking
    dict(id="s1", cat="speaking", title="Seminar role-play",
         text="Act as a university tutor leading a seminar on [insert topic]. Ask me one open question at a time and wait for my reply. Then respond naturally to keep a short academic discussion going. After about five minutes, give me feedback on how well I agreed, disagreed and asked for clarification, and give me two phrases I could use next time.",
         tip="Use the voice mode of your AI app and speak your answers. You can also type them.",
         pair=("Speaking Fluency course", "general-english/speaking-fluency/"), voice=True),
    dict(id="s2", cat="speaking", title="Presentation Q&A practice",
         text="I am giving a 5-minute academic presentation. Here is my outline or script: [paste your outline or script]. Act as a critical audience member and ask me three difficult follow-up questions, one at a time. After each answer, give me feedback on how clear and persuasive I was, and suggest a stronger way to start my answer.",
         tip="Answer out loud and time yourself. Then say the improved answer again.",
         pair=None, voice=True),
    dict(id="s3", cat="speaking", title="Explain it to a classmate",
         text="Act as a classmate who has not studied [insert concept]. Ask me to explain it in simple English. Interrupt politely when something is unclear and ask me for an example. After the conversation, tell me which parts of my explanation were clear, which were confusing, and which key words I could use more precisely.",
         tip="If you cannot explain it simply, you probably need to revise it. That is useful to know before the exam.",
         pair=None, voice=True),

    # ---------------------------------------------------------------- sources
    dict(id="c1", cat="sources", title="Check my paraphrase",
         text="Compare my paraphrase with the original. Do not rewrite mine. Tell me (1) whether the meaning is the same, (2) whether it is too close to the original (copied phrases or the same sentence structure), and (3) which words or structures I should change. Then suggest one strategy, such as changing the word form or the sentence structure, so I can try again. Original: [paste the original]. My paraphrase: [paste your paraphrase]",
         tip="Copying phrases or structure is called patchwriting and counts as plagiarism. Change the structure, keep the meaning, and cite the source.",
         pair=("APA Trainer", "apa-citation-trainer/")),
    dict(id="c2", cat="sources", title="Check my APA citation",
         text="Act as an APA 7th referencing checker. Check the reference list entry and the in-text citation below. Tell me what is wrong and name the rule, but ask me to correct it before you show the right version. Reference list entry: [paste your reference]. In-text citation: [paste your citation]",
         tip="AI often gets reference details wrong. Always check with the APA Reference Guide or your university's guide.",
         pair=("APA Reference Guide", "apa-reference-guide/")),
    dict(id="c3", cat="sources", title="Use a source in my paragraph",
         text="Here is an idea from a source I have read: [paste the idea and the author and year]. Here is my own claim: [paste your claim]. Show me three ways to bring the source into my paragraph: a summary, a paraphrase and a short quotation, each with a different reporting verb. Use only the information I have given you. Do not invent any sources, authors, dates or page numbers. Tell me which way fits best and why.",
         tip="Check that every source in your work is real and that you have read it yourself.",
         pair=("APA Trainer", "apa-citation-trainer/")),

    # ---------------------------------------------------------------- planning
    dict(id="p1", cat="planning", title="Understand my assignment question",
         text="Help me understand my assignment question. Do not answer it. Identify (1) the task words (for example discuss, evaluate or compare), (2) the topic words, (3) any limiting words (time, place or group of people), and (4) the kind of structure the question expects. Then ask me three questions that will help me decide my position. The question: [paste the assignment question]",
         tip="Do this before you start reading. Check your understanding with your tutor if you are unsure.",
         pair=None),
    dict(id="p2", cat="planning", title="Turn feedback into a plan",
         text="My teacher gave me this feedback on my writing: [paste the feedback]. Do not rewrite my work. Explain each comment in simple words, tell me which skill is behind it, and give me a practice plan for this week with three tasks of about 15 minutes each.",
         tip="If a comment is still unclear, ask your teacher. The AI explains; your teacher decides.",
         pair=("Feedback-to-Mastery Coach", "feedback-coach/")),
    dict(id="p3", cat="planning", title="Plan an essay with me",
         text="Help me plan my essay, not write it. My question is: [paste the question]. Ask me questions, one at a time, to help me find my position, my three main points and the evidence I need for each. At the end, give me an outline template with blanks for me to complete myself.",
         tip="The outline stays yours. Fill the blanks in your own words.",
         pair=None),

    # ---------------------------------------------------------------- ielts
    dict(id="i1", cat="ielts", title="Writing Task 2 feedback",
         text="Act as an experienced IELTS Writing tutor. Here is a Task 2 question: [paste the question]. Here is my answer ([number] words): [paste your answer]. Do not rewrite my answer. Give feedback on the four criteria (Task Response, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy): one strength and one thing to improve for each, with examples quoted from my text. Give an approximate band range only, say that it is an estimate, and tell me the one change that would help most.",
         tip="AI estimates are not official IELTS scores. Use them to find weaknesses, not to predict your band.",
         pair=("IELTS Courses", "ielts-courses/")),
    dict(id="i2", cat="ielts", title="Speaking Part 2 practice",
         text="Act as an IELTS Speaking examiner. Give me a Part 2 cue card on [insert topic] and one minute to prepare. Then I will speak for up to two minutes. After that, ask me two follow-up questions in the style of Part 3. At the end, give me feedback on fluency and coherence, vocabulary, grammar and (if I used voice) pronunciation, with two things to improve.",
         tip="Official IELTS tasks and scores come only from an IELTS test centre. Use voice mode and speak your answers.",
         pair=("IELTS Mock Test", "ielts-mock-test/"), voice=True),
    dict(id="i3", cat="ielts", title="Plan a Task 2 answer",
         text="Give me three different positions I could take on this Task 2 question: [paste the question]. For each position, list two supporting ideas and one possible counter-argument. Do not write any full sentences that I could copy. I will turn the ideas into my own paragraphs.",
         tip="Choose the position you can support best, not the one that sounds most impressive.",
         pair=None),
]

# Shown on the home page strip, two at a time (4 pages). Keep them varied.
FEATURED = ["w2", "g1", "r1", "v1", "c1", "l2", "s1", "i1"]

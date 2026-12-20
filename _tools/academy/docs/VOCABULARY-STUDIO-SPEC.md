# Vocabulary Studio specification

Vocabulary Studio extends the stage 1 vocabulary notebook (same `vocab` table, same `/api/vocab` paths). It is not a
second system.

## Entry fields

| Field | Who writes it | Notes |
|---|---|---|
| `term` | student, or captured | 1–120 characters; captured terms are up to 6 words |
| `part_of_speech` | student or teacher list | noun, verb, adjective, adverb, phrase, phrasal verb, collocation, idiom, preposition, conjunction, other |
| `meaning` (definition) | student or teacher list | never generated; empty = "needs a definition" |
| `translation` | student | optional, 200 characters |
| `context` (original sentence) | captured automatically, or typed for words added by hand | captured sentences can't be edited |
| `example` | student | their own example sentence |
| `note` | student | |
| `course_id`, `lesson_id`, `activity_id` | captured | source course, lesson and reading activity; module comes from the lesson |
| `source` | system | `student` (typed), `reading` (captured), `teacher` (captured with a teacher definition) |
| `created_at`, `status`, schedule columns, review history | system | see SPACED-REPETITION-ALGORITHM.md |

## Capture from a reading passage

The student selects up to six words in a passage and chooses **Save word**. The app sends only
`{ activity_id, start, end }`. The server:
1. checks the student can open the lesson (published lesson and module, entitlement or preview, never demo content in
   production), the same rule as the lesson page;
2. takes the term and the sentence around it (at most 300 characters) from its own copy of the passage, so nothing the
   browser sends can put other text into the entry;
3. applies a teacher definition when the activity's `vocabulary` list has the same term (case and punctuation ignored);
4. checks for duplicates.

Words can also be added by hand on the Vocabulary Studio page or in the lesson's Notes tab (linked to the lesson).

## Duplicates

A word whose normalised form matches an existing entry returns `409 duplicate` with up to five matches. The app shows
the saved meaning and offers **Save as a separate entry**, which resends with `allow_duplicate: true`. This keeps
distinct meanings and contexts without silently creating copies.

## Incomplete definitions

Words with no definition are saved and marked **Needs a definition**. They're left out of definition flashcards and
multiple choice until the student adds one. A sentence flashcard still works if the sentence contains the word.

## Access changes (expired subscription, unpublished lesson)

Course-derived text is shown only while the student can open the lesson: the captured sentence and a teacher's
definition are hidden, the lesson link is removed, and the entry says the sentence returns with access. The student's
own fields (term, their definition, translation, example, notes) and review history are kept. The export file leaves
out captured sentences so protected passage text never leaves the service; it includes sentences the student typed.

## Teacher-approved vocabulary (optional manifest extension)

Backward compatible: older manifests and the Academy Studio import contract are unchanged, and the importer already
accepts extra `data` fields. The list is stored with the activity and is never sent to the lesson page (the public
activity allow-list doesn't include it).

```json
"data": {
  "passage": "…",
  "vocabulary": [
    { "term": "mitigate", "definition": "to make something bad less harmful or serious", "part_of_speech": "verb", "example": "Shade can mitigate a heatwave." }
  ]
}
```

Fields: `term` (required), `definition`, `part_of_speech`, `example`. A synthetic sample is in
`samples/vocabulary-manifest-sample.json` and passes a dry-run import (tested). Nothing in existing courses was
regenerated or changed.

## Flashcards

Three directions: word → definition, definition → word, sentence → word (cloze). Tap, click, Space or Enter shows the
answer; 1, 2 and 3 rate Again, Hard and Good. Each card shows the original sentence and source lesson when available.
Progress bar during the session and a summary at the end. Filters: course, module, due, difficult, new, learning,
mastered.

## Practice modes (no schedule change)

- **Multiple choice**: needs at least four entries with different definitions. Distractors are the student's own
  definitions; entries with the same definition or the same term are never used as distractors, so each question has one
  right answer. With fewer than four, the screen says how many more to save.
- **Words in context**: the student's sentence with the term blanked (case-insensitive, whole words, hyphens and spaces
  treated alike). Typed answers are compared after removing case, punctuation and curly quotes. Because more than one
  word can fit, **My answer was also right** lets the student mark their own answer.

## API

| Method and path | Purpose |
|---|---|
| `GET /api/vocab?q&filter&course&module` | list with counts, card status and filters |
| `POST /api/vocab` | add by hand, or capture with `activity_id, start, end` |
| `PATCH /api/vocab/:id` / `DELETE /api/vocab/:id` | edit / delete (deletes its review history too) |
| `GET /api/vocab/due?mode&filter&course&module&limit` | review queue |
| `POST /api/vocab/:id/review` | `{ rating, mode, token, reps }` |
| `GET /api/vocab/history?id` | daily review counts (30 days) and one card's history |
| `GET /api/vocab/practice?mode=mcq|context&count` | practice items |

Limits: 3,000 entries per student; rate limits on capture (120 per 10 minutes), edits (300), reviews (600) and practice
(120). Queries are bounded (`LIMIT`).

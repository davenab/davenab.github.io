# Spaced repetition in Vocabulary Studio

Code: `src/lib/srs.js` (pure functions with an explicit clock). API: `POST /api/vocab/:id/review` in `src/routes/learning.js`.
Tests: `tests/personalised-learning.test.mjs` ("SRS: …", "flashcards: …", "new cards are capped …").

## Card state (columns on `vocab`, migration 0004)

| Column | Meaning |
|---|---|
| `step` | Consecutive Good ratings, 0 to 4. Step 4 = mastered. |
| `reps` | Reviews applied. Also the optimistic lock for repeat protection. |
| `lapses` | Times the card was forgotten (Again) after it had reached step 1 or higher. |
| `last_rating` | `again`, `hard` or `good`. |
| `due_at` | Next review time (UTC ISO). `NULL` = new card, never reviewed. |
| `last_reviewed_at` | Time of the latest review. |

Status shown to students: **New** (`reps = 0`), **Learning** (`reps > 0` and `step < 4`), **Mastered** (`step = 4`).
**Difficult** = `lapses >= 2` or the latest rating was Again or Hard.
The older `status` column (new, learning, known) is kept in step for backward compatibility: a review sets it to
`learning`, or `known` once mastered.

## Rules

| Rating | New step | Next review |
|---|---|---|
| Again | 0 (lapses + 1 if step was above 0) | now + 10 minutes |
| Hard | unchanged | now + 1 day |
| Good | step + 1 (maximum 4) | now + 3, 7, 14 or 30 days for steps 1, 2, 3, 4 |

So Good climbs 3 → 7 → 14 → 30 days and then stays at 30. A forgotten card drops to step 0, so the next Good brings it
back after 3 days and it climbs the ladder again. There is no "ease factor": the ladder is fixed, readable and easy to
explain to students and teachers. Constants: `LADDER_DAYS`, `AGAIN_MINUTES`, `HARD_DAYS` in `srs.js`.

## Review queue (`GET /api/vocab/due`)

1. Due cards (`due_at <= now`): difficult cards first, then the most overdue.
2. Then new cards, up to the student's `new_cards_per_day` (learning profile, default 10, 0 to 30) minus new cards
   already introduced today.
3. Definition modes (word → definition, definition → word) skip cards with no definition; the sentence mode skips cards
   whose sentence doesn't contain the word. The response counts these as `unusable` so the screen can explain why.
4. Filters: `course`, `module`, and `filter = due | difficult | new | learning | mastered | all`.

## Repeat and stale protection

Each review request carries a client-made `token` and the `reps` value the card had when it was shown.
- The same token twice → the second request returns `repeated: true` and changes nothing (`UNIQUE(user_id, token)`).
- A different token with an older `reps` (for example a second tab) → `409 stale`; nothing changes.
- The update runs `WHERE reps = <shown reps>` and the history row is inserted in the same D1 batch only if that update
  happened, so a race between two devices can advance a card once at most.

## Cross-device persistence

All state lives in D1 against the user id; nothing is kept only in the browser. A second session sees the same schedule
straight away (tested).

## Testing with a controllable clock

The pure functions take `nowMs`. For API tests, the Worker honours an `x-test-clock` header **only** when
`ENVIRONMENT = "development"` and `TEST_CLOCK = "on"` (set in `.dev.vars` by `scripts/test-local.sh`). Staging and
production ignore the header, because neither variable combination exists there.

## Practice modes don't schedule

Multiple choice and words-in-context practice (`GET /api/vocab/practice`) never change `step`, `reps` or `due_at`.

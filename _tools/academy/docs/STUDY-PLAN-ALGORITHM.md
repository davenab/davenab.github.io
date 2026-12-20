# My IELTS Roadmap: study plan algorithm

Code: `src/lib/roadmap.js` (`cleanProfile`, `buildRoadmap`, `trackPlan`, `materialChange`), routes in
`src/routes/learning.js`. Deterministic: the same inputs and day always give the same plan (tested). No AI, no paid
service, no band predictions.

## Inputs

| Input | Source |
|---|---|
| Learning profile | `learning_profiles.profile` (validated by `cleanProfile`; every field optional) |
| Remaining lessons | Published lessons in published modules of published courses the student has opened (enrolled) and can access, not yet completed, in course order, most recently used course first (`remainingLessons` in `study.js`). Lessons without a time count as 15 minutes and are marked as an estimate. |
| Weak question types | `collectMistakes` performance: only categories rated *focus* or *developing*, which already needs at least 5 marked answers. Up to three, weakest first. |
| Open mistakes | Mistake Review items still marked open. |
| Vocabulary workload | Cards due now, new cards available, cards needing a definition (`vocabCounts`). |
| Scope | Skills of the published courses the student can open. Reading only → the plan is called "Reading study plan" and says it isn't a four-skill programme. |
| Timed assessments | None exist in the academy yet, so none are planned; the plan says so. |

## Daily budget

Each study day has `minutes_per_day` (10 to 240, default 30) on the student's study days (default Monday to Friday).

1. **Vocabulary review** (only if the student has saved words): `vocab_share` of the day (default 15%, 10–30%,
   minimum 5 minutes, maximum 30%). On the first day it rises towards 30% when many cards are already due
   (about 30 seconds a card). Each task states the card count and the new-card cap (`new_cards_per_day`, default 10).
2. **Mistake review**: the first study day of each week while open mistakes remain, about a minute a question,
   at most 15 minutes and 20% of the day.
3. **Targeted practice**: the second study day of each week, only when a weak question type exists. It points to a real
   lesson that contains that question type, at most 20 minutes and 25% of the day.
4. **Guided lessons**: fill the rest of the day in order. A lesson longer than the remaining time still goes on a day
   that has no lesson yet (if 10 minutes or more are left), so long lessons are never dropped.
5. **Revision / consolidation**: once lessons run out, study days become revision days (up to 20 before an exam date,
   otherwise 3).

The plan stops at the exam date, or after 26 weeks. Weeks start on Monday. The preview shows weekly workload by kind, the
first study days, the finish date for lessons, warnings and notes.

## Warnings and notes (never hidden)

- `deadline`: lessons that don't fit before the exam, with the count and the choices (more days, more time, choose lessons).
- `exam_past`, `no_lessons`, `reading_only`.
- `level_unknown`: current level not given. A diagnostic test isn't available yet, so no band is estimated.
- `no_assessments`, `no_vocab`, `needs_definition`, and one note per weak question type with its real percentage.

There is no band-to-hours formula and no promise of a band.

## Confirmation flow

- `POST /api/roadmap/draft` builds a plan and stores it as a **draft** (older undecided drafts are replaced).
  Optional `overrides` (minutes per day, days, exam date, vocabulary share, new cards per day) are the preview's Edit.
- `POST /api/roadmap/:id/confirm` makes it **active**; the previous active plan becomes **superseded** and stays as
  history. Overrides are saved to the learning profile only now.
- `POST /api/roadmap/:id/reject` marks the draft **rejected** (kept as history). An active plan stays active.
- Only an active plan drives "Today", the dashboard and progress.

## Adapting

`trackPlan` marks each task from real activity only:
- lesson: the lesson's progress is `completed`;
- vocabulary: at least the planned cards (capped at 10) were reviewed that day, or every due card was reviewed;
- mistake review: a mistake was marked that day, or no open mistakes remain;
- targeted practice: an attempt on that lesson that day;
- revision: any review or mistake mark that day.

Past days without completion are **missed**. When lessons are missed, when the profile's plan fields change
(`exam_date`, `minutes_per_day`, `days`, `vocab_share`, `new_cards_per_day`, priorities, weaknesses), or when the plan
ends, the roadmap suggests a new plan. The student sees the new draft and confirms it; nothing in the future schedule
changes without that. Completed lessons are never planned again, and every earlier plan stays in history.

## Timezone

The app sends the student's local date (`?today=YYYY-MM-DD`). The server accepts it only within one day of its own
UTC date; otherwise it uses UTC.

## Compatibility

`GET/PUT /api/plan` (stage 1 planner) still works unchanged for any client that uses it. The app's planner page now
uses the roadmap.

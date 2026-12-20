# Database migrations

- Files: `migrations/NNNN_name.sql`, applied in order by Wrangler, tracked in the `d1_migrations` table.
- Local: `npx wrangler d1 migrations apply davenab-academy-dev --local`
- Staging: `npx wrangler d1 migrations apply davenab-academy-staging --remote --env staging`
- Rules: never edit an applied migration; add a new file. Prefer additive changes (new columns with defaults, new tables).
  Before a destructive change on production, export first: `npx wrangler d1 export <db> --remote --output backup.sql`.
- `0001_init.sql` (20 Dec 2026): users, roles, sessions, tokens, rate limits, outbox; courses, modules, lessons,
  activities, resources, media; products, entitlements, subscriptions, payments, Stripe events; enrolments,
  lesson/activity progress, saved answers, attempts, notes, bookmarks, highlights, learning events; audit log, data requests.
- D1 enforces foreign keys: deleting a user cascades to their sessions, progress, notes, bookmarks, highlights,
  attempts and entitlements; payments keep the row with `user_id = NULL` for accounting.
- `0003_study_tools.sql` (20 Dec 2026, premium student experience, additive only): `mistake_status` (student's own
  open/reviewed/mastered mark per wrong question), `vocab` (vocabulary notebook), `study_settings` (study plan and
  learning preferences as JSON), `support_reports` (lesson issue reports). All user rows cascade on account deletion
  (reports keep the text with `user_id = NULL`). No existing table or column changes. Apply on staging with the
  command above before deploying this branch.
- `0004_personalised_learning.sql` (20 Dec 2026, personalised learning, additive only): new tables
  `learning_profiles`, `study_plans` (draft / active / rejected / superseded history) and `vocab_reviews` (review
  history, `UNIQUE(user_id, token)`); new `vocab` columns with defaults (`part_of_speech`, `translation`, `context`,
  `source`, `activity_id`, `step`, `reps`, `lapses`, `last_rating`, `due_at`, `last_reviewed_at`) and index `vocab_due`.
  Existing vocabulary rows become New cards with no schedule. Every new user row cascades on account deletion.
  - **Numbering:** this branch was made without access to the integration branch. If that branch already has a 0004,
    rename this file to the next free number before applying (the SQL doesn't depend on its number). Apply 0003 first.
  - **Apply:** `npx wrangler d1 migrations apply <db> --local` (tests), or `--remote --env staging` only with the owner's approval.
  - **Back up first** on any remote database: `npx wrangler d1 export <db> --remote --output before-0004.sql`.
  - **Recovery:** the migration only adds. If the app code must be rolled back, the older code ignores the new tables
    and columns, so no schema rollback is needed. To remove it completely on a copy, drop `vocab_reviews`,
    `study_plans` and `learning_profiles`, drop the `vocab_due` index, then drop the new `vocab` columns with
    `ALTER TABLE vocab DROP COLUMN …` (SQLite refuses to drop an indexed column, so the index goes first). Restore from the export if anything is uncertain. Don't run partial manual fixes on production.

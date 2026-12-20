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

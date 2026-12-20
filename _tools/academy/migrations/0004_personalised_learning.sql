-- 0004 (personalised learning, Dec 2026): learning profile, recommended study plans with confirmation,
-- Vocabulary Studio fields and spaced-repetition review history. Additive only: new tables and new nullable or
-- defaulted columns; existing rows keep working (old vocabulary rows become "new" cards with no schedule yet).
-- Numbering: if the integration branch already has a 0004, rename this file to the next free number before applying.
CREATE TABLE IF NOT EXISTS learning_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profile TEXT NOT NULL DEFAULT '{}',                   -- validated JSON (see src/lib/roadmap.js cleanProfile)
  completed_at TEXT,                                    -- onboarding finished
  skipped_at TEXT,                                      -- onboarding skipped ("do it later")
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS study_plans (               -- every generated plan is kept; only one is active
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,                                 -- draft | active | rejected | superseded
  reason TEXT NOT NULL DEFAULT 'new',                   -- new | regenerate | missed | profile_change
  inputs TEXT NOT NULL DEFAULT '{}',                    -- the settings and workloads the plan was built from
  plan TEXT NOT NULL DEFAULT '{}',                      -- the schedule snapshot (days and tasks)
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE INDEX IF NOT EXISTS study_plans_user ON study_plans(user_id, status, created_at);
ALTER TABLE vocab ADD COLUMN part_of_speech TEXT NOT NULL DEFAULT '';
ALTER TABLE vocab ADD COLUMN translation TEXT NOT NULL DEFAULT '';
ALTER TABLE vocab ADD COLUMN context TEXT NOT NULL DEFAULT '';          -- original sentence (course-derived when source = reading)
ALTER TABLE vocab ADD COLUMN source TEXT NOT NULL DEFAULT 'student';    -- student | reading | teacher
ALTER TABLE vocab ADD COLUMN activity_id TEXT;
ALTER TABLE vocab ADD COLUMN step INTEGER NOT NULL DEFAULT 0;           -- consecutive Good ratings (0..4)
ALTER TABLE vocab ADD COLUMN reps INTEGER NOT NULL DEFAULT 0;           -- reviews applied; also the optimistic lock
ALTER TABLE vocab ADD COLUMN lapses INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vocab ADD COLUMN last_rating TEXT;
ALTER TABLE vocab ADD COLUMN due_at TEXT;                               -- NULL = new card, never reviewed
ALTER TABLE vocab ADD COLUMN last_reviewed_at TEXT;
CREATE INDEX IF NOT EXISTS vocab_due ON vocab(user_id, due_at);
CREATE TABLE IF NOT EXISTS vocab_reviews (             -- review history, kept even when plans change
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vocab_id TEXT NOT NULL,
  token TEXT NOT NULL,                                  -- one row per review request; repeats are ignored
  rating TEXT NOT NULL,                                 -- again | hard | good
  mode TEXT NOT NULL,                                   -- w2d | d2w | context
  step_before INTEGER NOT NULL, step_after INTEGER NOT NULL,
  due_after TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  UNIQUE(user_id, token)
);
CREATE INDEX IF NOT EXISTS vocab_reviews_user ON vocab_reviews(user_id, reviewed_at);

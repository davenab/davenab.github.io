-- 0003 (premium student experience, Dec 2026): additive tables for the Mistake Review Centre, the vocabulary
-- notebook, the study planner and learning preferences, and lesson issue reports. No existing table changes.
CREATE TABLE IF NOT EXISTS mistake_status (            -- the student's own mark on a question they got wrong
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',                  -- open | reviewed | mastered
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, activity_id, question_id)
);
CREATE TABLE IF NOT EXISTS vocab (                     -- personal vocabulary notebook (private to the student)
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  term TEXT NOT NULL,
  meaning TEXT NOT NULL DEFAULT '',
  example TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  course_id TEXT,
  lesson_id TEXT,
  status TEXT NOT NULL DEFAULT 'new',                   -- new | learning | known
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS vocab_user ON vocab(user_id, updated_at);
CREATE TABLE IF NOT EXISTS study_settings (            -- study plan settings and learning preferences (JSON)
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT '{}',
  prefs TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS support_reports (           -- "Report a problem with this lesson" (read by staff; no email is sent)
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,                                   -- lesson | account | other
  course_id TEXT,
  lesson_id TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

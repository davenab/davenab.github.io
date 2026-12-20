-- DaveNab Academy: initial schema (D1 / SQLite). Apply with:
--   npx wrangler d1 migrations apply <db-name> [--local|--remote] --config _tools/academy/wrangler.toml
-- Times are ISO-8601 UTC strings. IDs are random text ids made by the Worker.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,            -- stored lower-case
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,           -- pbkdf2-sha256$iterations$salt$hash
  email_verified_at TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- active | disabled | deletion_requested | deleted
  terms_version TEXT, terms_accepted_at TEXT,
  prefs TEXT NOT NULL DEFAULT '{}',      -- communication / privacy preferences (JSON)
  onboarding TEXT NOT NULL DEFAULT '{}', -- optional onboarding answers (JSON)
  is_demo INTEGER NOT NULL DEFAULT 0,    -- 1 = development/staging demo account
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_login_at TEXT
);

CREATE TABLE user_roles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,                    -- student | admin | (later) teacher | editor
  PRIMARY KEY (user_id, role)
);

CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,              -- SHA-256 of the cookie token; the token itself is never stored
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, last_seen_at TEXT NOT NULL,
  ua TEXT
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                    -- verify_email | reset_password | change_email
  data TEXT, expires_at TEXT NOT NULL, used_at TEXT
);

CREATE TABLE rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL);

CREATE TABLE email_outbox (
  id TEXT PRIMARY KEY, to_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued'  -- queued | sent | failed | dev_only
);

-- ---------- content ----------
CREATE TABLE courses (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', cover_url TEXT, category TEXT NOT NULL DEFAULT 'general',
  level TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', -- draft | published | archived
  is_free INTEGER NOT NULL DEFAULT 0, is_demo INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, published_at TEXT
);
CREATE TABLE modules (
  id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  slug TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft',
  UNIQUE(course_id, slug)
);
CREATE TABLE lessons (
  id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  slug TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft',
  is_preview INTEGER NOT NULL DEFAULT 0, est_minutes INTEGER NOT NULL DEFAULT 0,
  content_version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL,
  UNIQUE(course_id, slug)
);
CREATE INDEX lessons_module ON lessons(module_id, sort);
CREATE TABLE activities (
  id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  slug TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL DEFAULT '{}', -- JSON; answer keys stay server-side
  content_hash TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1,
  required INTEGER NOT NULL DEFAULT 0,
  UNIQUE(lesson_id, slug)
);
CREATE TABLE resources (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL, lesson_id TEXT REFERENCES lessons(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'worksheet', file_key TEXT, mime TEXT, size INTEGER,
  access TEXT NOT NULL DEFAULT 'entitled',  -- free | registered | entitled
  watermark INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', created_at TEXT NOT NULL
);
CREATE TABLE media (               -- private files (video, audio, captions, slides) kept in R2
  id TEXT PRIMARY KEY, file_key TEXT NOT NULL UNIQUE, mime TEXT NOT NULL, size INTEGER,
  course_id TEXT REFERENCES courses(id) ON DELETE CASCADE, created_at TEXT NOT NULL
);

-- ---------- commerce ----------
CREATE TABLE products (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,                -- course | bundle | academy
  billing TEXT NOT NULL DEFAULT 'subscription', -- subscription | one_time
  stripe_price_id TEXT, status TEXT NOT NULL DEFAULT 'draft', access_days INTEGER, created_at TEXT NOT NULL
);
CREATE TABLE product_courses (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, course_id)
);
CREATE TABLE entitlements (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,               -- course | product | academy
  course_id TEXT REFERENCES courses(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  source TEXT NOT NULL,              -- purchase | subscription | manual | complimentary | promotional
  status TEXT NOT NULL DEFAULT 'active', -- active | revoked | expired
  starts_at TEXT NOT NULL, ends_at TEXT,
  stripe_subscription_id TEXT, granted_by TEXT, note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX entitlements_user ON entitlements(user_id, status);
CREATE TABLE billing_customers (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, stripe_customer_id TEXT UNIQUE);
CREATE TABLE subscriptions (
  stripe_subscription_id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT, status TEXT NOT NULL, current_period_end TEXT, cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE payments (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL, stripe_object_id TEXT UNIQUE,
  amount INTEGER, currency TEXT, status TEXT, description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE stripe_events (id TEXT PRIMARY KEY, type TEXT NOT NULL, received_at TEXT NOT NULL, status TEXT NOT NULL);

-- ---------- learning ----------
CREATE TABLE enrolments (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  enrolled_at TEXT NOT NULL, last_lesson_id TEXT, last_accessed_at TEXT,
  PRIMARY KEY (user_id, course_id)
);
CREATE TABLE lesson_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started',  -- started | in_progress | completed
  media_activity_id TEXT, position_sec REAL NOT NULL DEFAULT 0,
  engaged_sec INTEGER NOT NULL DEFAULT 0,  -- recorded engagement (heartbeats while playing/active), not an estimate
  started_at TEXT NOT NULL, updated_at TEXT NOT NULL, completed_at TEXT,
  PRIMARY KEY (user_id, lesson_id)
);
CREATE TABLE activity_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  completed_at TEXT NOT NULL, PRIMARY KEY (user_id, activity_id)
);
CREATE TABLE saved_answers (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  answers TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, activity_id)
);
CREATE TABLE quiz_attempts (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  activity_version INTEGER NOT NULL, answers TEXT NOT NULL, score INTEGER NOT NULL, max_score INTEGER NOT NULL,
  submitted_at TEXT NOT NULL
);
CREATE INDEX attempts_user ON quiz_attempts(user_id, activity_id);
CREATE TABLE notes (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL, lesson_id TEXT NOT NULL, activity_id TEXT, video_ts REAL,
  body TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX notes_user ON notes(user_id, course_id);
CREATE TABLE bookmarks (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL, lesson_id TEXT NOT NULL, activity_id TEXT NOT NULL DEFAULT '', video_ts INTEGER NOT NULL DEFAULT -1,
  label TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
  UNIQUE(user_id, lesson_id, activity_id, video_ts)
);
CREATE TABLE highlights (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  passage_hash TEXT NOT NULL,        -- highlight only shows on the exact passage text it was made on
  start_offset INTEGER NOT NULL, end_offset INTEGER NOT NULL, quote TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#FFFF00', created_at TEXT NOT NULL
);
CREATE INDEX highlights_user ON highlights(user_id, activity_id);
CREATE TABLE learning_events (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL, course_id TEXT NOT NULL, lesson_id TEXT NOT NULL, kind TEXT NOT NULL,
  engaged_sec INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, lesson_id, kind)
);

-- ---------- operations ----------
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, actor_id TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT,
  detail TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE INDEX audit_time ON audit_log(created_at);
CREATE TABLE data_requests (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL, resolved_at TEXT
);

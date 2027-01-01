-- davenab-mail (D1). Private data: this database only. Apply once; safe to re-run.
CREATE TABLE IF NOT EXISTS contacts (
  email TEXT PRIMARY KEY,               -- trimmed, lower-case
  hash TEXT NOT NULL DEFAULT '',        -- SHA-256 of the address, to match suppressions
  id TEXT NOT NULL UNIQUE,              -- random; used in links instead of the address
  historic INTEGER NOT NULL DEFAULT 0,  -- 1 = on the imported introduction list
  news TEXT NOT NULL DEFAULT 'none',    -- none | pending | active | unsub  (only double opt-in sets active)
  interests TEXT NOT NULL DEFAULT '[]',
  course_news INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT '',      -- import file label or signup form
  created_at TEXT NOT NULL,
  doi_sent_at TEXT,
  confirmed_at TEXT,                    -- consent record: when they clicked the confirmation
  consent_version TEXT,
  welcome TEXT NOT NULL DEFAULT '',     -- '' | due | sent
  confirm_due TEXT NOT NULL DEFAULT '', -- 'due' = confirmation waiting for room
  doi_count INTEGER NOT NULL DEFAULT 0  -- unanswered confirmation emails
);
CREATE INDEX IF NOT EXISTS contacts_news ON contacts (news);
-- Kept even if a contact is deleted: only a hash of the address.
CREATE TABLE IF NOT EXISTS suppressions (hash TEXT PRIMARY KEY, reason TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS contacts_hash ON contacts (hash);
-- One row per recipient per campaign: the primary key is what stops a second send.
CREATE TABLE IF NOT EXISTS sends (campaign TEXT NOT NULL, contact TEXT NOT NULL, batch TEXT NOT NULL, PRIMARY KEY (campaign, contact));
CREATE INDEX IF NOT EXISTS sends_batch ON sends (batch);
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,                  -- campaign:day, so one batch per campaign per day
  campaign TEXT NOT NULL, day TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,                 -- planned | imported | sending | sent | cancelled
  list_id INTEGER, brevo_id INTEGER, quota_id INTEGER,
  created_at TEXT NOT NULL, sent_at TEXT,
  stats TEXT NOT NULL DEFAULT '{}'
);
-- Every DaveNab send, so the limit can be counted over the last 24 hours.
CREATE TABLE IF NOT EXISTS quota (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, n INTEGER NOT NULL, kind TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS quota_at ON quota (at);
CREATE TABLE IF NOT EXISTS auth_fail (ip TEXT NOT NULL, at INTEGER NOT NULL);  -- wrong admin passwords (hashed IP)
CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,                  -- intro-2027 | ewd-2027-w01 | launch-<course>
  kind TEXT NOT NULL,                   -- intro | news | launch
  week INTEGER, send_date TEXT,
  subject TEXT NOT NULL, preview TEXT NOT NULL DEFAULT '',
  html TEXT NOT NULL, block TEXT NOT NULL DEFAULT 'none',
  override TEXT,                        -- owner's replacement for the course block ('' = remove it)
  topic TEXT NOT NULL DEFAULT '', interests TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL,                 -- scheduled | sending | sent | draft | skipped
  version TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, level TEXT NOT NULL, msg TEXT NOT NULL);

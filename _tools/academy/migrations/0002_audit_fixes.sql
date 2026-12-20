-- 0002 (independent audit, Dec 2026): Stripe event ordering, administrator two-factor sign-in.
ALTER TABLE subscriptions ADD COLUMN last_event_created INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN totp_secret TEXT;          -- base32 TOTP secret; NULL = two-factor not set up
ALTER TABLE users ADD COLUMN totp_enabled_at TEXT;
CREATE TABLE IF NOT EXISTS recovery_codes (
  code_hash TEXT PRIMARY KEY,                           -- SHA-256 of a one-time recovery code
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  used_at TEXT
);
CREATE TABLE IF NOT EXISTS login_challenges (           -- password accepted, second step pending (5 minutes)
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE sessions ADD COLUMN mfa INTEGER NOT NULL DEFAULT 0;   -- 1 = signed in with the second step

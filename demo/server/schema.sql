CREATE TABLE IF NOT EXISTS demo_session (
  id TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  token TEXT NOT NULL,
  expires INTEGER NOT NULL,
  polled INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  registered INTEGER NOT NULL DEFAULT 0,
  challenge TEXT,
  digest TEXT,
  code_expires INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0,
  mode TEXT
);
CREATE INDEX IF NOT EXISTS demo_session_expiry ON demo_session(expires);
CREATE UNIQUE INDEX IF NOT EXISTS demo_session_challenge ON demo_session(challenge);

CREATE TABLE IF NOT EXISTS demo_quota (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  visitor TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS demo_quota_window ON demo_quota(kind, created, visitor);
CREATE INDEX IF NOT EXISTS demo_quota_expiry ON demo_quota(created);

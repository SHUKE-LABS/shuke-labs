-- D1 schema for the generic product-comments Worker.
-- Comment rows are public immediately after a successful submit. `expires_at`
-- is set at creation and is used by the hourly scheduled cleanup.
CREATE TABLE IF NOT EXISTS comments (
  id           TEXT NOT NULL PRIMARY KEY,
  slug         TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  body         TEXT NOT NULL,
  handled_at   TEXT,
  issue_url    TEXT
);

CREATE INDEX IF NOT EXISTS idx_comments_slug_created
  ON comments (slug, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_handled
  ON comments (handled_at, created_at);

-- A manually deleted comment leaves a bounded audit record. Its expiry is
-- copied from the comment, so the moderation copy cannot outlive the original
-- 30-day retention window.
CREATE TABLE IF NOT EXISTS moderation_log (
  comment_id  TEXT NOT NULL PRIMARY KEY,
  slug        TEXT NOT NULL,
  reason      TEXT NOT NULL,
  deleted_at  TEXT NOT NULL,
  deleted_text TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_moderation_log_deleted
  ON moderation_log (deleted_at);

-- One fixed UTC-hour bucket per salted IP hash. The Worker reserves a slot
-- with one atomic UPSERT statement; raw IP addresses are never stored.
CREATE TABLE IF NOT EXISTS rate_limits (
  scope TEXT NOT NULL,
  hour  TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, hour)
);

CREATE TABLE IF NOT EXISTS activity_comment (
  id text PRIMARY KEY,
  activity_id text NOT NULL REFERENCES garmin_activity (id) ON DELETE RESTRICT,
  author_user_id text NOT NULL,
  author_role text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS activity_comment_activity_created_at
  ON activity_comment (activity_id, created_at);
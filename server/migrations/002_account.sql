CREATE TABLE IF NOT EXISTS account (
  id text PRIMARY KEY,
  login text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL,
  athlete_id text,
  time_zone text NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_session (
  token text PRIMARY KEY,
  account_id text NOT NULL REFERENCES account (id),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS garmin_connection (
  athlete_id text PRIMARY KEY REFERENCES athlete (id),
  status text NOT NULL,
  connected_at timestamptz,
  garmin_user_id text UNIQUE,
  access_token text,
  refresh_token text
);

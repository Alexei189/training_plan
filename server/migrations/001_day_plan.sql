CREATE TABLE IF NOT EXISTS schema_migrations (
  id text PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS day_plan (
  athlete_id text NOT NULL,
  date text NOT NULL,
  workout_name text NOT NULL,
  plan jsonb NOT NULL,
  PRIMARY KEY (athlete_id, date)
);

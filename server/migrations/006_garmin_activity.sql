CREATE TABLE IF NOT EXISTS garmin_activity (
  id text PRIMARY KEY,
  athlete_id text NOT NULL REFERENCES athlete (id),
  started_at timestamptz NOT NULL,
  local_date date NOT NULL,
  duration_seconds double precision,
  distance_meters double precision,
  average_pace_sec_per_km double precision,
  average_power_watts double precision,
  average_heart_rate double precision,
  received_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS garmin_activity_athlete_local_date
  ON garmin_activity (athlete_id, local_date);

CREATE TABLE IF NOT EXISTS garmin_sync (
  athlete_id text PRIMARY KEY REFERENCES athlete (id),
  last_successful_sync_at timestamptz
);

CREATE TABLE IF NOT EXISTS garmin_sync_log (
  athlete_id text NOT NULL REFERENCES athlete (id),
  local_date date NOT NULL,
  success boolean NOT NULL,
  at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS garmin_sync_log_athlete_local_date
  ON garmin_sync_log (athlete_id, local_date);
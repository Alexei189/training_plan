CREATE TABLE IF NOT EXISTS garmin_wellness (
  athlete_id text NOT NULL REFERENCES athlete (id),
  local_date date NOT NULL,
  resting_heart_rate double precision,
  hrv_last_night double precision,
  sleep_duration_seconds double precision,
  body_battery_morning double precision,
  training_readiness_score double precision,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (athlete_id, local_date)
);

CREATE INDEX IF NOT EXISTS garmin_wellness_athlete_local_date
  ON garmin_wellness (athlete_id, local_date);
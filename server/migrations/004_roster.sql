CREATE TABLE IF NOT EXISTS athlete (
  id text PRIMARY KEY,
  full_name text NOT NULL,
  time_zone text NOT NULL
);

CREATE TABLE IF NOT EXISTS coach_athlete (
  coach_id text NOT NULL REFERENCES account (id),
  athlete_id text NOT NULL REFERENCES athlete (id),
  PRIMARY KEY (coach_id, athlete_id),
  UNIQUE (athlete_id)
);

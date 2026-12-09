ALTER TABLE day_plan
  ADD COLUMN IF NOT EXISTS day_kind text NOT NULL DEFAULT 'workout';

ALTER TABLE day_plan
  DROP CONSTRAINT IF EXISTS day_plan_day_kind_check;

ALTER TABLE day_plan
  ADD CONSTRAINT day_plan_day_kind_check CHECK (day_kind IN ('workout', 'rest'));
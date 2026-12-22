import type { PgPool } from "./db";

export type WellnessDay = {
  athleteId: string;
  localDate: string;
  restingHeartRate: number | null;
  hrvLastNight: number | null;
  sleepDurationSeconds: number | null;
  bodyBatteryMorning: number | null;
  trainingReadinessScore: number | null;
  receivedAt: string;
};

export type WellnessStore = {
  upsert(day: WellnessDay): Promise<WellnessDay>;
  listByAthletePeriod(
    athleteId: string,
    from: string,
    to: string,
  ): Promise<WellnessDay[]>;
};

function readIso(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }

  return null;
}

function readLocalDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  return value;
}

function readNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return value;
}

function copyWellnessDay(day: WellnessDay): WellnessDay {
  return { ...day };
}

function rowToWellnessDay(row: Record<string, unknown>): WellnessDay | null {
  const athleteId = row.athlete_id;
  const localDate = readLocalDate(row.local_date);
  const receivedAt = readIso(row.received_at);

  if (typeof athleteId !== "string" || !localDate || !receivedAt) {
    return null;
  }

  return {
    athleteId,
    localDate,
    restingHeartRate: readNullableNumber(row.resting_heart_rate),
    hrvLastNight: readNullableNumber(row.hrv_last_night),
    sleepDurationSeconds: readNullableNumber(row.sleep_duration_seconds),
    bodyBatteryMorning: readNullableNumber(row.body_battery_morning),
    trainingReadinessScore: readNullableNumber(row.training_readiness_score),
    receivedAt,
  };
}

function compareByLocalDateDesc(left: WellnessDay, right: WellnessDay): number {
  return right.localDate.localeCompare(left.localDate);
}

export type MemoryWellnessStore = WellnessStore & {
  reset(): void;
};

export function createMemoryWellnessStore(): MemoryWellnessStore {
  const rows = new Map<string, WellnessDay>();

  function key(athleteId: string, localDate: string): string {
    return `${athleteId}\0${localDate}`;
  }

  return {
    reset() {
      rows.clear();
    },

    async upsert(day) {
      const stored = copyWellnessDay(day);
      rows.set(key(day.athleteId, day.localDate), stored);
      return copyWellnessDay(stored);
    },

    async listByAthletePeriod(athleteId, from, to) {
      const listed: WellnessDay[] = [];

      for (const day of rows.values()) {
        if (
          day.athleteId === athleteId &&
          day.localDate >= from &&
          day.localDate <= to
        ) {
          listed.push(copyWellnessDay(day));
        }
      }

      listed.sort(compareByLocalDateDesc);
      return listed;
    },
  };
}

export function createPgWellnessStore(pool: PgPool): WellnessStore {
  return {
    async upsert(day) {
      await pool.query(
        `INSERT INTO garmin_wellness (
           athlete_id, local_date,
           resting_heart_rate, hrv_last_night, sleep_duration_seconds,
           body_battery_morning, training_readiness_score, received_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (athlete_id, local_date) DO UPDATE SET
           resting_heart_rate = EXCLUDED.resting_heart_rate,
           hrv_last_night = EXCLUDED.hrv_last_night,
           sleep_duration_seconds = EXCLUDED.sleep_duration_seconds,
           body_battery_morning = EXCLUDED.body_battery_morning,
           training_readiness_score = EXCLUDED.training_readiness_score,
           received_at = EXCLUDED.received_at`,
        [
          day.athleteId,
          day.localDate,
          day.restingHeartRate,
          day.hrvLastNight,
          day.sleepDurationSeconds,
          day.bodyBatteryMorning,
          day.trainingReadinessScore,
          day.receivedAt,
        ],
      );

      return copyWellnessDay(day);
    },

    async listByAthletePeriod(athleteId, from, to) {
      const result = await pool.query(
        `SELECT athlete_id, local_date,
                resting_heart_rate, hrv_last_night, sleep_duration_seconds,
                body_battery_morning, training_readiness_score, received_at
         FROM garmin_wellness
         WHERE athlete_id = $1 AND local_date >= $2 AND local_date <= $3
         ORDER BY local_date DESC`,
        [athleteId, from, to],
      );

      const listed: WellnessDay[] = [];

      for (const row of result.rows) {
        const day = rowToWellnessDay(row);

        if (day) {
          listed.push(day);
        }
      }

      return listed;
    },
  };
}
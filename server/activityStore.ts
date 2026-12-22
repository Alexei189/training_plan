import type { PgPool } from "./db";

export type Activity = {
  id: string;
  athleteId: string;
  startedAt: string;
  localDate: string;
  durationSeconds: number | null;
  distanceMeters: number | null;
  averagePaceSecPerKm: number | null;
  averagePowerWatts: number | null;
  averageHeartRate: number | null;
  receivedAt: string;
};

export type ActivityStore = {
  upsert(activity: Activity): Promise<Activity>;
  listByAthletePeriod(
    athleteId: string,
    from: string,
    to: string,
  ): Promise<Activity[]>;
  findAthleteId(activityId: string): Promise<string | null>;
  getSync(athleteId: string): Promise<{
    lastSuccessfulSyncAt: string | null;
  }>;
  markSyncSuccess(athleteId: string, at: string): Promise<void>;
  appendSyncLog(
    athleteId: string,
    localDate: string,
    success: boolean,
    at: string,
  ): Promise<void>;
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

function copyActivity(activity: Activity): Activity {
  return { ...activity };
}

function rowToActivity(row: Record<string, unknown>): Activity | null {
  const id = row.id;
  const athleteId = row.athlete_id;
  const startedAt = readIso(row.started_at);
  const localDate = readLocalDate(row.local_date);
  const receivedAt = readIso(row.received_at);

  if (
    typeof id !== "string" ||
    typeof athleteId !== "string" ||
    !startedAt ||
    !localDate ||
    !receivedAt
  ) {
    return null;
  }

  return {
    id,
    athleteId,
    startedAt,
    localDate,
    durationSeconds: readNullableNumber(row.duration_seconds),
    distanceMeters: readNullableNumber(row.distance_meters),
    averagePaceSecPerKm: readNullableNumber(row.average_pace_sec_per_km),
    averagePowerWatts: readNullableNumber(row.average_power_watts),
    averageHeartRate: readNullableNumber(row.average_heart_rate),
    receivedAt,
  };
}

function compareByStartedAtDesc(left: Activity, right: Activity): number {
  return Date.parse(right.startedAt) - Date.parse(left.startedAt);
}

export type MemoryActivityStore = ActivityStore & {
  reset(): void;
};

export function createMemoryActivityStore(): MemoryActivityStore {
  const rows = new Map<string, Activity>();
  const syncAt = new Map<string, string>();

  return {
    reset() {
      rows.clear();
      syncAt.clear();
    },
    async upsert(activity) {
      const stored = copyActivity(activity);
      rows.set(activity.id, stored);
      return copyActivity(stored);
    },

    async listByAthletePeriod(athleteId, from, to) {
      const listed: Activity[] = [];

      for (const activity of rows.values()) {
        if (
          activity.athleteId === athleteId &&
          activity.localDate >= from &&
          activity.localDate <= to
        ) {
          listed.push(copyActivity(activity));
        }
      }

      listed.sort(compareByStartedAtDesc);
      return listed;
    },

    async findAthleteId(activityId) {
      return rows.get(activityId)?.athleteId ?? null;
    },

    async getSync(athleteId) {
      return {
        lastSuccessfulSyncAt: syncAt.get(athleteId) ?? null,
      };
    },

    async markSyncSuccess(athleteId, at) {
      syncAt.set(athleteId, at);
    },

    async appendSyncLog() {
      // Журнал в памяти тестами не проверяется; контракт покрыт в PostgreSQL.
    },
  };
}

export function createPgActivityStore(pool: PgPool): ActivityStore {
  return {
    async upsert(activity) {
      await pool.query(
        `INSERT INTO garmin_activity (
           id, athlete_id, started_at, local_date,
           duration_seconds, distance_meters, average_pace_sec_per_km,
           average_power_watts, average_heart_rate, received_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           athlete_id = EXCLUDED.athlete_id,
           started_at = EXCLUDED.started_at,
           local_date = EXCLUDED.local_date,
           duration_seconds = EXCLUDED.duration_seconds,
           distance_meters = EXCLUDED.distance_meters,
           average_pace_sec_per_km = EXCLUDED.average_pace_sec_per_km,
           average_power_watts = EXCLUDED.average_power_watts,
           average_heart_rate = EXCLUDED.average_heart_rate,
           received_at = EXCLUDED.received_at`,
        [
          activity.id,
          activity.athleteId,
          activity.startedAt,
          activity.localDate,
          activity.durationSeconds,
          activity.distanceMeters,
          activity.averagePaceSecPerKm,
          activity.averagePowerWatts,
          activity.averageHeartRate,
          activity.receivedAt,
        ],
      );

      return copyActivity(activity);
    },

    async listByAthletePeriod(athleteId, from, to) {
      const result = await pool.query(
        `SELECT id, athlete_id, started_at, local_date,
                duration_seconds, distance_meters, average_pace_sec_per_km,
                average_power_watts, average_heart_rate, received_at
         FROM garmin_activity
         WHERE athlete_id = $1 AND local_date >= $2 AND local_date <= $3
         ORDER BY started_at DESC`,
        [athleteId, from, to],
      );

      const listed: Activity[] = [];

      for (const row of result.rows) {
        const activity = rowToActivity(row);

        if (activity) {
          listed.push(activity);
        }
      }

      return listed;
    },

    async findAthleteId(activityId) {
      const result = await pool.query(
        "SELECT athlete_id FROM garmin_activity WHERE id = $1",
        [activityId],
      );
      const athleteId = result.rows[0]?.athlete_id;

      return typeof athleteId === "string" ? athleteId : null;
    },

    async getSync(athleteId) {
      const result = await pool.query(
        "SELECT last_successful_sync_at FROM garmin_sync WHERE athlete_id = $1",
        [athleteId],
      );
      const lastSuccessfulSyncAt = readIso(result.rows[0]?.last_successful_sync_at);

      return { lastSuccessfulSyncAt };
    },

    async markSyncSuccess(athleteId, at) {
      await pool.query(
        `INSERT INTO garmin_sync (athlete_id, last_successful_sync_at)
         VALUES ($1, $2)
         ON CONFLICT (athlete_id) DO UPDATE SET
           last_successful_sync_at = EXCLUDED.last_successful_sync_at`,
        [athleteId, at],
      );
    },

    async appendSyncLog(athleteId, localDate, success, at) {
      await pool.query(
        `INSERT INTO garmin_sync_log (athlete_id, local_date, success, at)
         VALUES ($1, $2, $3, $4)`,
        [athleteId, localDate, success, at],
      );
    },
  };
}
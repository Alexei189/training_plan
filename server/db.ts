import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

import type { DayKind, DayStore, ListedDay, Plan, StoredDay } from "./dayStore";

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

type QueryResult = {
  rowCount: number | null;
  rows: Array<Record<string, unknown>>;
};

type PgClient = {
  query: (sql: string, params?: unknown[]) => Promise<QueryResult>;
  release: () => void;
};

export type PgPool = {
  connect: () => Promise<PgClient>;
  query: (sql: string, params?: unknown[]) => Promise<QueryResult>;
  end: () => Promise<void>;
};

export function readDatabaseUrl(value: string | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const databaseUrl = value.trim();

  if (!databaseUrl) {
    return null;
  }

  try {
    const url = new URL(databaseUrl);

    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
      return null;
    }

    if (!url.hostname) {
      return null;
    }

    return databaseUrl;
  } catch {
    return null;
  }
}

export function databaseName(databaseUrl: string): string {
  return decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ""));
}

export function createPgPool(databaseUrl: string): PgPool {
  return new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 3000,
  });
}

function readStoredPlan(value: unknown): Plan {
  let source = value;

  if (typeof source === "string") {
    try {
      source = JSON.parse(source) as unknown;
    } catch {
      return {};
    }
  }

  if (typeof source !== "object" || source === null || Array.isArray(source)) {
    return {};
  }

  const plan: Plan = {};

  for (const [key, item] of Object.entries(source)) {
    if (key === "workoutName" || key === "athleteId" || typeof item !== "string") {
      continue;
    }

    plan[key] = item;
  }

  return plan;
}

function readStoredDayKind(value: unknown): DayKind {
  return value === "rest" ? "rest" : "workout";
}

export async function migrate(pool: PgPool): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY)");

    const files = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const applied = await client.query("SELECT id FROM schema_migrations WHERE id = $1", [file]);

      if ((applied.rowCount ?? 0) > 0) {
        continue;
      }

      const sql = readFileSync(path.join(migrationsDir, file), "utf8");

      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    client.release();
  }
}

export function createPgStore(pool: PgPool): DayStore {
  return {
    async get(athleteId, date) {
      const result = await pool.query(
        "SELECT workout_name, plan, day_kind FROM day_plan WHERE athlete_id = $1 AND date = $2",
        [athleteId, date],
      );
      const row = result.rows[0];

      if (!row) {
        return null;
      }

      return {
        workoutName: typeof row.workout_name === "string" ? row.workout_name : "",
        plan: readStoredPlan(row.plan),
        dayKind: readStoredDayKind(row.day_kind),
      };
    },

    async set(athleteId, date, day: StoredDay) {
      await pool.query(
        `INSERT INTO day_plan (athlete_id, date, workout_name, plan, day_kind)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (athlete_id, date)
         DO UPDATE SET
           workout_name = EXCLUDED.workout_name,
           plan = EXCLUDED.plan,
           day_kind = EXCLUDED.day_kind`,
        [athleteId, date, day.workoutName, JSON.stringify(day.plan), day.dayKind],
      );
    },

    async list(athleteId, from, to) {
      const result = await pool.query(
        `SELECT date, workout_name, plan, day_kind
         FROM day_plan
         WHERE athlete_id = $1 AND date >= $2 AND date <= $3
         ORDER BY date DESC`,
        [athleteId, from, to],
      );

      return result.rows.flatMap((row) => {
        if (typeof row.date !== "string") {
          return [];
        }

        const day: ListedDay = {
          date: row.date,
          workoutName: typeof row.workout_name === "string" ? row.workout_name : "",
          plan: readStoredPlan(row.plan),
          dayKind: readStoredDayKind(row.day_kind),
        };

        return [day];
      });
    },
  };
}

import type { PgPool } from "./db";

export type GarminConnectionStatus = "disconnected" | "connected";

export type GarminConnection = {
  athleteId: string;
  status: GarminConnectionStatus;
  connectedAt: string | null;
};

export type GarminConnectionStore = {
  get(athleteId: string): Promise<GarminConnection>;
  findAthleteIdByGarminUserId(garminUserId: string): Promise<string | null>;
  connect(
    athleteId: string,
    connectedAt: string,
    garminUserId: string,
  ): Promise<GarminConnection>;
  disconnect(athleteId: string): Promise<GarminConnection>;
};

type StoredConnection = {
  status: GarminConnectionStatus;
  connectedAt: string | null;
  garminUserId: string | null;
};

function disconnected(athleteId: string): GarminConnection {
  return {
    athleteId,
    status: "disconnected",
    connectedAt: null,
  };
}

function toPublic(athleteId: string, stored: StoredConnection | undefined): GarminConnection {
  if (!stored || stored.status !== "connected" || !stored.connectedAt) {
    return disconnected(athleteId);
  }

  return {
    athleteId,
    status: "connected",
    connectedAt: stored.connectedAt,
  };
}

function readIso(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }

  return null;
}

function readStatus(value: unknown): GarminConnectionStatus {
  return value === "connected" ? "connected" : "disconnected";
}

export function createMemoryGarminConnection(): GarminConnectionStore {
  const rows = new Map<string, StoredConnection>();

  return {
    async get(athleteId) {
      return toPublic(athleteId, rows.get(athleteId));
    },

    async findAthleteIdByGarminUserId(garminUserId) {
      for (const [athleteId, stored] of rows) {
        if (stored.garminUserId === garminUserId) {
          return athleteId;
        }
      }

      return null;
    },

    async connect(athleteId, connectedAt, garminUserId) {
      const current = rows.get(athleteId);

      if (current?.status === "connected" && current.connectedAt) {
        return toPublic(athleteId, current);
      }

      const stored: StoredConnection = {
        status: "connected",
        connectedAt,
        garminUserId,
      };
      rows.set(athleteId, stored);
      return toPublic(athleteId, stored);
    },

    async disconnect(athleteId) {
      const current = rows.get(athleteId);
      rows.set(athleteId, {
        status: "disconnected",
        connectedAt: null,
        garminUserId: current?.garminUserId ?? null,
      });
      return disconnected(athleteId);
    },
  };
}

async function readPgConnection(pool: PgPool, athleteId: string): Promise<GarminConnection> {
  const result = await pool.query(
    "SELECT status, connected_at FROM garmin_connection WHERE athlete_id = $1",
    [athleteId],
  );
  const row = result.rows[0];

  if (!row) {
    return disconnected(athleteId);
  }

  return toPublic(athleteId, {
    status: readStatus(row.status),
    connectedAt: readIso(row.connected_at),
    garminUserId: null,
  });
}

export function createPgGarminConnection(pool: PgPool): GarminConnectionStore {
  return {
    async get(athleteId) {
      return readPgConnection(pool, athleteId);
    },

    async findAthleteIdByGarminUserId(garminUserId) {
      const result = await pool.query(
        "SELECT athlete_id FROM garmin_connection WHERE garmin_user_id = $1",
        [garminUserId],
      );
      const athleteId = result.rows[0]?.athlete_id;
      return typeof athleteId === "string" ? athleteId : null;
    },

    async connect(athleteId, connectedAt, garminUserId) {
      const current = await readPgConnection(pool, athleteId);

      if (current.status === "connected") {
        return current;
      }

      await pool.query(
        `INSERT INTO garmin_connection (athlete_id, status, connected_at, garmin_user_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (athlete_id) DO UPDATE SET
           status = EXCLUDED.status,
           connected_at = EXCLUDED.connected_at,
           garmin_user_id = EXCLUDED.garmin_user_id`,
        [athleteId, "connected", connectedAt, garminUserId],
      );

      return {
        athleteId,
        status: "connected",
        connectedAt,
      };
    },

    async disconnect(athleteId) {
      await pool.query(
        `INSERT INTO garmin_connection (athlete_id, status, connected_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (athlete_id) DO UPDATE SET
           status = EXCLUDED.status,
           connected_at = EXCLUDED.connected_at`,
        [athleteId, "disconnected", null],
      );

      return disconnected(athleteId);
    },
  };
}

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

import type { PgPool } from "./db";

export type Account = {
  id: string;
  login: string;
  role: "athlete" | "coach";
  athleteId: string | null;
  timeZone: string;
};

export type AccountStore = {
  findByLogin(login: string): Promise<{ account: Account; passwordHash: string } | null>;
  findById(id: string): Promise<Account | null>;
};

export type SessionStore = {
  create(accountId: string, expiresAt: Date): Promise<string>;
  read(token: string): Promise<{ account: Account; expiresAt: string } | null>;
  delete(token: string): Promise<void>;
};

type DemoAccount = {
  id: string;
  login: string;
  password: string;
  role: Account["role"];
  athleteId: string | null;
  timeZone: string;
};

const demoAccounts: readonly DemoAccount[] = [
  {
    id: "ivanov",
    login: "ivanov",
    password: "ivanov",
    role: "athlete",
    athleteId: "ivanov",
    timeZone: "Europe/Moscow",
  },
  {
    id: "coach",
    login: "coach",
    password: "coach",
    role: "coach",
    athleteId: null,
    timeZone: "Europe/Moscow",
  },
  {
    id: "coach2",
    login: "coach2",
    password: "coach2",
    role: "coach",
    athleteId: null,
    timeZone: "Europe/Moscow",
  },
];

export type RosterSeedAthlete = {
  id: string;
  fullName: string;
  timeZone: string;
  coachId: string;
};

export const rosterSeed: readonly RosterSeedAthlete[] = [
  {
    id: "ivanov",
    fullName: "Иванов Иван Иванович",
    timeZone: "Europe/Moscow",
    coachId: "coach",
  },
  {
    id: "petrova",
    fullName: "Петрова Анна Сергеевна",
    timeZone: "Europe/Moscow",
    coachId: "coach",
  },
  {
    id: "smirnov",
    fullName: "Смирнов Алексей Дмитриевич",
    timeZone: "Europe/Moscow",
    coachId: "coach2",
  },
];

let dummyPasswordHash: string | null = null;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");

  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }

  try {
    const salt = Buffer.from(parts[1], "base64url");
    const expected = Buffer.from(parts[2], "base64url");

    if (salt.length === 0 || expected.length === 0) {
      return false;
    }

    const actual = scryptSync(password, salt, expected.length);

    if (actual.length !== expected.length) {
      return false;
    }

    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function dummyHash(): string {
  dummyPasswordHash ??= hashPassword("dummy");
  return dummyPasswordHash;
}

function accountOf(demo: DemoAccount): Account {
  return {
    id: demo.id,
    login: demo.login,
    role: demo.role,
    athleteId: demo.athleteId,
    timeZone: demo.timeZone,
  };
}

export function createMemoryAuth(): { accounts: AccountStore; sessions: SessionStore } {
  const rows = demoAccounts.map((demo) => ({
    account: accountOf(demo),
    passwordHash: hashPassword(demo.password),
  }));
  const byId = new Map(rows.map((row) => [row.account.id, row]));
  const byLogin = new Map(rows.map((row) => [row.account.login, row]));
  const sessions = new Map<string, { accountId: string; expiresAt: string }>();

  const accounts: AccountStore = {
    async findByLogin(login) {
      const row = byLogin.get(login);

      if (!row) {
        return null;
      }

      return { account: { ...row.account }, passwordHash: row.passwordHash };
    },

    async findById(id) {
      const row = byId.get(id);
      return row ? { ...row.account } : null;
    },
  };

  const sessionStore: SessionStore = {
    async create(accountId, expiresAt) {
      const token = randomBytes(32).toString("base64url");
      sessions.set(token, { accountId, expiresAt: expiresAt.toISOString() });
      return token;
    },

    async read(token) {
      const row = sessions.get(token);

      if (!row) {
        return null;
      }

      const account = await accounts.findById(row.accountId);

      if (!account) {
        return null;
      }

      return { account, expiresAt: row.expiresAt };
    },

    async delete(token) {
      sessions.delete(token);
    },
  };

  return { accounts, sessions: sessionStore };
}

function isRole(value: unknown): value is Account["role"] {
  return value === "athlete" || value === "coach";
}

function readAccount(row: Record<string, unknown>): Account | null {
  const athleteId = row.athlete_id === null ? null : row.athlete_id;

  if (
    typeof row.id !== "string" ||
    typeof row.login !== "string" ||
    !isRole(row.role) ||
    typeof row.time_zone !== "string" ||
    (athleteId !== null && typeof athleteId !== "string")
  ) {
    return null;
  }

  return {
    id: row.id,
    login: row.login,
    role: row.role,
    athleteId,
    timeZone: row.time_zone,
  };
}

function readExpiresAt(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }

  return null;
}

async function insertMissingSeeds(pool: PgPool): Promise<void> {
  for (const demo of demoAccounts) {
    await pool.query(
      `INSERT INTO account (id, login, password_hash, role, athlete_id, time_zone)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [
        demo.id,
        demo.login,
        hashPassword(demo.password),
        demo.role,
        demo.athleteId,
        demo.timeZone,
      ],
    );
  }

  for (const athlete of rosterSeed) {
    await pool.query(
      `INSERT INTO athlete (id, full_name, time_zone) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO NOTHING`,
      [athlete.id, athlete.fullName, athlete.timeZone],
    );

    const paired = await pool.query(
      "SELECT coach_id FROM coach_athlete WHERE athlete_id = $1",
      [athlete.id],
    );

    if ((paired.rowCount ?? 0) > 0) {
      continue;
    }

    await pool.query(
      `INSERT INTO coach_athlete (coach_id, athlete_id) VALUES ($1, $2)
       ON CONFLICT (athlete_id) DO NOTHING`,
      [athlete.coachId, athlete.id],
    );
  }
}

export async function seedPgAccounts(pool: PgPool): Promise<void> {
  await insertMissingSeeds(pool);
}

export async function resetPgAccounts(pool: PgPool): Promise<void> {
  await pool.query(
    "TRUNCATE TABLE garmin_sync_log, garmin_activity, garmin_sync, garmin_connection, auth_session, coach_athlete, account, athlete",
  );
  await insertMissingSeeds(pool);
}

export function createPgAccountStore(pool: PgPool): AccountStore {
  return {
    async findByLogin(login) {
      const result = await pool.query(
        "SELECT id, login, password_hash, role, athlete_id, time_zone FROM account WHERE login = $1",
        [login],
      );
      const row = result.rows[0];

      if (!row || typeof row.password_hash !== "string") {
        return null;
      }

      const account = readAccount(row);

      if (!account) {
        return null;
      }

      return { account, passwordHash: row.password_hash };
    },

    async findById(id) {
      const result = await pool.query(
        "SELECT id, login, role, athlete_id, time_zone FROM account WHERE id = $1",
        [id],
      );
      const row = result.rows[0];
      return row ? readAccount(row) : null;
    },
  };
}

export function createPgSessionStore(pool: PgPool): SessionStore {
  return {
    async create(accountId, expiresAt) {
      const token = randomBytes(32).toString("base64url");
      await pool.query(
        "INSERT INTO auth_session (token, account_id, expires_at) VALUES ($1, $2, $3)",
        [token, accountId, expiresAt.toISOString()],
      );
      return token;
    },

    async read(token) {
      const result = await pool.query(
        `SELECT a.id, a.login, a.role, a.athlete_id, a.time_zone, s.expires_at
         FROM auth_session s
         JOIN account a ON a.id = s.account_id
         WHERE s.token = $1`,
        [token],
      );
      const row = result.rows[0];

      if (!row) {
        return null;
      }

      const account = readAccount(row);
      const expiresAt = readExpiresAt(row.expires_at);

      if (!account || !expiresAt) {
        return null;
      }

      return { account, expiresAt };
    },

    async delete(token) {
      await pool.query("DELETE FROM auth_session WHERE token = $1", [token]);
    },
  };
}

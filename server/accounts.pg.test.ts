import type { Server } from "node:http";

import {
  createPgAccountStore,
  createPgSessionStore,
  hashPassword,
  seedPgAccounts,
} from "./accounts";
import { createApp } from "./app";
import { createPgPool, createPgStore, databaseName, migrate, type PgPool } from "./db";
import { loginRequest } from "./loginRequest";
import { createPgActivityStore } from "./activityStore";
import { createPgActivityCommentStore } from "./activityCommentStore";
import { createPgWellnessStore } from "./wellnessStore";
import { createPgGarminConnection } from "./garminConnectionStore";
import { createPgRoster } from "./rosterStore";

const ivanov = {
  id: "ivanov",
  fullName: "Иванов Иван Иванович",
  timeZone: "Europe/Moscow",
};

const petrova = {
  id: "petrova",
  fullName: "Петрова Анна Сергеевна",
  timeZone: "Europe/Moscow",
};

const smirnov = {
  id: "smirnov",
  fullName: "Смирнов Алексей Дмитриевич",
  timeZone: "Europe/Moscow",
};

const savedDay = {
  date: "2026-12-15",
  athleteId: "ivanov",
  workoutName: "Темп",
  plan: { main: "Основная работа" },
  dayKind: "workout",
};

function assertTestDatabase(databaseUrl: string) {
  let name = "";

  try {
    name = databaseName(databaseUrl);
  } catch {
    name = "";
  }

  if (name !== "training_plan_test") {
    throw new Error("Ожидается база training_plan_test");
  }
}

async function clearAccounts(pool: PgPool) {
  await pool.query(
    "TRUNCATE TABLE garmin_sync_log, garmin_activity, garmin_sync, garmin_connection, auth_session, coach_athlete, account, athlete",
  );
}

async function insertAccount(
  pool: PgPool,
  row: {
    id: string;
    login: string;
    password: string;
    role: "athlete" | "coach";
    athleteId: string | null;
  },
) {
  await pool.query(
    `INSERT INTO account (id, login, password_hash, role, athlete_id, time_zone)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [row.id, row.login, hashPassword(row.password), row.role, row.athleteId, "Europe/Moscow"],
  );
}

describe.runIf(process.env.TEST_DB === "1")("accounts postgres seed", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  let pool: PgPool;
  let server: Server;
  let baseUrl = "";

  beforeAll(async () => {
    assertTestDatabase(databaseUrl);
    pool = createPgPool(databaseUrl);
    await migrate(pool);

    const app = createApp({
      days: createPgStore(pool),
      accounts: createPgAccountStore(pool),
      sessions: createPgSessionStore(pool),
      roster: createPgRoster(pool),
      garmin: createPgGarminConnection(pool),
      activities: createPgActivityStore(pool),
      activityComments: createPgActivityCommentStore(pool),
      wellness: createPgWellnessStore(pool),
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });

    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Сервер не получил порт");
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }

    await pool?.end();
  });

  beforeEach(async () => {
    await clearAccounts(pool);
  });

  it("дописывает coach2 и пары, не трогая сохранённый день", async () => {
    await insertAccount(pool, {
      id: "ivanov",
      login: "ivanov",
      password: "ivanov",
      role: "athlete",
      athleteId: "ivanov",
    });
    await insertAccount(pool, {
      id: "coach",
      login: "coach",
      password: "coach",
      role: "coach",
      athleteId: null,
    });
    await pool.query(
      "INSERT INTO athlete (id, full_name, time_zone) VALUES ($1, $2, $3)",
      [ivanov.id, ivanov.fullName, ivanov.timeZone],
    );
    await pool.query(
      "INSERT INTO coach_athlete (coach_id, athlete_id) VALUES ($1, $2)",
      ["coach", "ivanov"],
    );
    await pool.query(
      `INSERT INTO day_plan (athlete_id, date, workout_name, plan, day_kind)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (athlete_id, date)
       DO UPDATE SET
         workout_name = EXCLUDED.workout_name,
         plan = EXCLUDED.plan,
         day_kind = EXCLUDED.day_kind`,
      [
        savedDay.athleteId,
        savedDay.date,
        savedDay.workoutName,
        JSON.stringify(savedDay.plan),
        savedDay.dayKind,
      ],
    );

    await seedPgAccounts(pool);

    const roster = createPgRoster(pool);
    expect(await roster.listByCoach("coach")).toEqual([ivanov, petrova]);
    expect(await roster.listByCoach("coach2")).toEqual([smirnov]);

    const coach2 = await pool.query("SELECT id FROM account WHERE id = $1", ["coach2"]);
    expect(coach2.rowCount).toBe(1);

    const kept = await pool.query(
      "SELECT workout_name, plan, day_kind FROM day_plan WHERE athlete_id = $1 AND date = $2",
      [savedDay.athleteId, savedDay.date],
    );
    expect(kept.rows[0]).toMatchObject({
      workout_name: savedDay.workoutName,
      day_kind: savedDay.dayKind,
    });
    expect(kept.rows[0]?.plan).toEqual(savedDay.plan);

    const coach2Login = await loginRequest(baseUrl, "coach2", "coach2");
    expect(coach2Login.status).toBe(200);

    const coach2Roster = await fetch(`${baseUrl}/api/roster`, {
      headers: { Cookie: coach2Login.cookie },
    });
    expect(coach2Roster.status).toBe(200);
    await expect(coach2Roster.json()).resolves.toEqual({ athletes: [smirnov] });

    const coachLogin = await loginRequest(baseUrl, "coach", "coach");
    const coachRoster = await fetch(`${baseUrl}/api/roster`, {
      headers: { Cookie: coachLogin.cookie },
    });
    await expect(coachRoster.json()).resolves.toEqual({ athletes: [ivanov, petrova] });

    const athleteLogin = await loginRequest(baseUrl, "ivanov", "ivanov");
    const athleteRoster = await fetch(`${baseUrl}/api/roster`, {
      headers: { Cookie: athleteLogin.cookie },
    });
    expect(athleteRoster.status).toBe(403);

    const foreignDay = await fetch(
      `${baseUrl}/api/dayPlan?date=${savedDay.date}&athleteId=smirnov`,
      { headers: { Cookie: coachLogin.cookie } },
    );
    expect(foreignDay.status).toBe(403);

    const foreignSave = await fetch(`${baseUrl}/api/saveBuilderDay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: coachLogin.cookie,
      },
      body: JSON.stringify({
        date: savedDay.date,
        athleteId: "smirnov",
        workoutName: "Чужой",
        plan: { main: "нет" },
      }),
    });
    expect(foreignSave.status).toBe(403);

    const foreignPlans = await fetch(
      `${baseUrl}/api/dayPlans?athleteId=smirnov&from=2026-11-18&to=2026-12-15`,
      { headers: { Cookie: coachLogin.cookie } },
    );
    expect(foreignPlans.status).toBe(403);

    const ownDay = await fetch(
      `${baseUrl}/api/dayPlan?date=${savedDay.date}&athleteId=ivanov`,
      { headers: { Cookie: coachLogin.cookie } },
    );
    expect(ownDay.status).toBe(200);
    await expect(ownDay.json()).resolves.toEqual(savedDay);

    const coach2Day = await fetch(
      `${baseUrl}/api/dayPlan?date=${savedDay.date}&athleteId=smirnov`,
      { headers: { Cookie: coach2Login.cookie } },
    );
    expect(coach2Day.status).toBe(200);

    const coach2Foreign = await fetch(
      `${baseUrl}/api/dayPlan?date=${savedDay.date}&athleteId=ivanov`,
      { headers: { Cookie: coach2Login.cookie } },
    );
    expect(coach2Foreign.status).toBe(403);
  }, 20_000);

  it("повторное дописывание не меняет хеш пароля и число строк сида", async () => {
    await seedPgAccounts(pool);

    const before = await pool.query(
      "SELECT password_hash FROM account WHERE id = $1",
      ["coach"],
    );
    const hash = before.rows[0]?.password_hash;
    expect(typeof hash).toBe("string");

    await seedPgAccounts(pool);

    const after = await pool.query(
      "SELECT password_hash FROM account WHERE id = $1",
      ["coach"],
    );
    expect(after.rows[0]?.password_hash).toBe(hash);

    const accounts = await pool.query("SELECT id FROM account");
    const athletes = await pool.query("SELECT id FROM athlete");
    const pairs = await pool.query("SELECT athlete_id FROM coach_athlete");
    expect(accounts.rowCount).toBe(3);
    expect(athletes.rowCount).toBe(3);
    expect(pairs.rowCount).toBe(3);
  });

  it("не переносит уже занятого smirnov к coach2", async () => {
    await insertAccount(pool, {
      id: "coach",
      login: "coach",
      password: "coach",
      role: "coach",
      athleteId: null,
    });
    await insertAccount(pool, {
      id: "other",
      login: "other",
      password: "other",
      role: "coach",
      athleteId: null,
    });
    await pool.query(
      "INSERT INTO athlete (id, full_name, time_zone) VALUES ($1, $2, $3)",
      [smirnov.id, smirnov.fullName, smirnov.timeZone],
    );
    await pool.query(
      "INSERT INTO coach_athlete (coach_id, athlete_id) VALUES ($1, $2)",
      ["other", "smirnov"],
    );

    await seedPgAccounts(pool);

    const roster = createPgRoster(pool);
    expect(await roster.listByCoach("coach2")).toEqual([]);
    expect(await roster.isPaired("other", "smirnov")).toBe(true);
    expect(await roster.isPaired("coach2", "smirnov")).toBe(false);

    const coach2 = await pool.query("SELECT id FROM account WHERE id = $1", ["coach2"]);
    expect(coach2.rowCount).toBe(1);
  });
});

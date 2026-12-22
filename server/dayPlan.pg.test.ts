import type { Server } from "node:http";

import { createPgAccountStore, createPgSessionStore, resetPgAccounts } from "./accounts";
import { createApp } from "./app";
import { createPgPool, createPgStore, databaseName, migrate, type PgPool } from "./db";
import { loginRequest } from "./loginRequest";
import { createPgActivityStore } from "./activityStore";
import { createPgActivityCommentStore } from "./activityCommentStore";
import { createPgWellnessStore } from "./wellnessStore";
import { createPgGarminConnection } from "./garminConnectionStore";
import { createPgRoster } from "./rosterStore";

const testDatabaseUrl = "postgres://training_plan:training_plan@localhost:5432/training_plan_test";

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

describe.runIf(process.env.TEST_DB === "1")("dayPlan postgres", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  let pool: PgPool;
  let server: Server;
  let baseUrl = "";
  let coachCookie = "";

  beforeAll(async () => {
    assertTestDatabase(databaseUrl);
    pool = createPgPool(databaseUrl);
    await migrate(pool);
    await resetPgAccounts(pool);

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
    const login = await loginRequest(baseUrl, "coach", "coach");

    if (login.status !== 200 || !login.cookie.startsWith("tp_session=")) {
      throw new Error("Тренер не вошёл");
    }

    coachCookie = login.cookie;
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
    await pool.query("TRUNCATE day_plan");
  });

  async function postPlan(body: unknown) {
    return fetch(`${baseUrl}/api/saveBuilderDay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: coachCookie },
      body: JSON.stringify(body),
    });
  }

  async function getPlan(date: string, athleteId: string) {
    const params = new URLSearchParams({ date, athleteId });
    return fetch(`${baseUrl}/api/dayPlan?${params.toString()}`, {
      headers: { Cookie: coachCookie },
    });
  }

  async function rowCount(date: string, athleteId: string) {
    const result = await pool.query(
      "SELECT athlete_id FROM day_plan WHERE athlete_id = $1 AND date = $2",
      [athleteId, date],
    );
    return result.rowCount ?? 0;
  }

  it("сохраняет план и отдаёт его в GET этой пары", async () => {
    const date = "2026-11-04";
    const saved = await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут легко", note: "" },
    });

    expect(saved.status).toBe(200);
    await expect(saved.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут легко", note: "" },
      dayKind: "workout",
    });

    const loaded = await getPlan(date, "ivanov");
    expect(loaded.status).toBe(200);
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут легко", note: "" },
      dayKind: "workout",
    });
  });

  it("чужая пара на ту же дату не читается и не меняется", async () => {
    const date = "2026-11-05";

    await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "Иванов",
      plan: { main: "своё" },
    });
    await postPlan({
      date,
      athleteId: "petrova",
      workoutName: "Петрова",
      plan: { intervals: "интервалы" },
    });

    const ivanov = await getPlan(date, "ivanov");
    await expect(ivanov.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Иванов",
      plan: { main: "своё" },
      dayKind: "workout",
    });

    const petrova = await getPlan(date, "petrova");
    await expect(petrova.json()).resolves.toEqual({
      date,
      athleteId: "petrova",
      workoutName: "Петрова",
      plan: { intervals: "интервалы" },
      dayKind: "workout",
    });
  });

  it("повторный POST заменяет план целиком", async () => {
    const date = "2026-11-06";

    await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "Первая",
      plan: { warmUp: "первый", main: "старое" },
    });

    const replaced = await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: { intervals: "второй" },
    });

    expect(replaced.status).toBe(200);
    const loaded = await getPlan(date, "ivanov");
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: { intervals: "второй" },
      dayKind: "workout",
    });
  });

  it("пустой GET не создаёт строку", async () => {
    const date = "2026-11-07";
    const loaded = await getPlan(date, "ivanov");

    expect(loaded.status).toBe(200);
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: {},
      dayKind: "workout",
    });
    expect(await rowCount(date, "ivanov")).toBe(0);
  });

  it("умное действие без строки отвечает 404", async () => {
    const response = await fetch(`${baseUrl}/api/smartAction`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: coachCookie },
      body: JSON.stringify({
        date: "2026-11-08",
        athleteId: "ivanov",
        action: "легче",
      }),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ message: "План на эту дату не найден" });
    expect(await rowCount("2026-11-08", "ivanov")).toBe(0);
  });

  it("второй пул читает запись после закрытия первого", async () => {
    assertTestDatabase(testDatabaseUrl);

    const first = createPgPool(testDatabaseUrl);
    await migrate(first);
    await createPgStore(first).set("ivanov", "2026-11-09", {
      workoutName: "Бег",
      plan: { warmUp: "10 минут" },
      dayKind: "workout",
    });
    await first.end();

    const second = createPgPool(testDatabaseUrl);
    const stored = await createPgStore(second).get("ivanov", "2026-11-09");
    await second.end();

    expect(stored).toEqual({
      workoutName: "Бег",
      plan: { warmUp: "10 минут" },
      dayKind: "workout",
    });
  });

  it("падает до подключения, если база не training_plan_test", () => {
    expect(() => assertTestDatabase("postgres://training_plan:training_plan@localhost:5432/training_plan")).toThrow(
      "Ожидается база training_plan_test",
    );
  });
});

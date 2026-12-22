import type { Server } from "node:http";

import { createPgAccountStore, createPgSessionStore, resetPgAccounts } from "./accounts";
import type { Activity } from "./activityStore";
import { createPgActivityStore } from "./activityStore";
import { createPgActivityCommentStore } from "./activityCommentStore";
import { createPgWellnessStore } from "./wellnessStore";
import { createApp } from "./app";
import { createPgPool, createPgStore, databaseName, migrate, type PgPool } from "./db";
import { createPgGarminConnection } from "./garminConnectionStore";
import { loginRequest } from "./loginRequest";
import { createPgRoster } from "./rosterStore";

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

describe.runIf(process.env.TEST_DB === "1")("athlete-summary postgres", () => {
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
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T21:30:00.000Z"));
    await pool.query("TRUNCATE day_plan, garmin_activity");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function postPlan(body: unknown) {
    return fetch(`${baseUrl}/api/saveBuilderDay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: coachCookie },
      body: JSON.stringify(body),
    });
  }

  async function getSummary(athleteId: string) {
    const params = new URLSearchParams({ athleteId });
    return fetch(`${baseUrl}/api/athlete-summary?${params.toString()}`, {
      headers: { Cookie: coachCookie },
    });
  }

  it("согласует списки расхождений с планом и активностью", async () => {
    const missed = "2026-12-10";
    const unexpected = "2026-12-11";
    const restActive = "2026-12-12";
    const matched = "2026-12-13";

    expect(
      await postPlan({
        date: missed,
        athleteId: "ivanov",
        workoutName: "Пропуск",
        plan: { main: "Бег" },
      }),
    ).toMatchObject({ status: 200 });

    expect(
      await postPlan({
        date: restActive,
        athleteId: "ivanov",
        dayKind: "rest",
        workoutName: "",
        plan: {},
      }),
    ).toMatchObject({ status: 200 });

    expect(
      await postPlan({
        date: matched,
        athleteId: "ivanov",
        workoutName: "Факт",
        plan: { main: "Интервалы" },
      }),
    ).toMatchObject({ status: 200 });

    const activity: Activity = {
      id: "pg-summary-1",
      athleteId: "ivanov",
      startedAt: `${unexpected}T08:00:00.000Z`,
      localDate: unexpected,
      durationSeconds: 1800,
      distanceMeters: 5000,
      averagePaceSecPerKm: null,
      averagePowerWatts: null,
      averageHeartRate: null,
      receivedAt: "2026-12-14T12:00:00.000Z",
    };

    await createPgActivityStore(pool).upsert(activity);
    await createPgActivityStore(pool).upsert({
      ...activity,
      id: "pg-summary-2",
      localDate: restActive,
      startedAt: `${restActive}T08:00:00.000Z`,
    });
    await createPgActivityStore(pool).upsert({
      ...activity,
      id: "pg-summary-3",
      localDate: matched,
      startedAt: `${matched}T08:00:00.000Z`,
    });

    const response = await getSummary("ivanov");
    expect(response.status).toBe(200);

    const body = await response.json();

    expect(body).toMatchObject({
      athleteId: "ivanov",
      asOfDate: "2026-12-15",
      windows: {
        days7: {
          from: "2026-12-09",
          to: "2026-12-15",
          mismatches: {
            missedWorkoutDates: [missed],
            unexpectedActivityDates: [unexpected],
            restWithActivityDates: [restActive],
            workoutWithFactDates: [matched],
          },
        },
      },
    });
  });
});
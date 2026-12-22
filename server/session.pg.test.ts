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

describe.runIf(process.env.TEST_DB === "1")("session postgres", () => {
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
    await resetPgAccounts(pool);
  });

  it("учётка и сессия читаются вторым пулом", async () => {
    const login = await loginRequest(baseUrl, "ivanov", "ivanov");
    expect(login.status).toBe(200);
    const token = login.cookie.slice("tp_session=".length);
    const expiresAt = (login.body as { expiresAt: string }).expiresAt;

    const second = createPgPool(databaseUrl);

    try {
      const accounts = await second.query(
        "SELECT login, role, athlete_id, time_zone, password_hash FROM account WHERE login = $1",
        ["ivanov"],
      );
      expect(accounts.rowCount).toBe(1);
      expect(accounts.rows[0]).toMatchObject({
        login: "ivanov",
        role: "athlete",
        athlete_id: "ivanov",
        time_zone: "Europe/Moscow",
      });
      expect(accounts.rows[0]?.password_hash).not.toBe("ivanov");
      expect(String(accounts.rows[0]?.password_hash).startsWith("scrypt$")).toBe(true);

      const stored = await createPgSessionStore(second).read(token);
      expect(stored?.account.login).toBe("ivanov");
      expect(stored?.expiresAt).toBe(expiresAt);

      const coach = await second.query("SELECT athlete_id FROM account WHERE login = $1", ["coach"]);
      expect(coach.rows[0]?.athlete_id).toBeNull();
    } finally {
      await second.end();
    }
  });
});

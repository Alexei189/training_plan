import { resetPgAccounts } from "./accounts";
import { createPgPool, databaseName, migrate, type PgPool } from "./db";
import { createPgGarminConnection } from "./garminConnectionStore";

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

describe.runIf(process.env.TEST_DB === "1")("garmin connection postgres", () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  let pool: PgPool;

  beforeAll(async () => {
    assertTestDatabase(databaseUrl);
    pool = createPgPool(databaseUrl);
    await migrate(pool);
  });

  afterAll(async () => {
    await pool?.end();
  });

  beforeEach(async () => {
    await resetPgAccounts(pool);
    await pool.query("TRUNCATE garmin_connection");
  });

  it("согласие ivanov переживает второй пул", async () => {
    const connectedAt = "2026-12-22T00:00:00.000Z";
    const first = createPgGarminConnection(pool);
    const secondPool = createPgPool(databaseUrl);

    try {
      const second = createPgGarminConnection(secondPool);

      expect(await first.get("ivanov")).toEqual({
        athleteId: "ivanov",
        status: "disconnected",
        connectedAt: null,
      });

      await first.connect("ivanov", connectedAt, "ivanov");

      expect(await second.get("ivanov")).toEqual({
        athleteId: "ivanov",
        status: "connected",
        connectedAt,
      });
      expect(await second.findAthleteIdByGarminUserId("ivanov")).toBe("ivanov");

      const row = await secondPool.query(
        "SELECT garmin_user_id, access_token, refresh_token FROM garmin_connection WHERE athlete_id = $1",
        ["ivanov"],
      );
      expect(row.rows[0]).toMatchObject({
        garmin_user_id: "ivanov",
        access_token: null,
        refresh_token: null,
      });

      await first.disconnect("ivanov");
      expect(await second.get("ivanov")).toEqual({
        athleteId: "ivanov",
        status: "disconnected",
        connectedAt: null,
      });
    } finally {
      await secondPool.end();
    }
  });
});

import { resetPgAccounts } from "./accounts";
import { createPgActivityStore, type Activity } from "./activityStore";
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

describe.runIf(process.env.TEST_DB === "1")("activity postgres", () => {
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
    await pool.query(
      "TRUNCATE activity_comment, garmin_sync_log, garmin_activity, garmin_sync, garmin_connection",
    );
  });

  it("активность и lastSuccessfulSyncAt переживают второй пул", async () => {
    const connectedAt = "2026-12-22T00:00:00.000Z";
    const syncAt = "2026-12-22T10:00:00.000Z";
    const activity: Activity = {
      id: "pg-act-1",
      athleteId: "ivanov",
      startedAt: "2026-12-10T08:00:00.000Z",
      localDate: "2026-12-10",
      durationSeconds: 3600,
      distanceMeters: 10_000,
      averagePaceSecPerKm: null,
      averagePowerWatts: null,
      averageHeartRate: 150,
      receivedAt: syncAt,
    };

    const firstActivities = createPgActivityStore(pool);
    const firstGarmin = createPgGarminConnection(pool);
    const secondPool = createPgPool(databaseUrl);

    try {
      const secondActivities = createPgActivityStore(secondPool);

      await firstGarmin.connect("ivanov", connectedAt, "ivanov");
      await firstActivities.upsert(activity);
      await firstActivities.markSyncSuccess("ivanov", syncAt);

      const loaded = await secondActivities.listByAthletePeriod(
        "ivanov",
        "2026-12-01",
        "2026-12-15",
      );
      expect(loaded).toHaveLength(1);
      expect(loaded[0]).toEqual(activity);

      expect(await secondActivities.getSync("ivanov")).toEqual({
        lastSuccessfulSyncAt: syncAt,
      });
    } finally {
      await secondPool.end();
    }
  });
});
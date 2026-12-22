import { resetPgAccounts } from "./accounts";
import { createPgPool, databaseName, migrate, type PgPool } from "./db";
import { createPgGarminConnection } from "./garminConnectionStore";
import { createPgWellnessStore, type WellnessDay } from "./wellnessStore";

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

describe.runIf(process.env.TEST_DB === "1")("wellness postgres", () => {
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
    await pool.query("TRUNCATE garmin_wellness, garmin_connection");
  });

  it("суточный снимок переживает второй пул", async () => {
    const connectedAt = "2026-12-22T00:00:00.000Z";
    const receivedAt = "2026-12-22T10:00:00.000Z";
    const day: WellnessDay = {
      athleteId: "ivanov",
      localDate: "2026-12-10",
      restingHeartRate: 52,
      hrvLastNight: 45,
      sleepDurationSeconds: 28_800,
      bodyBatteryMorning: 78,
      trainingReadinessScore: 62,
      receivedAt,
    };

    const firstWellness = createPgWellnessStore(pool);
    const firstGarmin = createPgGarminConnection(pool);
    const secondPool = createPgPool(databaseUrl);

    try {
      const secondWellness = createPgWellnessStore(secondPool);

      await firstGarmin.connect("ivanov", connectedAt, "ivanov");
      await firstWellness.upsert(day);

      const loaded = await secondWellness.listByAthletePeriod(
        "ivanov",
        "2026-12-01",
        "2026-12-15",
      );
      expect(loaded).toHaveLength(1);
      expect(loaded[0]).toEqual(day);
    } finally {
      await secondPool.end();
    }
  });
});
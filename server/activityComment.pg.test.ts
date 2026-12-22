import { resetPgAccounts } from "./accounts";
import { createPgActivityStore, type Activity } from "./activityStore";
import {
  createPgActivityCommentStore,
  type ActivityComment,
} from "./activityCommentStore";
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

describe.runIf(process.env.TEST_DB === "1")("activity comment postgres", () => {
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

  it("комментарий переживает второй пул", async () => {
    const connectedAt = "2026-12-22T00:00:00.000Z";
    const syncAt = "2026-12-22T10:00:00.000Z";
    const activity: Activity = {
      id: "pg-comment-act-1",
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
    const comment: ActivityComment = {
      id: "pg-comment-1",
      activityId: activity.id,
      authorUserId: "coach",
      authorRole: "coach",
      body: "Сохранённый комментарий",
      createdAt: syncAt,
    };

    const firstActivities = createPgActivityStore(pool);
    const firstComments = createPgActivityCommentStore(pool);
    const firstGarmin = createPgGarminConnection(pool);
    const secondPool = createPgPool(databaseUrl);

    try {
      const secondComments = createPgActivityCommentStore(secondPool);

      await firstGarmin.connect("ivanov", connectedAt, "ivanov");
      await firstActivities.upsert(activity);
      await firstComments.add(comment);

      const loaded = await secondComments.listByAthletePeriod(
        "ivanov",
        "2026-12-01",
        "2026-12-15",
      );
      expect(loaded).toHaveLength(1);
      expect(loaded[0]).toEqual(comment);
    } finally {
      await secondPool.end();
    }
  });
});
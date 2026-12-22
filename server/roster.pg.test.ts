import { resetPgAccounts } from "./accounts";
import { createPgPool, databaseName, migrate, type PgPool } from "./db";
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

describe.runIf(process.env.TEST_DB === "1")("roster postgres", () => {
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
  });

  it("второй пул видит три пары сида", async () => {
    const second = createPgPool(databaseUrl);

    try {
      const firstRoster = createPgRoster(pool);
      const secondRoster = createPgRoster(second);
      const coachAthletes = [ivanov, petrova];
      const coach2Athletes = [smirnov];

      expect(await secondRoster.listByCoach("coach")).toEqual(await firstRoster.listByCoach("coach"));
      expect(await secondRoster.listByCoach("coach")).toEqual(coachAthletes);
      expect(await secondRoster.listByCoach("coach2")).toEqual(coach2Athletes);

      await expect(
        second.query("INSERT INTO coach_athlete (coach_id, athlete_id) VALUES ($1, $2)", [
          "coach2",
          "ivanov",
        ]),
      ).rejects.toMatchObject({ code: "23505" });

      expect(await secondRoster.listByCoach("coach")).toEqual(coachAthletes);
      expect(await secondRoster.listByCoach("coach2")).toEqual(coach2Athletes);

      const pairs = await second.query("SELECT athlete_id FROM coach_athlete");
      expect(pairs.rowCount).toBe(3);
    } finally {
      await second.end();
    }
  });
});

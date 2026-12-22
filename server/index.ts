import { createPgAccountStore, createPgSessionStore, seedPgAccounts } from "./accounts";
import { createPgActivityStore } from "./activityStore";
import { createPgActivityCommentStore } from "./activityCommentStore";
import { createPgWellnessStore } from "./wellnessStore";
import { createApp } from "./app";
import { createPgPool, createPgStore, migrate, readDatabaseUrl } from "./db";
import { createPgGarminConnection } from "./garminConnectionStore";
import { createPgRoster } from "./rosterStore";

const port = 3001;
const databaseUrl = readDatabaseUrl(process.env.DATABASE_URL);

if (!databaseUrl) {
  console.error("DATABASE_URL не задан");
  process.exit(1);
}

const pool = createPgPool(databaseUrl);

try {
  await migrate(pool);
  await seedPgAccounts(pool);
} catch {
  console.error("База недоступна");
  process.exit(1);
}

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

app.listen(port, () => {
  console.log(`Мок-сервер: http://localhost:${port}`);
});

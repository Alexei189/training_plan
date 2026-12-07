import { createPgAccountStore, createPgSessionStore, seedPgAccountsIfEmpty } from "./accounts";
import { createApp } from "./app";
import { createPgPool, createPgStore, migrate, readDatabaseUrl } from "./db";

const port = 3001;
const databaseUrl = readDatabaseUrl(process.env.DATABASE_URL);

if (!databaseUrl) {
  console.error("DATABASE_URL не задан");
  process.exit(1);
}

const pool = createPgPool(databaseUrl);

try {
  await migrate(pool);
  await seedPgAccountsIfEmpty(pool);
} catch {
  console.error("База недоступна");
  process.exit(1);
}

const app = createApp({
  days: createPgStore(pool),
  accounts: createPgAccountStore(pool),
  sessions: createPgSessionStore(pool),
});

app.listen(port, () => {
  console.log(`Мок-сервер: http://localhost:${port}`);
});

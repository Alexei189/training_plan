import type { Server } from "node:http";

import { createMemoryAuth } from "./accounts";
import { createApp } from "./app";
import type { DayStore } from "./dayStore";
import { loginRequest } from "./loginRequest";
import { createMemoryStore } from "./memoryStore";
import { createMemoryActivityStore } from "./activityStore";
import { createMemoryActivityCommentStore } from "./activityCommentStore";
import { createMemoryGarminConnection } from "./garminConnectionStore";
import { createMemoryRoster } from "./rosterStore";
import { createMemoryWellnessStore } from "./wellnessStore";

const auth = createMemoryAuth();
const days = createMemoryStore();
let dayReads = 0;
let dayWrites = 0;

const countingDays: DayStore = {
  async get(athleteId, date) {
    dayReads += 1;
    return days.get(athleteId, date);
  },

  async set(athleteId, date, day) {
    dayWrites += 1;
    return days.set(athleteId, date, day);
  },

  async list(athleteId, from, to) {
    dayReads += 1;
    return days.list(athleteId, from, to);
  },
};

const activities = createMemoryActivityStore();
const app = createApp({
  days: countingDays,
  accounts: auth.accounts,
  sessions: auth.sessions,
  roster: createMemoryRoster(),
  garmin: createMemoryGarminConnection(),
  activities,
  activityComments: createMemoryActivityCommentStore(activities),
  wellness: createMemoryWellnessStore(),
});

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

let server: Server;
let baseUrl = "";

beforeAll(async () => {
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
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function withCookie(path: string, cookie: string, init?: RequestInit) {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Cookie: cookie,
    },
  });
}

describe("roster", () => {
  it("отдаёт тренеру только его атлетов в порядке сида", async () => {
    const coach = await loginRequest(baseUrl, "coach", "coach");
    const roster = await withCookie("/api/roster", coach.cookie);
    expect(roster.status).toBe(200);
    await expect(roster.json()).resolves.toEqual({ athletes: [ivanov, petrova] });

    const coach2 = await loginRequest(baseUrl, "coach2", "coach2");
    const other = await withCookie("/api/roster", coach2.cookie);
    expect(other.status).toBe(200);
    await expect(other.json()).resolves.toEqual({ athletes: [smirnov] });
  });

  it("атлету закрывает ростер", async () => {
    const athlete = await loginRequest(baseUrl, "ivanov", "ivanov");
    const roster = await withCookie("/api/roster", athlete.cookie);
    expect(roster.status).toBe(403);
    await expect(roster.json()).resolves.toEqual({ message: "Чужой план" });
  });

  it("без живой сессии отвечает 401", async () => {
    const missing = await fetch(`${baseUrl}/api/roster`);
    expect(missing.status).toBe(401);
    await expect(missing.json()).resolves.toEqual({ message: "Сессия истекла" });

    const unknown = await fetch(`${baseUrl}/api/roster`, {
      headers: { Cookie: "tp_session=not-a-token" },
    });
    expect(unknown.status).toBe(401);
    await expect(unknown.json()).resolves.toEqual({ message: "Сессия истекла" });

    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now);

    try {
      const login = await loginRequest(baseUrl, "coach", "coach");
      spy.mockReturnValue(now + 30 * 24 * 60 * 60 * 1000 + 1000);
      const expired = await withCookie("/api/roster", login.cookie);
      expect(expired.status).toBe(401);
      await expect(expired.json()).resolves.toEqual({ message: "Сессия истекла" });
    } finally {
      spy.mockRestore();
    }
  });

  it("не создаёт пару с клиента", async () => {
    const created = await fetch(`${baseUrl}/api/roster`, { method: "POST" });
    expect(created.status).toBe(404);
  });

  it("тренер читает своего атлета и не трогает чужой день", async () => {
    const coach = await loginRequest(baseUrl, "coach", "coach");
    const date = "2026-12-15-roster";
    const saved = await withCookie("/api/saveBuilderDay", coach.cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date,
        athleteId: "ivanov",
        workoutName: "Лёгкий бег",
        plan: { warmUp: "10 минут" },
      }),
    });
    expect(saved.status).toBe(200);

    const own = await withCookie(`/api/dayPlan?date=${date}&athleteId=ivanov`, coach.cookie);
    expect(own.status).toBe(200);
    await expect(own.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут" },
      dayKind: "workout",
    });

    const coach2 = await loginRequest(baseUrl, "coach2", "coach2");
    const foreignBody = {
      date,
      athleteId: "smirnov",
      workoutName: "День Смирнова",
      plan: { main: "40 минут" },
      dayKind: "workout",
    };
    const foreignSaved = await withCookie("/api/saveBuilderDay", coach2.cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(foreignBody),
    });
    expect(foreignSaved.status).toBe(200);

    const reads = dayReads;
    const writes = dayWrites;
    const hidden = await withCookie(`/api/dayPlan?date=${date}&athleteId=smirnov`, coach.cookie);
    expect(hidden.status).toBe(403);
    await expect(hidden.json()).resolves.toEqual({ message: "Чужой план" });

    const overwrite = await withCookie("/api/saveBuilderDay", coach.cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date,
        athleteId: "smirnov",
        workoutName: "Чужая перезапись",
        plan: { main: "снято" },
      }),
    });
    expect(overwrite.status).toBe(403);
    await expect(overwrite.json()).resolves.toEqual({ message: "Чужой план" });
    expect(dayReads).toBe(reads);
    expect(dayWrites).toBe(writes);

    const kept = await withCookie(`/api/dayPlan?date=${date}&athleteId=smirnov`, coach2.cookie);
    expect(kept.status).toBe(200);
    await expect(kept.json()).resolves.toEqual(foreignBody);

    const missingDate = await withCookie("/api/dayPlan?athleteId=ivanov", coach.cookie);
    expect(missingDate.status).toBe(400);
    await expect(missingDate.json()).resolves.toEqual({ message: "Параметр date обязателен" });

    const empty = await withCookie(
      "/api/dayPlan?date=2026-12-16-roster-empty&athleteId=petrova",
      coach.cookie,
    );
    expect(empty.status).toBe(200);
    await expect(empty.json()).resolves.toEqual({
      date: "2026-12-16-roster-empty",
      athleteId: "petrova",
      workoutName: "",
      plan: {},
      dayKind: "workout",
    });
  });

  it("умное действие на чужого атлета отвечает 403 до поиска плана", async () => {
    const coach = await loginRequest(baseUrl, "coach", "coach");
    const date = "2026-12-15-roster-missing";
    const reads = dayReads;
    const action = await withCookie("/api/smartAction", coach.cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, athleteId: "smirnov", action: "легче" }),
    });
    expect(action.status).toBe(403);
    await expect(action.json()).resolves.toEqual({ message: "Чужой план" });
    expect(dayReads).toBe(reads);

    const coach2 = await loginRequest(baseUrl, "coach2", "coach2");
    const stillEmpty = await withCookie(
      `/api/dayPlan?date=${date}&athleteId=smirnov`,
      coach2.cookie,
    );
    expect(stillEmpty.status).toBe(200);
    await expect(stillEmpty.json()).resolves.toEqual({
      date,
      athleteId: "smirnov",
      workoutName: "",
      plan: {},
      dayKind: "workout",
    });
  });
});

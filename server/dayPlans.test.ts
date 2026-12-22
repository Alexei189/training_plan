import type { Server } from "node:http";

import { createMemoryAuth } from "./accounts";
import { createApp } from "./app";
import { loginRequest } from "./loginRequest";
import { createMemoryStore } from "./memoryStore";
import { createMemoryActivityStore } from "./activityStore";
import { createMemoryActivityCommentStore } from "./activityCommentStore";
import { createMemoryGarminConnection } from "./garminConnectionStore";
import { createMemoryRoster } from "./rosterStore";
import { createMemoryWellnessStore } from "./wellnessStore";

const auth = createMemoryAuth();
const activities = createMemoryActivityStore();
const app = createApp({
  days: createMemoryStore(),
  accounts: auth.accounts,
  sessions: auth.sessions,
  roster: createMemoryRoster(),
  garmin: createMemoryGarminConnection(),
  activities,
  activityComments: createMemoryActivityCommentStore(activities),
  wellness: createMemoryWellnessStore(),
});

let server: Server;
let baseUrl = "";
let coachCookie = "";

beforeAll(async () => {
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
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function postPlan(body: unknown, cookie = coachCookie) {
  return fetch(`${baseUrl}/api/saveBuilderDay`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

async function getPlans(query: string, cookie = coachCookie) {
  return fetch(`${baseUrl}/api/dayPlans?${query}`, {
    headers: { Cookie: cookie },
  });
}

describe("dayPlans mock", () => {
  it("отдаёт сохранённые дни пары в окне от поздней даты к ранней", async () => {
    const workoutDate = "2026-12-10";
    const restDate = "2026-12-12";
    const outsideDate = "2026-11-01";
    const from = "2026-11-18";
    const to = "2026-12-15";

    const workout = await postPlan({
      date: workoutDate,
      athleteId: "ivanov",
      workoutName: "Темп",
      plan: { main: "Основная работа" },
    });
    expect(workout.status).toBe(200);

    const rest = await postPlan({
      date: restDate,
      athleteId: "ivanov",
      dayKind: "rest",
      workoutName: "Игнор",
      plan: { main: "не сохранится" },
    });
    expect(rest.status).toBe(200);

    const petrova = await postPlan({
      date: workoutDate,
      athleteId: "petrova",
      workoutName: "Петрова",
      plan: { main: "чужой день" },
    });
    expect(petrova.status).toBe(200);

    const outside = await postPlan({
      date: outsideDate,
      athleteId: "ivanov",
      workoutName: "Вне окна",
      plan: { warmUp: "рано" },
    });
    expect(outside.status).toBe(200);

    const loaded = await getPlans(`athleteId=ivanov&from=${from}&to=${to}`);
    expect(loaded.status).toBe(200);
    await expect(loaded.json()).resolves.toEqual({
      athleteId: "ivanov",
      from,
      to,
      days: [
        {
          date: restDate,
          athleteId: "ivanov",
          workoutName: "",
          plan: {},
          dayKind: "rest",
        },
        {
          date: workoutDate,
          athleteId: "ivanov",
          workoutName: "Темп",
          plan: { main: "Основная работа" },
          dayKind: "workout",
        },
      ],
    });
  });

  it("чужой athleteId отвечает 403", async () => {
    const coach2 = await loginRequest(baseUrl, "coach2", "coach2");
    const saved = await postPlan(
      {
        date: "2026-12-11",
        athleteId: "smirnov",
        workoutName: "День Смирнова",
        plan: { main: "40 минут" },
      },
      coach2.cookie,
    );
    expect(saved.status).toBe(200);

    const hidden = await getPlans("athleteId=smirnov&from=2026-11-18&to=2026-12-15");
    expect(hidden.status).toBe(403);
    await expect(hidden.json()).resolves.toEqual({ message: "Чужой план" });
  });

  it("from позже to отвечает 400 и периодом длиннее 31 дня", async () => {
    const loaded = await getPlans("athleteId=ivanov&from=2026-12-15&to=2026-12-10");
    expect(loaded.status).toBe(400);
    await expect(loaded.json()).resolves.toEqual({
      message: "Период длиннее 31 дня",
    });
  });

  it("без сессии отвечает 401", async () => {
    const loaded = await fetch(
      `${baseUrl}/api/dayPlans?athleteId=ivanov&from=2026-11-18&to=2026-12-15`,
    );
    expect(loaded.status).toBe(401);
    await expect(loaded.json()).resolves.toEqual({ message: "Сессия истекла" });
  });

  it("проверяет параметры в порядке athleteId, from, to", async () => {
    const missingAthlete = await getPlans("from=2026-11-18&to=2026-12-15");
    expect(missingAthlete.status).toBe(400);
    await expect(missingAthlete.json()).resolves.toEqual({
      message: "Параметр athleteId обязателен",
    });

    const missingFrom = await getPlans("athleteId=ivanov&to=2026-12-15");
    expect(missingFrom.status).toBe(400);
    await expect(missingFrom.json()).resolves.toEqual({
      message: "Параметр from обязателен",
    });

    const missingTo = await getPlans("athleteId=ivanov&from=2026-11-18");
    expect(missingTo.status).toBe(400);
    await expect(missingTo.json()).resolves.toEqual({
      message: "Параметр to обязателен",
    });
  });
});

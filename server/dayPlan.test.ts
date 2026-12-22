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
let coachCookie = "";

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

async function postPlan(body: unknown) {
  return fetch(`${baseUrl}/api/saveBuilderDay`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: coachCookie },
    body: JSON.stringify(body),
  });
}

async function getPlan(date?: string, athleteId?: string) {
  const params = new URLSearchParams();

  if (date !== undefined) {
    params.set("date", date);
  }

  if (athleteId !== undefined) {
    params.set("athleteId", athleteId);
  }

  const query = params.size > 0 ? `?${params.toString()}` : "";
  return fetch(`${baseUrl}/api/dayPlan${query}`, {
    headers: { Cookie: coachCookie },
  });
}

describe("dayPlan mock", () => {
  it("сохраняет план и отдаёт его в GET этой пары", async () => {
    const date = "2026-11-04-save";
    const saved = await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут легко", note: "" },
    });

    expect(saved.status).toBe(200);
    await expect(saved.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут легко", note: "" },
      dayKind: "workout",
    });

    const loaded = await getPlan(date, "ivanov");
    expect(loaded.status).toBe(200);
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут легко", note: "" },
      dayKind: "workout",
    });

    const other = await getPlan(date, "petrova");
    await expect(other.json()).resolves.toEqual({
      date,
      athleteId: "petrova",
      workoutName: "",
      plan: {},
      dayKind: "workout",
    });
  });

  it("повторный POST заменяет план целиком", async () => {
    const date = "2026-11-04-replace";

    await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "Первая",
      plan: { warmUp: "первый", main: "останется только если сольётся" },
    });

    const replaced = await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "   ",
      plan: { intervals: "второй" },
    });

    expect(replaced.status).toBe(200);
    await expect(replaced.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: { intervals: "второй" },
      dayKind: "workout",
    });

    const loaded = await getPlan(date, "ivanov");
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: { intervals: "второй" },
      dayKind: "workout",
    });

    const other = await postPlan({
      date,
      athleteId: "petrova",
      workoutName: "Петрова",
      plan: { main: "своё" },
    });

    expect(other.status).toBe(200);
    const ivanov = await getPlan(date, "ivanov");
    await expect(ivanov.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: { intervals: "второй" },
      dayKind: "workout",
    });
    const petrova = await getPlan(date, "petrova");
    await expect(petrova.json()).resolves.toEqual({
      date,
      athleteId: "petrova",
      workoutName: "Петрова",
      plan: { main: "своё" },
      dayKind: "workout",
    });
  });

  it("неизвестная дата отдаёт пустой план", async () => {
    const date = "2026-11-04-empty";
    const loaded = await getPlan(date, "ivanov");

    expect(loaded.status).toBe(200);
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: {},
      dayKind: "workout",
    });
  });

  it("без date возвращает 400 для POST и GET", async () => {
    const posted = await postPlan({ athleteId: "ivanov", plan: {} });
    expect(posted.status).toBe(400);
    await expect(posted.json()).resolves.toEqual({
      message: "Параметр date обязателен",
    });

    const loaded = await getPlan();
    expect(loaded.status).toBe(400);
    await expect(loaded.json()).resolves.toEqual({
      message: "Параметр date обязателен",
    });
  });

  it("POST без athleteId не меняет прежний план", async () => {
    const date = "2026-11-04-athlete";

    await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "Было",
      plan: { warmUp: "было" },
    });

    const rejected = await postPlan({
      date,
      plan: { warmUp: "не должно сохраниться" },
    });

    expect(rejected.status).toBe(400);
    await expect(rejected.json()).resolves.toEqual({
      message: "Параметр athleteId обязателен",
    });

    const rejectedGet = await getPlan(date);
    expect(rejectedGet.status).toBe(400);
    await expect(rejectedGet.json()).resolves.toEqual({
      message: "Параметр athleteId обязателен",
    });

    const loaded = await getPlan(date, "ivanov");
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Было",
      plan: { warmUp: "было" },
      dayKind: "workout",
    });

    const freshDate = "2026-11-04-athlete-empty";
    const freshReject = await postPlan({
      date: freshDate,
      athleteId: "   ",
      plan: { main: "нет" },
    });

    expect(freshReject.status).toBe(400);
    const fresh = await getPlan(freshDate, "ivanov");
    await expect(fresh.json()).resolves.toEqual({
      date: freshDate,
      athleteId: "ivanov",
      workoutName: "",
      plan: {},
      dayKind: "workout",
    });
  });

  it("хранит workoutName отдельно и отбрасывает нестроковые поля", async () => {
    const date = "2026-11-04-fields";
    const saved = await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "  Утро  ",
      plan: {
        warmUp: "легко",
        extra: "чужой ключ",
        count: 3,
        workoutName: "внутри",
        athleteId: "не ключ",
      },
    });

    expect(saved.status).toBe(200);
    await expect(saved.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Утро",
      plan: { warmUp: "легко", extra: "чужой ключ" },
      dayKind: "workout",
    });
  });

  it("без строки workoutName записывает пустое название", async () => {
    const missing = await postPlan({
      date: "2026-11-04-name-missing",
      athleteId: "ivanov",
      plan: { warmUp: "легко" },
    });

    expect(missing.status).toBe(200);
    await expect(missing.json()).resolves.toEqual({
      date: "2026-11-04-name-missing",
      athleteId: "ivanov",
      workoutName: "",
      plan: { warmUp: "легко" },
      dayKind: "workout",
    });

    const notString = await postPlan({
      date: "2026-11-04-name-number",
      athleteId: "ivanov",
      workoutName: 12,
      plan: { note: "заметка" },
    });

    expect(notString.status).toBe(200);
    await expect(notString.json()).resolves.toEqual({
      date: "2026-11-04-name-number",
      athleteId: "ivanov",
      workoutName: "",
      plan: { note: "заметка" },
      dayKind: "workout",
    });
  });

  it("не читает поле sections в теле сохранения", async () => {
    const date = "2026-11-04-sections-ignored";
    const saved = await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "Бег",
      sections: { warmUp: "не должно сохраниться" },
    });

    expect(saved.status).toBe(200);
    await expect(saved.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Бег",
      plan: {},
      dayKind: "workout",
    });
  });

  it("без dayKind и с чужим значением читается как workout", async () => {
    const date = "2026-11-04-kind-default";
    const missing = await postPlan({
      date,
      athleteId: "ivanov",
      workoutName: "Бег",
      plan: { warmUp: "легко" },
    });

    expect(missing.status).toBe(200);
    await expect(missing.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Бег",
      plan: { warmUp: "легко" },
      dayKind: "workout",
    });

    const empty = await postPlan({
      date: "2026-11-04-kind-empty",
      athleteId: "ivanov",
      workoutName: "Утро",
      plan: { main: "ровно" },
      dayKind: "",
    });

    await expect(empty.json()).resolves.toEqual({
      date: "2026-11-04-kind-empty",
      athleteId: "ivanov",
      workoutName: "Утро",
      plan: { main: "ровно" },
      dayKind: "workout",
    });

    const alien = await postPlan({
      date: "2026-11-04-kind-alien",
      athleteId: "ivanov",
      workoutName: "День",
      plan: { note: "заметка" },
      dayKind: "holiday",
    });

    await expect(alien.json()).resolves.toEqual({
      date: "2026-11-04-kind-alien",
      athleteId: "ivanov",
      workoutName: "День",
      plan: { note: "заметка" },
      dayKind: "workout",
    });
  });

  it("rest сохраняет пустые название и plan", async () => {
    const date = "2026-11-04-rest";
    const saved = await postPlan({
      date,
      athleteId: "ivanov",
      dayKind: "rest",
      workoutName: "Игнор",
      plan: { warmUp: "не сохранится" },
    });

    expect(saved.status).toBe(200);
    await expect(saved.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: {},
      dayKind: "rest",
    });

    const loaded = await getPlan(date, "ivanov");
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: {},
      dayKind: "rest",
    });
  });

  it("workout после rest снова пишет название и блоки", async () => {
    const date = "2026-11-04-rest-workout";
    await postPlan({
      date,
      athleteId: "ivanov",
      dayKind: "rest",
      workoutName: "Отдых",
      plan: { main: "игнор" },
    });

    const back = await postPlan({
      date,
      athleteId: "ivanov",
      dayKind: "workout",
      workoutName: "Интервалы",
      plan: { intervals: "8 по 400" },
    });

    await expect(back.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Интервалы",
      plan: { intervals: "8 по 400" },
      dayKind: "workout",
    });
  });
});

describe("dayPlan database errors", () => {
  const failingAuth = createMemoryAuth();
  const failingApp = createApp({
    days: {
      async get() {
        throw new Error("password=secret");
      },
      async set() {
        throw new Error("ECONNREFUSED");
      },
      async list() {
        throw new Error("password=secret");
      },
    },
    accounts: failingAuth.accounts,
    sessions: failingAuth.sessions,
    roster: createMemoryRoster(),
    garmin: createMemoryGarminConnection(),
    activities: createMemoryActivityStore(),
    activityComments: createMemoryActivityCommentStore(createMemoryActivityStore()),
    wellness: createMemoryWellnessStore(),
  });

  let failingServer: Server;
  let failingUrl = "";
  let failingCookie = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      failingServer = failingApp.listen(0, "127.0.0.1", () => resolve());
    });

    const address = failingServer.address();

    if (!address || typeof address === "string") {
      throw new Error("Сервер не получил порт");
    }

    failingUrl = `http://127.0.0.1:${address.port}`;
    const login = await loginRequest(failingUrl, "coach", "coach");

    if (login.status !== 200 || !login.cookie.startsWith("tp_session=")) {
      throw new Error("Тренер не вошёл");
    }

    failingCookie = login.cookie;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      failingServer.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it("ошибка базы отвечает 500 и не отдаёт текст драйвера", async () => {
    const loaded = await fetch(`${failingUrl}/api/dayPlan?date=2026-11-04&athleteId=ivanov`, {
      headers: { Cookie: failingCookie },
    });
    expect(loaded.status).toBe(500);
    const loadedBody = await loaded.text();
    expect(JSON.parse(loadedBody)).toEqual({ message: "База недоступна" });
    expect(loadedBody).not.toContain("secret");

    const saved = await fetch(`${failingUrl}/api/saveBuilderDay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: failingCookie },
      body: JSON.stringify({
        date: "2026-11-04",
        athleteId: "ivanov",
        workoutName: "Бег",
        plan: { warmUp: "10 минут" },
      }),
    });
    expect(saved.status).toBe(500);
    const savedBody = await saved.text();
    expect(JSON.parse(savedBody)).toEqual({ message: "База недоступна" });
    expect(savedBody).not.toContain("ECONNREFUSED");

    const action = await fetch(`${failingUrl}/api/smartAction`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: failingCookie },
      body: JSON.stringify({ date: "2026-11-04", athleteId: "ivanov", action: "легче" }),
    });
    expect(action.status).toBe(500);
    const actionBody = await action.text();
    expect(JSON.parse(actionBody)).toEqual({ message: "База недоступна" });
    expect(actionBody).not.toContain("secret");
  });
});

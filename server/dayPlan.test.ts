import type { Server } from "node:http";

import { createMemoryAuth } from "./accounts";
import { createApp } from "./app";
import { loginRequest } from "./loginRequest";
import { createMemoryStore } from "./memoryStore";

const auth = createMemoryAuth();
const app = createApp({
  days: createMemoryStore(),
  accounts: auth.accounts,
  sessions: auth.sessions,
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
    });

    const loaded = await getPlan(date, "ivanov");
    expect(loaded.status).toBe(200);
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут легко", note: "" },
    });

    const other = await getPlan(date, "petrova");
    await expect(other.json()).resolves.toEqual({
      date,
      athleteId: "petrova",
      workoutName: "",
      plan: {},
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
    });

    const loaded = await getPlan(date, "ivanov");
    await expect(loaded.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "",
      plan: { intervals: "второй" },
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
    });
    const petrova = await getPlan(date, "petrova");
    await expect(petrova.json()).resolves.toEqual({
      date,
      athleteId: "petrova",
      workoutName: "Петрова",
      plan: { main: "своё" },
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
    },
    accounts: failingAuth.accounts,
    sessions: failingAuth.sessions,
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

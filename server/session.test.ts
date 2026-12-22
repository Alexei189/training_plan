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

function sessionBody(role: "athlete" | "coach", athleteId: string | null) {
  return {
    role,
    athleteId,
    timeZone: "Europe/Moscow",
    expiresAt: expect.any(String),
  };
}

function expectExpiresInThirtyDays(expiresAt: string) {
  const delta = Date.parse(expiresAt) - Date.now();
  expect(delta).toBeGreaterThan(30 * 24 * 60 * 60 * 1000 - 60_000);
  expect(delta).toBeLessThanOrEqual(30 * 24 * 60 * 60 * 1000);
}

function expectSessionCookie(setCookie: string, body: unknown) {
  expect(setCookie).toContain("HttpOnly");
  expect(setCookie).toContain("SameSite=Lax");
  expect(setCookie).toContain("Path=/");
  expect(setCookie).toContain("Max-Age=2592000");
  expect(setCookie.toLowerCase()).not.toContain("secure");

  const token = setCookie.split(";")[0]?.slice("tp_session=".length) ?? "";
  expect(token.length).toBeGreaterThan(20);
  expect(JSON.stringify(body)).not.toContain(token);
  expect(JSON.stringify(body)).not.toContain("scrypt");
}

async function withCookie(path: string, cookie: string, init?: RequestInit) {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Cookie: cookie,
    },
  });
}

describe("session", () => {
  it("впускает атлета и тренера и ставит cookie", async () => {
    const athlete = await loginRequest(baseUrl, "ivanov", "ivanov");
    expect(athlete.status).toBe(200);
    expect(athlete.body).toEqual(sessionBody("athlete", "ivanov"));
    expectExpiresInThirtyDays((athlete.body as { expiresAt: string }).expiresAt);
    expectSessionCookie(athlete.setCookie, athlete.body);

    const session = await withCookie("/api/session", athlete.cookie);
    expect(session.status).toBe(200);
    await expect(session.json()).resolves.toEqual(athlete.body);

    const coach = await loginRequest(baseUrl, "coach", "coach");
    expect(coach.status).toBe(200);
    expect(coach.body).toEqual(sessionBody("coach", null));
    expectExpiresInThirtyDays((coach.body as { expiresAt: string }).expiresAt);
    expectSessionCookie(coach.setCookie, coach.body);
  });

  it("одинаково отвечает на плохой пароль и неизвестный логин", async () => {
    const badPassword = await loginRequest(baseUrl, "ivanov", "wrong");
    const unknown = await loginRequest(baseUrl, "nobody", "ivanov");

    expect(badPassword.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(badPassword.body).toEqual({ message: "Неверный логин или пароль" });
    expect(unknown.body).toEqual(badPassword.body);
  });

  it("атлет читает только свой план, тренер читает ivanov", async () => {
    const coach = await loginRequest(baseUrl, "coach", "coach");
    const date = "2026-11-04-session";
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

    const coachRead = await withCookie(
      `/api/dayPlan?date=${date}&athleteId=ivanov`,
      coach.cookie,
    );
    expect(coachRead.status).toBe(200);
    await expect(coachRead.json()).resolves.toEqual({
      date,
      athleteId: "ivanov",
      workoutName: "Лёгкий бег",
      plan: { warmUp: "10 минут" },
      dayKind: "workout",
    });

    const athlete = await loginRequest(baseUrl, "ivanov", "ivanov");
    const own = await withCookie(`/api/dayPlan?date=${date}&athleteId=ivanov`, athlete.cookie);
    expect(own.status).toBe(200);

    const foreign = await withCookie(
      `/api/dayPlan?date=${date}&athleteId=petrova`,
      athlete.cookie,
    );
    expect(foreign.status).toBe(403);
    await expect(foreign.json()).resolves.toEqual({ message: "Чужой план" });

    const foreignSave = await withCookie("/api/saveBuilderDay", athlete.cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date,
        athleteId: "petrova",
        workoutName: "Чужой",
        plan: {},
      }),
    });
    expect(foreignSave.status).toBe(403);
    await expect(foreignSave.json()).resolves.toEqual({ message: "Чужой план" });

    const smart = await withCookie("/api/smartAction", athlete.cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, athleteId: "ivanov", action: "легче" }),
    });
    expect(smart.status).toBe(403);
    await expect(smart.json()).resolves.toEqual({ message: "Чужой план" });
  });

  it("без сессии не читает день и отвечает 401", async () => {
    const missing = await fetch(`${baseUrl}/api/dayPlan`);
    expect(missing.status).toBe(401);
    await expect(missing.json()).resolves.toEqual({ message: "Сессия истекла" });

    const save = await fetch(`${baseUrl}/api/saveBuilderDay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });
    expect(save.status).toBe(401);
    await expect(save.json()).resolves.toEqual({ message: "Сессия истекла" });

    const action = await fetch(`${baseUrl}/api/smartAction`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });
    expect(action.status).toBe(401);

    const coach = await loginRequest(baseUrl, "coach", "coach");
    const invalid = await withCookie("/api/dayPlan", coach.cookie);
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toEqual({ message: "Параметр date обязателен" });
  });

  it("выход гасит следующий GET /api/session", async () => {
    const login = await loginRequest(baseUrl, "coach", "coach");
    const logout = await withCookie("/api/logout", login.cookie, { method: "POST" });
    expect(logout.status).toBe(204);
    expect(await logout.text()).toBe("");

    const session = await withCookie("/api/session", login.cookie);
    expect(session.status).toBe(401);
    await expect(session.json()).resolves.toEqual({ message: "Сессия истекла" });

    const anonymous = await fetch(`${baseUrl}/api/logout`, { method: "POST" });
    expect(anonymous.status).toBe(204);
  });

  it("просроченная сессия даёт 401 и удаляется", async () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now);

    try {
      const login = await loginRequest(baseUrl, "ivanov", "ivanov");
      expect(login.status).toBe(200);
      const token = login.cookie.slice("tp_session=".length);
      spy.mockReturnValue(now + 30 * 24 * 60 * 60 * 1000 + 1000);

      const session = await withCookie("/api/session", login.cookie);
      expect(session.status).toBe(401);
      await expect(session.json()).resolves.toEqual({ message: "Сессия истекла" });
      expect(session.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
      expect(await auth.sessions.read(token)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});

import type { Server } from "node:http";

import { createMemoryAuth } from "./accounts";
import { createApp } from "./app";
import { createMemoryActivityStore } from "./activityStore";
import { createMemoryActivityCommentStore } from "./activityCommentStore";
import { createMemoryGarminConnection } from "./garminConnectionStore";
import { loginRequest } from "./loginRequest";
import { createMemoryStore } from "./memoryStore";
import { createMemoryRoster } from "./rosterStore";
import { createMemoryWellnessStore } from "./wellnessStore";

const auth = createMemoryAuth();
const garmin = createMemoryGarminConnection();
const activities = createMemoryActivityStore();
const app = createApp({
  days: createMemoryStore(),
  accounts: auth.accounts,
  sessions: auth.sessions,
  roster: createMemoryRoster(),
  garmin,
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

async function withCookie(path: string, cookie: string, init?: RequestInit) {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Cookie: cookie,
    },
  });
}

async function loginAthlete() {
  const login = await loginRequest(baseUrl, "ivanov", "ivanov");
  expect(login.status).toBe(200);
  return login.cookie;
}

async function loginCoach() {
  const login = await loginRequest(baseUrl, "coach", "coach");
  expect(login.status).toBe(200);
  return login.cookie;
}

describe("garmin connection", () => {
  beforeEach(async () => {
    await garmin.disconnect("ivanov");
  });

  it("отдаёт ivanov disconnected и после connect connected", async () => {
    const cookie = await loginAthlete();
    const initial = await withCookie("/api/garmin/connection", cookie);

    expect(initial.status).toBe(200);
    await expect(initial.json()).resolves.toEqual({
      athleteId: "ivanov",
      status: "disconnected",
      connectedAt: null,
    });

    const connected = await withCookie("/api/garmin/connect", cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(connected.status).toBe(200);
    const body = (await connected.json()) as {
      athleteId: string;
      status: string;
      connectedAt: string | null;
    };
    expect(body).toEqual({
      athleteId: "ivanov",
      status: "connected",
      connectedAt: expect.any(String),
    });
    expect(body.connectedAt).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain("garminUserId");

    const loaded = await withCookie("/api/garmin/connection", cookie);
    expect(loaded.status).toBe(200);
    await expect(loaded.json()).resolves.toEqual(body);
    expect(await garmin.findAthleteIdByGarminUserId("ivanov")).toBe("ivanov");
  });

  it("повторный connect оставляет connected", async () => {
    const cookie = await loginAthlete();
    const first = await withCookie("/api/garmin/connect", cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const firstBody = await first.json();

    const second = await withCookie("/api/garmin/connect", cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toEqual(firstBody);

    const loaded = await withCookie("/api/garmin/connection", cookie);
    await expect(loaded.json()).resolves.toMatchObject({ status: "connected" });
  });

  it("disconnect возвращает disconnected", async () => {
    const cookie = await loginAthlete();
    await withCookie("/api/garmin/connect", cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const disconnected = await withCookie("/api/garmin/disconnect", cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(disconnected.status).toBe(200);
    await expect(disconnected.json()).resolves.toEqual({
      athleteId: "ivanov",
      status: "disconnected",
      connectedAt: null,
    });
  });

  it("тренеру закрывает все три маршрута, без cookie отвечает 401", async () => {
    const coach = await loginCoach();

    for (const path of [
      "/api/garmin/connection",
      "/api/garmin/connect",
      "/api/garmin/disconnect",
    ]) {
      const method = path.endsWith("connection") ? "GET" : "POST";
      const forbidden = await withCookie(path, coach, {
        method,
        headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
        body: method === "POST" ? JSON.stringify({}) : undefined,
      });
      expect(forbidden.status).toBe(403);
      await expect(forbidden.json()).resolves.toEqual({ message: "Чужой план" });

      const missing = await fetch(`${baseUrl}${path}`, {
        method,
        headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
        body: method === "POST" ? JSON.stringify({}) : undefined,
      });
      expect(missing.status).toBe(401);
      await expect(missing.json()).resolves.toEqual({ message: "Сессия истекла" });
    }
  });

  it("не принимает чужой athleteId в теле", async () => {
    const cookie = await loginAthlete();
    const response = await withCookie("/api/garmin/connect", cookie, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ athleteId: "petrova" }),
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ message: "Чужой план" });
  });
});

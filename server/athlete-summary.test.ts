import type { Server } from "node:http";

import { createMemoryAuth } from "./accounts";
import { createMemoryActivityStore } from "./activityStore";
import { createMemoryActivityCommentStore } from "./activityCommentStore";
import { createApp } from "./app";
import { createMemoryGarminConnection } from "./garminConnectionStore";
import { loginRequest } from "./loginRequest";
import { createMemoryStore } from "./memoryStore";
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
let ivanovCookie = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Сервер не получил порт");
  }

  baseUrl = `http://127.0.0.1:${address.port}`;

  const coachLogin = await loginRequest(baseUrl, "coach", "coach");
  expect(coachLogin.status).toBe(200);
  coachCookie = coachLogin.cookie;

  const athleteLogin = await loginRequest(baseUrl, "ivanov", "ivanov");
  expect(athleteLogin.status).toBe(200);
  ivanovCookie = athleteLogin.cookie;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function getSummary(athleteId: string, cookie?: string) {
  const params = new URLSearchParams({ athleteId });
  return fetch(`${baseUrl}/api/athlete-summary?${params.toString()}`, {
    headers: cookie ? { Cookie: cookie } : undefined,
  });
}

describe("GET /api/athlete-summary", () => {
  it("тренер читает сводку ivanov и не читает smirnov", async () => {
    const allowed = await getSummary("ivanov", coachCookie);
    expect(allowed.status).toBe(200);
    await expect(allowed.json()).resolves.toMatchObject({
      athleteId: "ivanov",
      timeZone: "Europe/Moscow",
      windows: {
        days7: expect.objectContaining({
          from: expect.any(String),
          to: expect.any(String),
        }),
        days14: expect.objectContaining({
          from: expect.any(String),
          to: expect.any(String),
        }),
      },
    });

    const forbidden = await getSummary("smirnov", coachCookie);
    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({
      message: "Чужой план",
    });
  });

  it("без cookie — 401, атлет — 403", async () => {
    const anonymous = await getSummary("ivanov");
    expect(anonymous.status).toBe(401);

    const athlete = await getSummary("ivanov", ivanovCookie);
    expect(athlete.status).toBe(403);
    await expect(athlete.json()).resolves.toEqual({
      message: "Чужой план",
    });
  });
});
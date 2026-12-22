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
const garmin = createMemoryGarminConnection();
const activities = createMemoryActivityStore();
const wellness = createMemoryWellnessStore();
const app = createApp({
  days: createMemoryStore(),
  accounts: auth.accounts,
  sessions: auth.sessions,
  roster: createMemoryRoster(),
  garmin,
  activities,
  activityComments: createMemoryActivityCommentStore(activities),
  wellness,
});

const webhookSecret = "test-wellness-webhook-secret";

let server: Server;
let baseUrl = "";
let coachCookie = "";

beforeAll(async () => {
  process.env.GARMIN_WEBHOOK_SECRET = webhookSecret;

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

async function pushWellness(body: unknown) {
  return fetch(`${baseUrl}/api/garmin/wellness/push`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${webhookSecret}`,
    },
    body: JSON.stringify(body),
  });
}

async function connectIvanov() {
  const login = await loginRequest(baseUrl, "ivanov", "ivanov");
  expect(login.status).toBe(200);
  const connect = await fetch(`${baseUrl}/api/garmin/connect`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: login.cookie },
    body: "{}",
  });
  expect(connect.status).toBe(200);
}

const sampleWellness = {
  garminUserId: "ivanov",
  localDate: "2026-12-10",
  restingHeartRate: 52,
  hrvLastNight: 45,
  sleepDurationSeconds: 28_800,
  bodyBatteryMorning: 78,
  trainingReadinessScore: 62,
};

describe("garmin wellness push и GET /api/wellness", () => {
  beforeEach(async () => {
    wellness.reset();
    await garmin.disconnect("ivanov");
    await connectIvanov();
  });

  it("при согласии upsert по localDate; повтор обновляет hrvLastNight", async () => {
    const first = await pushWellness(sampleWellness);
    expect(first.status).toBe(200);
    await expect(first.json()).resolves.toEqual({ accepted: 1 });

    const updated = await pushWellness({
      ...sampleWellness,
      hrvLastNight: 50,
      restingHeartRate: null,
    });
    expect(updated.status).toBe(200);

    const list = await fetch(
      `${baseUrl}/api/wellness?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    expect(list.status).toBe(200);
    const body = (await list.json()) as { days: unknown[] };
    expect(body.days).toHaveLength(1);
    expect(body.days[0]).toMatchObject({
      athleteId: "ivanov",
      localDate: "2026-12-10",
      hrvLastNight: 50,
      restingHeartRate: null,
    });
  });

  it("без согласия не сохраняет", async () => {
    await garmin.disconnect("ivanov");

    const pushed = await pushWellness(sampleWellness);
    expect(pushed.status).toBe(200);
    await expect(pushed.json()).resolves.toEqual({ accepted: 0 });

    const list = await fetch(
      `${baseUrl}/api/wellness?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    const body = (await list.json()) as { days: unknown[] };
    expect(body.days).toHaveLength(0);
  });

  it("coach читает ivanov и получает 403 для smirnov", async () => {
    await garmin.connect("smirnov", new Date().toISOString(), "smirnov");
    await pushWellness(sampleWellness);
    await pushWellness({
      ...sampleWellness,
      garminUserId: "smirnov",
      localDate: "2026-12-11",
    });

    const allowed = await fetch(
      `${baseUrl}/api/wellness?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    expect(allowed.status).toBe(200);

    const denied = await fetch(
      `${baseUrl}/api/wellness?athleteId=smirnov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    expect(denied.status).toBe(403);
    await expect(denied.json()).resolves.toEqual({ message: "Чужой план" });
  });

  it("from позже to отвечает 400", async () => {
    const response = await fetch(
      `${baseUrl}/api/wellness?athleteId=ivanov&from=2026-12-15&to=2026-12-10`,
      { headers: { Cookie: coachCookie } },
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: "Период длиннее 31 дня",
    });
  });

  it("без cookie отвечает 401", async () => {
    const response = await fetch(
      `${baseUrl}/api/wellness?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
    );
    expect(response.status).toBe(401);
  });

  it("атлет не читает wellness", async () => {
    const login = await loginRequest(baseUrl, "ivanov", "ivanov");
    const response = await fetch(
      `${baseUrl}/api/wellness?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: login.cookie } },
    );
    expect(response.status).toBe(403);
  });
});
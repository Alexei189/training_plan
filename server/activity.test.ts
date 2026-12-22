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

const webhookSecret = "test-webhook-secret";

let server: Server;
let baseUrl = "";
let coachCookie = "";
let ivanovCookie = "";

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

  const athleteLogin = await loginRequest(baseUrl, "ivanov", "ivanov");
  expect(athleteLogin.status).toBe(200);
  ivanovCookie = athleteLogin.cookie;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function pushBody(body: unknown) {
  return fetch(`${baseUrl}/api/garmin/push`, {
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

const sampleActivity = {
  id: "garmin-act-1",
  startedAt: "2026-12-10T08:00:00.000Z",
  durationSeconds: 3600,
  distanceMeters: 10_000,
  averageHeartRate: 145,
};

describe("garmin push и activities", () => {
  beforeEach(async () => {
    activities.reset();
    await garmin.disconnect("ivanov");
    await connectIvanov();
  });

  it("сохраняет активность, обновляет повтор и ставит lastSuccessfulSyncAt", async () => {
    const first = await pushBody({
      garminUserId: "ivanov",
      activities: [sampleActivity],
    });
    expect(first.status).toBe(200);
    await expect(first.json()).resolves.toEqual({ accepted: 1 });

    const sync = await fetch(`${baseUrl}/api/garmin/sync?athleteId=ivanov`, {
      headers: { Cookie: coachCookie },
    });
    expect(sync.status).toBe(200);
    const syncBody = (await sync.json()) as {
      connected: boolean;
      lastSuccessfulSyncAt: string | null;
    };
    expect(syncBody.connected).toBe(true);
    expect(syncBody.lastSuccessfulSyncAt).not.toBeNull();

    const updated = {
      ...sampleActivity,
      distanceMeters: 11_000,
      averagePowerWatts: 220,
    };
    const second = await pushBody({
      garminUserId: "ivanov",
      activities: [updated],
    });
    expect(second.status).toBe(200);

    const list = await fetch(
      `${baseUrl}/api/activities?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    expect(list.status).toBe(200);
    const body = (await list.json()) as { activities: unknown[] };
    expect(body.activities).toHaveLength(1);
    expect(body.activities[0]).toMatchObject({
      id: "garmin-act-1",
      athleteId: "ivanov",
      distanceMeters: 11_000,
      averagePowerWatts: 220,
      averagePaceSecPerKm: null,
    });
  });

  it("без мощности в push пишет null", async () => {
    await pushBody({
      garminUserId: "ivanov",
      activities: [sampleActivity],
    });

    const list = await fetch(
      `${baseUrl}/api/activities?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    const body = (await list.json()) as {
      activities: Array<{ averagePowerWatts: number | null }>;
    };
    expect(body.activities[0]?.averagePowerWatts).toBeNull();
  });

  it("без согласия не сохраняет и не ставит lastSuccessfulSyncAt", async () => {
    await garmin.disconnect("ivanov");

    const pushed = await pushBody({
      garminUserId: "ivanov",
      activities: [sampleActivity],
    });
    expect(pushed.status).toBe(200);
    await expect(pushed.json()).resolves.toEqual({ accepted: 0 });

    const sync = await fetch(`${baseUrl}/api/garmin/sync?athleteId=ivanov`, {
      headers: { Cookie: coachCookie },
    });
    const syncBody = (await sync.json()) as {
      lastSuccessfulSyncAt: string | null;
    };
    expect(syncBody.lastSuccessfulSyncAt).toBeNull();

    const list = await fetch(
      `${baseUrl}/api/activities?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    const body = (await list.json()) as { activities: unknown[] };
    expect(body.activities).toHaveLength(0);
  });

  it("после disconnect новый id не сохраняется", async () => {
    const login = await loginRequest(baseUrl, "ivanov", "ivanov");
    const disconnect = await fetch(`${baseUrl}/api/garmin/disconnect`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: login.cookie },
      body: "{}",
    });
    expect(disconnect.status).toBe(200);

    const pushed = await pushBody({
      garminUserId: "ivanov",
      activities: [{ ...sampleActivity, id: "garmin-act-2" }],
    });
    expect(pushed.status).toBe(200);
    await expect(pushed.json()).resolves.toEqual({ accepted: 0 });
  });

  it("пустой push не двигает lastSuccessfulSyncAt", async () => {
    await pushBody({
      garminUserId: "ivanov",
      activities: [sampleActivity],
    });

    const syncBefore = await fetch(`${baseUrl}/api/garmin/sync?athleteId=ivanov`, {
      headers: { Cookie: coachCookie },
    });
    const beforeBody = (await syncBefore.json()) as {
      lastSuccessfulSyncAt: string | null;
    };

    const empty = await pushBody({ garminUserId: "ivanov", activities: [] });
    expect(empty.status).toBe(200);

    const syncAfter = await fetch(`${baseUrl}/api/garmin/sync?athleteId=ivanov`, {
      headers: { Cookie: coachCookie },
    });
    const afterBody = (await syncAfter.json()) as {
      lastSuccessfulSyncAt: string | null;
    };
    expect(afterBody.lastSuccessfulSyncAt).toBe(beforeBody.lastSuccessfulSyncAt);
  });

  it("coach читает ivanov и получает 403 для smirnov", async () => {
    await garmin.connect("smirnov", new Date().toISOString(), "smirnov");

    await pushBody({
      garminUserId: "ivanov",
      activities: [sampleActivity],
    });
    await pushBody({
      garminUserId: "smirnov",
      activities: [{ ...sampleActivity, id: "smirnov-1" }],
    });

    const allowed = await fetch(
      `${baseUrl}/api/activities?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    expect(allowed.status).toBe(200);

    const denied = await fetch(
      `${baseUrl}/api/activities?athleteId=smirnov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: coachCookie } },
    );
    expect(denied.status).toBe(403);
    await expect(denied.json()).resolves.toEqual({ message: "Чужой план" });
  });

  it("from позже to отвечает 400", async () => {
    const response = await fetch(
      `${baseUrl}/api/activities?athleteId=ivanov&from=2026-12-15&to=2026-12-10`,
      { headers: { Cookie: coachCookie } },
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: "Период длиннее 31 дня",
    });
  });

  it("без cookie отвечает 401", async () => {
    const response = await fetch(
      `${baseUrl}/api/activities?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
    );
    expect(response.status).toBe(401);
  });

  it("атлет без athleteId в query читает свои активности", async () => {
    await pushBody({
      garminUserId: "ivanov",
      activities: [sampleActivity],
    });

    const listed = await fetch(
      `${baseUrl}/api/activities?from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: ivanovCookie } },
    );
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as {
      athleteId: string;
      activities: unknown[];
    };
    expect(body.athleteId).toBe("ivanov");
    expect(body.activities).toHaveLength(1);
  });

  it("атлет с чужим athleteId в query получает 403", async () => {
    const listed = await fetch(
      `${baseUrl}/api/activities?athleteId=smirnov&from=2026-12-01&to=2026-12-15`,
      { headers: { Cookie: ivanovCookie } },
    );
    expect(listed.status).toBe(403);
    await expect(listed.json()).resolves.toEqual({ message: "Чужой план" });
  });
});
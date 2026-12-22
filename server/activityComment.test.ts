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

const webhookSecret = "test-webhook-secret-comment";

const auth = createMemoryAuth();
const garmin = createMemoryGarminConnection();
const activities = createMemoryActivityStore();
const activityComments = createMemoryActivityCommentStore(activities);
const app = createApp({
  days: createMemoryStore(),
  accounts: auth.accounts,
  sessions: auth.sessions,
  roster: createMemoryRoster(),
  garmin,
  activities,
  activityComments,
  wellness: createMemoryWellnessStore(),
});

const sampleActivity = {
  id: "garmin-act-comment-1",
  startedAt: "2026-12-10T08:00:00.000Z",
  durationSeconds: 3600,
  distanceMeters: 10_000,
  averageHeartRate: 145,
};

let server: Server;
let baseUrl = "";
let coachCookie = "";
let ivanovCookie = "";
let coach2Cookie = "";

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

  const coachLogin = await loginRequest(baseUrl, "coach", "coach");
  expect(coachLogin.status).toBe(200);
  coachCookie = coachLogin.cookie;

  const ivanovLogin = await loginRequest(baseUrl, "ivanov", "ivanov");
  expect(ivanovLogin.status).toBe(200);
  ivanovCookie = ivanovLogin.cookie;

  const coach2Login = await loginRequest(baseUrl, "coach2", "coach2");
  expect(coach2Login.status).toBe(200);
  coach2Cookie = coach2Login.cookie;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function pushIvanovActivity() {
  await garmin.connect("ivanov", new Date().toISOString(), "ivanov");
  const pushed = await fetch(`${baseUrl}/api/garmin/push`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${webhookSecret}`,
    },
    body: JSON.stringify({
      garminUserId: "ivanov",
      activities: [sampleActivity],
    }),
  });
  expect(pushed.status).toBe(200);
}

async function getComments(cookie: string, query = "") {
  return fetch(
    `${baseUrl}/api/activity-comments?from=2026-12-01&to=2026-12-15${query}`,
    { headers: { Cookie: cookie } },
  );
}

async function postComment(cookie: string, body: unknown) {
  return fetch(`${baseUrl}/api/activity-comments`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

describe("activity-comments API", () => {
  beforeEach(async () => {
    activities.reset();
    activityComments.reset();
    await garmin.disconnect("ivanov");
    await pushIvanovActivity();
  });

  it("тренер пишет комментарий и читает его в том же окне", async () => {
    const posted = await postComment(coachCookie, {
      activityId: sampleActivity.id,
      body: "  Хорошая работа  ",
    });
    expect(posted.status).toBe(201);
    const created = (await posted.json()) as {
      body: string;
      authorRole: string;
      activityId: string;
    };
    expect(created.body).toBe("Хорошая работа");
    expect(created.authorRole).toBe("coach");
    expect(created.activityId).toBe(sampleActivity.id);

    const listed = await getComments(coachCookie, "&athleteId=ivanov");
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as { comments: unknown[] };
    expect(body.comments).toHaveLength(1);
    expect(body.comments[0]).toMatchObject({
      body: "Хорошая работа",
      authorRole: "coach",
    });
  });

  it("атлет читает и дописывает — два комментария с разными ролями", async () => {
    const coachPost = await postComment(coachCookie, {
      activityId: sampleActivity.id,
      body: "От тренера",
    });
    expect(coachPost.status).toBe(201);

    const athletePost = await postComment(ivanovCookie, {
      activityId: sampleActivity.id,
      body: "От атлета",
    });
    expect(athletePost.status).toBe(201);

    const listed = await getComments(ivanovCookie);
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as {
      athleteId: string;
      comments: Array<{ authorRole: string; body: string }>;
    };
    expect(body.athleteId).toBe("ivanov");
    expect(body.comments).toHaveLength(2);
    expect(body.comments.map((item) => item.authorRole).sort()).toEqual([
      "athlete",
      "coach",
    ]);
    expect(body.comments.map((item) => item.body).sort()).toEqual([
      "От атлета",
      "От тренера",
    ]);
  });

  it("coach2 получает 403 на GET и POST чужого атлета", async () => {
    const listed = await getComments(coach2Cookie, "&athleteId=ivanov");
    expect(listed.status).toBe(403);
    await expect(listed.json()).resolves.toEqual({ message: "Чужой план" });

    const posted = await postComment(coach2Cookie, {
      activityId: sampleActivity.id,
      body: "Чужой комментарий",
    });
    expect(posted.status).toBe(403);
    await expect(posted.json()).resolves.toEqual({ message: "Чужой план" });
  });

  it("атлет с чужим athleteId в query получает 403", async () => {
    const listed = await getComments(ivanovCookie, "&athleteId=smirnov");
    expect(listed.status).toBe(403);
    await expect(listed.json()).resolves.toEqual({ message: "Чужой план" });
  });

  it("неизвестный activityId отвечает 404", async () => {
    const posted = await postComment(coachCookie, {
      activityId: "missing-activity",
      body: "Текст",
    });
    expect(posted.status).toBe(404);
    await expect(posted.json()).resolves.toEqual({ message: "Активность не найдена" });
  });

  it("пустой body отвечает 400", async () => {
    const posted = await postComment(coachCookie, {
      activityId: sampleActivity.id,
      body: "   ",
    });
    expect(posted.status).toBe(400);
    await expect(posted.json()).resolves.toEqual({
      message: "Текст комментария не может быть пустым",
    });
  });

  it("без cookie отвечает 401", async () => {
    const listed = await fetch(
      `${baseUrl}/api/activity-comments?athleteId=ivanov&from=2026-12-01&to=2026-12-15`,
    );
    expect(listed.status).toBe(401);
  });
});
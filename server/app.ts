import { randomUUID, timingSafeEqual } from "node:crypto";

import express, { type NextFunction, type Request, type Response } from "express";

import {
  type Account,
  type AccountStore,
  dummyHash,
  type SessionStore,
  verifyPassword,
} from "./accounts";
import type { Activity, ActivityStore } from "./activityStore";
import type { ActivityComment, ActivityCommentStore } from "./activityCommentStore";
import type { WellnessDay, WellnessStore } from "./wellnessStore";
import type { DayKind, DayStore, Plan } from "./dayStore";
import type { GarminConnectionStore } from "./garminConnectionStore";
import { localDateInTimeZone } from "./localDate";
import type { RosterStore } from "./rosterStore";
import { buildAthleteSummary } from "./athleteSummary";
import { handleSmartAction } from "./smartAction";

const SESSION_COOKIE = "tp_session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const SESSION_MS = SESSION_SECONDS * 1000;

const databaseUnavailable = { message: "База недоступна" };
const sessionExpired = { message: "Сессия истекла" };
const badCredentials = { message: "Неверный логин или пароль" };
const foreignPlan = { message: "Чужой план" };
const activityNotFound = { message: "Активность не найдена" };
const MAX_COMMENT_BODY_LENGTH = 2000;

function readDate(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const date = value.trim();
  return date.length > 0 ? date : null;
}

function readAthleteId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const athleteId = value.trim();
  return athleteId.length > 0 ? athleteId : null;
}

function readIsoDate(value: unknown): string | null {
  const date = readDate(value);

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }

  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));

  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

function inclusiveDayCount(from: string, to: string): number {
  const fromUtc = Date.parse(`${from}T00:00:00.000Z`);
  const toUtc = Date.parse(`${to}T00:00:00.000Z`);
  return Math.round((toUtc - fromUtc) / 86_400_000) + 1;
}

function readNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return value;
}

function readStartedAt(value: unknown): string | null {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    return null;
  }

  return new Date(value).toISOString();
}

function readActivityId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const id = value.trim();
  return id.length > 0 ? id : null;
}

function readBearerSecret(header: string | undefined): string | null {
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }

  const secret = header.slice("Bearer ".length).trim();
  return secret.length > 0 ? secret : null;
}

function webhookSecretMatches(expected: string, provided: string): boolean {
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);

  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, providedBuffer);
}

interface PushActivityInput {
  id: string;
  startedAt: string;
  durationSeconds: number | null;
  distanceMeters: number | null;
  averagePaceSecPerKm: number | null;
  averagePowerWatts: number | null;
  averageHeartRate: number | null;
}

function readPushActivities(value: unknown): PushActivityInput[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const activities: PushActivityInput[] = [];

  for (const item of value) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      continue;
    }

    const id = readActivityId(item.id);
    const startedAt = readStartedAt(item.startedAt);

    if (!id || !startedAt) {
      continue;
    }

    activities.push({
      id,
      startedAt,
      durationSeconds: readNullableNumber(item.durationSeconds),
      distanceMeters: readNullableNumber(item.distanceMeters),
      averagePaceSecPerKm: readNullableNumber(item.averagePaceSecPerKm),
      averagePowerWatts: readNullableNumber(item.averagePowerWatts),
      averageHeartRate: readNullableNumber(item.averageHeartRate),
    });
  }

  return activities;
}

interface PushWellnessInput {
  localDate: string;
  restingHeartRate: number | null;
  hrvLastNight: number | null;
  sleepDurationSeconds: number | null;
  bodyBatteryMorning: number | null;
  trainingReadinessScore: number | null;
}

function readPushWellnessBody(value: unknown): PushWellnessInput | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const localDate = readIsoDate(value.localDate);

  if (!localDate) {
    return null;
  }

  return {
    localDate,
    restingHeartRate: readNullableNumber(value.restingHeartRate),
    hrvLastNight: readNullableNumber(value.hrvLastNight),
    sleepDurationSeconds: readNullableNumber(value.sleepDurationSeconds),
    bodyBatteryMorning: readNullableNumber(value.bodyBatteryMorning),
    trainingReadinessScore: readNullableNumber(value.trainingReadinessScore),
  };
}

interface ActivitiesBody {
  athleteId: string;
  from: string;
  to: string;
  activities: Activity[];
}

interface ActivityCommentsBody {
  athleteId: string;
  from: string;
  to: string;
  comments: ActivityComment[];
}

interface DayData {
  date: string;
  athleteId: string;
  workoutName: string;
  plan: Plan;
  dayKind: DayKind;
}

interface DayPlansBody {
  athleteId: string;
  from: string;
  to: string;
  days: DayData[];
}

interface WellnessBody {
  athleteId: string;
  from: string;
  to: string;
  days: WellnessDay[];
}

function readWorkoutName(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim();
}

function readDayKind(value: unknown): DayKind {
  return value === "rest" ? "rest" : "workout";
}

function readPlan(value: unknown): Plan {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }

  const plan: Plan = {};

  for (const [key, item] of Object.entries(value)) {
    if (key === "workoutName" || key === "athleteId" || typeof item !== "string") {
      continue;
    }

    plan[key] = item;
  }

  return plan;
}

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) {
    return null;
  }

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");

    if (separator === -1) {
      continue;
    }

    if (part.slice(0, separator).trim() === name) {
      const value = part.slice(separator + 1).trim();
      return value.length > 0 ? value : null;
    }
  }

  return null;
}

function isHttps(req: Request): boolean {
  if (req.secure) {
    return true;
  }

  const proto = req.headers["x-forwarded-proto"];
  return proto === "https" || (Array.isArray(proto) && proto[0] === "https");
}

function writeSessionCookie(req: Request, res: Response, token: string | null) {
  const parts = [
    `${SESSION_COOKIE}=${token ?? ""}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${token ? SESSION_SECONDS : 0}`,
  ];

  if (isHttps(req)) {
    parts.push("Secure");
  }

  res.setHeader("Set-Cookie", parts.join("; "));
}

function sessionBody(account: Account, expiresAt: string) {
  return {
    role: account.role,
    athleteId: account.athleteId,
    timeZone: account.timeZone,
    expiresAt,
  };
}

export type AppStores = {
  days: DayStore;
  accounts: AccountStore;
  sessions: SessionStore;
  roster: RosterStore;
  garmin: GarminConnectionStore;
  activities: ActivityStore;
  activityComments: ActivityCommentStore;
  wellness: WellnessStore;
};

export function createApp(stores: AppStores) {
  const {
    days,
    accounts,
    sessions,
    roster,
    garmin,
    activities,
    activityComments,
    wellness,
  } = stores;
  const app = express();

  async function authenticate(req: Request, res: Response): Promise<{ account: Account; expiresAt: string } | null> {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);

    if (!token) {
      res.status(401).json(sessionExpired);
      return null;
    }

    const session = await sessions.read(token);

    if (!session || Date.parse(session.expiresAt) <= Date.now()) {
      if (session) {
        await sessions.delete(token);
      }

      writeSessionCookie(req, res, null);
      res.status(401).json(sessionExpired);
      return null;
    }

    return session;
  }

  function requireSession(req: Request, res: Response, next: NextFunction) {
    void authenticate(req, res)
      .then((session) => {
        if (!session || res.headersSent) {
          return;
        }

        res.locals.account = session.account;
        next();
      })
      .catch(() => {
        if (!res.headersSent) {
          res.status(500).json(databaseUnavailable);
        }
      });
  }

  function accountFrom(res: Response): Account {
    return res.locals.account as Account;
  }

  async function canAccessAthlete(account: Account, athleteId: string): Promise<boolean> {
    if (account.role === "coach") {
      return roster.isPaired(account.id, athleteId);
    }

    return account.athleteId === athleteId;
  }

  async function allowAthlete(res: Response, athleteId: string): Promise<boolean> {
    try {
      if (await canAccessAthlete(accountFrom(res), athleteId)) {
        return true;
      }

      res.status(403).json(foreignPlan);
      return false;
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }

      return false;
    }
  }

  app.post("/api/login", express.json(), async (req, res) => {
    const login = typeof req.body?.login === "string" ? req.body.login : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    try {
      const found = login ? await accounts.findByLogin(login) : null;
      const matches = verifyPassword(password, found?.passwordHash ?? dummyHash());

      if (!found || !matches) {
        res.status(401).json(badCredentials);
        return;
      }

      const expiresAt = new Date(Date.now() + SESSION_MS);
      const token = await sessions.create(found.account.id, expiresAt);
      writeSessionCookie(req, res, token);
      res.status(200).json(sessionBody(found.account, expiresAt.toISOString()));
    } catch {
      res.status(500).json(databaseUnavailable);
    }
  });

  app.get("/api/session", async (req, res) => {
    try {
      const session = await authenticate(req, res);

      if (!session) {
        return;
      }

      res.status(200).json(sessionBody(session.account, session.expiresAt));
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  app.post("/api/logout", async (req, res) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);

    try {
      if (token) {
        await sessions.delete(token);
      }

      writeSessionCookie(req, res, null);
      res.status(204).end();
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  function athleteIdFromSession(res: Response): string | null {
    const account = accountFrom(res);

    if (account.role !== "athlete" || !account.athleteId) {
      res.status(403).json(foreignPlan);
      return null;
    }

    return account.athleteId;
  }

  function rejectForeignAthleteId(req: Request, res: Response, athleteId: string): boolean {
    if (!req.body || typeof req.body !== "object" || !("athleteId" in req.body)) {
      return false;
    }

    const requested = readAthleteId(req.body.athleteId);

    if (requested === athleteId) {
      return false;
    }

    res.status(403).json(foreignPlan);
    return true;
  }

  app.get("/api/garmin/connection", requireSession, async (_req, res) => {
    const athleteId = athleteIdFromSession(res);

    if (!athleteId) {
      return;
    }

    try {
      res.json(await garmin.get(athleteId));
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  app.post("/api/garmin/connect", requireSession, express.json(), async (req, res) => {
    const athleteId = athleteIdFromSession(res);

    if (!athleteId) {
      return;
    }

    if (rejectForeignAthleteId(req, res, athleteId)) {
      return;
    }

    try {
      const current = await garmin.get(athleteId);

      if (current.status === "connected") {
        res.json(current);
        return;
      }

      const connected = await garmin.connect(athleteId, new Date().toISOString(), athleteId);
      res.json(connected);
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  app.post("/api/garmin/disconnect", requireSession, express.json(), async (req, res) => {
    const athleteId = athleteIdFromSession(res);

    if (!athleteId) {
      return;
    }

    if (rejectForeignAthleteId(req, res, athleteId)) {
      return;
    }

    try {
      res.json(await garmin.disconnect(athleteId));
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  app.post("/api/garmin/push", express.json(), async (req, res) => {
    const expectedSecret = process.env.GARMIN_WEBHOOK_SECRET?.trim() ?? "";
    const providedSecret = readBearerSecret(req.headers.authorization);

    if (!expectedSecret || !providedSecret || !webhookSecretMatches(expectedSecret, providedSecret)) {
      res.status(401).json(sessionExpired);
      return;
    }

    const garminUserId = readAthleteId(req.body?.garminUserId);
    const pushActivities = readPushActivities(req.body?.activities);

    if (!garminUserId || pushActivities === null) {
      res.status(400).json({ message: "Некорректное тело push" });
      return;
    }

    try {
      const athleteId = await garmin.findAthleteIdByGarminUserId(garminUserId);

      if (!athleteId) {
        res.status(200).json({ accepted: 0 });
        return;
      }

      const account = await accounts.findById(athleteId);
      const timeZone = account?.timeZone ?? "UTC";
      const attemptAt = new Date();
      const attemptIso = attemptAt.toISOString();
      const attemptLocalDate = localDateInTimeZone(timeZone, attemptAt);
      const connection = await garmin.get(athleteId);
      const canStore = connection.status === "connected";
      let accepted = 0;

      for (const item of pushActivities) {
        if (!canStore) {
          break;
        }

        const activity: Activity = {
          id: item.id,
          athleteId,
          startedAt: item.startedAt,
          localDate: localDateInTimeZone(timeZone, new Date(item.startedAt)),
          durationSeconds: item.durationSeconds,
          distanceMeters: item.distanceMeters,
          averagePaceSecPerKm: item.averagePaceSecPerKm,
          averagePowerWatts: item.averagePowerWatts,
          averageHeartRate: item.averageHeartRate,
          receivedAt: attemptIso,
        };

        await activities.upsert(activity);
        accepted += 1;
      }

      if (accepted > 0) {
        await activities.markSyncSuccess(athleteId, attemptIso);
      }

      await activities.appendSyncLog(athleteId, attemptLocalDate, accepted > 0, attemptIso);
      res.status(200).json({ accepted });
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  app.post("/api/garmin/wellness/push", express.json(), async (req, res) => {
    const expectedSecret = process.env.GARMIN_WEBHOOK_SECRET?.trim() ?? "";
    const providedSecret = readBearerSecret(req.headers.authorization);

    if (!expectedSecret || !providedSecret || !webhookSecretMatches(expectedSecret, providedSecret)) {
      res.status(401).json(sessionExpired);
      return;
    }

    const garminUserId = readAthleteId(req.body?.garminUserId);
    const snapshot = readPushWellnessBody(req.body);

    if (!garminUserId || !snapshot) {
      res.status(400).json({ message: "Некорректное тело push" });
      return;
    }

    try {
      const athleteId = await garmin.findAthleteIdByGarminUserId(garminUserId);

      if (!athleteId) {
        res.status(200).json({ accepted: 0 });
        return;
      }

      const connection = await garmin.get(athleteId);

      if (connection.status !== "connected") {
        res.status(200).json({ accepted: 0 });
        return;
      }

      const receivedAt = new Date().toISOString();
      const day: WellnessDay = {
        athleteId,
        localDate: snapshot.localDate,
        restingHeartRate: snapshot.restingHeartRate,
        hrvLastNight: snapshot.hrvLastNight,
        sleepDurationSeconds: snapshot.sleepDurationSeconds,
        bodyBatteryMorning: snapshot.bodyBatteryMorning,
        trainingReadinessScore: snapshot.trainingReadinessScore,
        receivedAt,
      };

      await wellness.upsert(day);
      res.status(200).json({ accepted: 1 });
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  app.get("/api/garmin/sync", requireSession, async (req, res) => {
    const account = accountFrom(res);
    let athleteId = readAthleteId(req.query.athleteId);

    if (!athleteId) {
      if (account.role === "athlete" && account.athleteId) {
        athleteId = account.athleteId;
      } else {
        res.status(400).json({ message: "Параметр athleteId обязателен" });
        return;
      }
    }

    if (!(await allowAthlete(res, athleteId))) {
      return;
    }

    try {
      const connection = await garmin.get(athleteId);
      const sync = await activities.getSync(athleteId);
      res.json({
        athleteId,
        connected: connection.status === "connected",
        lastSuccessfulSyncAt: sync.lastSuccessfulSyncAt,
      });
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  app.get("/api/activities", requireSession, async (req, res) => {
    const account = accountFrom(res);
    let athleteId = readAthleteId(req.query.athleteId);

    if (!athleteId) {
      if (account.role === "athlete" && account.athleteId) {
        athleteId = account.athleteId;
      } else {
        res.status(400).json({ message: "Параметр athleteId обязателен" });
        return;
      }
    }

    const from = readIsoDate(req.query.from);

    if (!from) {
      res.status(400).json({ message: "Параметр from обязателен" });
      return;
    }

    const to = readIsoDate(req.query.to);

    if (!to) {
      res.status(400).json({ message: "Параметр to обязателен" });
      return;
    }

    if (!(await allowAthlete(res, athleteId))) {
      return;
    }

    if (from > to || inclusiveDayCount(from, to) > 31) {
      res.status(400).json({ message: "Период длиннее 31 дня" });
      return;
    }

    try {
      const stored = await activities.listByAthletePeriod(athleteId, from, to);
      const body: ActivitiesBody = {
        athleteId,
        from,
        to,
        activities: stored,
      };
      res.json(body);
    } catch {
      res.status(500).json(databaseUnavailable);
    }
  });

  app.get("/api/wellness", requireSession, async (req, res) => {
    if (accountFrom(res).role !== "coach") {
      res.status(403).json(foreignPlan);
      return;
    }

    const athleteId = readAthleteId(req.query.athleteId);

    if (!athleteId) {
      res.status(400).json({ message: "Параметр athleteId обязателен" });
      return;
    }

    const from = readIsoDate(req.query.from);

    if (!from) {
      res.status(400).json({ message: "Параметр from обязателен" });
      return;
    }

    const to = readIsoDate(req.query.to);

    if (!to) {
      res.status(400).json({ message: "Параметр to обязателен" });
      return;
    }

    if (!(await allowAthlete(res, athleteId))) {
      return;
    }

    if (from > to || inclusiveDayCount(from, to) > 31) {
      res.status(400).json({ message: "Период длиннее 31 дня" });
      return;
    }

    try {
      const stored = await wellness.listByAthletePeriod(athleteId, from, to);
      const body: WellnessBody = {
        athleteId,
        from,
        to,
        days: stored,
      };
      res.json(body);
    } catch {
      res.status(500).json(databaseUnavailable);
    }
  });

  app.get("/api/activity-comments", requireSession, async (req, res) => {
    let athleteId = readAthleteId(req.query.athleteId);

    if (!athleteId) {
      const account = accountFrom(res);

      if (account.role === "athlete" && account.athleteId) {
        athleteId = account.athleteId;
      } else {
        res.status(400).json({ message: "Параметр athleteId обязателен" });
        return;
      }
    }

    const from = readIsoDate(req.query.from);

    if (!from) {
      res.status(400).json({ message: "Параметр from обязателен" });
      return;
    }

    const to = readIsoDate(req.query.to);

    if (!to) {
      res.status(400).json({ message: "Параметр to обязателен" });
      return;
    }

    if (!(await allowAthlete(res, athleteId))) {
      return;
    }

    if (from > to || inclusiveDayCount(from, to) > 31) {
      res.status(400).json({ message: "Период длиннее 31 дня" });
      return;
    }

    try {
      const comments = await activityComments.listByAthletePeriod(
        athleteId,
        from,
        to,
      );
      const body: ActivityCommentsBody = {
        athleteId,
        from,
        to,
        comments,
      };
      res.json(body);
    } catch {
      res.status(500).json(databaseUnavailable);
    }
  });

  app.post(
    "/api/activity-comments",
    requireSession,
    express.json(),
    async (req, res) => {
      const activityId = readActivityId(req.body?.activityId);

      if (!activityId) {
        res.status(400).json({ message: "Параметр activityId обязателен" });
        return;
      }

      const rawBody =
        typeof req.body?.body === "string" ? req.body.body.trim() : "";

      if (rawBody.length === 0) {
        res.status(400).json({ message: "Текст комментария не может быть пустым" });
        return;
      }

      if (rawBody.length > MAX_COMMENT_BODY_LENGTH) {
        res.status(400).json({
          message: `Текст комментария длиннее ${MAX_COMMENT_BODY_LENGTH} символов`,
        });
        return;
      }

      let activityAthleteId: string | null;

      try {
        activityAthleteId = await activityComments.findActivityAthleteId(activityId);
      } catch {
        res.status(500).json(databaseUnavailable);
        return;
      }

      if (!activityAthleteId) {
        res.status(404).json(activityNotFound);
        return;
      }

      if (!(await allowAthlete(res, activityAthleteId))) {
        return;
      }

      const account = accountFrom(res);
      const comment: ActivityComment = {
        id: randomUUID(),
        activityId,
        authorUserId: account.id,
        authorRole: account.role,
        body: rawBody,
        createdAt: new Date().toISOString(),
      };

      try {
        const stored = await activityComments.add(comment);
        res.status(201).json(stored);
      } catch {
        res.status(500).json(databaseUnavailable);
      }
    },
  );

  app.get("/api/athlete-summary", requireSession, async (req, res) => {
    if (accountFrom(res).role !== "coach") {
      res.status(403).json(foreignPlan);
      return;
    }

    const athleteId = readAthleteId(req.query.athleteId);

    if (!athleteId) {
      res.status(400).json({ message: "Параметр athleteId обязателен" });
      return;
    }

    if (!(await allowAthlete(res, athleteId))) {
      return;
    }

    let timeZone: string | null = null;

    try {
      const athletes = await roster.listByCoach(accountFrom(res).id);
      timeZone = athletes.find((athlete) => athlete.id === athleteId)?.timeZone ?? null;
    } catch {
      res.status(500).json(databaseUnavailable);
      return;
    }

    if (!timeZone) {
      res.status(403).json(foreignPlan);
      return;
    }

    try {
      const body = await buildAthleteSummary(
        days,
        activities,
        athleteId,
        timeZone,
        new Date(),
      );
      res.json(body);
    } catch {
      res.status(500).json(databaseUnavailable);
    }
  });

  app.get("/api/roster", requireSession, async (_req, res) => {
    if (accountFrom(res).role !== "coach") {
      res.status(403).json(foreignPlan);
      return;
    }

    try {
      const athletes = await roster.listByCoach(accountFrom(res).id);
      res.json({ athletes });
    } catch {
      if (!res.headersSent) {
        res.status(500).json(databaseUnavailable);
      }
    }
  });

  app.get("/api/dayPlan", requireSession, async (req, res) => {
    const date = readDate(req.query.date);

    if (!date) {
      res.status(400).json({ message: "Параметр date обязателен" });
      return;
    }

    const athleteId = readAthleteId(req.query.athleteId);

    if (!athleteId) {
      res.status(400).json({ message: "Параметр athleteId обязателен" });
      return;
    }

    if (!(await allowAthlete(res, athleteId))) {
      return;
    }

    try {
      const stored = await days.get(athleteId, date);
      const body: DayData = {
        date,
        athleteId,
        workoutName: stored?.workoutName ?? "",
        plan: stored?.plan ?? {},
        dayKind: stored?.dayKind ?? "workout",
      };
      res.json(body);
    } catch {
      res.status(500).json(databaseUnavailable);
    }
  });

  app.get("/api/dayPlans", requireSession, async (req, res) => {
    const athleteId = readAthleteId(req.query.athleteId);

    if (!athleteId) {
      res.status(400).json({ message: "Параметр athleteId обязателен" });
      return;
    }

    const from = readIsoDate(req.query.from);

    if (!from) {
      res.status(400).json({ message: "Параметр from обязателен" });
      return;
    }

    const to = readIsoDate(req.query.to);

    if (!to) {
      res.status(400).json({ message: "Параметр to обязателен" });
      return;
    }

    if (!(await allowAthlete(res, athleteId))) {
      return;
    }

    if (from > to || inclusiveDayCount(from, to) > 31) {
      res.status(400).json({ message: "Период длиннее 31 дня" });
      return;
    }

    try {
      const stored = await days.list(athleteId, from, to);
      const body: DayPlansBody = {
        athleteId,
        from,
        to,
        days: stored.map((day) => ({
          date: day.date,
          athleteId,
          workoutName: day.workoutName,
          plan: day.plan,
          dayKind: day.dayKind,
        })),
      };
      res.json(body);
    } catch {
      res.status(500).json(databaseUnavailable);
    }
  });

  app.post("/api/saveBuilderDay", requireSession, express.json(), async (req, res) => {
    const date = readDate(req.body?.date);

    if (!date) {
      res.status(400).json({ message: "Параметр date обязателен" });
      return;
    }

    const athleteId = readAthleteId(req.body?.athleteId);

    if (!athleteId) {
      res.status(400).json({ message: "Параметр athleteId обязателен" });
      return;
    }

    if (!(await allowAthlete(res, athleteId))) {
      return;
    }

    const dayKind = readDayKind(req.body?.dayKind);
    const workoutName = dayKind === "rest" ? "" : readWorkoutName(req.body?.workoutName);
    const plan = dayKind === "rest" ? {} : readPlan(req.body?.plan);

    try {
      await days.set(athleteId, date, { workoutName, plan, dayKind });
      const body: DayData = { date, athleteId, workoutName, plan, dayKind };
      res.json(body);
    } catch {
      res.status(500).json(databaseUnavailable);
    }
  });

  app.post(
    "/api/smartAction",
    requireSession,
    (req, res, next) => {
      if (accountFrom(res).role === "athlete") {
        res.status(403).json(foreignPlan);
        return;
      }

      next();
    },
    express.json(),
    async (req, res) => {
      const date = readDate(req.body?.date);

      if (!date) {
        res.status(400).json({ message: "Параметр date обязателен" });
        return;
      }

      const athleteId = readAthleteId(req.body?.athleteId);

      if (!athleteId) {
        res.status(400).json({ message: "Параметр athleteId обязателен" });
        return;
      }

      if (!(await allowAthlete(res, athleteId))) {
        return;
      }

      let stored;

      try {
        stored = await days.get(athleteId, date);
      } catch {
        res.status(500).json(databaseUnavailable);
        return;
      }

      if (!stored) {
        res.status(404).json({ message: "План на эту дату не найден" });
        return;
      }

      await handleSmartAction(req, res, {
        date,
        athleteId,
        action: req.body?.action,
        day: {
          workoutName: stored.workoutName,
          plan: { ...stored.plan },
        },
      });
    },
  );

  return app;
}

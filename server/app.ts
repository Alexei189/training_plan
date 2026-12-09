import express, { type NextFunction, type Request, type Response } from "express";

import {
  type Account,
  type AccountStore,
  dummyHash,
  type SessionStore,
  verifyPassword,
} from "./accounts";
import type { DayKind, DayStore, Plan } from "./dayStore";
import { handleSmartAction } from "./smartAction";

const SESSION_COOKIE = "tp_session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const SESSION_MS = SESSION_SECONDS * 1000;

const databaseUnavailable = { message: "База недоступна" };
const sessionExpired = { message: "Сессия истекла" };
const badCredentials = { message: "Неверный логин или пароль" };
const foreignPlan = { message: "Чужой план" };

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

interface DayData {
  date: string;
  athleteId: string;
  workoutName: string;
  plan: Plan;
  dayKind: DayKind;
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

function canAccessAthlete(account: Account, athleteId: string): boolean {
  if (account.role === "coach") {
    return true;
  }

  return account.athleteId === athleteId;
}

export type AppStores = {
  days: DayStore;
  accounts: AccountStore;
  sessions: SessionStore;
};

export function createApp(stores: AppStores) {
  const { days, accounts, sessions } = stores;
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

    if (!canAccessAthlete(accountFrom(res), athleteId)) {
      res.status(403).json(foreignPlan);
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

    if (!canAccessAthlete(accountFrom(res), athleteId)) {
      res.status(403).json(foreignPlan);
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

      if (!canAccessAthlete(accountFrom(res), athleteId)) {
        res.status(403).json(foreignPlan);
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

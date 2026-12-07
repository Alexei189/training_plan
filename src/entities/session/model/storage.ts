import { isRole, roles } from "@/shared/config/roles";

import type { StoredSession } from "./types";

export const SESSION_STORAGE_KEY = "training-plan-session";

export type StoredSessionRead =
  | { status: "valid"; session: StoredSession }
  | { status: "expired" }
  | { status: "absent" };

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const item = value as Record<string, unknown>;

  if (
    !isRole(item.role) ||
    typeof item.timeZone !== "string" ||
    item.timeZone.length === 0
  ) {
    return false;
  }

  if (
    typeof item.expiresAt !== "string" ||
    Number.isNaN(Date.parse(item.expiresAt))
  ) {
    return false;
  }

  if (item.role === roles.athlete) {
    return typeof item.athleteId === "string" && item.athleteId.length > 0;
  }

  return item.athleteId === null;
}

export function readStoredSession(): StoredSessionRead {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);

    if (!raw) {
      return { status: "absent" };
    }

    const parsed: unknown = JSON.parse(raw);

    if (!isStoredSession(parsed)) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return { status: "absent" };
    }

    if (Date.parse(parsed.expiresAt) <= Date.now()) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return { status: "expired" };
    }

    return { status: "valid", session: parsed };
  } catch {
    return { status: "absent" };
  }
}

export function persistSession(profile: StoredSession | null) {
  const next = profile ? JSON.stringify(profile) : null;

  try {
    if (localStorage.getItem(SESSION_STORAGE_KEY) === next) {
      return;
    }

    if (next) {
      localStorage.setItem(SESSION_STORAGE_KEY, next);
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Хранилище недоступно — профиль останется только в текущей вкладке.
  }
}

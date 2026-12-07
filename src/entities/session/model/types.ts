import type { Role } from "@/shared/config/roles";

export type StoredSession = {
  role: Role;
  athleteId: string | null;
  timeZone: string;
  expiresAt: string;
};

export type SessionPhase = "checking" | "anonymous" | "authenticated";

export interface SessionState {
  profile: StoredSession | null;
  phase: SessionPhase;
}

export type LoginRequest = {
  login: string;
  password: string;
};

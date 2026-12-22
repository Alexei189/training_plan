import type { PlanSectionKey } from "@/shared/config/planSections";

export type DayKind = "workout" | "rest";

export interface DayData {
  date: string;
  athleteId: string;
  workoutName: string;
  plan: Plan;
  dayKind: DayKind;
}

export type Plan = Partial<Record<PlanSectionKey, string>>;

export interface DayArgs {
  date: string;
  athleteId: string;
  cacheToday?: boolean;
}

export interface DayPlansArgs {
  athleteId: string;
  from: string;
  to: string;
}

export interface DayPlans {
  athleteId: string;
  from: string;
  to: string;
  days: DayData[];
}

export type SaveBuilderDayBody = {
  date: string;
  athleteId: string;
  workoutName: string;
  plan: Partial<Record<string, string>>;
  dayKind?: DayKind;
};

export type SmartActionBody = {
  date: string;
  athleteId: string;
  action: string;
};

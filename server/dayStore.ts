export type Plan = Record<string, string>;

export type DayKind = "workout" | "rest";

export type StoredDay = {
  workoutName: string;
  plan: Plan;
  dayKind: DayKind;
};

export type ListedDay = StoredDay & {
  date: string;
};

export type DayStore = {
  get(athleteId: string, date: string): Promise<StoredDay | null>;
  set(athleteId: string, date: string, day: StoredDay): Promise<void>;
  list(athleteId: string, from: string, to: string): Promise<ListedDay[]>;
};

export type Plan = Record<string, string>;

export type StoredDay = {
  workoutName: string;
  plan: Plan;
};

export type DayStore = {
  get(athleteId: string, date: string): Promise<StoredDay | null>;
  set(athleteId: string, date: string, day: StoredDay): Promise<void>;
};

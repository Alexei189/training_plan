import type { DayStore, StoredDay } from "./dayStore";

function storageKey(athleteId: string, date: string): string {
  return `${athleteId}\0${date}`;
}

function copyDay(day: StoredDay): StoredDay {
  return {
    workoutName: day.workoutName,
    plan: { ...day.plan },
    dayKind: day.dayKind,
  };
}

export function createMemoryStore(): DayStore {
  const days = new Map<string, StoredDay>();

  return {
    async get(athleteId, date) {
      const stored = days.get(storageKey(athleteId, date));
      return stored ? copyDay(stored) : null;
    },

    async set(athleteId, date, day) {
      days.set(storageKey(athleteId, date), copyDay(day));
    },
  };
}

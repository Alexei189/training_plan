import type { DayStore, ListedDay, StoredDay } from "./dayStore";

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

    async list(athleteId, from, to) {
      const prefix = `${athleteId}\0`;
      const rows: ListedDay[] = [];

      for (const [key, day] of days) {
        if (!key.startsWith(prefix)) {
          continue;
        }

        const date = key.slice(prefix.length);

        if (date < from || date > to) {
          continue;
        }

        rows.push({ date, ...copyDay(day) });
      }

      rows.sort((left, right) => (left.date < right.date ? 1 : left.date > right.date ? -1 : 0));
      return rows;
    },
  };
}

import type { Activity, ActivityStore } from "./activityStore";
import type { DayStore, ListedDay } from "./dayStore";
import { localDateInTimeZone } from "./localDate";

export type SummaryMismatchLists = {
  missedWorkoutDates: string[];
  unexpectedActivityDates: string[];
  restWithActivityDates: string[];
  workoutWithFactDates: string[];
};

export type SummaryWindow = {
  from: string;
  to: string;
  plan: {
    workoutDays: number;
    restDays: number;
  };
  fact: {
    activityDays: number;
    activityCount: number;
    totalDistanceMeters: number | null;
    totalDurationSeconds: number | null;
  };
  mismatches: SummaryMismatchLists;
};

export type AthleteSummaryResponse = {
  athleteId: string;
  timeZone: string;
  asOfDate: string;
  windows: {
    days7: SummaryWindow;
    days14: SummaryWindow;
  };
};

function shiftIsoDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");

  return `${y}-${m}-${d}`;
}

export function summaryPeriodBounds(
  timeZone: string,
  now: Date,
  lengthDays: 7 | 14,
): { from: string; to: string } {
  const to = localDateInTimeZone(timeZone, now);
  const from = shiftIsoDate(to, -(lengthDays - 1));

  return { from, to };
}

function dateInRange(date: string, from: string, to: string): boolean {
  return date >= from && date <= to;
}

function sortDatesDesc(dates: string[]): string[] {
  return [...dates].sort((left, right) => (left < right ? 1 : left > right ? -1 : 0));
}

function sumNullable(values: Array<number | null>): number | null {
  let total = 0;
  let seen = false;

  for (const value of values) {
    if (value === null) {
      continue;
    }

    seen = true;
    total += value;
  }

  return seen ? total : null;
}

export function buildSummaryWindow(
  from: string,
  to: string,
  days: ListedDay[],
  activities: Activity[],
): SummaryWindow {
  const plansInWindow = days.filter((day) => dateInRange(day.date, from, to));
  const activitiesInWindow = activities.filter((activity) =>
    dateInRange(activity.localDate, from, to),
  );

  let workoutDays = 0;
  let restDays = 0;
  const planByDate = new Map<string, ListedDay>();

  for (const day of plansInWindow) {
    planByDate.set(day.date, day);

    if (day.dayKind === "workout") {
      workoutDays += 1;
    } else {
      restDays += 1;
    }
  }

  const activitiesByDate = new Map<string, Activity[]>();

  for (const activity of activitiesInWindow) {
    const bucket = activitiesByDate.get(activity.localDate);

    if (bucket) {
      bucket.push(activity);
    } else {
      activitiesByDate.set(activity.localDate, [activity]);
    }
  }

  const missedWorkoutDates: string[] = [];
  const unexpectedActivityDates: string[] = [];
  const restWithActivityDates: string[] = [];
  const workoutWithFactDates: string[] = [];

  for (const [date, day] of planByDate) {
    const hasActivity = (activitiesByDate.get(date)?.length ?? 0) > 0;

    if (day.dayKind === "workout") {
      if (hasActivity) {
        workoutWithFactDates.push(date);
      } else {
        missedWorkoutDates.push(date);
      }
    } else if (hasActivity) {
      restWithActivityDates.push(date);
    }
  }

  for (const date of activitiesByDate.keys()) {
    if (!planByDate.has(date)) {
      unexpectedActivityDates.push(date);
    }
  }

  return {
    from,
    to,
    plan: { workoutDays, restDays },
    fact: {
      activityDays: activitiesByDate.size,
      activityCount: activitiesInWindow.length,
      totalDistanceMeters: sumNullable(
        activitiesInWindow.map((activity) => activity.distanceMeters),
      ),
      totalDurationSeconds: sumNullable(
        activitiesInWindow.map((activity) => activity.durationSeconds),
      ),
    },
    mismatches: {
      missedWorkoutDates: sortDatesDesc(missedWorkoutDates),
      unexpectedActivityDates: sortDatesDesc(unexpectedActivityDates),
      restWithActivityDates: sortDatesDesc(restWithActivityDates),
      workoutWithFactDates: sortDatesDesc(workoutWithFactDates),
    },
  };
}

export async function buildAthleteSummary(
  days: DayStore,
  activities: ActivityStore,
  athleteId: string,
  timeZone: string,
  now: Date,
): Promise<AthleteSummaryResponse> {
  const bounds7 = summaryPeriodBounds(timeZone, now, 7);
  const bounds14 = summaryPeriodBounds(timeZone, now, 14);
  const asOfDate = localDateInTimeZone(timeZone, now);

  const [listedDays, activityList] = await Promise.all([
    days.list(athleteId, bounds14.from, bounds14.to),
    activities.listByAthletePeriod(athleteId, bounds14.from, bounds14.to),
  ]);

  return {
    athleteId,
    timeZone,
    asOfDate,
    windows: {
      days7: buildSummaryWindow(bounds7.from, bounds7.to, listedDays, activityList),
      days14: buildSummaryWindow(bounds14.from, bounds14.to, listedDays, activityList),
    },
  };
}
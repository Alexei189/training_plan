import type { Activity } from "@/entities/activity";
import type { DayData } from "@/entities/day-plan";

export type PeriodRow = {
  date: string;
  day: DayData | null;
  activities: Activity[];
};

export function mergePeriodRows(
  days: DayData[],
  activities: Activity[],
): PeriodRow[] {
  const dayByDate = new Map(days.map((day) => [day.date, day]));
  const activitiesByDate = new Map<string, Activity[]>();

  for (const activity of activities) {
    const bucket = activitiesByDate.get(activity.localDate);

    if (bucket) {
      bucket.push(activity);
    } else {
      activitiesByDate.set(activity.localDate, [activity]);
    }
  }

  const dates = Array.from(
    new Set([
      ...Array.from(dayByDate.keys()),
      ...Array.from(activitiesByDate.keys()),
    ]),
  );

  return dates
    .sort((left, right) => right.localeCompare(left))
    .map((date) => ({
      date,
      day: dayByDate.get(date) ?? null,
      activities: activitiesByDate.get(date) ?? [],
    }));
}

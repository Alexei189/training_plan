import type { Activity } from "@/entities/activity";

export function sortActivitiesByLocalDate(activities: Activity[]): Activity[] {
  return [...activities].sort((left, right) => {
    const byDate = right.localDate.localeCompare(left.localDate);

    if (byDate !== 0) {
      return byDate;
    }

    return right.startedAt.localeCompare(left.startedAt);
  });
}

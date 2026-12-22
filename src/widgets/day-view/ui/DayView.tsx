import clsx from "clsx";

import {
  type DayData,
  type Plan,
  useGetDayPlanQuery,
} from "@/entities/day-plan";
import { planSectionKeys, planSections } from "@/shared/config/planSections";
import { getDateWithWeekDay } from "@/shared/lib/date";
import { TextCard } from "@/shared/ui/text-card";

import styles from "./DayView.module.css";

export type DayViewDensity = "today" | "history";

type DayViewProps = {
  date: string;
  athleteId: string;
  density: DayViewDensity;
  cacheToday?: boolean;
};

function hasNonemptyPlan(plan: Plan | undefined): boolean {
  if (!plan) {
    return false;
  }

  return planSectionKeys.some((key) => (plan[key] ?? "").trim().length > 0);
}

function isVisibleSectionText(value: string | undefined): value is string {
  return Boolean(value && value.trim());
}

function DayView({
  date,
  athleteId,
  density,
  cacheToday = false,
}: DayViewProps) {
  const { data } = useGetDayPlanQuery(
    cacheToday ? { date, athleteId, cacheToday: true } : { date, athleteId },
  );
  const workoutName = (data?.workoutName ?? "").trim();
  const isTodayDensity = density === "today";
  const status = getDayStatus(data, density, workoutName);

  return (
    <div className={clsx(styles.root, isTodayDensity && styles.todayLarge)}>
      <div className={styles.header}>
        <div>{getDateWithWeekDay(date)}</div>
        {workoutName && !status ? (
          <div className={styles.title}>{workoutName}</div>
        ) : null}
      </div>
      <div className={styles.body}>
        {status ? <p className={styles.status}>{status}</p> : null}
        {!status
          ? planSectionKeys.map((key) => {
              const text = data?.plan[key];

              return isVisibleSectionText(text) ? (
                <TextCard
                  key={key}
                  header={planSections[key].label}
                  text={text}
                  backgroundColor={planSections[key].backgroundColor}
                />
              ) : null;
            })
          : null}
      </div>
    </div>
  );
}

function getDayStatus(
  data: DayData | undefined,
  density: DayViewDensity,
  workoutName: string,
): string | null {
  if (!data) {
    return null;
  }

  if (data.dayKind === "rest") {
    return "День отдыха";
  }

  if (
    density === "today" &&
    data.dayKind === "workout" &&
    !workoutName &&
    !hasNonemptyPlan(data.plan)
  ) {
    return "На сегодня плана нет";
  }

  return null;
}

export default DayView;

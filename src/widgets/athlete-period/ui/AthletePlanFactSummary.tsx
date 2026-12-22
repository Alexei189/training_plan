import {
  formatDistanceMeters,
  formatDurationSeconds,
} from "@/entities/activity";
import {
  type SummaryWindow,
  useGetAthleteSummaryQuery,
} from "@/entities/athlete-summary";

import { formatSummaryLocalDate } from "../lib/formatSummaryLocalDate";

import styles from "./AthletePeriod.module.css";

type AthletePlanFactSummaryProps = {
  athleteId: string;
};

type MismatchSection = {
  key: string;
  title: string;
  dates: string[];
};

function volumeLabel(meters: number | null): string {
  if (meters === null) {
    return "Нет данных по объёму";
  }

  return formatDistanceMeters(meters);
}

function durationLabel(seconds: number | null): string {
  if (seconds === null) {
    return "Нет данных по длительности";
  }

  return formatDurationSeconds(seconds);
}

function mismatchSections(summaryWindow: SummaryWindow): MismatchSection[] {
  const { mismatches } = summaryWindow;

  return [
    {
      key: "missed",
      title: "Пропуски",
      dates: mismatches.missedWorkoutDates,
    },
    {
      key: "unexpected",
      title: "Факт без плана",
      dates: mismatches.unexpectedActivityDates,
    },
    {
      key: "restWithActivity",
      title: "Отдых с активностью",
      dates: mismatches.restWithActivityDates,
    },
  ].filter((section) => section.dates.length > 0);
}

function SummaryWindowBlock({
  windowId,
  title,
  summaryWindow,
}: {
  windowId: string;
  title: string;
  summaryWindow: SummaryWindow;
}) {
  const mismatches = mismatchSections(summaryWindow);
  const headingId = `summary-window-${windowId}`;

  return (
    <section className={styles.summaryWindow} aria-labelledby={headingId}>
      <h3 className={styles.summaryWindowTitle} id={headingId}>
        {title}
      </h3>
      <dl className={styles.summaryStats}>
        <div className={styles.summaryStatRow}>
          <dt>Назначено тренировок</dt>
          <dd>{summaryWindow.plan.workoutDays}</dd>
        </div>
        <div className={styles.summaryStatRow}>
          <dt>Дней отдыха</dt>
          <dd>{summaryWindow.plan.restDays}</dd>
        </div>
        <div className={styles.summaryStatRow}>
          <dt>Дней с фактом</dt>
          <dd>{summaryWindow.fact.activityDays}</dd>
        </div>
        <div className={styles.summaryStatRow}>
          <dt>Активностей</dt>
          <dd>{summaryWindow.fact.activityCount}</dd>
        </div>
        <div className={styles.summaryStatRow}>
          <dt>Дистанция</dt>
          <dd>{volumeLabel(summaryWindow.fact.totalDistanceMeters)}</dd>
        </div>
        <div className={styles.summaryStatRow}>
          <dt>Длительность</dt>
          <dd>{durationLabel(summaryWindow.fact.totalDurationSeconds)}</dd>
        </div>
      </dl>
      {mismatches.length > 0 ? (
        <ul className={styles.summaryMismatchList}>
          {mismatches.map((section) => (
            <li key={section.key} className={styles.summaryMismatchItem}>
              <span className={styles.summaryMismatchTitle}>
                {section.title}
              </span>
              <span className={styles.summaryMismatchDates}>
                {section.dates.map(formatSummaryLocalDate).join(", ")}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function AthletePlanFactSummary({ athleteId }: AthletePlanFactSummaryProps) {
  const skip = athleteId.length === 0;
  const { data, isLoading, isError } = useGetAthleteSummaryQuery(
    { athleteId },
    { skip },
  );

  if (skip) {
    return null;
  }

  return (
    <section
      className={styles.summary}
      aria-label="Сводка план и факт"
      aria-busy={isLoading && data === undefined}
    >
      {isLoading && data === undefined ? (
        <p className={styles.summaryStatus}>Загрузка сводки…</p>
      ) : null}
      {isError ? (
        <p className={styles.summaryStatus}>Сводка недоступна</p>
      ) : null}
      {data ? (
        <div className={styles.summaryWindows}>
          <SummaryWindowBlock
            windowId="days7"
            title="7 дней"
            summaryWindow={data.windows.days7}
          />
          <SummaryWindowBlock
            windowId="days14"
            title="14 дней"
            summaryWindow={data.windows.days14}
          />
        </div>
      ) : null}
    </section>
  );
}

export default AthletePlanFactSummary;

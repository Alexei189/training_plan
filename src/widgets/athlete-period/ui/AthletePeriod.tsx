import { useMemo } from "react";

import { selectAthleteId } from "@/features/select-athlete";
import {
  useGetActivitiesQuery,
  useGetGarminSyncQuery,
} from "@/entities/activity";
import {
  type ActivityComment,
  groupCommentsByActivityId,
  useGetActivityCommentsQuery,
} from "@/entities/activity-comment";
import { useGetRosterQuery } from "@/entities/athlete";
import {
  type DayData,
  type Plan,
  useGetDayPlansQuery,
} from "@/entities/day-plan";
import { planSectionKeys, planSections } from "@/shared/config/planSections";
import { periodEndingToday } from "@/shared/lib/date";
import { useAppSelector } from "@/shared/lib/redux";

import { mergePeriodRows, type PeriodRow } from "../model/mergePeriodRows";

import ActivityFactCard from "./ActivityFactCard";
import AthletePlanFactSummary from "./AthletePlanFactSummary";
import GarminFreshness from "./GarminFreshness";

import styles from "./AthletePeriod.module.css";

function isVisibleSectionText(value: string | undefined): value is string {
  return Boolean(value && value.trim());
}

function nonemptyBlocks(plan: Plan): Array<{ key: string; text: string }> {
  return planSectionKeys.flatMap((key) => {
    const text = plan[key];
    return isVisibleSectionText(text) ? [{ key, text }] : [];
  });
}

function AthletePeriod() {
  const athleteId = useAppSelector(selectAthleteId);
  const { data: roster } = useGetRosterQuery();
  const timeZone = roster?.athletes.find(
    (athlete) => athlete.id === athleteId,
  )?.timeZone;
  const period = useMemo(
    () => (timeZone ? periodEndingToday(timeZone, new Date()) : null),
    [timeZone],
  );
  const skip = athleteId.length === 0 || period === null;
  const queryArgs = {
    athleteId,
    from: period?.from ?? "",
    to: period?.to ?? "",
  };
  const { data: dayPlansData } = useGetDayPlansQuery(queryArgs, { skip });
  const { data: activitiesData } = useGetActivitiesQuery(queryArgs, { skip });
  const { data: commentsData } = useGetActivityCommentsQuery(queryArgs, {
    skip,
  });
  const { data: syncData } = useGetGarminSyncQuery(
    skip ? undefined : { athleteId },
    { skip },
  );
  const rows = useMemo(
    () =>
      mergePeriodRows(
        dayPlansData?.days ?? [],
        activitiesData?.activities ?? [],
      ),
    [activitiesData?.activities, dayPlansData?.days],
  );
  const commentsByActivity = useMemo(
    () => groupCommentsByActivityId(commentsData?.comments ?? []),
    [commentsData?.comments],
  );
  const athleteFullName =
    roster?.athletes.find((athlete) => athlete.id === athleteId)?.fullName ??
    "";
  const listReady =
    !skip && dayPlansData !== undefined && activitiesData !== undefined;
  const showEmpty = listReady && rows.length === 0;

  return (
    <section className={styles.root} aria-label="Сохранённые дни">
      {athleteId.length > 0 ? (
        <AthletePlanFactSummary athleteId={athleteId} />
      ) : null}
      {syncData && timeZone ? (
        <GarminFreshness sync={syncData} timeZone={timeZone} />
      ) : null}
      {showEmpty ? (
        <p className={styles.empty}>В этом окне сохранённых дней нет</p>
      ) : null}
      {rows.length > 0 ? (
        <ul className={styles.list}>
          {rows.map((row) => (
            <li key={row.date} className={styles.row}>
              <DayRow
                row={row}
                athleteFullName={athleteFullName}
                timeZone={timeZone ?? "UTC"}
                commentsByActivity={commentsByActivity}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function DayRow({
  row,
  athleteFullName,
  timeZone,
  commentsByActivity,
}: {
  row: PeriodRow;
  athleteFullName: string;
  timeZone: string;
  commentsByActivity: Map<string, ActivityComment[]>;
}) {
  const { day, activities } = row;
  const hasPlan = day !== null;
  const hasActivities = activities.length > 0;

  return (
    <>
      <div className={styles.date}>{row.date}</div>
      {hasPlan ? <PlanSummary day={day} /> : null}
      {!hasPlan && hasActivities ? (
        <p className={styles.missingPlan}>Плана на этот день нет</p>
      ) : null}
      {hasPlan && !hasActivities ? (
        <p className={styles.fact}>Факта ещё нет</p>
      ) : null}
      {hasActivities ? (
        <ul className={styles.activityList}>
          {activities.map((activity) => (
            <li key={activity.id}>
              <ActivityFactCard
                activity={activity}
                comments={commentsByActivity.get(activity.id) ?? []}
                athleteFullName={athleteFullName}
                timeZone={timeZone}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function PlanSummary({ day }: { day: DayData }) {
  const workoutName = day.workoutName.trim();
  const blocks = day.dayKind === "rest" ? [] : nonemptyBlocks(day.plan);

  if (day.dayKind === "rest") {
    return <p className={styles.rest}>День отдыха</p>;
  }

  return (
    <>
      {workoutName ? <div className={styles.title}>{workoutName}</div> : null}
      {blocks.map((block) => (
        <p key={block.key} className={styles.block}>
          <span className={styles.blockLabel}>
            {planSections[block.key as keyof typeof planSections].label}
          </span>
          {block.text}
        </p>
      ))}
    </>
  );
}

export default AthletePeriod;

import { useMemo } from "react";

import {
  useGetActivitiesQuery,
  useGetGarminSyncQuery,
} from "@/entities/activity";
import {
  groupCommentsByActivityId,
  useGetActivityCommentsQuery,
} from "@/entities/activity-comment";
import { selectSessionProfile } from "@/entities/session";
import { periodEndingToday } from "@/shared/lib/date";
import { useAppSelector } from "@/shared/lib/redux";

import { sortActivitiesByLocalDate } from "../lib/sortActivitiesByLocalDate";

import WorkoutActivityCard from "./WorkoutActivityCard";

import styles from "./WorkoutHistory.module.css";

function WorkoutHistory() {
  const profile = useAppSelector(selectSessionProfile);
  const timeZone = profile?.timeZone;
  const period = useMemo(
    () => (timeZone ? periodEndingToday(timeZone, new Date()) : null),
    [timeZone],
  );
  const skip = !profile?.athleteId || period === null;
  const windowArgs = {
    from: period?.from ?? "",
    to: period?.to ?? "",
  };
  const { data: syncData } = useGetGarminSyncQuery(undefined, { skip });
  const { data: activitiesData } = useGetActivitiesQuery(windowArgs, { skip });
  const { data: commentsData } = useGetActivityCommentsQuery(windowArgs, {
    skip,
  });
  const commentsByActivity = useMemo(
    () => groupCommentsByActivityId(commentsData?.comments ?? []),
    [commentsData?.comments],
  );
  const sortedActivities = useMemo(
    () => sortActivitiesByLocalDate(activitiesData?.activities ?? []),
    [activitiesData?.activities],
  );
  const listReady =
    !skip && syncData !== undefined && activitiesData !== undefined;
  const connected = syncData?.connected === true;
  const showDisconnected = listReady && !connected;
  const showEmptyInWindow =
    listReady && connected && sortedActivities.length === 0;

  return (
    <section className={styles.root} aria-label="Мои тренировки">
      {showDisconnected ? (
        <p className={styles.empty}>Garmin не подключён</p>
      ) : null}
      {showEmptyInWindow ? (
        <p className={styles.empty}>В этом окне тренировок нет</p>
      ) : null}
      {listReady && connected && sortedActivities.length > 0 ? (
        <ul className={styles.list}>
          {sortedActivities.map((activity) => (
            <li key={activity.id}>
              <WorkoutActivityCard
                activity={activity}
                comments={commentsByActivity.get(activity.id) ?? []}
                timeZone={timeZone ?? "UTC"}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export default WorkoutHistory;

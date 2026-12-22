import { ActivityCommentThread } from "@/features/post-activity-comment";
import { type Activity, activityMetrics } from "@/entities/activity";
import type { ActivityComment } from "@/entities/activity-comment";

import styles from "./WorkoutHistory.module.css";

type WorkoutActivityCardProps = {
  activity: Activity;
  comments: ActivityComment[];
  timeZone: string;
};

function WorkoutActivityCard({
  activity,
  comments,
  timeZone,
}: WorkoutActivityCardProps) {
  const metrics = activityMetrics(activity);

  return (
    <article
      className={styles.activityCard}
      aria-labelledby={`activity-${activity.id}`}
    >
      <p id={`activity-${activity.id}`} className={styles.activityId}>
        {activity.id}
      </p>
      {metrics.length > 0 ? (
        <dl className={styles.metricList}>
          {metrics.map((metric) => (
            <div key={metric.key} className={styles.metricRow}>
              <dt className={styles.metricLabel}>{metric.label}</dt>
              <dd className={styles.metricValue}>{metric.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <ActivityCommentThread
        activityId={activity.id}
        comments={comments}
        athleteAuthorLabel="Вы"
        timeZone={timeZone}
      />
    </article>
  );
}

export default WorkoutActivityCard;

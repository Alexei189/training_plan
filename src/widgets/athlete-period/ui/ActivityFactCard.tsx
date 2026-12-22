import { ActivityCommentThread } from "@/features/post-activity-comment";
import { type Activity, activityMetrics } from "@/entities/activity";
import type { ActivityComment } from "@/entities/activity-comment";

import styles from "./AthletePeriod.module.css";

type ActivityFactCardProps = {
  activity: Activity;
  comments: ActivityComment[];
  athleteFullName: string;
  timeZone: string;
};

function ActivityFactCard({
  activity,
  comments,
  athleteFullName,
  timeZone,
}: ActivityFactCardProps) {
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
        athleteAuthorLabel={athleteFullName}
        timeZone={timeZone}
      />
    </article>
  );
}

export default ActivityFactCard;

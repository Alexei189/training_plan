import type { ActivityComment } from "../model/types";

export function groupCommentsByActivityId(
  comments: ActivityComment[],
): Map<string, ActivityComment[]> {
  const grouped = new Map<string, ActivityComment[]>();

  for (const comment of comments) {
    const bucket = grouped.get(comment.activityId);

    if (bucket) {
      bucket.push(comment);
      continue;
    }

    grouped.set(comment.activityId, [comment]);
  }

  return grouped;
}

import { type FormEvent, useId, useState } from "react";

import type { ActivityComment } from "@/entities/activity-comment";
import { formatSyncInstant } from "@/shared/lib/date/formatSyncInstant";

import { usePostActivityComment } from "../model/usePostActivityComment";

import styles from "./ActivityCommentThread.module.css";

type ActivityCommentThreadProps = {
  activityId: string;
  comments: ActivityComment[];
  athleteAuthorLabel: string;
  timeZone: string;
};

function authorLabel(
  comment: ActivityComment,
  athleteAuthorLabel: string,
): string {
  if (comment.authorRole === "coach") {
    return "Тренер";
  }

  return athleteAuthorLabel;
}

function ActivityCommentThread({
  activityId,
  comments,
  athleteAuthorLabel,
  timeZone,
}: ActivityCommentThreadProps) {
  const listId = useId();
  const [text, setText] = useState("");
  const { submit, isLoading } = usePostActivityComment(activityId);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ok = await submit(text);

    if (ok) {
      setText("");
    }
  };

  return (
    <section
      className={styles.commentThread}
      aria-labelledby={listId}
      data-testid="activity-comment-thread"
    >
      <ul id={listId} className={styles.commentList}>
        {comments.map((comment) => (
          <li key={comment.id} className={styles.commentItem}>
            <p className={styles.commentMeta}>
              <span className={styles.commentAuthor}>
                {authorLabel(comment, athleteAuthorLabel)}
              </span>
              <span className={styles.commentTime}>
                {formatSyncInstant(comment.createdAt, timeZone)}
              </span>
            </p>
            <p className={styles.commentBody}>{comment.body}</p>
          </li>
        ))}
      </ul>
      <form className={styles.commentForm} onSubmit={handleSubmit}>
        <label className={styles.commentFieldLabel}>
          Комментарий
          <textarea
            className={styles.commentInput}
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={2}
            disabled={isLoading}
          />
        </label>
        <button type="submit" disabled={isLoading || text.trim().length === 0}>
          Отправить
        </button>
      </form>
    </section>
  );
}

export default ActivityCommentThread;

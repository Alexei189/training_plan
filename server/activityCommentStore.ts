import type { PgPool } from "./db";
import type { ActivityStore } from "./activityStore";

export type ActivityCommentAuthorRole = "coach" | "athlete";

export type ActivityComment = {
  id: string;
  activityId: string;
  authorUserId: string;
  authorRole: ActivityCommentAuthorRole;
  body: string;
  createdAt: string;
};

export type ActivityCommentStore = {
  add(comment: ActivityComment): Promise<ActivityComment>;
  listByAthletePeriod(
    athleteId: string,
    from: string,
    to: string,
  ): Promise<ActivityComment[]>;
  findActivityAthleteId(activityId: string): Promise<string | null>;
};

function readIso(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }

  return null;
}

function readAuthorRole(value: unknown): ActivityCommentAuthorRole | null {
  if (value === "coach" || value === "athlete") {
    return value;
  }

  return null;
}

function copyComment(comment: ActivityComment): ActivityComment {
  return { ...comment };
}

function rowToComment(row: Record<string, unknown>): ActivityComment | null {
  const id = row.id;
  const activityId = row.activity_id;
  const authorUserId = row.author_user_id;
  const authorRole = readAuthorRole(row.author_role);
  const body = row.body;
  const createdAt = readIso(row.created_at);

  if (
    typeof id !== "string" ||
    typeof activityId !== "string" ||
    typeof authorUserId !== "string" ||
    !authorRole ||
    typeof body !== "string" ||
    !createdAt
  ) {
    return null;
  }

  return {
    id,
    activityId,
    authorUserId,
    authorRole,
    body,
    createdAt,
  };
}

function compareByCreatedAtAsc(
  left: ActivityComment,
  right: ActivityComment,
): number {
  return Date.parse(left.createdAt) - Date.parse(right.createdAt);
}

export type MemoryActivityCommentStore = ActivityCommentStore & {
  reset(): void;
};

export function createMemoryActivityCommentStore(
  activities: ActivityStore,
): MemoryActivityCommentStore {
  const rows = new Map<string, ActivityComment>();

  return {
    reset() {
      rows.clear();
    },

    async add(comment) {
      const stored = copyComment(comment);
      rows.set(comment.id, stored);
      return copyComment(stored);
    },

    async listByAthletePeriod(athleteId, from, to) {
      const periodActivities = await activities.listByAthletePeriod(
        athleteId,
        from,
        to,
      );
      const activityIds = new Set(periodActivities.map((item) => item.id));
      const listed: ActivityComment[] = [];

      for (const comment of rows.values()) {
        if (activityIds.has(comment.activityId)) {
          listed.push(copyComment(comment));
        }
      }

      listed.sort(compareByCreatedAtAsc);
      return listed;
    },

    async findActivityAthleteId(activityId) {
      return activities.findAthleteId(activityId);
    },
  };
}

export function createPgActivityCommentStore(pool: PgPool): ActivityCommentStore {
  return {
    async add(comment) {
      await pool.query(
        `INSERT INTO activity_comment (
           id, activity_id, author_user_id, author_role, body, created_at
         ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          comment.id,
          comment.activityId,
          comment.authorUserId,
          comment.authorRole,
          comment.body,
          comment.createdAt,
        ],
      );

      return copyComment(comment);
    },

    async listByAthletePeriod(athleteId, from, to) {
      const result = await pool.query(
        `SELECT c.id, c.activity_id, c.author_user_id, c.author_role, c.body, c.created_at
         FROM activity_comment c
         INNER JOIN garmin_activity a ON a.id = c.activity_id
         WHERE a.athlete_id = $1 AND a.local_date >= $2 AND a.local_date <= $3
         ORDER BY c.created_at ASC`,
        [athleteId, from, to],
      );

      const listed: ActivityComment[] = [];

      for (const row of result.rows) {
        const comment = rowToComment(row);

        if (comment) {
          listed.push(comment);
        }
      }

      return listed;
    },

    async findActivityAthleteId(activityId) {
      const result = await pool.query(
        "SELECT athlete_id FROM garmin_activity WHERE id = $1",
        [activityId],
      );
      const athleteId = result.rows[0]?.athlete_id;

      return typeof athleteId === "string" ? athleteId : null;
    },
  };
}
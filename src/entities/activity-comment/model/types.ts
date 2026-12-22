export type ActivityCommentAuthorRole = "coach" | "athlete";

export type ActivityComment = {
  id: string;
  activityId: string;
  authorUserId: string;
  authorRole: ActivityCommentAuthorRole;
  body: string;
  createdAt: string;
};

export type ActivityCommentsList = {
  athleteId: string;
  from: string;
  to: string;
  comments: ActivityComment[];
};

export type ActivityCommentsListArgs = {
  athleteId?: string;
  from: string;
  to: string;
};

export type PostActivityCommentBody = {
  activityId: string;
  body: string;
};

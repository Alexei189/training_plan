import { baseApi } from "@/shared/api";

import type {
  ActivityComment,
  ActivityCommentsList,
  ActivityCommentsListArgs,
  PostActivityCommentBody,
} from "../model/types";

export const activityCommentApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getActivityComments: builder.query<
      ActivityCommentsList,
      ActivityCommentsListArgs
    >({
      query: ({ athleteId, from, to }) => ({
        url: "/activity-comments",
        params: {
          from,
          to,
          ...(athleteId ? { athleteId } : {}),
        },
      }),
      providesTags: ["ActivityComment"],
    }),
    postActivityComment: builder.mutation<
      ActivityComment,
      PostActivityCommentBody
    >({
      query: (body) => ({
        url: "/activity-comments",
        method: "POST",
        body,
      }),
      invalidatesTags: ["ActivityComment"],
    }),
  }),
});

export const { useGetActivityCommentsQuery, usePostActivityCommentMutation } =
  activityCommentApi;

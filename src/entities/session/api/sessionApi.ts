import { baseApi } from "@/shared/api";

import type { LoginRequest, StoredSession } from "../model/types";

export const sessionApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getSession: builder.query<StoredSession, void>({
      query: () => "/session",
      providesTags: ["Session"],
    }),
    login: builder.mutation<StoredSession, LoginRequest>({
      query: (body) => ({
        url: "/login",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Session"],
    }),
    logout: builder.mutation<null, void>({
      query: () => ({
        url: "/logout",
        method: "POST",
      }),
      invalidatesTags: ["Session"],
    }),
  }),
});

export const { useGetSessionQuery, useLoginMutation, useLogoutMutation } =
  sessionApi;

import { baseApi } from "@/shared/api";

import type {
  ActivitiesList,
  ActivitiesListArgs,
  GarminSyncArgs,
  GarminSyncStatus,
} from "../model/types";

export const activityApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getActivities: builder.query<ActivitiesList, ActivitiesListArgs>({
      query: ({ athleteId, from, to }) => ({
        url: "/activities",
        params: {
          from,
          to,
          ...(athleteId ? { athleteId } : {}),
        },
      }),
      providesTags: ["Activity"],
    }),
    getGarminSync: builder.query<GarminSyncStatus, GarminSyncArgs | undefined>({
      query: (arg) => ({
        url: "/garmin/sync",
        params: arg?.athleteId ? { athleteId: arg.athleteId } : undefined,
      }),
      providesTags: ["GarminSync"],
    }),
  }),
});

export const { useGetActivitiesQuery, useGetGarminSyncQuery } = activityApi;

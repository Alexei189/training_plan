import { baseApi } from "@/shared/api";

import type { WellnessList, WellnessListArgs } from "../model/types";

export const wellnessApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getWellness: builder.query<WellnessList, WellnessListArgs>({
      query: ({ athleteId, from, to }) => ({
        url: "/wellness",
        params: { athleteId, from, to },
      }),
      providesTags: ["Wellness"],
    }),
  }),
});

export const { useGetWellnessQuery } = wellnessApi;

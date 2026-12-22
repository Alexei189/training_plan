import { baseApi } from "@/shared/api";

import type {
  AthleteSummaryArgs,
  AthleteSummaryResponse,
} from "../model/types";

export const athleteSummaryApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAthleteSummary: builder.query<
      AthleteSummaryResponse,
      AthleteSummaryArgs
    >({
      query: ({ athleteId }) => ({
        url: "/athlete-summary",
        params: { athleteId },
      }),
      providesTags: ["AthleteSummary"],
    }),
  }),
});

export const { useGetAthleteSummaryQuery } = athleteSummaryApi;

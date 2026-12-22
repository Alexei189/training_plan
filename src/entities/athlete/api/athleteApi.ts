import { baseApi } from "@/shared/api";

import type { Roster } from "../model/types";

export const athleteApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getRoster: builder.query<Roster, void>({
      query: () => "/roster",
      providesTags: ["Roster"],
    }),
  }),
});

export const { useGetRosterQuery } = athleteApi;

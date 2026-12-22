import { baseApi } from "@/shared/api";

import type { GarminConnection, GarminConnectResult } from "../model/types";

export const garminConnectionApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getGarminConnection: builder.query<GarminConnection, void>({
      query: () => "/garmin/connection",
      providesTags: ["GarminConnection"],
    }),
    connectGarmin: builder.mutation<GarminConnectResult, void>({
      query: () => ({
        url: "/garmin/connect",
        method: "POST",
        body: {},
      }),
      invalidatesTags: ["GarminConnection"],
    }),
    disconnectGarmin: builder.mutation<GarminConnection, void>({
      query: () => ({
        url: "/garmin/disconnect",
        method: "POST",
        body: {},
      }),
      invalidatesTags: ["GarminConnection"],
    }),
  }),
});

export const {
  useGetGarminConnectionQuery,
  useConnectGarminMutation,
  useDisconnectGarminMutation,
} = garminConnectionApi;

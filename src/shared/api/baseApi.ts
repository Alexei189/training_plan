import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: fetchBaseQuery({ baseUrl: "/api", credentials: "same-origin" }),
  tagTypes: [
    "DayPlan",
    "Session",
    "Roster",
    "GarminConnection",
    "Activity",
    "GarminSync",
    "ActivityComment",
    "AthleteSummary",
    "Wellness",
  ],
  endpoints: () => ({}),
});

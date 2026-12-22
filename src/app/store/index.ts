import { configureStore } from "@reduxjs/toolkit";

import { selectAthleteReducer } from "@/features/select-athlete";
import { dayCardReducer } from "@/features/select-day";
import {
  createSessionState,
  persistSession,
  sessionReducer,
} from "@/entities/session";
import { baseApi } from "@/shared/api";

import "@/entities/athlete";
import "@/entities/day-plan";
import "@/entities/activity";
import "@/entities/activity-comment";
import "@/entities/garmin-connection";
import "@/entities/athlete-summary";
import "@/entities/wellness";

export const store = configureStore({
  reducer: {
    session: sessionReducer,
    dayCard: dayCardReducer,
    selectAthlete: selectAthleteReducer,
    [baseApi.reducerPath]: baseApi.reducer,
  },
  preloadedState: {
    session: createSessionState(),
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(baseApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

store.subscribe(() => {
  const session = store.getState().session;

  if (session.phase === "checking") {
    return;
  }

  persistSession(session.phase === "authenticated" ? session.profile : null);
});

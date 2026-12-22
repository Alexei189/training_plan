import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

import { sessionApi } from "../api/sessionApi";

import { readStoredSession } from "./storage";
import type { SessionState, StoredSession } from "./types";

function isUnauthorized(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === 401
  );
}

export function createSessionState(read = readStoredSession()): SessionState {
  if (read.status === "valid") {
    return { profile: read.session, phase: "authenticated" };
  }

  if (read.status === "expired") {
    return { profile: null, phase: "anonymous" };
  }

  return { profile: null, phase: "checking" };
}

const initialState: SessionState = {
  profile: null,
  phase: "checking",
};

const sessionSlice = createSlice({
  name: "session",
  initialState,
  reducers: {
    setSessionProfile: (state, action: PayloadAction<StoredSession>) => {
      state.profile = action.payload;
      state.phase = "authenticated";
    },
    clearSession: (state) => {
      state.profile = null;
      state.phase = "anonymous";
    },
  },
  extraReducers: (builder) => {
    builder
      .addMatcher(
        sessionApi.endpoints.login.matchFulfilled,
        (state, action) => {
          state.profile = action.payload;
          state.phase = "authenticated";
        },
      )
      .addMatcher(
        sessionApi.endpoints.getSession.matchFulfilled,
        (state, action) => {
          state.profile = action.payload;
          state.phase = "authenticated";
        },
      )
      .addMatcher(
        sessionApi.endpoints.getSession.matchRejected,
        (state, action) => {
          if (isUnauthorized(action.payload) || state.phase === "checking") {
            state.profile = null;
            state.phase = "anonymous";
          }
        },
      )
      .addMatcher(sessionApi.endpoints.logout.matchFulfilled, (state) => {
        state.profile = null;
        state.phase = "anonymous";
      });
  },
});

export const { clearSession, setSessionProfile } = sessionSlice.actions;
export const sessionReducer = sessionSlice.reducer;

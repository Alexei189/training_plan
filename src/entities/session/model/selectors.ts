import type { SessionState } from "./types";

type StateWithSession = {
  session: SessionState;
};

export const selectSessionProfile = (state: StateWithSession) =>
  state.session.profile;

export const selectSessionPhase = (state: StateWithSession) =>
  state.session.phase;

export const selectRole = (state: StateWithSession) =>
  state.session.profile?.role ?? null;

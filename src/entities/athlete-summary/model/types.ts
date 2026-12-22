export type SummaryMismatchLists = {
  missedWorkoutDates: string[];
  unexpectedActivityDates: string[];
  restWithActivityDates: string[];
  workoutWithFactDates: string[];
};

export type SummaryWindow = {
  from: string;
  to: string;
  plan: {
    workoutDays: number;
    restDays: number;
  };
  fact: {
    activityDays: number;
    activityCount: number;
    totalDistanceMeters: number | null;
    totalDurationSeconds: number | null;
  };
  mismatches: SummaryMismatchLists;
};

export type AthleteSummaryResponse = {
  athleteId: string;
  timeZone: string;
  asOfDate: string;
  windows: {
    days7: SummaryWindow;
    days14: SummaryWindow;
  };
};

export type AthleteSummaryArgs = {
  athleteId: string;
};

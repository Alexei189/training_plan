export type WellnessDay = {
  athleteId: string;
  localDate: string;
  restingHeartRate: number | null;
  hrvLastNight: number | null;
  sleepDurationSeconds: number | null;
  bodyBatteryMorning: number | null;
  trainingReadinessScore: number | null;
  receivedAt: string;
};

export type WellnessList = {
  athleteId: string;
  from: string;
  to: string;
  days: WellnessDay[];
};

export type WellnessListArgs = {
  athleteId: string;
  from: string;
  to: string;
};

export type Activity = {
  id: string;
  athleteId: string;
  startedAt: string;
  localDate: string;
  durationSeconds: number | null;
  distanceMeters: number | null;
  averagePaceSecPerKm: number | null;
  averagePowerWatts: number | null;
  averageHeartRate: number | null;
  receivedAt: string;
};

export type ActivitiesList = {
  athleteId: string;
  from: string;
  to: string;
  activities: Activity[];
};

export type ActivitiesListArgs = {
  athleteId?: string;
  from: string;
  to: string;
};

export type GarminSyncStatus = {
  athleteId: string;
  connected: boolean;
  lastSuccessfulSyncAt: string | null;
};

export type GarminSyncArgs = {
  athleteId?: string;
};

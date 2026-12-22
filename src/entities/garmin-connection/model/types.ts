export type GarminConnectionStatus = "disconnected" | "connected";

export type GarminConnection = {
  athleteId: string;
  status: GarminConnectionStatus;
  connectedAt: string | null;
};

export type GarminAuthorize = {
  authorizeUrl: string;
};

export type GarminConnectResult = GarminConnection | GarminAuthorize;

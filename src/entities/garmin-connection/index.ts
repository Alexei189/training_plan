import "./api/garminConnectionApi";

export {
  garminConnectionApi,
  useConnectGarminMutation,
  useDisconnectGarminMutation,
  useGetGarminConnectionQuery,
} from "./api/garminConnectionApi";
export type {
  GarminAuthorize,
  GarminConnection,
  GarminConnectionStatus,
  GarminConnectResult,
} from "./model/types";

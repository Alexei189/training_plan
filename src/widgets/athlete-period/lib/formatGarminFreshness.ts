import type { GarminSyncStatus } from "@/entities/activity";
import { formatSyncInstant } from "@/shared/lib/date/formatSyncInstant";

export type GarminFreshnessView =
  | { kind: "disconnected" }
  | { kind: "never-synced" }
  | { kind: "last-sync"; atLabel: string };

export { formatSyncInstant };

export function garminFreshnessView(
  sync: GarminSyncStatus,
  timeZone: string,
): GarminFreshnessView {
  if (!sync.connected) {
    return { kind: "disconnected" };
  }

  if (!sync.lastSuccessfulSyncAt) {
    return { kind: "never-synced" };
  }

  return {
    kind: "last-sync",
    atLabel: formatSyncInstant(sync.lastSuccessfulSyncAt, timeZone),
  };
}

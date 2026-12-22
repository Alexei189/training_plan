import type { GarminSyncStatus } from "@/entities/activity";

import { garminFreshnessView } from "../lib/formatGarminFreshness";

import styles from "./AthletePeriod.module.css";

type GarminFreshnessProps = {
  sync: GarminSyncStatus;
  timeZone: string;
};

function GarminFreshness({ sync, timeZone }: GarminFreshnessProps) {
  const view = garminFreshnessView(sync, timeZone);

  if (view.kind === "disconnected") {
    return <p className={styles.freshness}>Garmin не подключён</p>;
  }

  if (view.kind === "never-synced") {
    return <p className={styles.freshness}>Синхронизации ещё не было</p>;
  }

  return (
    <p className={styles.freshness}>Последняя синхронизация: {view.atLabel}</p>
  );
}

export default GarminFreshness;

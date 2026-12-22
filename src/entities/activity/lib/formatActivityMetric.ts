import type { Activity } from "../model/types";

export type ActivityMetric = {
  key: string;
  label: string;
  value: string;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatDurationSeconds(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const restSeconds = seconds % 60;

  if (hours > 0) {
    return `${hours}:${pad2(minutes)}:${pad2(restSeconds)}`;
  }

  return `${minutes}:${pad2(restSeconds)}`;
}

export function formatDistanceMeters(meters: number): string {
  const kilometers = meters / 1000;
  const rounded =
    Math.abs(kilometers - Math.round(kilometers)) < 0.05
      ? Math.round(kilometers)
      : Math.round(kilometers * 10) / 10;

  return `${String(rounded).replace(".", ",")} км`;
}

export function formatPaceSecPerKm(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const restSeconds = seconds % 60;

  return `${minutes}:${pad2(restSeconds)}/км`;
}

export function formatPowerWatts(watts: number): string {
  return `${watts} Вт`;
}

export function formatHeartRate(bpm: number): string {
  return `${bpm} уд/мин`;
}

export function activityMetrics(activity: Activity): ActivityMetric[] {
  const metrics: ActivityMetric[] = [];

  if (activity.durationSeconds !== null) {
    metrics.push({
      key: "duration",
      label: "Длительность",
      value: formatDurationSeconds(activity.durationSeconds),
    });
  }

  if (activity.distanceMeters !== null) {
    metrics.push({
      key: "distance",
      label: "Дистанция",
      value: formatDistanceMeters(activity.distanceMeters),
    });
  }

  if (activity.averagePowerWatts !== null) {
    metrics.push({
      key: "power",
      label: "Мощность",
      value: formatPowerWatts(activity.averagePowerWatts),
    });
  } else if (activity.averagePaceSecPerKm !== null) {
    metrics.push({
      key: "pace",
      label: "Темп",
      value: formatPaceSecPerKm(activity.averagePaceSecPerKm),
    });
  }

  if (activity.averageHeartRate !== null) {
    metrics.push({
      key: "heartRate",
      label: "Пульс",
      value: formatHeartRate(activity.averageHeartRate),
    });
  }

  return metrics;
}

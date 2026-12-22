import { todayInTimeZone } from "./todayInTimeZone";

const PERIOD_DAYS = 28;

function shiftIsoDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");

  return `${y}-${m}-${d}`;
}

export function periodEndingToday(
  timeZone: string,
  now: Date,
): { from: string; to: string } {
  const to = todayInTimeZone(timeZone, now);
  const from = shiftIsoDate(to, -(PERIOD_DAYS - 1));

  return { from, to };
}

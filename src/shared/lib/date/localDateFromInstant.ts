import { todayInTimeZone } from "./todayInTimeZone";

/** Локальная календарная дата instant в IANA-поясе атлета (`YYYY-MM-DD`). */
export function localDateFromInstant(timeZone: string, instant: Date): string {
  return todayInTimeZone(timeZone, instant);
}

import type { Activity } from "@/entities/activity";
import type { DayData } from "@/entities/day-plan";

import { mergePeriodRows } from "./mergePeriodRows";

const planDay = (date: string): DayData => ({
  date,
  athleteId: "ivanov",
  workoutName: "Бег",
  dayKind: "workout",
  plan: { main: "5 км" },
});

const activity = (localDate: string, id: string): Activity => ({
  id,
  athleteId: "ivanov",
  startedAt: `${localDate}T07:00:00.000Z`,
  localDate,
  durationSeconds: 100,
  distanceMeters: null,
  averagePaceSecPerKm: null,
  averagePowerWatts: null,
  averageHeartRate: null,
  receivedAt: `${localDate}T08:00:00.000Z`,
});

describe("mergePeriodRows", () => {
  it("объединяет даты плана и активности по убыванию", () => {
    const rows = mergePeriodRows(
      [planDay("2026-12-10"), planDay("2026-12-15")],
      [activity("2026-12-12", "a1")],
    );

    expect(rows.map((row) => row.date)).toEqual([
      "2026-12-15",
      "2026-12-12",
      "2026-12-10",
    ]);
    expect(rows[1]?.day).toBeNull();
    expect(rows[1]?.activities).toHaveLength(1);
  });
});

import type { Activity } from "./activityStore";
import type { ListedDay } from "./dayStore";
import { buildSummaryWindow } from "./athleteSummary";

function activity(localDate: string, overrides: Partial<Activity> = {}): Activity {
  return {
    id: overrides.id ?? `act-${localDate}-${Math.random()}`,
    athleteId: "ivanov",
    startedAt: `${localDate}T08:00:00.000Z`,
    localDate,
    durationSeconds: overrides.durationSeconds ?? 3600,
    distanceMeters: overrides.distanceMeters ?? 10_000,
    averagePaceSecPerKm: null,
    averagePowerWatts: null,
    averageHeartRate: null,
    receivedAt: "2026-12-15T10:00:00.000Z",
    ...overrides,
  };
}

function day(date: string, dayKind: ListedDay["dayKind"]): ListedDay {
  return {
    date,
    workoutName: dayKind === "workout" ? "Темп" : "",
    plan: dayKind === "workout" ? { main: "Бег" } : {},
    dayKind,
  };
}

describe("buildSummaryWindow", () => {
  const from = "2026-12-09";
  const to = "2026-12-15";

  it("раскладывает расхождения по кодам в окне 7 суток", () => {
    const missed = "2026-12-10";
    const unexpected = "2026-12-11";
    const restActive = "2026-12-12";
    const matched = "2026-12-13";

    const window = buildSummaryWindow(
      from,
      to,
      [
        day(missed, "workout"),
        day(restActive, "rest"),
        day(matched, "workout"),
      ],
      [
        activity(unexpected),
        activity(restActive),
        activity(matched),
      ],
    );

    expect(window.mismatches.missedWorkoutDates).toEqual([missed]);
    expect(window.mismatches.unexpectedActivityDates).toEqual([unexpected]);
    expect(window.mismatches.restWithActivityDates).toEqual([restActive]);
    expect(window.mismatches.workoutWithFactDates).toEqual([matched]);
    expect(window.mismatches.missedWorkoutDates).not.toContain(matched);
  });

  it("суммирует две активности в одну дату и игнорирует null в метриках", () => {
    const date = "2026-12-14";

    const window = buildSummaryWindow(
      from,
      to,
      [],
      [
        activity(date, { id: "a1", distanceMeters: 5000, durationSeconds: 1800 }),
        activity(date, {
          id: "a2",
          distanceMeters: null,
          durationSeconds: 900,
        }),
      ],
    );

    expect(window.fact.activityCount).toBe(2);
    expect(window.fact.activityDays).toBe(1);
    expect(window.fact.totalDistanceMeters).toBe(5000);
    expect(window.fact.totalDurationSeconds).toBe(2700);
  });

  it("отдаёт null в суммах, если нечего суммировать", () => {
    const window = buildSummaryWindow(from, to, [], [
      activity("2026-12-14", { distanceMeters: null, durationSeconds: null }),
    ]);

    expect(window.fact.totalDistanceMeters).toBeNull();
    expect(window.fact.totalDurationSeconds).toBeNull();
  });
});
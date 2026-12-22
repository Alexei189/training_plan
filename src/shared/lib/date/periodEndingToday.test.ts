import { periodEndingToday } from "./periodEndingToday";

describe("periodEndingToday", () => {
  const instant = new Date("2026-12-14T21:30:00.000Z");

  it("в Europe/Moscow закрывает окно 15 декабря и открывает 18 ноября", () => {
    expect(periodEndingToday("Europe/Moscow", instant)).toEqual({
      from: "2026-11-18",
      to: "2026-12-15",
    });
  });

  it("тот же instant в Pacific/Kiritimati даёт to 15 декабря", () => {
    expect(periodEndingToday("Pacific/Kiritimati", instant)).toEqual({
      from: "2026-11-18",
      to: "2026-12-15",
    });
  });

  it("тот же instant в America/New_York даёт to 14 декабря", () => {
    expect(periodEndingToday("America/New_York", instant).to).toBe(
      "2026-12-14",
    );
  });
});

import { todayInTimeZone } from "./todayInTimeZone";

describe("todayInTimeZone", () => {
  const instant = new Date("2026-11-27T14:00:00.000Z");

  it("считает дату в Pacific/Kiritimati", () => {
    expect(todayInTimeZone("Pacific/Kiritimati", instant)).toBe("2026-11-28");
  });

  it("считает дату в America/New_York", () => {
    expect(todayInTimeZone("America/New_York", instant)).toBe("2026-11-27");
  });
});

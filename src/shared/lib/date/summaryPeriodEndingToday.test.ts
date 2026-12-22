import { summaryPeriodEndingToday } from "./summaryPeriodEndingToday";

describe("summaryPeriodEndingToday", () => {
  const instant = new Date("2026-12-14T21:30:00.000Z");

  it("в Europe/Moscow даёт 7 суток с 9 по 15 декабря включительно", () => {
    expect(summaryPeriodEndingToday("Europe/Moscow", instant, 7)).toEqual({
      from: "2026-12-09",
      to: "2026-12-15",
    });
  });

  it("в Europe/Moscow даёт 14 суток с 2 по 15 декабря включительно", () => {
    expect(summaryPeriodEndingToday("Europe/Moscow", instant, 14)).toEqual({
      from: "2026-12-02",
      to: "2026-12-15",
    });
  });
});

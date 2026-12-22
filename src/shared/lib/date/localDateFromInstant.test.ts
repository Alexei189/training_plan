import { localDateFromInstant } from "./localDateFromInstant";

describe("localDateFromInstant", () => {
  const instant = new Date("2026-12-14T21:30:00.000Z");

  it("считает дату в Europe/Moscow", () => {
    expect(localDateFromInstant("Europe/Moscow", instant)).toBe("2026-12-15");
  });

  it("считает дату в America/New_York", () => {
    expect(localDateFromInstant("America/New_York", instant)).toBe(
      "2026-12-14",
    );
  });
});

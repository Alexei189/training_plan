import { createMemoryRoster } from "./rosterStore";

const ivanov = {
  id: "ivanov",
  fullName: "Иванов Иван Иванович",
  timeZone: "Europe/Moscow",
};

const petrova = {
  id: "petrova",
  fullName: "Петрова Анна Сергеевна",
  timeZone: "Europe/Moscow",
};

const smirnov = {
  id: "smirnov",
  fullName: "Смирнов Алексей Дмитриевич",
  timeZone: "Europe/Moscow",
};

describe("roster store", () => {
  it("не записывает второго тренера на уже привязанный athleteId", async () => {
    const roster = createMemoryRoster();
    const sidorov = {
      id: "sidorov",
      fullName: "Сидоров Пётр Петрович",
      timeZone: "Europe/Moscow",
    };

    await expect(roster.assign("coach2", sidorov)).resolves.toBe(true);
    await expect(roster.assign("coach", sidorov)).resolves.toBe(false);
    await expect(roster.assign("coach2", ivanov)).resolves.toBe(false);

    await expect(roster.listByCoach("coach")).resolves.toEqual([ivanov, petrova]);
    await expect(roster.listByCoach("coach2")).resolves.toEqual([smirnov, sidorov]);
    await expect(roster.isPaired("coach", "ivanov")).resolves.toBe(true);
    await expect(roster.isPaired("coach2", "ivanov")).resolves.toBe(false);
  });
});

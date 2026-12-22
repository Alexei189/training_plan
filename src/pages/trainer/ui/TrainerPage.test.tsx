import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

import { AthleteSelect, selectAthleteReducer } from "@/features/select-athlete";
import { dayCardReducer } from "@/features/select-day";
import type {
  AthleteSummaryResponse,
  SummaryWindow,
} from "@/entities/athlete-summary";
import { type DayData } from "@/entities/day-plan";
import {
  createSessionState,
  SESSION_STORAGE_KEY,
  sessionReducer,
  type StoredSession,
} from "@/entities/session";
import { baseApi } from "@/shared/api";
import { roles } from "@/shared/config/roles";
import { periodEndingToday } from "@/shared/lib/date";

import TrainerPage from "./TrainerPage";

import "@/entities/athlete-summary";

const NOW = new Date("2026-12-14T21:30:00.000Z");
const MAIN_TEXT = "5 км темпово";
const PETROVA_TEXT = "Велостанок 40 минут";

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

class TestRequest {
  url: string;
  headers: Headers;
  method: string;

  constructor(input: RequestInfo | URL, init?: RequestInit) {
    this.method = init?.method ?? "GET";
    this.headers = new Headers(init?.headers);

    if (typeof input === "string") {
      this.url = input;
      return;
    }

    if (input instanceof URL) {
      this.url = input.href;
      return;
    }

    if (input instanceof TestRequest) {
      this.url = input.url;
      this.method = init?.method ?? input.method;
      this.headers = new Headers(init?.headers ?? input.headers);
      return;
    }

    this.url = input.url;
    this.method = init?.method ?? input.method;
    this.headers = new Headers(init?.headers ?? input.headers);
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }

  if (input instanceof URL) {
    return input.href;
  }

  if (input instanceof TestRequest) {
    return input.url;
  }

  return input.url;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function coachProfile(): StoredSession {
  return {
    role: roles.coach,
    athleteId: null,
    timeZone: "Europe/Moscow",
    expiresAt: new Date(NOW.getTime() + 7 * 86_400_000).toISOString(),
  };
}

function createStore() {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(coachProfile()));

  return configureStore({
    reducer: {
      session: sessionReducer,
      dayCard: dayCardReducer,
      selectAthlete: selectAthleteReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    preloadedState: {
      session: createSessionState(),
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(baseApi.middleware),
  });
}

function defaultSummaryWindow(
  overrides: Partial<SummaryWindow> = {},
): SummaryWindow {
  return {
    from: "2026-12-09",
    to: "2026-12-15",
    plan: { workoutDays: 0, restDays: 0 },
    fact: {
      activityDays: 0,
      activityCount: 0,
      totalDistanceMeters: null,
      totalDurationSeconds: null,
    },
    mismatches: {
      missedWorkoutDates: [],
      unexpectedActivityDates: [],
      restWithActivityDates: [],
      workoutWithFactDates: [],
    },
    ...overrides,
  };
}

function defaultSummary(athleteId: string): AthleteSummaryResponse {
  return {
    athleteId,
    timeZone: "Europe/Moscow",
    asOfDate: "2026-12-15",
    windows: {
      days7: defaultSummaryWindow(),
      days14: defaultSummaryWindow({
        from: "2026-12-02",
        to: "2026-12-15",
      }),
    },
  };
}

function dayPlanBody(overrides: Partial<DayData> = {}): DayData {
  return {
    date: "2026-12-15",
    athleteId: "ivanov",
    workoutName: "Бег",
    dayKind: "workout",
    plan: { main: MAIN_TEXT },
    ...overrides,
  };
}

function dayPlansUrls() {
  return vi
    .mocked(fetch)
    .mock.calls.map((call) => requestUrl(call[0] as RequestInfo | URL))
    .filter((url) => url.includes("/api/dayPlans"));
}

function stubFetch(daysFor: (athleteId: string) => DayData[]) {
  const period = periodEndingToday("Europe/Moscow", NOW);

  vi.stubGlobal("Request", TestRequest);
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.includes("/api/roster")) {
        return Promise.resolve(jsonResponse({ athletes: [ivanov, petrova] }));
      }

      if (url.includes("/api/dayPlans")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "";

        return Promise.resolve(
          jsonResponse({
            athleteId,
            from: period.from,
            to: period.to,
            days: daysFor(athleteId),
          }),
        );
      }

      if (url.includes("/api/activities")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "";

        return Promise.resolve(
          jsonResponse({
            athleteId,
            from: period.from,
            to: period.to,
            activities: [],
          }),
        );
      }

      if (url.includes("/api/garmin/sync")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "";

        return Promise.resolve(
          jsonResponse({
            athleteId,
            connected: false,
            lastSuccessfulSyncAt: null,
          }),
        );
      }

      if (url.includes("/api/athlete-summary")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "";

        return Promise.resolve(jsonResponse(defaultSummary(athleteId)));
      }

      if (url.includes("/api/activity-comments")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "";

        return Promise.resolve(
          jsonResponse({
            athleteId,
            from: period.from,
            to: period.to,
            comments: [],
          }),
        );
      }

      if (url.includes("/api/dayPlan")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "ivanov";
        const date = parsed.searchParams.get("date") ?? "2026-12-15";

        return Promise.resolve(
          jsonResponse({
            date,
            athleteId,
            workoutName: "",
            plan: {},
            dayKind: "workout",
          }),
        );
      }

      return Promise.resolve(jsonResponse({ message: "not found" }, 404));
    }),
  );
}

function renderTrainer() {
  const store = createStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );

  return render(
    <MemoryRouter initialEntries={["/trainer"]}>
      <AthleteSelect />
      <TrainerPage />
    </MemoryRouter>,
    { wrapper },
  );
}

describe("TrainerPage", () => {
  beforeEach(() => {
    vi.setConfig({ testTimeout: 15_000 });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("показывает дни выбранного Иванова и строку без факта", async () => {
    stubFetch((athleteId) =>
      athleteId === "ivanov"
        ? [dayPlanBody({ athleteId: "ivanov", plan: { main: MAIN_TEXT } })]
        : [dayPlanBody({ athleteId: "petrova", plan: { main: PETROVA_TEXT } })],
    );
    renderTrainer();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText(MAIN_TEXT)).toBeInTheDocument();
    });
    expect(within(list).getByText("Факта ещё нет")).toBeInTheDocument();
    expect(within(list).queryByText(petrova.fullName)).toBeNull();
    expect(within(list).queryByText(PETROVA_TEXT)).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Подключить Garmin" }),
    ).not.toBeInTheDocument();
  });

  it("смена на Петрову запрашивает её id и убирает блок Иванова", async () => {
    stubFetch((athleteId) =>
      athleteId === "ivanov"
        ? [dayPlanBody({ athleteId: "ivanov", plan: { main: MAIN_TEXT } })]
        : [
            dayPlanBody({
              athleteId: "petrova",
              workoutName: "Вело",
              plan: { main: PETROVA_TEXT },
            }),
          ],
    );
    renderTrainer();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText(MAIN_TEXT)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Спортсмен"), {
      target: { value: petrova.id },
    });

    await waitFor(() => {
      expect(
        dayPlansUrls().some((url) => url.includes("athleteId=petrova")),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(within(list).getByText(PETROVA_TEXT)).toBeInTheDocument();
    });
    expect(within(list).queryByText(MAIN_TEXT)).toBeNull();
  }, 15_000);

  it("пустой days показывает пустое окно без строки факта", async () => {
    stubFetch(() => []);
    renderTrainer();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(
        within(list).getByText("В этом окне сохранённых дней нет"),
      ).toBeInTheDocument();
    });
    expect(within(list).getByText("Garmin не подключён")).toBeInTheDocument();
    expect(within(list).queryByText("Факта ещё нет")).toBeNull();
  });

  it("день отдыха показывает подпись отдыха без блоков", async () => {
    stubFetch(() => [
      dayPlanBody({
        dayKind: "rest",
        workoutName: "",
        plan: { main: MAIN_TEXT },
      }),
    ]);
    renderTrainer();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText("День отдыха")).toBeInTheDocument();
    });
    expect(within(list).queryByText(MAIN_TEXT)).toBeNull();
    expect(within(list).getByText("Факта ещё нет")).toBeInTheDocument();
  });
});

import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import { act, render, screen, waitFor } from "@testing-library/react";

import { LoginForm } from "@/features/login";
import { selectAthleteReducer, setAthleteId } from "@/features/select-athlete";
import { dayCardReducer } from "@/features/select-day";
import { type DayData, dayPlanApi } from "@/entities/day-plan";
import {
  createSessionState,
  SESSION_STORAGE_KEY,
  sessionReducer,
  type StoredSession,
} from "@/entities/session";
import { baseApi } from "@/shared/api";
import {
  dayPlanCacheHeaderName,
  dayPlanCacheHeaderValue,
} from "@/shared/config/pwaCache";
import { roles } from "@/shared/config/roles";

import TodayPage from "./TodayPage";

const MOSCOW_NOW = new Date("2026-06-15T12:00:00.000Z");
const TODAY_DATE = "2026-06-15";
const MAIN_TEXT = "5 км темпово";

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

function athleteProfile(overrides: Partial<StoredSession> = {}): StoredSession {
  return {
    role: roles.athlete,
    athleteId: "ivanov",
    timeZone: "Europe/Moscow",
    expiresAt: new Date(MOSCOW_NOW.getTime() + 7 * 86_400_000).toISOString(),
    ...overrides,
  };
}

function dayPlanBody(overrides: Partial<DayData> = {}): DayData {
  return {
    date: TODAY_DATE,
    athleteId: "ivanov",
    workoutName: "Бег",
    dayKind: "workout",
    plan: { main: MAIN_TEXT },
    ...overrides,
  };
}

type FetchHandler = (
  url: string,
  init?: RequestInit,
) => Response | Promise<Response>;

function stubFetch(handler: FetchHandler) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      Promise.resolve(handler(requestUrl(input), init)),
    ),
  );
  vi.stubGlobal("Request", TestRequest);
}

function createStore(profile: StoredSession | null) {
  if (profile) {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(profile));
  }

  return configureStore({
    reducer: {
      session: sessionReducer,
      dayCard: dayCardReducer,
      selectAthlete: selectAthleteReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    preloadedState: {
      session: profile
        ? createSessionState()
        : { profile: null, phase: "anonymous" },
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(baseApi.middleware),
  });
}

function sessionAndDayPlanHandler(dayPlan: DayData): FetchHandler {
  return (url) => {
    if (url.includes("/api/session")) {
      return jsonResponse(athleteProfile());
    }

    if (url.includes("/api/dayPlan")) {
      return jsonResponse(dayPlan);
    }

    return jsonResponse({ message: "not found" }, 404);
  };
}

function renderTodayScreen(store: ReturnType<typeof createStore>) {
  const anonymous = store.getState().session.phase !== "authenticated";
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );

  return render(
    <MemoryRouter initialEntries={["/today"]}>
      {anonymous ? <LoginForm /> : <TodayPage />}
    </MemoryRouter>,
    { wrapper },
  );
}

describe("TodayPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(MOSCOW_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("показывает план сегодня без шапки и календаря", async () => {
    stubFetch(sessionAndDayPlanHandler(dayPlanBody()));
    renderTodayScreen(createStore(athleteProfile()));

    await waitFor(() => {
      expect(screen.getByText(MAIN_TEXT)).toBeInTheDocument();
    });

    expect(
      screen.queryByRole("navigation", { name: "Основная навигация" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Предыдущая неделя" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Спортсмен")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: "Роль" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Другие дни" })).toHaveAttribute(
      "href",
      "/plan",
    );
    expect(
      screen.getByRole("link", { name: "Мои тренировки" }),
    ).toHaveAttribute("href", "/workouts");
    expect(screen.getByRole("link", { name: "Профиль" })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(screen.queryByText("Garmin не подключён")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("activity-comment-thread"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Подключить Garmin" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Выйти" })).toBeInTheDocument();

    const dayPlanCall = vi
      .mocked(fetch)
      .mock.calls.find((call) =>
        requestUrl(call[0] as RequestInfo | URL).includes("/api/dayPlan"),
      );
    const dayPlanRequest = dayPlanCall?.[0];

    expect(dayPlanRequest).toBeInstanceOf(TestRequest);
    expect(
      (dayPlanRequest as TestRequest).headers.get(dayPlanCacheHeaderName),
    ).toBe(dayPlanCacheHeaderValue);
  });

  it("показывает честное пустое состояние для workout без плана", async () => {
    stubFetch(
      sessionAndDayPlanHandler(
        dayPlanBody({
          workoutName: "",
          plan: {},
          dayKind: "workout",
        }),
      ),
    );
    renderTodayScreen(createStore(athleteProfile()));

    await waitFor(() => {
      expect(screen.getByText("На сегодня плана нет")).toBeInTheDocument();
    });
    expect(screen.queryByText("День отдыха")).not.toBeInTheDocument();
  });

  it("показывает день отдыха без блоков", async () => {
    stubFetch(
      sessionAndDayPlanHandler(
        dayPlanBody({
          workoutName: "",
          plan: { main: "не должен показываться" },
          dayKind: "rest",
        }),
      ),
    );
    renderTodayScreen(createStore(athleteProfile()));

    await waitFor(() => {
      expect(screen.getByText("День отдыха")).toBeInTheDocument();
    });
    expect(
      screen.queryByText("не должен показываться"),
    ).not.toBeInTheDocument();
  });

  it("показывает строку про истечение менее чем за сутки", async () => {
    const soonProfile = athleteProfile({
      expiresAt: new Date(
        MOSCOW_NOW.getTime() + 12 * 60 * 60 * 1000,
      ).toISOString(),
    });

    stubFetch((url) => {
      if (url.includes("/api/session")) {
        return jsonResponse(soonProfile);
      }

      if (url.includes("/api/dayPlan")) {
        return jsonResponse(dayPlanBody());
      }

      return jsonResponse({ message: "not found" }, 404);
    });
    renderTodayScreen(createStore(soonProfile));

    await waitFor(() => {
      expect(screen.getByText(MAIN_TEXT)).toBeInTheDocument();
      expect(
        screen.getByText(
          "Сессия скоро истечёт. Войдите заново, чтобы открыть план без формы.",
        ),
      ).toBeInTheDocument();
    });
  });

  it("не показывает строку про истечение дальше чем за сутки", async () => {
    const laterProfile = athleteProfile({
      expiresAt: new Date(
        MOSCOW_NOW.getTime() + 48 * 60 * 60 * 1000,
      ).toISOString(),
    });

    stubFetch((url) => {
      if (url.includes("/api/session")) {
        return jsonResponse(laterProfile);
      }

      if (url.includes("/api/dayPlan")) {
        return jsonResponse(dayPlanBody());
      }

      return jsonResponse({ message: "not found" }, 404);
    });
    renderTodayScreen(createStore(laterProfile));

    await waitFor(() => {
      expect(screen.getByText(MAIN_TEXT)).toBeInTheDocument();
    });
    expect(
      screen.queryByText(
        "Сессия скоро истечёт. Войдите заново, чтобы открыть план без формы.",
      ),
    ).not.toBeInTheDocument();
  });

  it("с просроченной сессией показывает вход и не показывает план", async () => {
    stubFetch((url) => {
      if (url.includes("/api/session")) {
        return jsonResponse({ message: "unauthorized" }, 401);
      }

      return jsonResponse(dayPlanBody());
    });
    renderTodayScreen(
      createStore(
        athleteProfile({
          expiresAt: new Date(MOSCOW_NOW.getTime() - 1000).toISOString(),
        }),
      ),
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Войти" })).toBeInTheDocument();
    });
    expect(screen.queryByText(MAIN_TEXT)).not.toBeInTheDocument();
  });

  it("оставляет текст плана из кэша запроса, если следующий fetch падает", async () => {
    let dayPlanFails = false;
    stubFetch((url) => {
      if (url.includes("/api/session")) {
        return jsonResponse(athleteProfile());
      }

      if (url.includes("/api/dayPlan")) {
        if (dayPlanFails) {
          return Promise.reject(new Error("network"));
        }

        return jsonResponse(dayPlanBody());
      }

      return jsonResponse({ message: "not found" }, 404);
    });

    const store = createStore(athleteProfile());
    renderTodayScreen(store);

    await waitFor(() => {
      expect(screen.getByText(MAIN_TEXT)).toBeInTheDocument();
    });

    dayPlanFails = true;

    await act(async () => {
      store.dispatch(dayPlanApi.util.invalidateTags(["DayPlan"]));
    });

    await waitFor(() => {
      expect(screen.getByText(MAIN_TEXT)).toBeInTheDocument();
    });
  });

  it("запрашивает план сессии, когда в сторе выбран другой атлет", async () => {
    stubFetch(sessionAndDayPlanHandler(dayPlanBody()));
    const store = createStore(athleteProfile());
    store.dispatch(setAthleteId("petrova"));
    renderTodayScreen(store);

    await waitFor(() => {
      expect(screen.getByText(MAIN_TEXT)).toBeInTheDocument();
    });

    expect(screen.queryByLabelText("Спортсмен")).not.toBeInTheDocument();

    const dayPlanCall = vi
      .mocked(fetch)
      .mock.calls.find((call) =>
        requestUrl(call[0] as RequestInfo | URL).includes("/api/dayPlan"),
      );

    expect(requestUrl(dayPlanCall?.[0] as RequestInfo | URL)).toContain(
      "athleteId=ivanov",
    );
    expect(requestUrl(dayPlanCall?.[0] as RequestInfo | URL)).not.toContain(
      "petrova",
    );
  });
});

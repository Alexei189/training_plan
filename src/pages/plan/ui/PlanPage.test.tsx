import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import { render, waitFor } from "@testing-library/react";

import { selectAthleteReducer } from "@/features/select-athlete";
import { dayCardReducer } from "@/features/select-day";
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

import PlanPage from "./PlanPage";

class TestRequest {
  url: string;
  headers: Headers;

  constructor(input: RequestInfo | URL, init?: RequestInit) {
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
      this.headers = new Headers(init?.headers ?? input.headers);
      return;
    }

    this.url = input.url;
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

describe("PlanPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("не помечает запрос истории заголовком кэша сегодня", async () => {
    const profile: StoredSession = {
      role: roles.athlete,
      athleteId: "ivanov",
      timeZone: "Europe/Moscow",
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    };

    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(profile));

    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              date: "2026-06-15",
              athleteId: "ivanov",
              workoutName: "Бег",
              dayKind: "workout",
              plan: { main: "5 км" },
            }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          ),
        ),
      ),
    );

    const store = configureStore({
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

    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );

    render(
      <MemoryRouter initialEntries={["/plan"]}>
        <PlanPage />
      </MemoryRouter>,
      { wrapper },
    );

    await waitFor(() => {
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some((call) =>
            requestUrl(call[0] as RequestInfo | URL).includes("/api/dayPlan"),
          ),
      ).toBe(true);
    });

    const dayPlanCall = vi
      .mocked(fetch)
      .mock.calls.find((call) =>
        requestUrl(call[0] as RequestInfo | URL).includes("/api/dayPlan"),
      );
    const dayPlanRequest = dayPlanCall?.[0];

    expect(dayPlanRequest).toBeInstanceOf(TestRequest);
    expect(
      (dayPlanRequest as TestRequest).headers.get(dayPlanCacheHeaderName),
    ).not.toBe(dayPlanCacheHeaderValue);
  });
});

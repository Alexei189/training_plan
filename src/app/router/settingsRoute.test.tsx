import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import { render, screen, waitFor } from "@testing-library/react";

import { selectAthleteReducer } from "@/features/select-athlete";
import { dayCardReducer } from "@/features/select-day";
import {
  createSessionState,
  SESSION_STORAGE_KEY,
  sessionReducer,
} from "@/entities/session";
import { baseApi } from "@/shared/api";

import { AppRouter } from "./index";

class TestRequest {
  url: string;

  constructor(input: RequestInfo | URL) {
    if (typeof input === "string") {
      this.url = input;
      return;
    }

    if (input instanceof URL) {
      this.url = input.href;
      return;
    }

    this.url = input.url;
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

function LocationPath() {
  const { pathname } = useLocation();
  return <div data-testid="path">{pathname}</div>;
}

describe("settings route", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("сессия coach на /settings уходит на /trainer", async () => {
    const profile = {
      role: "coach",
      athleteId: null,
      timeZone: "Europe/Moscow",
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    };

    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(profile));
    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);

        if (url.includes("/api/session")) {
          return Promise.resolve(jsonResponse(profile));
        }

        if (url.includes("/api/roster")) {
          return Promise.resolve(jsonResponse({ athletes: [] }));
        }

        if (url.includes("/api/dayPlans")) {
          return Promise.resolve(
            jsonResponse({
              athleteId: "ivanov",
              from: "2026-11-18",
              to: "2026-12-15",
              days: [],
            }),
          );
        }

        return Promise.resolve(jsonResponse({ message: "not found" }, 404));
      }),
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
      <MemoryRouter initialEntries={["/settings"]}>
        <LocationPath />
        <AppRouter />
      </MemoryRouter>,
      { wrapper },
    );

    await waitFor(() => {
      expect(screen.getByTestId("path")).toHaveTextContent("/trainer");
    });
    expect(
      screen.queryByRole("button", { name: "Подключить Garmin" }),
    ).not.toBeInTheDocument();
  });
});

import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { selectAthleteReducer } from "@/features/select-athlete";
import { dayCardReducer } from "@/features/select-day";
import {
  createSessionState,
  SESSION_STORAGE_KEY,
  sessionReducer,
  type StoredSession,
} from "@/entities/session";
import { baseApi } from "@/shared/api";
import { roles } from "@/shared/config/roles";

import SettingsPage from "./SettingsPage";

class TestRequest {
  url: string;
  method: string;

  constructor(input: RequestInfo | URL, init?: RequestInit) {
    this.method = init?.method ?? "GET";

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
      return;
    }

    this.url = input.url;
    this.method = init?.method ?? input.method;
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

const athleteProfile: StoredSession = {
  role: roles.athlete,
  athleteId: "ivanov",
  timeZone: "Europe/Moscow",
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
};

function createStore() {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(athleteProfile));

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

describe("SettingsPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("показывает отключённый Garmin и после ответа подключает его", async () => {
    let connected = false;

    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        const method =
          init?.method ?? (input instanceof TestRequest ? input.method : "GET");

        if (url.includes("/api/session")) {
          return Promise.resolve(jsonResponse(athleteProfile));
        }

        if (url.includes("/api/garmin/connect") && method === "POST") {
          connected = true;
          return Promise.resolve(
            jsonResponse({
              athleteId: "ivanov",
              status: "connected",
              connectedAt: "2026-12-22T00:00:00.000Z",
            }),
          );
        }

        if (url.includes("/api/garmin/connection")) {
          return Promise.resolve(
            jsonResponse({
              athleteId: "ivanov",
              status: connected ? "connected" : "disconnected",
              connectedAt: connected ? "2026-12-22T00:00:00.000Z" : null,
            }),
          );
        }

        return Promise.resolve(jsonResponse({ message: "not found" }, 404));
      }),
    );

    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );

    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
      { wrapper },
    );

    await waitFor(() => {
      expect(screen.getByText("Garmin не подключён")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: "Подключить Garmin" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Подключить Garmin" }));

    await waitFor(() => {
      expect(screen.getByText("Garmin подключён")).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: "Подключить Garmin" }),
    ).not.toBeInTheDocument();
  });
});

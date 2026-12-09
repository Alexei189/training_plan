import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import { act, render, screen, waitFor } from "@testing-library/react";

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

  constructor(input: RequestInfo | URL, _init?: RequestInit) {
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

function renderAt(path: string) {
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

  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <LocationPath />
      <AppRouter />
    </MemoryRouter>,
    { wrapper },
  );

  return { ...view, store };
}

describe("SessionGate", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("живой профиль сразу открывает дом роли, а 401 уводит на вход", async () => {
    let finishSession: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      finishSession = resolve;
    });

    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (requestUrl(input).includes("/session")) {
          return pending;
        }

        return Promise.resolve(
          jsonResponse({
            date: "2026-12-03",
            athleteId: "ivanov",
            workoutName: "",
            plan: {},
          }),
        );
      }),
    );

    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        role: "athlete",
        athleteId: "ivanov",
        timeZone: "Europe/Moscow",
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    );

    const { store } = renderAt("/");

    expect(screen.getByTestId("path")).toHaveTextContent("/today");
    expect(
      screen.queryByRole("button", { name: "Войти" }),
    ).not.toBeInTheDocument();

    await act(async () => {
      finishSession(jsonResponse({ message: "Сессия истекла" }, 401));
    });

    await waitFor(
      () => {
        expect(store.getState().session.phase).toBe("anonymous");
        expect(store.getState().session.profile).toBeNull();
      },
      { timeout: 5000 },
    );

    await waitFor(
      () => {
        expect(screen.getByTestId("path")).toHaveTextContent("/login");
      },
      { timeout: 5000 },
    );
    expect(screen.getByRole("button", { name: "Войти" })).toBeInTheDocument();
  });

  it("живая сессия тренера с /login уходит на /trainer", () => {
    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        role: "coach",
        athleteId: null,
        timeZone: "Europe/Moscow",
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    );

    renderAt("/login");

    expect(screen.getByTestId("path")).toHaveTextContent("/trainer");
    expect(
      screen.queryByRole("button", { name: "Войти" }),
    ).not.toBeInTheDocument();
  });

  it("просроченный профиль сразу показывает вход", () => {
    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(jsonResponse({ message: "Сессия истекла" }, 401)),
      ),
    );
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        role: "athlete",
        athleteId: "ivanov",
        timeZone: "Europe/Moscow",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    );

    renderAt("/");

    expect(screen.getByTestId("path")).toHaveTextContent("/login");
    expect(screen.getByRole("button", { name: "Войти" })).toBeInTheDocument();
    expect(screen.queryByText(/установ/i)).not.toBeInTheDocument();
  });

  it("без профиля показывает только фон, пока сессия не проверена", async () => {
    let finishSession: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      finishSession = resolve;
    });

    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (requestUrl(input).includes("/session")) {
          return pending;
        }

        return Promise.resolve(
          jsonResponse({
            date: "2026-12-03",
            athleteId: "ivanov",
            workoutName: "",
            plan: {},
          }),
        );
      }),
    );

    const { store } = renderAt("/");

    expect(screen.getByTestId("path")).toHaveTextContent("/");
    expect(
      screen.queryByRole("button", { name: "Войти" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/установ/i)).not.toBeInTheDocument();

    await act(async () => {
      finishSession(
        jsonResponse({
          role: "coach",
          athleteId: null,
          timeZone: "Europe/Moscow",
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        }),
      );
    });

    await waitFor(
      () => {
        expect(store.getState().session.phase).toBe("authenticated");
        expect(store.getState().session.profile?.role).toBe("coach");
      },
      { timeout: 5000 },
    );

    await waitFor(
      () => {
        expect(screen.getByTestId("path")).toHaveTextContent("/trainer");
      },
      { timeout: 5000 },
    );
  });
});

import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { LoginForm } from "@/features/login";
import { LogoutButton } from "@/features/logout";
import { AthleteSelect, selectAthleteReducer } from "@/features/select-athlete";
import { sessionReducer } from "@/entities/session";
import { baseApi } from "@/shared/api";

import "@/entities/athlete";
import "@/entities/session";

const expiresAt = "2026-12-31T00:00:00.000Z";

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

class TestRequest {
  url: string;
  body: string | undefined;

  constructor(input: string, init?: RequestInit) {
    this.url = input;
    this.body = typeof init?.body === "string" ? init.body : undefined;
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }

  if (input instanceof URL) {
    return input.href;
  }

  return input.url;
}

function requestBody(input: RequestInfo | URL, init?: RequestInit): string {
  if (typeof init?.body === "string") {
    return init.body;
  }

  if (
    typeof input === "object" &&
    input !== null &&
    "body" in input &&
    typeof input.body === "string"
  ) {
    return input.body;
  }

  return "";
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createStore() {
  return configureStore({
    reducer: {
      session: sessionReducer,
      selectAthlete: selectAthleteReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(baseApi.middleware),
  });
}

function TrainerScreen() {
  return (
    <div>
      <LogoutButton />
      <AthleteSelect />
    </div>
  );
}

describe("Trainer roster switch", () => {
  let currentLogin = "";

  beforeEach(() => {
    currentLogin = "";
    localStorage.clear();
    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);

        if (url.includes("/login")) {
          const body = JSON.parse(requestBody(input, init)) as {
            login?: string;
            password?: string;
          };
          currentLogin = body.login ?? "";

          if (
            (body.login === "coach" && body.password === "coach") ||
            (body.login === "coach2" && body.password === "coach2")
          ) {
            return jsonResponse({
              role: "coach",
              athleteId: null,
              timeZone: "Europe/Moscow",
              expiresAt,
            });
          }

          return jsonResponse({ message: "Неверный логин или пароль" }, 401);
        }

        if (url.includes("/logout")) {
          currentLogin = "";
          return new Response(null, { status: 204 });
        }

        if (url.includes("/roster")) {
          if (currentLogin === "coach2") {
            return jsonResponse({ athletes: [smirnov] });
          }

          return jsonResponse({ athletes: [ivanov, petrova] });
        }

        return jsonResponse({ message: "not found" }, 404);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("после входа второго тренера показывает только его ростер", async () => {
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginForm />} />
          <Route path="/trainer" element={<TrainerScreen />} />
        </Routes>
      </MemoryRouter>,
      { wrapper },
    );

    fireEvent.change(screen.getByLabelText("Логин"), {
      target: { value: "coach" },
    });
    fireEvent.change(screen.getByLabelText("Пароль"), {
      target: { value: "coach" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));

    await waitFor(() => {
      expect(
        screen.getByRole("option", { name: ivanov.fullName }),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("option", { name: petrova.fullName }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Выйти" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Логин")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Логин"), {
      target: { value: "coach2" },
    });
    fireEvent.change(screen.getByLabelText("Пароль"), {
      target: { value: "coach2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));

    await waitFor(() => {
      expect(
        screen.getByRole("option", { name: smirnov.fullName }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("option", { name: ivanov.fullName }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: petrova.fullName }),
    ).not.toBeInTheDocument();
  });
});

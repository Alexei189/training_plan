import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import { sessionReducer } from "@/entities/session";
import { baseApi } from "@/shared/api";

import LoginForm from "./LoginForm";

const expiresAt = "2026-12-31T00:00:00.000Z";

class TestRequest {
  url: string;
  body: string | undefined;

  constructor(input: string, init?: RequestInit) {
    this.url = input;
    this.body = typeof init?.body === "string" ? init.body : undefined;
  }
}

function createStore() {
  return configureStore({
    reducer: {
      session: sessionReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(baseApi.middleware),
  });
}

function LocationPath() {
  const { pathname } = useLocation();
  return <div data-testid="path">{pathname}</div>;
}

function renderForm() {
  const store = createStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );

  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <LocationPath />
      <Routes>
        <Route path="/login" element={<LoginForm />} />
        <Route path="/today" element={<h1>Сегодня</h1>} />
        <Route path="/trainer" element={<h1>Тренер</h1>} />
      </Routes>
    </MemoryRouter>,
    { wrapper },
  );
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

describe("LoginForm", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);

        if (!url.includes("/login")) {
          return jsonResponse({ message: "Сессия истекла" }, 401);
        }

        const body = JSON.parse(requestBody(input, init)) as {
          login?: string;
          password?: string;
        };

        if (body.login === "coach" && body.password === "coach") {
          return jsonResponse({
            role: "coach",
            athleteId: null,
            timeZone: "Europe/Moscow",
            expiresAt,
          });
        }

        if (body.login === "ivanov" && body.password === "ivanov") {
          return jsonResponse({
            role: "athlete",
            athleteId: "ivanov",
            timeZone: "Europe/Moscow",
            expiresAt,
          });
        }

        return jsonResponse({ message: "Неверный логин или пароль" }, 401);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  async function submit(login: string, password: string) {
    renderForm();
    fireEvent.change(screen.getByLabelText("Логин"), {
      target: { value: login },
    });
    fireEvent.change(screen.getByLabelText("Пароль"), {
      target: { value: password },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Войти" }));
    });
  }

  it("после входа атлета оставляет путь /today", async () => {
    await submit("ivanov", "ivanov");

    await waitFor(
      () => {
        expect(screen.getByTestId("path")).toHaveTextContent("/today");
        expect(
          screen.getByRole("heading", { name: "Сегодня" }),
        ).toBeInTheDocument();
      },
      { timeout: 10_000 },
    );
    expect(localStorage.getItem("training-plan-role")).toBeNull();
    expect(
      JSON.parse(localStorage.getItem("training-plan-session") ?? "{}"),
    ).toMatchObject({
      role: "athlete",
      athleteId: "ivanov",
    });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  }, 15_000);

  it("после входа тренера оставляет путь /trainer", async () => {
    await submit("coach", "coach");

    await waitFor(
      () => {
        expect(screen.getByTestId("path")).toHaveTextContent("/trainer");
        expect(
          screen.getByRole("heading", { name: "Тренер" }),
        ).toBeInTheDocument();
      },
      { timeout: 10_000 },
    );
  }, 15_000);

  it("показывает текст ошибки входа", async () => {
    await submit("ivanov", "wrong");

    await waitFor(
      () => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          "Неверный логин или пароль",
        );
      },
      { timeout: 10_000 },
    );
    expect(screen.getByTestId("path")).toHaveTextContent("/login");
  }, 15_000);
});

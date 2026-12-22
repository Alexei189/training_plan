import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter, Navigate, Route, Routes } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import { useGetDayPlanQuery } from "@/entities/day-plan";
import {
  createSessionState,
  selectSessionPhase,
  SESSION_STORAGE_KEY,
  sessionReducer,
  type StoredSession,
} from "@/entities/session";
import { baseApi } from "@/shared/api";
import { roles } from "@/shared/config/roles";
import { useAppSelector } from "@/shared/lib/redux";

import {
  commitAthlete,
  selectAthleteReducer,
  setLeaveGuard,
} from "../model/athleteSlice";
import { selectAthleteId } from "../model/selectors";

import AthleteSelect from "./AthleteSelect";

const DAY = "2026-11-04";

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

function dayPlanUrls() {
  return vi
    .mocked(fetch)
    .mock.calls.map((call) => requestUrl(call[0] as RequestInfo | URL))
    .filter((url) => url.includes("/api/dayPlan"));
}

function coachProfile(): StoredSession {
  return {
    role: roles.coach,
    athleteId: null,
    timeZone: "Europe/Moscow",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

function createStore() {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(coachProfile()));

  return configureStore({
    reducer: {
      session: sessionReducer,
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

function DayProbe() {
  const athleteId = useAppSelector(selectAthleteId);

  useGetDayPlanQuery(
    { date: DAY, athleteId },
    { skip: athleteId.length === 0 },
  );

  return null;
}

function Gate({ children }: { children: ReactNode }) {
  const phase = useAppSelector(selectSessionPhase);

  if (phase !== "authenticated") {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function renderSelect() {
  const store = createStore();

  const view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/trainer"]}>
        <Routes>
          <Route
            path="/trainer"
            element={
              <Gate>
                <AthleteSelect />
                <DayProbe />
              </Gate>
            }
          />
          <Route path="/login" element={<h1>Вход</h1>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );

  return { store, ...view };
}

function stubFetch(roster: () => Response | Promise<Response>) {
  vi.stubGlobal("Request", TestRequest);
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.includes("/api/roster")) {
        return Promise.resolve(roster());
      }

      if (url.includes("/api/dayPlan")) {
        return Promise.resolve(
          jsonResponse({
            date: DAY,
            athleteId: "ivanov",
            workoutName: "",
            plan: {},
          }),
        );
      }

      return Promise.resolve(jsonResponse({ message: "not found" }, 404));
    }),
  );
}

describe("AthleteSelect", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("показывает атлетов ростера и запрашивает день первого после ответа", async () => {
    let finishRoster: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      finishRoster = resolve;
    });

    stubFetch(() => pending);
    const { store } = renderSelect();

    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(dayPlanUrls()).toEqual([]);
    expect(store.getState().selectAthlete.athleteId).toBe("");

    await act(async () => {
      finishRoster(jsonResponse({ athletes: [ivanov, petrova] }));
    });

    await waitFor(() => {
      expect(
        screen.getByRole("option", { name: ivanov.fullName }),
      ).toBeInTheDocument();
    });

    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      ivanov.fullName,
      petrova.fullName,
    ]);
    expect(screen.queryByRole("option", { name: smirnov.fullName })).toBeNull();
    expect(screen.getByLabelText("Спортсмен")).toHaveValue(ivanov.id);

    await waitFor(() => {
      expect(
        dayPlanUrls().some((url) => url.includes("athleteId=ivanov")),
      ).toBe(true);
    });
    expect(dayPlanUrls().some((url) => url.includes("athleteId=petrova"))).toBe(
      false,
    );
  });

  it("выбор другого атлета меняет id запроса дня", async () => {
    stubFetch(() => jsonResponse({ athletes: [ivanov, petrova] }));
    const { store } = renderSelect();

    await waitFor(() => {
      expect(screen.getByLabelText("Спортсмен")).toHaveValue(ivanov.id);
    });

    fireEvent.change(screen.getByLabelText("Спортсмен"), {
      target: { value: petrova.id },
    });

    expect(store.getState().selectAthlete.athleteId).toBe(petrova.id);
    await waitFor(() => {
      expect(
        dayPlanUrls().some((url) => url.includes("athleteId=petrova")),
      ).toBe(true);
    });
  });

  it("пустой ростер не запрашивает день", async () => {
    stubFetch(() => jsonResponse({ athletes: [] }));
    renderSelect();

    await waitFor(() => {
      expect(screen.getByText("В ростере никого нет")).toBeInTheDocument();
    });
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(dayPlanUrls()).toEqual([]);
  });

  it("показывает только атлетов ответа, без чужого ростера", async () => {
    stubFetch(() => jsonResponse({ athletes: [smirnov] }));
    renderSelect();

    await waitFor(() => {
      expect(
        screen.getByRole("option", { name: smirnov.fullName }),
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole("option", { name: ivanov.fullName })).toBeNull();
    expect(screen.queryByRole("option", { name: petrova.fullName })).toBeNull();
    await waitFor(() => {
      expect(
        dayPlanUrls().some((url) => url.includes("athleteId=smirnov")),
      ).toBe(true);
    });
  });

  it("при заслоне не меняет id, пока смена не подтверждена", async () => {
    stubFetch(() => jsonResponse({ athletes: [ivanov, petrova] }));
    const { store } = renderSelect();

    await waitFor(() => {
      expect(screen.getByLabelText("Спортсмен")).toHaveValue(ivanov.id);
    });

    act(() => {
      store.dispatch(setLeaveGuard(true));
    });
    fireEvent.change(screen.getByLabelText("Спортсмен"), {
      target: { value: petrova.id },
    });

    expect(store.getState().selectAthlete.athleteId).toBe(ivanov.id);
    expect(store.getState().selectAthlete.pendingAthleteId).toBe(petrova.id);
    expect(dayPlanUrls().some((url) => url.includes("athleteId=petrova"))).toBe(
      false,
    );

    act(() => {
      store.dispatch(commitAthlete());
    });

    expect(store.getState().selectAthlete.athleteId).toBe(petrova.id);
    await waitFor(() => {
      expect(
        dayPlanUrls().some((url) => url.includes("athleteId=petrova")),
      ).toBe(true);
    });
  });

  it("403 не показывает пункты ростера", async () => {
    stubFetch(() => jsonResponse({ message: "Чужой план" }, 403));
    const { store } = renderSelect();

    await waitFor(() => {
      expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(0);
    });

    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.queryByText("В ростере никого нет")).not.toBeInTheDocument();
    expect(store.getState().selectAthlete.athleteId).toBe("");
    expect(dayPlanUrls()).toEqual([]);
    expect(
      screen.queryByRole("heading", { name: "Вход" }),
    ).not.toBeInTheDocument();
  });

  it("401 уводит на вход", async () => {
    stubFetch(() => jsonResponse({ message: "Сессия истекла" }, 401));
    renderSelect();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Вход" })).toBeInTheDocument();
    });
    expect(screen.queryByLabelText("Спортсмен")).not.toBeInTheDocument();
    expect(dayPlanUrls()).toEqual([]);
  });
});

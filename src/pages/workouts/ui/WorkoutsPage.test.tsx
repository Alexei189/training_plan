import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

import { selectAthleteReducer } from "@/features/select-athlete";
import { dayCardReducer } from "@/features/select-day";
import type { Activity } from "@/entities/activity";
import type { ActivityComment } from "@/entities/activity-comment";
import {
  createSessionState,
  SESSION_STORAGE_KEY,
  sessionReducer,
  type StoredSession,
} from "@/entities/session";
import { baseApi } from "@/shared/api";
import { roles } from "@/shared/config/roles";
import { periodEndingToday } from "@/shared/lib/date";

import WorkoutsPage from "./WorkoutsPage";

import "@/entities/activity";
import "@/entities/activity-comment";

const NOW = new Date("2026-12-14T21:30:00.000Z");

class TestRequest {
  url: string;
  headers: Headers;
  method: string;
  body?: BodyInit | null;

  constructor(input: RequestInfo | URL, init?: RequestInit) {
    this.method = init?.method ?? "GET";
    this.headers = new Headers(init?.headers);
    this.body = init?.body;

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
      this.body = init?.body ?? input.body;
      return;
    }

    this.url = input.url;
    this.method = init?.method ?? input.method;
    this.headers = new Headers(init?.headers ?? input.headers);
    this.body = init?.body;
  }
}

function readJsonBody(input: RequestInfo | URL, init?: RequestInit): unknown {
  const raw =
    init?.body ??
    (input instanceof TestRequest ? input.body : undefined) ??
    undefined;

  if (raw === undefined) {
    throw new Error("Тело POST не найдено");
  }

  return JSON.parse(String(raw));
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

function requestMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) {
    return init.method;
  }

  if (input instanceof TestRequest) {
    return input.method;
  }

  if (typeof input === "object" && input !== null && "method" in input) {
    return String(input.method);
  }

  return "GET";
}

function athleteProfile(): StoredSession {
  return {
    role: roles.athlete,
    athleteId: "ivanov",
    timeZone: "Europe/Moscow",
    expiresAt: new Date(NOW.getTime() + 7 * 86_400_000).toISOString(),
  };
}

function createStore() {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(athleteProfile()));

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

function fullActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: "garmin-activity-1",
    athleteId: "ivanov",
    startedAt: "2026-12-15T07:00:00.000Z",
    localDate: "2026-12-15",
    durationSeconds: 3600,
    distanceMeters: 10_000,
    averagePaceSecPerKm: 360,
    averagePowerWatts: null,
    averageHeartRate: 150,
    receivedAt: "2026-12-15T08:00:00.000Z",
    ...overrides,
  };
}

type FetchStubOptions = {
  activities?: Activity[];
  comments?: ActivityComment[];
  sync?: { connected: boolean; lastSuccessfulSyncAt: string | null };
};

function stubFetch({
  activities = [],
  comments = [],
  sync = { connected: true, lastSuccessfulSyncAt: null },
}: FetchStubOptions) {
  const period = periodEndingToday("Europe/Moscow", NOW);
  let liveComments = [...comments];

  vi.stubGlobal("Request", TestRequest);
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      const method = requestMethod(input, init);

      if (url.includes("/api/activities")) {
        const parsed = new URL(url, "http://localhost");

        return Promise.resolve(
          jsonResponse({
            athleteId: parsed.searchParams.get("athleteId") ?? "ivanov",
            from: period.from,
            to: period.to,
            activities,
          }),
        );
      }

      if (url.includes("/api/garmin/sync")) {
        return Promise.resolve(
          jsonResponse({
            athleteId: "ivanov",
            connected: sync.connected,
            lastSuccessfulSyncAt: sync.lastSuccessfulSyncAt,
          }),
        );
      }

      if (url.includes("/api/activity-comments") && method === "POST") {
        const body = readJsonBody(input, init) as {
          activityId: string;
          body: string;
        };
        const created: ActivityComment = {
          id: `comment-${Date.now()}`,
          activityId: body.activityId,
          authorUserId: "ivanov",
          authorRole: "athlete",
          body: body.body.trim(),
          createdAt: new Date(NOW.getTime() + 60_000).toISOString(),
        };
        liveComments = [...liveComments, created];

        return Promise.resolve(jsonResponse(created, 201));
      }

      if (url.includes("/api/activity-comments")) {
        return Promise.resolve(
          jsonResponse({
            athleteId: "ivanov",
            from: period.from,
            to: period.to,
            comments: liveComments,
          }),
        );
      }

      return Promise.resolve(jsonResponse({ message: "not found" }, 404));
    }),
  );
}

function renderWorkouts() {
  const store = createStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );

  return render(
    <MemoryRouter>
      <WorkoutsPage />
    </MemoryRouter>,
    { wrapper },
  );
}

describe("WorkoutsPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("показывает метрики, комментарий тренера и отправку атлета с подписью Вы", async () => {
    stubFetch({
      activities: [fullActivity()],
      comments: [
        {
          id: "c-coach",
          activityId: "garmin-activity-1",
          authorUserId: "coach",
          authorRole: "coach",
          body: "Темп ровный",
          createdAt: "2026-12-15T10:00:00.000Z",
        },
      ],
    });
    renderWorkouts();

    const section = await screen.findByRole("region", {
      name: "Мои тренировки",
    });

    await waitFor(() => {
      expect(within(section).getByText("10 км")).toBeInTheDocument();
    });
    expect(within(section).getByText("Тренер")).toBeInTheDocument();
    expect(within(section).getByText("Темп ровный")).toBeInTheDocument();

    const textarea = within(section).getByLabelText("Комментарий");

    fireEvent.change(textarea, { target: { value: "Ноги устали" } });

    await act(async () => {
      fireEvent.click(
        within(section).getByRole("button", { name: "Отправить" }),
      );
    });

    const thread = within(section).getByTestId("activity-comment-thread");

    await waitFor(() => {
      expect(within(thread).getByText("Ноги устали")).toBeInTheDocument();
      expect(within(thread).getByText("Вы")).toBeInTheDocument();
    });
    expect(
      within(section).queryByText("Последняя синхронизация"),
    ).not.toBeInTheDocument();
  });

  it("без согласия показывает Garmin не подключён без карточек", async () => {
    stubFetch({
      sync: { connected: false, lastSuccessfulSyncAt: null },
      activities: [fullActivity()],
    });
    renderWorkouts();

    const section = await screen.findByRole("region", {
      name: "Мои тренировки",
    });

    await waitFor(() => {
      expect(
        within(section).getByText("Garmin не подключён"),
      ).toBeInTheDocument();
    });
    expect(within(section).queryByText("garmin-activity-1")).toBeNull();
    expect(
      within(section).queryByRole("button", { name: "Отправить" }),
    ).toBeNull();
  });

  it("при согласии без активностей показывает пустое окно", async () => {
    stubFetch({
      activities: [],
      sync: { connected: true, lastSuccessfulSyncAt: null },
    });
    renderWorkouts();

    const section = await screen.findByRole("region", {
      name: "Мои тренировки",
    });

    await waitFor(() => {
      expect(
        within(section).getByText("В этом окне тренировок нет"),
      ).toBeInTheDocument();
    });
  });
});

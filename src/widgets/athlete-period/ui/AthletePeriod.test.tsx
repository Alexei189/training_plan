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
import type { Activity } from "@/entities/activity";
import type { ActivityComment } from "@/entities/activity-comment";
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

import AthletePeriod from "./AthletePeriod";

import "@/entities/athlete-summary";

const NOW = new Date("2026-12-14T21:30:00.000Z");
const MAIN_TEXT = "5 км темпово";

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

type FetchStubOptions = {
  daysFor: (athleteId: string) => DayData[];
  activitiesFor?: (athleteId: string) => Activity[];
  commentsFor?: (athleteId: string) => ActivityComment[];
  syncFor?: (athleteId: string) => {
    connected: boolean;
    lastSuccessfulSyncAt: string | null;
  };
  summaryFor?: (athleteId: string) => AthleteSummaryResponse;
};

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

function defaultSummary(
  athleteId: string,
  windows?: AthleteSummaryResponse["windows"],
): AthleteSummaryResponse {
  return {
    athleteId,
    timeZone: "Europe/Moscow",
    asOfDate: "2026-12-15",
    windows:
      windows ??
      ({
        days7: defaultSummaryWindow(),
        days14: defaultSummaryWindow({
          from: "2026-12-02",
          to: "2026-12-15",
        }),
      } satisfies AthleteSummaryResponse["windows"]),
  };
}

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

function stubFetch({
  daysFor,
  activitiesFor = () => [],
  commentsFor = () => [],
  syncFor = () => ({ connected: false, lastSuccessfulSyncAt: null }),
  summaryFor = defaultSummary,
}: FetchStubOptions) {
  const period = periodEndingToday("Europe/Moscow", NOW);
  const liveComments: Record<string, ActivityComment[]> = {
    ivanov: commentsFor("ivanov"),
    petrova: commentsFor("petrova"),
  };

  vi.stubGlobal("Request", TestRequest);
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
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
            activities: activitiesFor(athleteId),
          }),
        );
      }

      if (url.includes("/api/garmin/sync")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "";
        const sync = syncFor(athleteId);

        return Promise.resolve(
          jsonResponse({
            athleteId,
            connected: sync.connected,
            lastSuccessfulSyncAt: sync.lastSuccessfulSyncAt,
          }),
        );
      }

      if (url.includes("/api/activity-comments") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          activityId: string;
          body: string;
        };
        const created: ActivityComment = {
          id: `comment-${Date.now()}`,
          activityId: body.activityId,
          authorUserId: "coach",
          authorRole: "coach",
          body: body.body.trim(),
          createdAt: new Date(NOW.getTime() + 60_000).toISOString(),
        };

        if (body.activityId === "garmin-activity-1") {
          liveComments.ivanov = [...liveComments.ivanov, created];
        }

        return Promise.resolve(jsonResponse(created, 201));
      }

      if (url.includes("/api/activity-comments")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "";

        return Promise.resolve(
          jsonResponse({
            athleteId,
            from: period.from,
            to: period.to,
            comments: liveComments[athleteId] ?? commentsFor(athleteId),
          }),
        );
      }

      if (url.includes("/api/athlete-summary")) {
        const parsed = new URL(url, "http://localhost");
        const athleteId = parsed.searchParams.get("athleteId") ?? "";

        return Promise.resolve(jsonResponse(summaryFor(athleteId)));
      }

      return Promise.resolve(jsonResponse({ message: "not found" }, 404));
    }),
  );
}

function renderPeriod() {
  const store = createStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );

  return render(
    <MemoryRouter initialEntries={["/trainer"]}>
      <AthleteSelect />
      <AthletePeriod />
    </MemoryRouter>,
    { wrapper },
  );
}

function requestUrls(matcher: (url: string) => boolean) {
  return vi
    .mocked(fetch)
    .mock.calls.map((call) => requestUrl(call[0] as RequestInfo | URL))
    .filter(matcher);
}

describe("AthletePeriod", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("показывает план, четыре числа факта и строку последней синхронизации", async () => {
    stubFetch({
      daysFor: () => [dayPlanBody()],
      activitiesFor: () => [fullActivity()],
      syncFor: () => ({
        connected: true,
        lastSuccessfulSyncAt: "2026-12-14T18:00:00.000Z",
      }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText(MAIN_TEXT)).toBeInTheDocument();
    });
    expect(within(list).getByText("1:00:00")).toBeInTheDocument();
    expect(within(list).getByText("10 км")).toBeInTheDocument();
    expect(within(list).getByText("6:00/км")).toBeInTheDocument();
    expect(within(list).getByText("150 уд/мин")).toBeInTheDocument();
    expect(
      within(list).getByText(/Последняя синхронизация:/),
    ).toBeInTheDocument();
    expect(within(list).queryByText("Факта ещё нет")).toBeNull();
  });

  it("не рисует нули темпа и мощности, пульс остаётся", async () => {
    stubFetch({
      daysFor: () => [],
      activitiesFor: () => [
        fullActivity({
          averagePaceSecPerKm: null,
          averagePowerWatts: null,
          averageHeartRate: 142,
        }),
      ],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText("142 уд/мин")).toBeInTheDocument();
    });
    expect(within(list).queryByText("0 Вт")).toBeNull();
    expect(within(list).queryByText("0:00/км")).toBeNull();
    expect(within(list).queryByText("Темп")).toBeNull();
    expect(within(list).queryByText("Мощность")).toBeNull();
  });

  it("показывает активность без плана с подписью и числами", async () => {
    stubFetch({
      daysFor: () => [],
      activitiesFor: () => [fullActivity({ localDate: "2026-12-13" })],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(
        within(list).getByText("Плана на этот день нет"),
      ).toBeInTheDocument();
    });
    expect(within(list).getByText("10 км")).toBeInTheDocument();
  });

  it("показывает Факта ещё нет при плане без активности", async () => {
    stubFetch({
      daysFor: () => [dayPlanBody()],
      activitiesFor: () => [],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText("Факта ещё нет")).toBeInTheDocument();
    });
    expect(
      within(list).queryByRole("button", { name: "Отправить" }),
    ).toBeNull();
  });

  it("без согласия и без активностей не показывает карточки факта", async () => {
    stubFetch({
      daysFor: () => [dayPlanBody()],
      activitiesFor: () => [],
      syncFor: () => ({ connected: false, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText("Garmin не подключён")).toBeInTheDocument();
    });
    expect(within(list).queryByText("garmin-activity-1")).toBeNull();
    expect(within(list).getByText("Факта ещё нет")).toBeInTheDocument();
  });

  it("при отозванном согласии оставляет сохранённую активность и отметку отключения", async () => {
    stubFetch({
      daysFor: () => [],
      activitiesFor: () => [fullActivity({ localDate: "2026-12-13" })],
      syncFor: () => ({ connected: false, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText("Garmin не подключён")).toBeInTheDocument();
    });
    expect(within(list).getByText("garmin-activity-1")).toBeInTheDocument();
  });

  it("при согласии без синка и пустом окне показывает обе подписи", async () => {
    stubFetch({
      daysFor: () => [],
      activitiesFor: () => [],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(
        within(list).getByText("Синхронизации ещё не было"),
      ).toBeInTheDocument();
    });
    expect(
      within(list).getByText("В этом окне сохранённых дней нет"),
    ).toBeInTheDocument();
  });

  it("смена на Петрову запрашивает её id и скрывает факт Иванова", async () => {
    stubFetch({
      daysFor: (athleteId) =>
        athleteId === "ivanov"
          ? [dayPlanBody()]
          : [
              dayPlanBody({
                athleteId: "petrova",
                workoutName: "Вело",
                plan: { main: "Велостанок 40 минут" },
              }),
            ],
      activitiesFor: (athleteId) =>
        athleteId === "ivanov" ? [fullActivity()] : [],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText(MAIN_TEXT)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Спортсмен"), {
      target: { value: petrova.id },
    });

    await waitFor(() => {
      expect(
        requestUrls((url) => url.includes("/api/activities")).some((url) =>
          url.includes("athleteId=petrova"),
        ),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(within(list).getByText("Велостанок 40 минут")).toBeInTheDocument();
    });
    expect(within(list).queryByText("garmin-activity-1")).toBeNull();
  });

  it("показывает сводку с пропуском за 7 дней, карточку факта и фиксированный порядок блоков", async () => {
    stubFetch({
      daysFor: () => [dayPlanBody()],
      activitiesFor: () => [fullActivity()],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
      summaryFor: (athleteId) =>
        defaultSummary(athleteId, {
          days7: defaultSummaryWindow({
            plan: { workoutDays: 4, restDays: 1 },
            mismatches: {
              missedWorkoutDates: ["2026-12-12"],
              unexpectedActivityDates: [],
              restWithActivityDates: [],
              workoutWithFactDates: [],
            },
          }),
          days14: defaultSummaryWindow({
            from: "2026-12-02",
            to: "2026-12-15",
            plan: { workoutDays: 6, restDays: 2 },
          }),
        }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });
    const summary = await within(list).findByRole("region", {
      name: "Сводка план и факт",
    });

    await waitFor(() => {
      expect(within(summary).getByText("7 дней")).toBeInTheDocument();
    });
    expect(within(summary).getByText("14 дней")).toBeInTheDocument();
    expect(within(summary).getByText("4")).toBeInTheDocument();
    expect(within(summary).getByText("12 дек")).toBeInTheDocument();
    expect(within(list).getByText("10 км")).toBeInTheDocument();

    const freshness = within(list).getByText(/Синхронизации ещё не было/);
    const summaryPosition = summary.compareDocumentPosition(freshness);

    expect(summaryPosition & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("смена на Петрову убирает даты пропусков Иванова из сводки", async () => {
    stubFetch({
      daysFor: (athleteId) =>
        athleteId === "ivanov"
          ? [dayPlanBody()]
          : [
              dayPlanBody({
                athleteId: "petrova",
                workoutName: "Вело",
                plan: { main: "Велостанок 40 минут" },
              }),
            ],
      activitiesFor: (athleteId) =>
        athleteId === "ivanov" ? [fullActivity()] : [],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
      summaryFor: (athleteId) =>
        athleteId === "ivanov"
          ? defaultSummary(athleteId, {
              days7: defaultSummaryWindow({
                mismatches: {
                  missedWorkoutDates: ["2026-12-12"],
                  unexpectedActivityDates: [],
                  restWithActivityDates: [],
                  workoutWithFactDates: [],
                },
              }),
              days14: defaultSummaryWindow({
                from: "2026-12-02",
                to: "2026-12-15",
              }),
            })
          : defaultSummary(athleteId),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });
    const summary = await within(list).findByRole("region", {
      name: "Сводка план и факт",
    });

    await waitFor(() => {
      expect(within(summary).getByText("12 дек")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Спортсмен"), {
      target: { value: petrova.id },
    });

    await waitFor(() => {
      expect(within(summary).queryByText("12 дек")).not.toBeInTheDocument();
    });
  });

  it("при null totalDistanceMeters не показывает 0 км", async () => {
    stubFetch({
      daysFor: () => [dayPlanBody()],
      activitiesFor: () => [],
      syncFor: () => ({ connected: false, lastSuccessfulSyncAt: null }),
      summaryFor: (athleteId) =>
        defaultSummary(athleteId, {
          days7: defaultSummaryWindow({
            fact: {
              activityDays: 0,
              activityCount: 0,
              totalDistanceMeters: null,
              totalDurationSeconds: 3600,
            },
          }),
          days14: defaultSummaryWindow({
            from: "2026-12-02",
            to: "2026-12-15",
            fact: {
              activityDays: 0,
              activityCount: 0,
              totalDistanceMeters: null,
              totalDurationSeconds: null,
            },
          }),
        }),
    });
    renderPeriod();

    const summary = await screen.findByRole("region", {
      name: "Сводка план и факт",
    });

    await waitFor(() => {
      expect(
        within(summary).getAllByText("Нет данных по объёму").length,
      ).toBeGreaterThan(0);
    });
    expect(within(summary).queryByText("0 км")).toBeNull();
  });

  it("пока ростер не ответил, запросы активностей, сводки и синка не уходят", () => {
    vi.stubGlobal("Request", TestRequest);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    renderPeriod();

    expect(requestUrls((url) => url.includes("/api/activities"))).toHaveLength(
      0,
    );
    expect(
      requestUrls((url) => url.includes("/api/athlete-summary")),
    ).toHaveLength(0);
    expect(requestUrls((url) => url.includes("/api/garmin/sync"))).toHaveLength(
      0,
    );
    expect(
      requestUrls((url) => url.includes("/api/activity-comments")),
    ).toHaveLength(0);
  });

  it("показывает ленту атлета и тренера на карточке активности", async () => {
    stubFetch({
      daysFor: () => [dayPlanBody()],
      activitiesFor: () => [fullActivity()],
      commentsFor: () => [
        {
          id: "c-athlete",
          activityId: "garmin-activity-1",
          authorUserId: "ivanov",
          authorRole: "athlete",
          body: "Ноги устали",
          createdAt: "2026-12-15T09:00:00.000Z",
        },
        {
          id: "c-coach",
          activityId: "garmin-activity-1",
          authorUserId: "coach",
          authorRole: "coach",
          body: "Темп ровный",
          createdAt: "2026-12-15T10:00:00.000Z",
        },
      ],
      syncFor: () => ({
        connected: true,
        lastSuccessfulSyncAt: "2026-12-14T18:00:00.000Z",
      }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText("10 км")).toBeInTheDocument();
    });

    const card = within(list).getByText("garmin-activity-1").closest("article");

    expect(card).not.toBeNull();

    await waitFor(() => {
      expect(
        within(card as HTMLElement).getByText("Ноги устали"),
      ).toBeInTheDocument();
    });
    const thread = within(card as HTMLElement);

    expect(thread.getByText(ivanov.fullName)).toBeInTheDocument();
    expect(thread.getByText("Тренер")).toBeInTheDocument();
    expect(thread.getByText("Темп ровный")).toBeInTheDocument();
  });

  it("отправка тренером добавляет комментарий без перезагрузки списка дней", async () => {
    stubFetch({
      daysFor: () => [dayPlanBody()],
      activitiesFor: () => [fullActivity()],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText(MAIN_TEXT)).toBeInTheDocument();
    });

    const textarea = within(list).getByLabelText("Комментарий");

    fireEvent.change(textarea, { target: { value: "Молодец" } });
    fireEvent.click(within(list).getByRole("button", { name: "Отправить" }));

    await waitFor(() => {
      expect(within(list).getByText("Молодец")).toBeInTheDocument();
    });
    expect(within(list).getByText(MAIN_TEXT)).toBeInTheDocument();
  });

  it("активность без плана получает форму комментария", async () => {
    stubFetch({
      daysFor: () => [],
      activitiesFor: () => [fullActivity({ localDate: "2026-12-13" })],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(
        within(list).getByRole("button", { name: "Отправить" }),
      ).toBeInTheDocument();
    });
  });

  it("смена на Петрову запрашивает её комментарии и убирает ленту Иванова", async () => {
    stubFetch({
      daysFor: (athleteId) =>
        athleteId === "ivanov"
          ? [dayPlanBody()]
          : [
              dayPlanBody({
                athleteId: "petrova",
                workoutName: "Вело",
                plan: { main: "Велостанок 40 минут" },
              }),
            ],
      activitiesFor: (athleteId) =>
        athleteId === "ivanov" ? [fullActivity()] : [],
      commentsFor: (athleteId) =>
        athleteId === "ivanov"
          ? [
              {
                id: "c-ivanov",
                activityId: "garmin-activity-1",
                authorUserId: "ivanov",
                authorRole: "athlete",
                body: "Только у Иванова",
                createdAt: "2026-12-15T09:00:00.000Z",
              },
            ]
          : [],
      syncFor: () => ({ connected: true, lastSuccessfulSyncAt: null }),
    });
    renderPeriod();

    const list = await screen.findByRole("region", { name: "Сохранённые дни" });

    await waitFor(() => {
      expect(within(list).getByText("Только у Иванова")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Спортсмен"), {
      target: { value: petrova.id },
    });

    await waitFor(() => {
      expect(
        requestUrls((url) => url.includes("/api/activity-comments")).some(
          (url) => url.includes("athleteId=petrova"),
        ),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(
        within(list).queryByText("Только у Иванова"),
      ).not.toBeInTheDocument();
    });
  });
});

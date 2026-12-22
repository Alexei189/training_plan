import type { ReactNode } from "react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import {
  requestAthleteId,
  selectAthleteId,
  selectAthleteReducer,
  setAthleteId,
} from "@/features/select-athlete";
import { dayCardReducer, requestDate, setDate } from "@/features/select-day";
import { baseApi } from "@/shared/api";
import { getDateString, getWeekDates } from "@/shared/lib/date";
import { useAppDispatch, useAppSelector } from "@/shared/lib/redux";

import BuilderDay from "./BuilderDay";

const save = vi.hoisted(() => vi.fn());
const dayPlan = vi.hoisted(() => ({
  current: undefined as
    | {
        date: string;
        athleteId?: string;
        workoutName: string;
        plan: Record<string, string>;
      }
    | undefined,
}));

const smart = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const api = {
    run: vi.fn(async () => null as unknown),
    listeners,
    snapshot: {
      isLoading: false,
      preview: { plan: {} as Record<string, string> },
    },
    setPreview(preview: {
      workoutName?: string;
      plan: Record<string, string>;
    }) {
      api.snapshot = { ...api.snapshot, preview };
      api.listeners.forEach((listener) => {
        listener();
      });
    },
  };

  return api;
});

vi.mock("@/features/save-builder-day", () => ({
  useSaveBuilderDay: () => ({
    save,
    isLoading: false,
  }),
}));

vi.mock("@/features/smart-day-action", () => ({
  smartDayActions: [
    { id: "ease", label: "Сделай этот день легче" },
    { id: "intervals", label: "Замени основную работу на интервалы" },
  ],
  useSmartDayAction: () => {
    const snapshot = useSyncExternalStore(
      (onStoreChange: () => void) => {
        smart.listeners.add(onStoreChange);
        return () => {
          smart.listeners.delete(onStoreChange);
        };
      },
      () => smart.snapshot,
    );

    return {
      run: smart.run,
      preview: snapshot.preview,
      isLoading: snapshot.isLoading,
    };
  },
}));

vi.mock("@/features/select-day", async () => {
  const actual = await vi.importActual<typeof import("@/features/select-day")>(
    "@/features/select-day",
  );

  return {
    ...actual,
    useDayPlanQuery: () => ({
      currentData: dayPlan.current
        ? { athleteId: "ivanov", ...dayPlan.current }
        : undefined,
    }),
  };
});

function useReturnToCurrentWeekInTest() {
  const athleteId = useAppSelector(selectAthleteId);
  const dispatch = useAppDispatch();
  const previousAthleteId = useRef(athleteId);

  useEffect(() => {
    const previous = previousAthleteId.current;

    if (previous === athleteId) {
      return;
    }

    previousAthleteId.current = athleteId;

    if (previous.length === 0 || athleteId.length === 0) {
      return;
    }

    dispatch(setDate(getDateString()));
  }, [athleteId, dispatch]);
}

function Harness() {
  useReturnToCurrentWeekInTest();
  return <BuilderDay />;
}

function renderBuilder(ui: ReactNode = <BuilderDay />) {
  const store = configureStore({
    reducer: {
      dayCard: dayCardReducer,
      selectAthlete: selectAthleteReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(baseApi.middleware),
  });

  store.dispatch(setDate("2026-11-04"));
  store.dispatch(setAthleteId("ivanov"));

  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );

  return { store, ...render(ui, { wrapper }) };
}

function fieldLabels() {
  const form = document.querySelector("form");
  if (!form) {
    return [];
  }

  return Array.from(
    form.querySelectorAll("label span"),
    (label) => label.textContent,
  );
}

async function copyWeekToClipboard() {
  await waitFor(
    () => {
      expect(screen.getByRole("button", { name: "Действия" })).toBeEnabled();
    },
    { timeout: 5000 },
  );
  fireEvent.click(screen.getByRole("button", { name: "Действия" }));
  await waitFor(
    () => {
      expect(
        screen.getByRole("menuitem", { name: "Копировать неделю" }),
      ).toBeEnabled();
    },
    { timeout: 5000 },
  );
  fireEvent.click(screen.getByRole("menuitem", { name: "Копировать неделю" }));
  await waitFor(
    () => {
      expect(
        screen.getByRole("menuitem", { name: "Вставить неделю" }),
      ).toBeEnabled();
    },
    { timeout: 5000 },
  );
}

describe("BuilderDay", () => {
  beforeEach(() => {
    save.mockReset();
    save.mockResolvedValue(true);
    smart.run.mockReset();
    smart.run.mockResolvedValue(null);
    smart.snapshot = { isLoading: false, preview: { plan: {} } };
    dayPlan.current = undefined;
    vi.stubGlobal(
      "Request",
      class TestRequest {
        url: string;

        constructor(input: string) {
          this.url = input;
        }
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const raw =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        const url = new URL(raw, "http://localhost");
        const date = url.searchParams.get("date") ?? "2026-11-04";

        return new Response(
          JSON.stringify({
            date,
            athleteId: "ivanov",
            workoutName: "",
            plan: {},
            dayKind: "workout",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("отправляет активные блоки и название черновика", async () => {
    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Разминка" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Интервальная работа" }),
    );
    fireEvent.change(screen.getByPlaceholderText("Название тренировки"), {
      target: { value: "Утро" },
    });

    const fields = screen.getAllByRole("textbox");
    fireEvent.change(fields[1], { target: { value: "легко" } });

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Сохранить" }));
    await act(async () => {
      await save.mock.results[0]?.value;
    });

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({
      date: "2026-11-04",
      athleteId: "ivanov",
      workoutName: "Утро",
      plan: {
        warmUp: "легко",
        intervals: "",
      },
      dayKind: "workout",
    });
  });

  it("отправляет пустое название, если поле черновика не заполнено", async () => {
    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Разминка" }));
    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Сохранить" }));
    await act(async () => {
      await save.mock.results[0]?.value;
    });

    expect(save).toHaveBeenCalledWith({
      date: "2026-11-04",
      athleteId: "ivanov",
      workoutName: "",
      plan: { warmUp: "" },
      dayKind: "workout",
    });
  });

  it("отправляет dayKind rest из пункта «День отдыха»", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "",
      plan: {},
    };
    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    await waitFor(() => {
      expect(
        screen.getByRole("menuitem", { name: "День отдыха" }),
      ).not.toBeDisabled();
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "День отдыха" }));
    await act(async () => {
      await save.mock.results[0]?.value;
    });

    expect(save).toHaveBeenCalledWith({
      date: "2026-11-04",
      athleteId: "ivanov",
      workoutName: "",
      plan: {},
      dayKind: "rest",
    });
  });

  it("не отправляет запрос, если активных блоков нет", () => {
    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    const saveItem = screen.getByRole("menuitem", { name: "Сохранить" });

    expect(saveItem).toBeDisabled();
    fireEvent.click(saveItem);
    expect(save).not.toHaveBeenCalled();
  });

  it("оставляет пустой черновик, если на дату нет плана", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "",
      plan: {},
    };

    renderBuilder();

    expect(screen.getByPlaceholderText("Название тренировки")).toHaveValue("");
    expect(fieldLabels()).toEqual(["Название тренировки"]);
    expect(screen.getByRole("button", { name: "Разминка" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("подгружает известные блоки в порядке секций и пропускает неизвестный ключ", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Лёгкий бег",
      plan: {
        note: "заметка",
        warmUp: "",
        unknown: "скрыто",
        main: "работа",
      },
    };

    renderBuilder();

    expect(fieldLabels()).toEqual([
      "Название тренировки",
      "Разминка",
      "Основная работа",
      "Примечание",
    ]);
    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Лёгкий бег");
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue("");
    expect(
      screen.getByRole("textbox", { name: "Основная работа" }),
    ).toHaveValue("работа");
    expect(screen.getByRole("textbox", { name: "Примечание" })).toHaveValue(
      "заметка",
    );
    expect(
      screen.queryByRole("textbox", { name: "Интервальная работа" }),
    ).toBeNull();
    expect(screen.queryByDisplayValue("скрыто")).toBeNull();
  });

  it("не затирает уже изменённый черновик ответом плана", () => {
    const { store, rerender } = renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Разминка" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "своё" },
    });

    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Сервер",
      plan: { warmUp: "с сервера", main: "работа" },
    };
    rerender(<BuilderDay />);

    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "своё",
    );
    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("");
    expect(
      screen.queryByRole("textbox", { name: "Основная работа" }),
    ).toBeNull();

    dayPlan.current = {
      date: "2026-11-05",
      workoutName: "Другой день",
      plan: { main: "работа" },
    };
    act(() => {
      store.dispatch(setDate("2026-11-05"));
    });
    rerender(<BuilderDay />);

    expect(
      screen.getByRole("textbox", { name: "Основная работа" }),
    ).toHaveValue("работа");

    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Сервер",
      plan: { warmUp: "с сервера", main: "работа" },
    };
    act(() => {
      store.dispatch(setDate("2026-11-04"));
    });
    rerender(<BuilderDay />);

    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "своё",
    );
    expect(
      screen.queryByRole("textbox", { name: "Основная работа" }),
    ).toBeNull();
  });

  it("блокирует копирование, пока черновик даты не готов", () => {
    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));

    expect(screen.getByRole("menuitem", { name: "Копировать" })).toBeDisabled();
  });

  it("блокирует вставку, пока буфер пуст", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "",
      plan: {},
    };

    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));

    expect(screen.getByRole("menuitem", { name: "Копировать" })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: "Вставить" })).toBeDisabled();
  });

  it("копирует черновик и заменяет им черновик другой даты", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { note: "заметка", warmUp: "" },
    };

    const { store, rerender } = renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Копировать" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "после копирования" },
    });

    dayPlan.current = {
      date: "2026-11-05",
      workoutName: "Чужой день",
      plan: { intervals: "интервалы", main: "старая работа" },
    };
    act(() => {
      store.dispatch(setDate("2026-11-05"));
    });
    rerender(<BuilderDay />);

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить" }));

    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Утро");
    expect(fieldLabels()).toEqual([
      "Название тренировки",
      "Разминка",
      "Примечание",
    ]);
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Примечание" })).toHaveValue(
      "заметка",
    );
    expect(
      screen.queryByRole("textbox", { name: "Интервальная работа" }),
    ).toBeNull();
    expect(
      screen.queryByRole("textbox", { name: "Основная работа" }),
    ).toBeNull();

    dayPlan.current = {
      date: "2026-11-06",
      workoutName: "Третий",
      plan: { strength: "сила" },
    };
    act(() => {
      store.dispatch(setDate("2026-11-06"));
    });
    rerender(<BuilderDay />);

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить" }));

    expect(fieldLabels()).toEqual([
      "Название тренировки",
      "Разминка",
      "Примечание",
    ]);
    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Утро");
    expect(screen.queryByRole("textbox", { name: "Силовая" })).toBeNull();

    act(() => {
      store.dispatch(setDate("2026-11-04"));
    });
    rerender(<BuilderDay />);

    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Утро");
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "после копирования",
    );
    expect(screen.getByRole("textbox", { name: "Примечание" })).toHaveValue(
      "заметка",
    );
  });

  it("не затирает вставленный черновик следующим ответом плана", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    const { store, rerender } = renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Копировать" }));

    dayPlan.current = {
      date: "2026-11-05",
      workoutName: "Пусто",
      plan: {},
    };
    act(() => {
      store.dispatch(setDate("2026-11-05"));
    });
    rerender(<BuilderDay />);

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить" }));

    dayPlan.current = {
      date: "2026-11-05",
      workoutName: "Сервер",
      plan: { main: "с сервера" },
    };
    rerender(<BuilderDay />);

    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Утро");
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "легко",
    );
    expect(
      screen.queryByRole("textbox", { name: "Основная работа" }),
    ).toBeNull();
  });

  it("после вставки сохраняет уже новый черновик и не шлёт запрос из вставки", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    const { store, rerender } = renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Копировать" }));

    dayPlan.current = {
      date: "2026-11-05",
      workoutName: "Старое",
      plan: { main: "старая работа" },
    };
    act(() => {
      store.dispatch(setDate("2026-11-05"));
    });
    rerender(<BuilderDay />);

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Сохранить" }));
    await act(async () => {
      await save.mock.results[0]?.value;
    });

    expect(save).toHaveBeenCalledWith({
      date: "2026-11-05",
      athleteId: "ivanov",
      workoutName: "Старое",
      plan: { main: "старая работа" },
      dayKind: "workout",
    });
    expect(
      screen.getByRole("textbox", { name: "Основная работа" }),
    ).toHaveAttribute("readonly");

    save.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить" }));

    expect(save).not.toHaveBeenCalled();
    expect(
      screen.getByRole("textbox", { name: "Разминка" }),
    ).not.toHaveAttribute("readonly");
    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Утро");

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Сохранить" }));
    await act(async () => {
      await save.mock.results[0]?.value;
    });

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({
      date: "2026-11-05",
      athleteId: "ivanov",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
      dayKind: "workout",
    });
  });

  it("без правок открывает новую дату и не показывает окно", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    const { store } = renderBuilder();

    act(() => {
      store.dispatch(requestDate("2026-11-05"));
    });

    expect(store.getState().dayCard.currentDate).toBe("2026-11-05");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("при правке даты спрашивает и сохраняет текущую пару", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    const { store } = renderBuilder();

    fireEvent.change(
      screen.getByRole("textbox", { name: "Название тренировки" }),
      {
        target: { value: "Новое" },
      },
    );
    act(() => {
      store.dispatch(requestDate("2026-11-05"));
    });

    expect(store.getState().dayCard.currentDate).toBe("2026-11-04");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await act(async () => {
      await save.mock.results[0]?.value;
    });

    expect(save).toHaveBeenCalledWith({
      date: "2026-11-04",
      athleteId: "ivanov",
      workoutName: "Новое",
      plan: { warmUp: "легко" },
      dayKind: "workout",
    });
    expect(store.getState().dayCard.currentDate).toBe("2026-11-05");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ошибка сохранения из окна не меняет дату", async () => {
    save.mockResolvedValue(false);
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "",
      plan: { warmUp: "легко" },
    };

    const { store } = renderBuilder();

    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "своё" },
    });
    act(() => {
      store.dispatch(requestDate("2026-11-05"));
    });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(store.getState().dayCard.currentDate).toBe("2026-11-04");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "своё",
    );
  });

  it("отмена изменений открывает новую дату и возвращает черновик", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    const { store, rerender } = renderBuilder();

    fireEvent.change(
      screen.getByRole("textbox", { name: "Название тренировки" }),
      {
        target: { value: "Новое" },
      },
    );
    act(() => {
      store.dispatch(requestDate("2026-11-05"));
    });
    fireEvent.click(screen.getByRole("button", { name: "Отменить изменения" }));

    expect(save).not.toHaveBeenCalled();
    expect(store.getState().dayCard.currentDate).toBe("2026-11-05");

    act(() => {
      store.dispatch(setDate("2026-11-04"));
    });
    rerender(<BuilderDay />);

    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Утро");
  });

  it("Escape оставляет дату и черновик", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    const { store } = renderBuilder();

    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "своё" },
    });
    act(() => {
      store.dispatch(requestDate("2026-11-05"));
    });
    fireEvent.keyDown(document, { key: "Escape" });

    expect(store.getState().dayCard.currentDate).toBe("2026-11-04");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "своё",
    );
  });

  it("без блоков не даёт сохранить из окна", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "",
      plan: {},
    };

    const { store } = renderBuilder();

    fireEvent.change(
      screen.getByRole("textbox", { name: "Название тренировки" }),
      {
        target: { value: "Только название" },
      },
    );
    act(() => {
      store.dispatch(requestDate("2026-11-05"));
    });

    const saveButton = screen.getByRole("button", { name: "Сохранить" });
    expect(saveButton).toBeDisabled();
    fireEvent.click(saveButton);

    expect(save).not.toHaveBeenCalled();
    expect(store.getState().dayCard.currentDate).toBe("2026-11-04");
  });

  it("черновик одного спортсмена не виден другому", () => {
    dayPlan.current = {
      date: "2026-11-04",
      athleteId: "ivanov",
      workoutName: "Иван",
      plan: { warmUp: "разминка" },
    };

    const { store, rerender } = renderBuilder();

    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "своё" },
    });

    dayPlan.current = {
      date: "2026-11-04",
      athleteId: "petrova",
      workoutName: "Анна",
      plan: { main: "работа" },
    };
    act(() => {
      store.dispatch(setAthleteId("petrova"));
    });
    rerender(<BuilderDay />);

    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Анна");
    expect(
      screen.getByRole("textbox", { name: "Основная работа" }),
    ).toHaveValue("работа");
    expect(screen.queryByRole("textbox", { name: "Разминка" })).toBeNull();

    dayPlan.current = {
      date: "2026-11-04",
      athleteId: "ivanov",
      workoutName: "Иван",
      plan: { warmUp: "разминка" },
    };
    act(() => {
      store.dispatch(setAthleteId("ivanov"));
    });
    rerender(<BuilderDay />);

    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "своё",
    );
  });

  it("при правке смена спортсмена ждёт сохранения прежнего", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "",
      plan: { warmUp: "легко" },
    };

    const { store } = renderBuilder();

    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "своё" },
    });
    act(() => {
      store.dispatch(requestAthleteId("ivanov"));
    });

    expect(screen.queryByRole("dialog")).toBeNull();

    act(() => {
      store.dispatch(requestAthleteId("petrova"));
    });

    expect(store.getState().selectAthlete.athleteId).toBe("ivanov");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await act(async () => {
      await save.mock.results[0]?.value;
    });

    expect(save).toHaveBeenCalledWith({
      date: "2026-11-04",
      athleteId: "ivanov",
      workoutName: "",
      plan: { warmUp: "своё" },
      dayKind: "workout",
    });
    expect(store.getState().selectAthlete.athleteId).toBe("petrova");
  });

  it("отмена смены спортсмена не шлёт сохранение", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    const { store } = renderBuilder();

    fireEvent.change(
      screen.getByRole("textbox", { name: "Название тренировки" }),
      {
        target: { value: "Новое" },
      },
    );
    act(() => {
      store.dispatch(requestAthleteId("petrova"));
    });
    fireEvent.click(screen.getByRole("button", { name: "Отменить изменения" }));

    expect(save).not.toHaveBeenCalled();
    expect(store.getState().selectAthlete.athleteId).toBe("petrova");
  });

  it("блокирует умные действия, пока черновик не готов", () => {
    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));

    expect(
      screen.getByRole("menuitem", { name: "Сделай этот день легче" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("menuitem", {
        name: "Замени основную работу на интервалы",
      }),
    ).toBeDisabled();
  });

  it("на сохранённом черновике отправляет подпись действия", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Сделай этот день легче" }),
    );
    await act(async () => {
      await smart.run.mock.results[0]?.value;
    });

    expect(smart.run).toHaveBeenCalledWith({
      date: "2026-11-04",
      athleteId: "ivanov",
      action: "Сделай этот день легче",
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("по куску печатает основную работу и не стирает ещё не пришедший блок", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };
    smart.run.mockImplementation(() => {
      smart.setPreview({ plan: { main: "40" } });
      return new Promise(() => undefined);
    });

    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(
      screen.getByRole("menuitem", {
        name: "Замени основную работу на интервалы",
      }),
    );

    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "легко",
    );
    expect(
      screen.getByRole("textbox", { name: "Основная работа" }),
    ).toHaveValue("40");
    expect(
      screen.getByRole("textbox", { name: "Основная работа" }),
    ).toHaveAttribute("readonly");
  });

  it("после разбора сохраняет план модели и заменяет известные блоки", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко", note: "заметка" },
    };
    smart.run.mockResolvedValue({
      workoutName: "Восстановительный бег",
      plan: { main: "40 минут", extra: "чужой" },
    });

    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Сделай этот день легче" }),
    );
    await act(async () => {
      await smart.run.mock.results[0]?.value;
      await save.mock.results[0]?.value;
    });

    expect(save).toHaveBeenCalledWith({
      date: "2026-11-04",
      athleteId: "ivanov",
      workoutName: "Восстановительный бег",
      plan: { main: "40 минут", extra: "чужой" },
      dayKind: "workout",
    });
    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Восстановительный бег");
    expect(
      screen.getByRole("textbox", { name: "Основная работа" }),
    ).toHaveValue("40 минут");
    expect(screen.queryByRole("textbox", { name: "Разминка" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Примечание" })).toBeNull();
    expect(screen.queryByDisplayValue("чужой")).toBeNull();
  });

  it("ошибка разбора и error потока не сохраняют день и возвращают снимок", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };
    smart.run.mockImplementation(async () => {
      smart.setPreview({ plan: { main: "40" }, workoutName: "Черновик" });
      return null;
    });

    renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Сделай этот день легче" }),
    );
    await act(async () => {
      await smart.run.mock.results[0]?.value;
    });

    expect(save).not.toHaveBeenCalled();
    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Утро");
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "легко",
    );
    expect(
      screen.queryByRole("textbox", { name: "Основная работа" }),
    ).toBeNull();
  });

  it("при правке умные действия заблокированы", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    renderBuilder();

    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "своё" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Действия" }));

    expect(
      screen.getByRole("menuitem", { name: "Сделай этот день легче" }),
    ).toBeDisabled();
  });

  it("Escape оставляет прежнего спортсмена", () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Утро",
      plan: { warmUp: "легко" },
    };

    const { store } = renderBuilder();

    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "своё" },
    });
    act(() => {
      store.dispatch(requestAthleteId("petrova"));
    });
    fireEvent.keyDown(document, { key: "Escape" });

    expect(store.getState().selectAthlete.athleteId).toBe("ivanov");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "своё",
    );
  });

  it("копирует неделю с одной записью и не копирует пустую", async () => {
    const { store } = renderBuilder();

    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    expect(
      screen.getByRole("menuitem", { name: "Копировать неделю" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Действия" }));

    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Среда",
      plan: { warmUp: "легко" },
    };
    store.dispatch(setDate("2026-11-04"));

    await waitFor(() => {
      fireEvent.click(screen.getByRole("button", { name: "Действия" }));
      expect(
        screen.getByRole("menuitem", { name: "Копировать неделю" }),
      ).toBeEnabled();
    });
  });

  it("вставляет копию в другую неделю того же спортсмена и не меняет источник", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Среда",
      plan: { warmUp: "легко" },
    };
    const { store } = renderBuilder();

    await waitFor(() => {
      fireEvent.click(screen.getByRole("button", { name: "Действия" }));
      expect(
        screen.getByRole("menuitem", { name: "Копировать неделю" }),
      ).toBeEnabled();
    });
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Копировать неделю" }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("menuitem", { name: "Вставить неделю" }),
      ).toBeEnabled();
    });

    fireEvent.change(screen.getByRole("textbox", { name: "Разминка" }), {
      target: { value: "после копии" },
    });
    act(() => {
      store.dispatch(setDate("2026-11-11"));
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить неделю" }));

    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "легко",
    );

    act(() => {
      store.dispatch(setDate("2026-11-18"));
    });
    fireEvent.click(screen.getByRole("button", { name: "Действия" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить неделю" }));
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "легко",
    );

    act(() => {
      store.dispatch(setDate("2026-11-04"));
    });
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "после копии",
    );
  });

  it("после смены спортсмена вставляет копию в текущую неделю", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Среда",
      plan: { warmUp: "легко" },
    };
    const { store } = renderBuilder(<Harness />);

    await waitFor(() => {
      fireEvent.click(screen.getByRole("button", { name: "Действия" }));
      expect(
        screen.getByRole("menuitem", { name: "Копировать неделю" }),
      ).toBeEnabled();
    });
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Копировать неделю" }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("menuitem", { name: "Вставить неделю" }),
      ).toBeEnabled();
    });

    act(() => {
      store.dispatch(setAthleteId("petrova"));
    });

    expect(store.getState().dayCard.currentDate).toBe(getDateString());
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить неделю" }));
    expect(save).not.toHaveBeenCalled();

    act(() => {
      store.dispatch(setDate(getWeekDates(getDateString())[2]));
    });

    expect(
      screen.getByRole("textbox", { name: "Название тренировки" }),
    ).toHaveValue("Среда");
    expect(screen.getByRole("textbox", { name: "Разминка" })).toHaveValue(
      "легко",
    );
  });

  it("пустой слот очищает черновик целевого дня", async () => {
    dayPlan.current = {
      date: "2026-11-09",
      workoutName: "",
      plan: { main: "старое" },
    };
    const { store } = renderBuilder();

    act(() => {
      store.dispatch(setDate("2026-11-09"));
    });
    await waitFor(() => {
      expect(
        screen.getByRole("textbox", { name: "Основная работа" }),
      ).toHaveValue("старое");
    });

    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Среда",
      plan: { warmUp: "легко" },
    };
    act(() => {
      store.dispatch(setDate("2026-11-04"));
    });
    await waitFor(() => {
      fireEvent.click(screen.getByRole("button", { name: "Действия" }));
      expect(
        screen.getByRole("menuitem", { name: "Копировать неделю" }),
      ).toBeEnabled();
    });
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Копировать неделю" }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("menuitem", { name: "Вставить неделю" }),
      ).toBeEnabled();
    });

    act(() => {
      store.dispatch(setDate("2026-11-09"));
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить неделю" }));

    expect(save).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("textbox", { name: "Основная работа" }),
    ).toBeNull();
  });

  it("сохранение ухода пишет все изменённые дни недели", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Среда",
      plan: { warmUp: "легко" },
    };
    const { store } = renderBuilder(<Harness />);

    await copyWeekToClipboard();
    act(() => {
      store.dispatch(setDate("2026-11-11"));
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить неделю" }));
    act(() => {
      store.dispatch(requestAthleteId("petrova"));
    });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    });
    await waitFor(
      () => {
        expect(save).toHaveBeenCalledTimes(7);
      },
      { timeout: 10_000 },
    );

    expect(save).toHaveBeenCalledWith({
      date: "2026-11-11",
      athleteId: "ivanov",
      workoutName: "Среда",
      plan: { warmUp: "легко" },
      dayKind: "workout",
    });
    expect(save).toHaveBeenCalledWith({
      date: "2026-11-09",
      athleteId: "ivanov",
      workoutName: "",
      plan: {},
      dayKind: "workout",
    });
    await waitFor(
      () => {
        expect(store.getState().selectAthlete.athleteId).toBe("petrova");
        expect(screen.queryByRole("dialog")).toBeNull();
      },
      { timeout: 10_000 },
    );
    expect(store.getState().dayCard.currentDate).toBe(getDateString());
  }, 20_000);

  it("отмена ухода откатывает вставленную неделю и применяет спортсмена", async () => {
    dayPlan.current = {
      date: "2026-11-04",
      workoutName: "Среда",
      plan: { warmUp: "легко" },
    };
    const { store } = renderBuilder(<Harness />);

    await copyWeekToClipboard();
    act(() => {
      store.dispatch(setDate("2026-11-11"));
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Вставить неделю" }));
    act(() => {
      store.dispatch(requestAthleteId("petrova"));
    });
    fireEvent.click(screen.getByRole("button", { name: "Отменить изменения" }));

    expect(save).not.toHaveBeenCalled();
    await waitFor(
      () => {
        expect(store.getState().selectAthlete.athleteId).toBe("petrova");
      },
      { timeout: 5000 },
    );
    expect(store.getState().dayCard.currentDate).toBe(getDateString());
  }, 20_000);
});

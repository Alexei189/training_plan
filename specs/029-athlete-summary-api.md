# Spec 029: Сводка план/факт — агрегация и API

Источник — история «Тренер видит, где факт разошёлся с планом» в `docs/user-story-map.md`, фаза 5 `ROADMAP.md`, FR-011, ADR-0008 и mvp-scope §4.8 (блок «план против факта»).

Пары и `403` — Spec 019. План дня и `dayKind` — Spec 015. Окно 28 суток списка — Spec 021, не эта спека. Активности и `localDate` — Spec 024. Отметка синхронизации на экране — Spec 025. Сигналы нагрузки и состояния — Spec 032. Черновик комментария — Spec 033. Wellness-маркеры — Spec 031.

Номера `specs/006`–`specs/010` не занимать. Текст `ROADMAP.md`, `JOURNAL.md`, Spec 021, Spec 024, Spec 025, `docs/user-story-map.md` и `docs/guides/rtk-query.md` этой спекой не правится.

Сводка относится только к выбранному в селекте атлету. Сводки по всему ростеру и подсказка «на какого атлета смотреть» в пилот не входят. Базовая сводка работает без ИИ и без внешнего провайдера. Прототип умных действий над днём (Spec 004, Spec 005) к этой сводке не относится.

## Решение окон и сопоставления

Два независимых окна в `timeZone` выбранного атлета, включая сегодня:

- **7 суток** — от «сегодня» минус 6 суток до «сегодня»;
- **14 суток** — от «сегодня» минус 13 суток до «сегодня».

Дата «сегодня» — та же `todayInTimeZone`, что в Spec 016. Окно 28 суток Spec 021 этими окнами не заменяется и в один запрос не смешивается.

Сопоставление идёт по календарной `localDate` атлета. На одну дату план по-прежнему один (Spec 015). Несколько активностей одной даты в агрегате факта суммируются: суммы `distanceMeters` и `durationSeconds` только по непустым значениям; отсутствующее поле в сумму не входит и нулём не подставляется.

Типы расхождений по дате внутри окна:

| Код | Смысл | Условие |
|---|---|---|
| `missed_workout` | Пропуск назначенной тренировки | Есть сохранённый день с `dayKind: "workout"`, активности с этой `localDate` нет |
| `unexpected_activity` | Факт без назначенного плана | Есть хотя бы одна активность на дату, сохранённого дня на эту дату нет |
| `rest_with_activity` | Отдых, но была активность | Сохранён `dayKind: "rest"` и есть активность на дату |
| `workout_with_fact` | Назначено и выполнено | Сохранён `dayKind: "workout"` и есть активность на дату |

Текст плана в числа не разбирается: **недобор объёма** и **превышение интенсивности** на уровне отдельной даты без сопоставимых чисел в плане в этой спеке не вычисляются. На уровне окна агрегат показывает назначенные тренировки, фактические тренировочные дни и списки дат по кодам выше. Поле `intensityNote` в ответе — опциональная эвристика только по факту Garmin (Spec 032), без LLM.

День отдыха с активностью не считается пропуском. Пустой сохранённый `workout` без блоков — всё равно `dayKind: "workout"` для правила `missed_workout`.

## User Story

Как тренер, я читаю по выбранному атлету сжатую сводку «что назначено / что пришло / где расходится» за 7 и за 14 дней. Смена атлета в селекте меняет обе сводки.

Как система, я не отдаю сводку по чужому атлету и не подставляю отсутствующие метрики нулями.

## Acceptance Criteria

1. `GET /api/athlete-summary` принимает query `athleteId`. Живая сессия тренера получает `200` и `{ athleteId, timeZone, asOfDate, windows: { days7, days14 } }` только для атлета из своих пар. `asOfDate` — «сегодня» атлета в его `timeZone`. Каждое окно — объект критерия 2. Чужой `athleteId` — `403` и `{ message: "Чужой план" }`. Нет сессии — `401`. Атлет этот маршрут не вызывает: `403`. Пустой или отсутствующий `athleteId` у тренера — `400` и `{ message: "Параметр athleteId обязателен" }`.
2. Для каждого окна `days7` и `days14`: `{ from, to, plan: { workoutDays, restDays }, fact: { activityDays, activityCount, totalDistanceMeters, totalDurationSeconds }, mismatches: { missedWorkoutDates, unexpectedActivityDates, restWithActivityDates, workoutWithFactDates } }`. Массивы дат — `YYYY-MM-DD`, по убыванию даты. `totalDistanceMeters` и `totalDurationSeconds` — `number` или `null`, если в окне не было ни одного непустого значения для суммирования. `activityDays` — число уникальных `localDate` с хотя бы одной активностью. `workoutDays` / `restDays` — число сохранённых дней с соответствующим `dayKind` внутри окна.
3. Агрегация читает те же хранилища, что `GET /api/dayPlans` и `GET /api/activities`, без дублирования бизнес-правил доступа. Логика живёт на сервере; клиент не склеивает 28-суточный список в сводку 7/14.
4. `npm run test:run` базу не требует. `npm run test:db` проверяет, что ответ сводки согласован с планом и активностью, пережившими второй пул. Значения в SQL только параметрами.
5. Чтение — `injectEndpoints` сущности `athlete-summary` (или сегмент в сущности ростера/отдельный слайс по FSD), тег `AthleteSummary` в `baseApi`, у запроса `providesTags`. Мутаций нет. Хук и типы реэкспортируются из `index.ts`. Модуль подключён в `src/app/store`. Второго `createApi` и прямого `fetch` нет.

## Контракт

Типы сервера живут в `server/` и из `src/` не импортируются.

```ts
type SummaryMismatchLists = {
  missedWorkoutDates: string[];
  unexpectedActivityDates: string[];
  restWithActivityDates: string[];
  workoutWithFactDates: string[];
};

type SummaryWindow = {
  from: string;
  to: string;
  plan: {
    workoutDays: number;
    restDays: number;
  };
  fact: {
    activityDays: number;
    activityCount: number;
    totalDistanceMeters: number | null;
    totalDurationSeconds: number | null;
  };
  mismatches: SummaryMismatchLists;
};

type AthleteSummaryResponse = {
  athleteId: string;
  timeZone: string;
  asOfDate: string;
  windows: {
    days7: SummaryWindow;
    days14: SummaryWindow;
  };
};
```

## Размещение

- `src/shared/lib/date/summaryPeriodEndingToday.ts` — `{ from, to }` для пояса, `now` и длины 7 или 14. Рядом тест на фиксированный `Date` и границу включения «сегодня».
- `server/athleteSummary.ts` — сборка `SummaryWindow` из хранилищ дня и активности.
- `server/app.ts` — `GET /api/athlete-summary`.
- `src/entities/athlete-summary` — типы ответа и `useGetAthleteSummaryQuery`.

Экран `/trainer` эта спека не перерисовывает. Spec 030 монтирует блок сводки.

## Out of Scope

- Виджет и тексты сводки на `/trainer`. Это Spec 030.
- Сигналы `load` / `recovery`, wellness и `intensityNote`. Это Spec 031 и Spec 032.
- Черновик комментария ИИ. Это Spec 033.
- События M1–M6.
- Офлайн сводки.
- Правка текста `ROADMAP.md` и `JOURNAL.md`.

## Тесты

Рядом с `summaryPeriodEndingToday`:

- Пояс `Europe/Moscow`, `now = 2026-12-14T21:30:00.000Z` даёт `asOfDate = 2026-12-15`, для 7 суток `from = 2026-12-09`, `to = 2026-12-15`.

Рядом с агрегацией, память процесса:

- В окне 7 суток: тренировка без активности — дата в `missedWorkoutDates`; активность без плана — в `unexpectedActivityDates`; отдых с активностью — в `restWithActivityDates`; тренировка с активностью — в `workoutWithFactDates` и не в `missedWorkoutDates`.
- Две активности в одну дату увеличивают `activityCount` на 2, `activityDays` на 1; дистанции с `null` не ломают сумму остальных.

Рядом с `GET /api/athlete-summary`:

- `coach` читает сводку `ivanov`, не читает `smirnov`: `403`.
- Запрос без cookie — `401`.

`server/athlete-summary.pg.test.ts` на `npm run test:db`: план и активность дают ожидаемые списки расхождений.
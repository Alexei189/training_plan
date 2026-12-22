# Spec 024: Приём push активностей Garmin

Источник — история «Тренер видит новые активности без ручной загрузки» в `docs/user-story-map.md`, фаза 3 `ROADMAP.md`, ADR-0003, FR-005, NFR-005, NFR-006 и AS-02—AS-04.

Согласие задаёт Spec 023. Пары и запрет чужого атлета — Spec 019. Дата в поясе атлета — та же `todayInTimeZone`, что в Spec 016. Экран тренера читает сохранённые активности в Spec 025. Событие `garmin_activity_received` пишет фаза 7: эта спека готовит устойчивый id, момент прихода и локальную дату, само событие не отправляет.

Номера `specs/006`–`specs/010` не занимать. Текст `ROADMAP.md`, `JOURNAL.md`, Spec 021, Spec 023, `docs/user-story-map.md` и `docs/guides/rtk-query.md` этой спекой не правится.

Источник факта — Garmin Starter Access, push активностей. Gate: доступ, разрешения, коммерческие условия и нужные поля на тестовых аккаунтах ещё не подтверждены. Пока gate не пройден, эта спека фиксирует внутренний контракт хранения и тестовый вход того же серверного приёмника. Имена полей живого webhook Garmin после инвентаризации AS-02 мапятся в этот контракт и его не расширяют молча. FIT, Personal API Key и ручная загрузка запасным путём не служат.

Шов под второй источник — интерфейс хранилища активностей без адаптера COROS, Suunto, Polar или Strava.

## Решение сопоставления

Активность принадлежит одному `athleteId` и одной локальной дате в `timeZone` этого атлета. Повторная доставка того же внешнего id обновляет строку и не создаёт вторую. Несколько активностей на одну дату хранятся отдельно: правило «один план на дату» Spec 015 на факт не переносится. Отсутствующее поле пишется как `null` и нулём не становится.

## User Story

Как система, после согласия атлета я принимаю push активности, сохраняю её с устойчивым id и отмечаю время успешной синхронизации. Без согласия активность этого атлета не появляется.

Как тренер, я позже читаю только активности своего атлета. Чужой факт мне не отдаётся.

## Acceptance Criteria

1. Внутренняя запись активности: `{ id, athleteId, startedAt, localDate, durationSeconds, distanceMeters, averagePaceSecPerKm, averagePowerWatts, averageHeartRate, receivedAt }`. `id` — устойчивый внешний идентификатор, на него сядет комментарий фазы 4. `localDate` считается из `startedAt` в `timeZone` атлета, формат `YYYY-MM-DD`. Числовые поля — `number` либо `null`.
2. Приёмник push — серверный маршрут без cookie сессии. Подлинность держит секрет webhook из окружения, не из клиента. Тело несёт `garminUserId` и поля активности критерия 1 без `athleteId`. Атлет находится через `findAthleteIdByGarminUserId` Spec 023. Пока живой контракт Garmin не подтверждён, тесты и локальный мок вызывают тот же приёмник; у мока `garminUserId` совпадает с `athleteId`. Пользовательского экрана загрузки файла нет.
3. Активность пишется только если у этого `athleteId` сейчас `status: "connected"`. Без согласия, после отзыва Spec 023 и для неизвестной связи Garmin строка не появляется. Повтор того же `id` обновляет поля и `receivedAt` не размножает активность.
4. Успешный приём хотя бы одной годной активности обновляет `lastSuccessfulSyncAt` этого атлета. Пустой или отвергнутый push эту отметку не двигает. Отметка хранится по `athleteId`.
5. `GET /api/activities` принимает query `athleteId`, `from`, `to` в формате `YYYY-MM-DD`. Живая сессия тренера получает `200` и `{ athleteId, from, to, activities }` только для своей пары. `activities` — строки критерия 1 внутри окна `localDate`, включая границы, по `startedAt` от поздней к ранней. Окно длиннее 31 суток и ошибки параметров — те же тексты и коды, что у `GET /api/dayPlans` Spec 021. Чужой `athleteId` — `403` и `{ message: "Чужой план" }`. Нет сессии — `401`.
6. `GET /api/garmin/sync` с query `athleteId` отдаёт `{ athleteId, connected, lastSuccessfulSyncAt }`. Тренер читает только свою пару. Атлет читает только свой `athleteId` без query либо со своим id. `connected` повторяет Spec 023. `lastSuccessfulSyncAt` — ISO либо `null`, если успешного приёма ещё не было.
7. Журнал синхронизации пишет исход попытки по атлето-дню согласия: дата в поясе атлета, был ли успешный приём, момент. Это технический журнал FR-005, не событие M1–M6. По нему позже считается доля атлето-дней без успешной синхронизации.
8. Тренер чужого атлета активности не читает. Атлет чужой `athleteId` не читает. Запись активности с клиента приложения нет: `POST /api/activities` нет.
9. `npm run test:run` базу не требует. `npm run test:db` проверяет, что активность и `lastSuccessfulSyncAt` переживают второй пул. Значения в SQL только параметрами.

## Контракт

Типы сервера живут в `server/` и из `src/` не импортируются.

```ts
type Activity = {
  id: string;
  athleteId: string;
  startedAt: string;
  localDate: string;
  durationSeconds: number | null;
  distanceMeters: number | null;
  averagePaceSecPerKm: number | null;
  averagePowerWatts: number | null;
  averageHeartRate: number | null;
  receivedAt: string;
};

type ActivityStore = {
  upsert(activity: Activity): Promise<Activity>;
  listByAthletePeriod(
    athleteId: string,
    from: string,
    to: string,
  ): Promise<Activity[]>;
  getSync(athleteId: string): Promise<{
    lastSuccessfulSyncAt: string | null;
  }>;
  markSyncSuccess(athleteId: string, at: string): Promise<void>;
};
```

Миграция `server/migrations/006_garmin_activity.sql`:

- `garmin_activity`: `id text primary key`, `athlete_id text not null references athlete (id)`, `started_at timestamptz not null`, `local_date date not null`, числовые поля `null`, `received_at timestamptz not null`.
- `garmin_sync`: `athlete_id text primary key references athlete (id)`, `last_successful_sync_at timestamptz`.
- `garmin_sync_log`: `athlete_id`, `local_date`, `success boolean`, `at timestamptz`.

Сид демо активности не создаёт. Ручная правка базы критерием фазы 3 не является.

Клиентские запросы идут через `injectEndpoints` сущности активностей, теги `Activity` и `GarminSync` в `baseApi`, `providesTags` у чтения. Хук реэкспортируется из `index.ts`. Модуль подключён в `src/app/store`.

## Размещение

- `server/activityStore.ts` — память и PostgreSQL.
- `server/app.ts` — приёмник push, `GET /api/activities`, `GET /api/garmin/sync`.
- `src/entities/activity` — типы чтения и хуки. Приёмник push клиент не вызывает.
- `src/shared/lib/date` — локальная дата активности в поясе атлета, рядом тест на фиксированный instant.

Экран `/trainer` эта спека не перерисовывает. Строка «Факта ещё нет» остаётся до Spec 025.

## Out of Scope

- Кнопка согласия и маршрут `/settings`. Это Spec 023.
- Карточка на `/trainer`, тексты пустых состояний и отметка свежести на экране. Это Spec 025.
- Живой разбор webhook Garmin до закрытия gate и инвентаризации полей.
- Исторический pull, Enterprise, Training API, FIT, Personal API Key.
- Сводка, сигналы нагрузки, комментарий, чат, запись `garmin_activity_received`.
- Офлайн списка активностей.
- Правка текста `ROADMAP.md` и `JOURNAL.md`.

## Тесты

Рядом с локальной датой:

- `startedAt = 2026-12-14T21:30:00.000Z` в `Europe/Moscow` даёт `localDate = 2026-12-15`. Тот же instant в `America/New_York` даёт `2026-12-14`.

Рядом с приёмником, память процесса:

- Согласие `ivanov` есть. Push с устойчивым id, дистанцией и пульсом сохраняет строку. Повтор того же id оставляет одну строку. Поле мощности отсутствует — в записи `null`.
- Без согласия `ivanov` тот же push строку не пишет и `lastSuccessfulSyncAt` не ставит.
- После `disconnect` новый id не сохраняется.
- Успешный приём ставит `lastSuccessfulSyncAt`. Пустой push отметку не двигает.

Рядом с `GET /api/activities`:

- `coach` читает активность `ivanov` в окне и не читает активность `smirnov`: `403`.
- `from` позже `to` — `400` и «Период длиннее 31 дня».
- Запрос без cookie — `401`.

`server/activity.pg.test.ts` на `npm run test:db`: сохранённая активность и отметка синка читаются вторым пулом.

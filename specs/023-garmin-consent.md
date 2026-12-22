# Spec 023: Согласие Garmin в профиле атлета

Источник — истории «Атлет разрешает чтение Garmin у себя в профиле» и правило «Garmin» раздела 4 в `docs/user-story-map.md`, фаза 3 `ROADMAP.md`, ADR-0003 и FR-004.

Сессию задаёт Spec 014. Дом атлета и путь тапа по иконке — Spec 016. Пары — Spec 019. Приём активностей собирает Spec 024. Экран тренера с фактом — Spec 025.

Номера `specs/006`–`specs/010` не занимать. Текст `ROADMAP.md`, `JOURNAL.md`, Spec 014, Spec 016, Spec 019, `docs/user-story-map.md` и `docs/guides/rtk-query.md` этой спекой не правится.

Юридический контур Starter (юрлицо, сайт, политика, одобрение Garmin) в код не входит. Точный URL авторизации Garmin, обмен токена и подпись callback эта спека не выдумывает: их закрывает gate Starter Access. Пока gate не пройден, мок держит те же состояния согласия, а живой OAuth не подменяется загрузкой FIT, Personal API Key или кнопкой тренера.

Отзыв доступа в карте открыт до первого живого отзыва. Решение этой спеки: после отзыва новые активности не принимаются; уже сохранённые строки Spec 024 остаются. Показ ранее полученного факта после отзыва в карту не переносится, пока нет команды.

## Решение пустого состояния

Пока согласия нет, факта этого атлета нет. Настройки профиля не стоят на пути тапа по иконке: `/today` по-прежнему открывает `DayView`. Ссылка на профиль живёт ниже плана, рядом с «Другие дни», и не перекрывает первый кадр.

## User Story

Как атлет, я открываю настройки своего профиля и сам подключаю Garmin. Тренер за меня это не делает. Пока я не дал согласие, моих активностей в приложении нет.

Как тренер, я не подключаю Garmin из ростера и не открываю чужой профиль атлета.

## Acceptance Criteria

1. Появляется маршрут `/settings` только для роли `athlete`. Путь входит в `appRoutes`, `roleRoutes` атлета и `RoleGuard`. Дом атлета остаётся `/today`. На `/today` нет `TitleBar`, меню и диалога подключения. Ссылка «Профиль» стоит под планом и не заменяет `DayView`. На `/plan` та же ссылка доступна из шапки или со страницы истории.
2. Экран `/settings` показывает состояние Garmin этой сессии: «Garmin не подключён» либо «Garmin подключён». Кнопка «Подключить Garmin» есть только в состоянии «не подключён». Старт подключения уходит на сервер этой сессии. Клиент не хранит токен Garmin, секрет приложения и ключ webhook.
3. `GET /api/garmin/connection` с живой сессией атлета отвечает `200` и `{ athleteId, status, connectedAt }`. `athleteId` берётся из сессии. `status` — `"disconnected"` или `"connected"`. `connectedAt` — ISO-время согласия либо `null`. Нет сессии — `401` и `{ message: "Сессия истекла" }`. Сессия тренера на этот маршрут — `403` и `{ message: "Чужой план" }`.
4. `POST /api/garmin/connect` с живой сессией атлета начинает подключение своего `athleteId` и отвечает `200` с тем же телом, что критерий 3, когда согласие уже записано, либо `200` и `{ authorizeUrl }`, когда нужен переход на сторону Garmin. Повторный вызов при уже данном согласии состояние не сбрасывает. Тренер этот маршрут не вызывает успешно: `403`. Чужой `athleteId` в теле не принимается.
5. `POST /api/garmin/disconnect` с живой сессией атлета ставит `status: "disconnected"` и `connectedAt: null`. Новые активности после этого Spec 024 не пишет. Уже сохранённые активности эта спека не удаляет. Тренер получает `403`.
6. На `/trainer` нет кнопки подключения Garmin и нет маршрута, которым тренер выдаёт согласие за атлета. Селект и список Spec 021 эта спека не наполняет фактом.
7. Согласие хранится по `athleteId`. Вместе с согласием сервер пишет `garminUserId` — устойчивый идентификатор пользователя Garmin, по которому Spec 024 находит атлета в push. Клиенту `garminUserId` не отдаётся. Пока живой идентификатор недоступен, мок пишет `garminUserId`, равный `athleteId` этой сессии. Токены Garmin, если gate их выдаст, лежат только на сервере. В SQL значения передаются параметрами. `npm run test:run` базу не требует: контракт идёт через память процесса. `npm run test:db` проверяет ту же строку в `training_plan_test`.
8. Запрос состояния — `injectEndpoints` новой сущности, тег `GarminConnection` в `baseApi`, у запроса `providesTags`, у мутаций `invalidatesTags`. Хук и типы реэкспортируются из `index.ts`. Модуль сущности подключён в `src/app/store`. Второго `createApi` и прямого `fetch` нет.

## Контракт

Типы сервера живут в `server/` и из `src/` не импортируются.

```ts
type GarminConnectionStatus = "disconnected" | "connected";

type GarminConnection = {
  athleteId: string;
  status: GarminConnectionStatus;
  connectedAt: string | null;
};

type GarminConnectionStore = {
  get(athleteId: string): Promise<GarminConnection>;
  findAthleteIdByGarminUserId(garminUserId: string): Promise<string | null>;
  connect(
    athleteId: string,
    connectedAt: string,
    garminUserId: string,
  ): Promise<GarminConnection>;
  disconnect(athleteId: string): Promise<GarminConnection>;
};
```

Миграция `server/migrations/005_garmin_connection.sql`: `garmin_connection` с `athlete_id text primary key references athlete (id)`, `status text not null`, `connected_at timestamptz`, `garmin_user_id text unique`, `access_token text`, `refresh_token text`. Токены и `garmin_user_id` клиенту не отдаются. Сид демо согласие не выдаёт: после старта `ivanov` видит «Garmin не подключён».

Пока живой authorize URL недоступен, мок завершает `POST /api/garmin/connect` записью согласия той же сессии и не открывает загрузку файла. Это тестовый шов согласия, не запасной источник факта.

## Размещение

- `server/garminConnectionStore.ts` — память и PostgreSQL с одним контрактом.
- `server/app.ts` — маршруты критерия 3–5.
- `src/entities/garmin-connection` — тип, эндпоинты и хуки.
- `src/pages/settings` — экран профиля атлета.
- `src/pages/today` и `src/pages/plan` — ссылка «Профиль», без модалки поверх плана.
- `src/shared/config/routes.ts`, `roleAccess.ts`, `src/app/router`, `menuItems.ts` — путь `/settings` по workflow нового маршрута. Пункт меню виден атлету на экранах с `TitleBar`.

`DayView` эта спека не меняет. Тренерский `/trainer` кнопку Garmin не получает.

## Out of Scope

- Приём push, хранение активностей и устойчивый id. Это Spec 024.
- Карточка факта, время синхронизации и строка «Факта ещё нет». Это Spec 025.
- Живой OAuth и webhook Garmin до закрытия gate Starter Access.
- FIT, Personal API Key, ручная загрузка, Training API, ping/pull.
- Комментарий, сводка, чат, событие `garmin_activity_received`.
- Выдача логина Петровой и Смирнову. Подключение на демо проверяется учёткой `ivanov`.
- Правка текста `ROADMAP.md` и `JOURNAL.md`.

## Тесты

Рядом с маршрутом, память процесса:

- `ivanov` без согласия получает `status: "disconnected"` и `connectedAt: null`. После `POST /api/garmin/connect` тот же `GET` отдаёт `"connected"` и непустой `connectedAt`.
- Повторный `POST /api/garmin/connect` оставляет `"connected"`.
- `POST /api/garmin/disconnect` возвращает `"disconnected"`.
- `coach` на все три маршрута получает `403`. Запрос без cookie — `401`.

Рядом со страницей `/settings`:

- Сессия `ivanov` без согласия видит «Garmin не подключён» и кнопку «Подключить Garmin». После успешного ответа видит «Garmin подключён» и не видит эту кнопку как единственное действие без статуса.
- Сессия `coach` на `/settings` уходит на `/trainer`.

Рядом с `/today`: план на месте, ссылка «Профиль» есть, диалога Garmin нет, `TitleBar` нет.

`server/garminConnection.pg.test.ts` на `npm run test:db`: согласие `ivanov` переживает второй пул.

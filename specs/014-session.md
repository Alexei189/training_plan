# Spec 014: Войти и остаться

Источник — история «Войти и остаться» и правило «Сессия» в `docs/user-story-map.md`.

Эта спека узнаёт человека и решает, чей план ему можно читать. Экран плана на сегодня собирает Spec 016. Поле `dayKind` добавляет Spec 015. Иконку и кэш эта спека не описывает.

Номера `specs/006`–`specs/010` не занимать. Сессия — непрозрачный токен в httpOnly-cookie, не JWT.

Текст `ROADMAP.md`, `JOURNAL.md`, Spec 003 и `docs/guides/rtk-query.md` этой спекой не правится.

## User Story

Как атлет, я один раз ввожу логин. Пока сессия жива, повторное открытие не показывает форму. Явный выход или конец срока снова показывает её.

Как тренер, я вхожу своей учёткой и попадаю в уже существующий экран `/trainer`. Чужой план через запрос атлета я не читаю, потому что запрос атлета несёт только его `athleteId`.

## Учётные записи

Саморегистрации нет. Учётки создаёт код при пустой таблице, теми же двумя записями в памяти тестов и в PostgreSQL.

| Логин | Пароль | Роль | `athleteId` | Часовой пояс |
|---|---|---|---|---|
| `ivanov` | `ivanov` | `athlete` | `ivanov` | `Europe/Moscow` |
| `coach` | `coach` | `coach` | нет | `Europe/Moscow` |

Пароль в базе — только scrypt-хеш, и для локального демо, и для пилота. Пароли из таблицы — сид пустой базы и тестов. Для пилота разработчик создаёт учётки с другими паролями; в базе по-прежнему лежит только scrypt-хеш. Ростер, пары тренер–атлет и свой список атлетов — фаза 2. До неё тренер по-прежнему листает моковый список в конструкторе.

Срок сессии — 30 суток с момента входа, без продления от активности. За 24 часа до `expiresAt` строку предупреждения рисует Spec 016. Эта спека строку не рисует и срок не двигает.

## Acceptance Criteria

1. `POST /api/login` принимает JSON `{ login, password }`. Верные логин и пароль отвечают `200` и телом `{ role, athleteId, timeZone, expiresAt }`. У атлета `athleteId` — строка, у тренера — `null`. `expiresAt` — ISO-время через 30 суток. Ответ ставит cookie `tp_session`: случайный токен, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 30 суток. Флаг `Secure` ставится только на HTTPS. Неверный логин и неверный пароль отвечают одним и тем же `401` и `{ message: "Неверный логин или пароль" }`. Токен и хеш в тело не входят.
2. `GET /api/session` с живой cookie отвечает `200` и тем же телом, что успешный логин. Нет cookie, токен неизвестен или срок вышел — `401` и `{ message: "Сессия истекла" }`. Просроченная строка при этом удаляется, cookie сбрасывается.
3. `POST /api/logout` удаляет строку сессии и сбрасывает cookie. Ответ `204` и для живой сессии, и для запроса без неё.
4. `GET /api/dayPlan`, `POST /api/saveBuilderDay` и `POST /api/smartAction` без живой сессии отвечают `401` и `{ message: "Сессия истекла" }`. Тело запроса при этом не читается. Ошибки `400` и пустой план Spec 003 сохраняются для живой сессии. Поля ответа Spec 003 и Spec 013 для живой сессии сохраняются. Если Spec 015 уже добавила `dayKind`, эта спека поле не убирает и не задаёт его смысл.
5. Сессия атлета читает и сохраняет день только своего `athleteId`. Чужой `athleteId` — `403` и `{ message: "Чужой план" }`. Сессия тренера читает и сохраняет день любого непустого `athleteId`, как мок сейчас. `POST /api/smartAction` для атлета — `403` и `{ message: "Чужой план" }`.
6. Переключатель роли из шапки удалён. Роль берётся из сессии, а не из `localStorage`. Ключ `training-plan-role` больше не пишется и не читается. Каталог `src/features/switch-role` удаляется. Подписка `persistRole` в сторе удаляется.
7. Нет сессии — любой путь приложения показывает страницу `/login` с полями «Логин», «Пароль» и кнопкой «Войти». Ошибка входа показывает текст из `401`. Ссылки на регистрацию нет.
8. Живая сессия атлета на `/` и на `/login` заменяется на `/today`. Живая сессия тренера на `/` и на `/login` заменяется на `/trainer`. Содержимое `/today` задаёт Spec 016. `start_url` манифеста задаёт Spec 017.
9. Повторное открытие при живой сессии не держит пустой экран ожидания `GET /api/session`. Профиль сессии читается из `localStorage` и сразу пускает в дом роли. `GET /api/session` идёт следом. Ответ `401` уводит на `/login`. Профиль с уже прошедшим `expiresAt` сразу показывает `/login`, дом роли не мелькает. Пока сессии нет и профиля нет, виден только фон, без текста «установить» и без онбординга.
10. `npm run test:run` по-прежнему не требует PostgreSQL. Контракт сессии в этих тестах идёт через память процесса. `npm run test:db` проверяет, что учётка и сессия живут в `training_plan_test` и читаются вторым пулом.

## Контракт сессии

Типы сервера живут в `server/` и из `src/` не импортируются.

```ts
type Account = {
  id: string;
  login: string;
  role: "athlete" | "coach";
  athleteId: string | null;
  timeZone: string;
};

type AccountStore = {
  findByLogin(login: string): Promise<{ account: Account; passwordHash: string } | null>;
  findById(id: string): Promise<Account | null>;
};

type SessionStore = {
  create(accountId: string, expiresAt: Date): Promise<string>;
  read(token: string): Promise<{ account: Account; expiresAt: string } | null>;
  delete(token: string): Promise<void>;
};
```

Пароль проверяется вне хранилища. `createApp` принимает `{ days: DayStore, accounts: AccountStore, sessions: SessionStore }`. Маршруты дня берут токен только из cookie `tp_session`.

Клиентский профиль в `localStorage` по ключу `training-plan-session`:

```ts
type StoredSession = {
  role: "athlete" | "coach";
  athleteId: string | null;
  timeZone: string;
  expiresAt: string;
};
```

Токен в `localStorage`, в Redux и в теле ответа не кладётся. `fetchBaseQuery` ходит с `credentials: "same-origin"`, чтобы cookie уходила на `/api`. Отдельный заголовок `Authorization` не ставится.

Теги `baseApi`: у `getSession` — `providesTags: ["Session"]`, у `login` и `logout` — `invalidatesTags: ["Session"]`. Запросы и мутации дня свои теги `DayPlan` сохраняют.

## Размещение

- `server/migrations/002_account.sql` — таблицы `account` и `auth_session`. Пароль в таблице — `password_hash`. Первичный ключ сессии — токен. Срок — `expires_at timestamptz`.
- `server/accounts.ts` — scrypt, два сида, память и PostgreSQL одного контракта `AccountStore` / `SessionStore`.
- `server/app.ts` — логин, сессия, выход и проверка cookie на маршрутах дня.
- `server/index.ts` — те же пул и миграции, `createApp` с хранилищами `pg`.
- `server/session.test.ts` — критерии 1–5 на памяти, внутри `npm run test:run`.
- `server/session.pg.test.ts` — учётка, логин и чтение сессии вторым пулом, внутри `npm run test:db`. Перед тестом таблицы `account` и `auth_session` очищаются и сид создаётся снова.
- `src/entities/session` — слайс профиля, `login` / `logout` / `getSession` через `injectEndpoints`, запись и чтение `training-plan-session`. Публично из `index.ts`.
- `src/features/login` — форма входа. `src/features/logout` — кнопка «Выйти». Фичи друг друга не импортируют.
- `src/pages/login` — страница `/login`.
- `src/App/router` — маршрут `/login`. `RoleGuard` и домашний редирект смотрят на живую сессию. Дом атлета — `/today`, дом тренера — `/trainer`.
- `src/shared/config/routes.ts` и `roleAccess.ts` — у атлета пути `/today` и `/plan`, дом — `/today`. У тренера дом по-прежнему `/trainer`.
- `src/widgets/title-bar` — без переключателя роли. На экранах тренера и на `/plan` есть «Выйти».
- `src/App/store` — модуль сессии подключается так же, как `day-plan`.

Существующие тесты `server/dayPlan.test.ts` и `server/smartAction.test.ts` ходят с cookie тренера. Клиентские тесты, которые раньше диспатчили `setRole`, собирают живой профиль сессии.

## Out of Scope

- Содержимое `/today`, плотность `DayView`, дата «сегодня» и строка про истечение. Это Spec 016.
- `dayKind` и действие «День отдыха». Это Spec 015.
- Манифест, service worker и кэш плана. Это Spec 017 и Spec 018.

## Тесты

- `server/session.test.ts`: успешный вход атлета и тренера, одинаковый `401` на плохой пароль и неизвестный логин, чужой `athleteId` атлета даёт `403`, тренер читает `ivanov`, выход гасит следующий `GET /api/session`, просроченная сессия даёт `401`.
- Логин с формы при ответе `200` для атлета оставляет путь `/today`, для тренера — `/trainer`.

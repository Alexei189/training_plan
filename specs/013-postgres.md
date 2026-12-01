# Spec 013: PostgreSQL для плана дня

Связана со Spec 003. Клиент по-прежнему шлёт `POST /api/saveBuilderDay` и читает `GET /api/dayPlan`. Эта спека заменяет хранилище мока: запись дня живёт в PostgreSQL и переживает перезапуск процесса `server/`. Контракт тел и кодов Spec 003 сохраняется.

Номера `specs/006`–`specs/010` в `ROADMAP.md` оставлены за графиком, PDF, JWT, защитой маршрутов и удалением упражнения. Эта спека их не занимает.

Текст Spec 003 и `docs/guides/rtk-query.md` этой спекой не переписывается. Пока нет отдельной команды, источником правки хранилища остаётся этот файл.

## User Story
Как спортсмен, я открываю день после того, как мок-сервер перезапустили, и в `DayView` вижу тот же план, который тренер сохранил для меня до перезапуска. План другого спортсмена на ту же дату по-прежнему не показывается.

## Как подключается база
Локальная база — PostgreSQL 16 в Docker Compose. Приложение к ней ходит из `server/` через пакет `pg`. ORM не используется. Типы строк живут в `server/` и из `src/` не импортируются.

Разработчик поднимает базу командой `docker compose up -d` из корня репозитория и сервер командой `npm run server`. `npm run server` уже читает `.env` через `tsx --env-file=.env`. Клиент и прокси `/api` не меняются.

Файл `.env` в git не попадает: он уже в `.gitignore`. В репозиторий кладётся `.env.example` с локальным URL. Пароль из примера годится только для этого локального контейнера.

## Acceptance Criteria
1. `docker compose up -d` из корня поднимает сервис `postgres` с образом `postgres:16`. Порт контейнера `5432` опубликован на `localhost:5432`. Имя базы приложения — `training_plan`, пользователь и пароль — `training_plan`. Данные лежат в именованном томе. Повторный `docker compose up -d` и перезапуск контейнера том не стирают. `docker compose down` том тоже оставляет.
2. Рядом с сервисом выполняется скрипт первой инициализации тома. Он создаёт вторую базу `training_plan_test` с тем же владельцем. Скрипт срабатывает только на пустом томе. Сервер приложения к `training_plan_test` не подключается.
3. `.env.example` содержит одну строку `DATABASE_URL=postgres://training_plan:training_plan@localhost:5432/training_plan`. Рабочий `.env` разработчик создаёт из примера сам.
4. `server/index.ts` читает `process.env.DATABASE_URL`. Нет переменной, строка пустая или это не URL PostgreSQL — процесс пишет в stderr `DATABASE_URL не задан` и завершается с кодом `1`. Слушать порт `3001` он в этом случае не начинает. Запасного хранилища в памяти у запущенного сервера нет.
5. До `listen` сервер открывает пул `pg` и применяет миграции из `server/migrations` по имени файла. Уже применённый файл записан в таблице `schema_migrations` и второй раз не выполняется. Ошибка подключения или миграции пишет в stderr `База недоступна` и завершает процесс с кодом `1` до `listen`.
6. Миграция `001_day_plan.sql` создаёт таблицу `day_plan`. Колонки: `athlete_id text not null`, `date text not null`, `workout_name text not null`, `plan jsonb not null`. Первичный ключ — пара (`athlete_id`, `date`). Пустая пара в таблицу не вставляется.
7. `POST /api/saveBuilderDay` и `GET /api/dayPlan` сохраняют правила Spec 003: те же `400`, то же тело `{ date, athleteId, workoutName, plan }`, та же обрезка строк, то же отбрасывание нестроковых полей и ключей `workoutName` и `athleteId` внутри `plan`. Повторный `POST` той же пары заменяет `workout_name` и `plan` целиком. Чужой `athlete_id` на ту же дату не читается и не меняется. `GET` пары без строки отвечает `{ date, athleteId, workoutName: "", plan: {} }` и строку не создаёт.
8. `POST /api/smartAction` читает ту же таблицу. Нет строки пары — по-прежнему `404` и `{ message: "План на эту дату не найден" }`. Успешный поток таблицу не меняет: запись по-прежнему делает клиент через `POST /api/saveBuilderDay`.
9. Ошибка запроса к базе на `GET /api/dayPlan`, `POST /api/saveBuilderDay` и `POST /api/smartAction` отвечает `500` и `{ message: "База недоступна" }`. Текст ошибки драйвера в ответ не входит.
10. Перезапуск процесса `server/` при живом томе отдаёт в `GET` план, сохранённый до перезапуска. Перезапуск контейнера PostgreSQL без удаления тома делает то же самое.
11. Запросы к базе передают значения только параметрами драйвера. Имя атлета, дата и текст блоков в SQL-строку не подставляются.
12. `npm run test:run` базу не требует и не читает `.env`. Контрактные тесты Spec 003 и Spec 004 собирают приложение с памятью процесса. Отдельная команда `npm run test:db` гоняет хранилище PostgreSQL и сама подставляет `DATABASE_URL` базы `training_plan_test`.

## Контракт хранилища

HTTP-типы остаются локальными типами Spec 003. Их имена не переносятся в `src/`.

```ts
type StoredDay = {
  workoutName: string;
  plan: Record<string, string>;
};

type DayStore = {
  get(athleteId: string, date: string): Promise<StoredDay | null>;
  set(athleteId: string, date: string, day: StoredDay): Promise<void>;
};
```

`plan` в `jsonb` — объект строковых полей, который уже собрал разбор тела Spec 003. При чтении нестроковые поля отбрасываются снова. Неизвестный строковый ключ сохраняется.

Память процесса и PostgreSQL реализуют один `DayStore`. Маршруты принимают хранилище аргументом и сами пул не создают.

## Размещение
- `docker-compose.yml` — сервис `postgres`, том, проверка готовности `pg_isready`.
- `docker/postgres/init.sql` — `CREATE DATABASE training_plan_test` на первом создании тома.
- `.env.example` — пример `DATABASE_URL` базы `training_plan`.
- `server/migrations/001_day_plan.sql` — таблица `day_plan` и таблица `schema_migrations`.
- `server/db.ts` — пул из `DATABASE_URL`, применение миграций, `DayStore` на `pg`.
- `server/memoryStore.ts` — `DayStore` в памяти процесса для контрактных тестов.
- `server/app.ts` — `createApp(store)`. Синглтона на `Map` больше нет. Маршруты дня и `smartAction` вызывают переданный `DayStore`.
- `server/index.ts` — проверка `DATABASE_URL`, миграции, `createApp` с хранилищем `pg`, затем порт `3001`.
- `server/dayPlan.test.ts` и `server/smartAction.test.ts` — `createApp(createMemoryStore())`.
- `server/dayPlan.pg.test.ts` — сценарии критерии 7 и 10 против `training_plan_test`. Перед каждым тестом таблица `day_plan` очищается. Файл запускается командой `npm run test:db`. Если в URL база не `training_plan_test`, тест падает и к базе не подключается.
- `package.json` — зависимость `pg` и скрипт `test:db`.

## Out of Scope
- Облачный хостинг, резервные копии, реплики и пароль для общего сервера.
- Таблицы ростера, сессии, Garmin, комментария к тренировке, чата и событий M1–M6.
- Смена тел и кодов Spec 003, кроме нового `500` при ошибке базы.
- Запись ответа `POST /api/smartAction` в базу.
- Офлайн-кэш service worker и база в браузере.
- ORM, второй `createApi` и импорт типов из `src/`.
- Правка текста Spec 003, `docs/guides/rtk-query.md`, `JOURNAL.md` и `ROADMAP.md`.

## Тесты
- `server/dayPlan.test.ts` и `server/smartAction.test.ts` остаются на памяти и входят в `npm run test:run`.
- `server/dayPlan.pg.test.ts` входит в `npm run test:db` и проверяет: сохранение и чтение пары, чужую пару на ту же дату, полную замену повторным `POST`, пустой `GET` без вставки строки, `404` умного действия без строки, ту же запись вторым пулом после закрытия первого.
- Проверка критерия 4 и 5: процесс с пустым `DATABASE_URL` и процесс с неверным портом завершаются с кодом `1` и не слушают `3001`. Это смотрит `server/index` через подставные переменные окружения, без поднятого контейнера в `npm run test:run`.

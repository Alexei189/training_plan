# Spec 026: Комментарии к активности — хранение и API

Источник — история «Комментарий остаётся на тренировке» в `docs/user-story-map.md`, фаза 4 `ROADMAP.md`, ADR-0006, FR-013 и BR-007.

Активность и устойчивый `activityId` — Spec 024. Пары и `403` на чужого атлета — Spec 019. Сессия и роли — Spec 014. Лента и форма на карточке собирают Spec 027 и Spec 028.

Номера `specs/006`–`specs/010` не занимать. Текст `ROADMAP.md`, `JOURNAL.md`, Spec 024, Spec 025, `docs/user-story-map.md` и `docs/guides/rtk-query.md` этой спекой не правится.

Комментарий не сообщение чата (фаза 6) и не текст плана дня. Правка и удаление уже отправленного комментария в первой версии нет: только добавление и чтение ленты.

## Решение привязки

Комментарий принадлежит одной сохранённой активности Garmin по её устойчивому `id` Spec 024. День плана, `localDate` и чат на запись не влияют. Несколько комментариев на одну активность допустимы: лента по `createdAt` от ранней к поздней.

Писать и читать может только тренер пары этого `athleteId` активности либо сам атлет. Активности без строки в хранилище комментарий не получает.

## User Story

Как тренер или атлет пары, я добавляю текст к конкретной выполненной тренировке. Второй участник позже читает ту же ленту по этой активности.

Как система, я не принимаю комментарий к чужой активности и не смешиваю его с чатом пары.

## Acceptance Criteria

1. Внутренняя запись комментария: `{ id, activityId, authorUserId, authorRole, body, createdAt }`. `id` — устойчивый uuid. `authorRole` — `"coach"` или `"athlete"` из сессии в момент записи. `body` — непустая строка после `trim`, длина не больше 2000 символов. `createdAt` — ISO-время сервера.
2. `GET /api/activity-comments` принимает query `athleteId`, `from`, `to` в формате `YYYY-MM-DD`. Окно и ошибки параметров — те же правила и тексты, что у `GET /api/activities` Spec 024. Живая сессия тренера получает `200` и `{ athleteId, from, to, comments }` только для своей пары. `comments` — все строки критерия 1, у которых `activityId` принадлежит активностям этого атлета с `localDate` внутри окна, включая границы, сортировка по `createdAt` по возрастанию. Чужой `athleteId` — `403` и `{ message: "Чужой план" }`. Нет сессии — `401`.
3. Атлет без query `athleteId` читает комментарии только своего `athleteId` из сессии. Переданный чужой id — `403`.
4. `POST /api/activity-comments` с телом `{ activityId, body }` добавляет комментарий. Сессия тренера успешна только если активность принадлежит атлету из его пар. Сессия атлета — только если `activity.athleteId` совпадает с сессией. Неизвестный `activityId` — `404` и `{ message: "Активность не найдена" }`. Пустой или слишком длинный `body` — `400` с понятным текстом. Успех — `201` и тело комментария критерия 1.
5. Маршрутов `PATCH` и `DELETE` для комментария нет. Клиент не пишет комментарий через чат и не кладёт его в `day-plan`.
6. `npm run test:run` базу не требует. `npm run test:db` проверяет, что комментарий переживает второй пул. Значения в SQL только параметрами.
7. Чтение — `injectEndpoints` сущности `activity-comment`, тег `ActivityComment` в `baseApi`, у запроса `providesTags`. У мутации `invalidatesTags` тех же тегов и тега `Activity` не требуется. Хук и типы реэкспортируются из `index.ts`. Модуль подключён в `src/app/store`. Второго `createApi` и прямого `fetch` нет.

## Контракт

Типы сервера живут в `server/` и из `src/` не импортируются.

```ts
type ActivityCommentAuthorRole = "coach" | "athlete";

type ActivityComment = {
  id: string;
  activityId: string;
  authorUserId: string;
  authorRole: ActivityCommentAuthorRole;
  body: string;
  createdAt: string;
};

type ActivityCommentStore = {
  add(comment: ActivityComment): Promise<ActivityComment>;
  listByAthletePeriod(
    athleteId: string,
    from: string,
    to: string,
  ): Promise<ActivityComment[]>;
  findActivityAthleteId(activityId: string): Promise<string | null>;
};
```

Миграция `server/migrations/007_activity_comment.sql`: `activity_comment` с `id text primary key`, `activity_id text not null references garmin_activity (id) on delete restrict`, `author_user_id text not null`, `author_role text not null`, `body text not null`, `created_at timestamptz not null`. Индекс по `(activity_id, created_at)`.

Сид демо комментариев не создаёт.

## Размещение

- `server/activityCommentStore.ts` — память и PostgreSQL с одним контрактом.
- `server/app.ts` — маршруты критерия 2–4; перед записью проверка пары через логику Spec 019.
- `src/entities/activity-comment` — типы ответа, эндпоинты, хуки.

Экраны `/trainer`, `/today` и `/plan` эта спека не монтирует.

## Out of Scope

- Лента и поле ввода на карточке. Это Spec 027 и Spec 028.
- Чат пары, сводка, сигналы и черновик ИИ. Фазы 5–6.
- Комментарий к дню без активности Garmin и к строке «Факта ещё нет».
- Редактирование и удаление комментария.
- Офлайн-очередь отправки комментария.
- События M1–M6.
- Правка текста Spec 025, `ROADMAP.md` и `JOURNAL.md`.

## Тесты

Рядом с маршрутом, память процесса:

- Активность `ivanov`, тренер `coach` пишет комментарий — `201`, тот же текст в `GET` по окну даты активности.
- Атлет `ivanov` читает и дописывает — в ленте два комментария, роли различаются.
- `coach2` на активность Иванова — `403` на `GET` и `POST`. Чужой `athleteId` в query — `403`.
- Неизвестный `activityId` — `404`.
- Пустой `body` — `400`.
- Запрос без cookie — `401`.

`server/activityComment.pg.test.ts` на `npm run test:db`: комментарий после второго пула на месте.
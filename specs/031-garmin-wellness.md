# Spec 031: Суточные маркеры состояния Garmin

Источник — фаза 5 `ROADMAP.md` (сигнал состояния), `docs/user-story-map.md` §4 (ИИ и маркеры HRV, пульс покоя, сон, Body Battery, Training Readiness), FR-012, ADR-0007, BR-011 и mvp-scope §4.8.

Согласие — Spec 023. Приём push активностей — Spec 024. Сигналы в сводке — Spec 032. Базовая сводка план/факт — Spec 029.

Номера `specs/006`–`specs/010` не занимать. Текст `ROADMAP.md`, `JOURNAL.md`, Spec 023, Spec 024, `docs/user-story-map.md` и `docs/guides/rtk-query.md` этой спекой не правится.

Запись возможна только при `status: "connected"` Spec 023, по тому же принципу, что активности Spec 024. Отсутствующее поле в payload — `null`, не ноль и не «норма». Исторический pull и Enterprise не входят.

Пока живой контракт wellness-push Garmin не подтверждён (gate AS-02), спека фиксирует внутренний контракт хранения и тестовый вход того же приёмника, что и для активностей, либо отдельный секретный маршрут с тем же телом — решение при сборке, без расширения полей молча после инвентаризации Garmin.

## Решение записи

Одна строка на пару `athleteId` + `localDate` в поясе атлета. Повторная доставка той же даты обновляет поля и `receivedAt`. Без согласия новые строки не появляются.

Допустимые поля снимка (все `number | null`, кроме дат и id):

- `restingHeartRate`
- `hrvLastNight` (или согласованное имя после AS-02)
- `sleepDurationSeconds`
- `bodyBatteryMorning`
- `trainingReadinessScore`

Список полей в ответе API перечисляет только те ключи, которые хотя бы раз приходили для атлета в пилоте; непришедший маркер в записи хранится как `null` и в UI сигналов не участвует.

## User Story

Как система, после согласия атлета я сохраняю суточные маркеры восстановления из Garmin с привязкой к локальной дате атлета.

Как тренер, я читаю маркеры только своего атлета в окне дат для сигналов Spec 032.

## Acceptance Criteria

1. Внутренняя запись: `{ athleteId, localDate, restingHeartRate, hrvLastNight, sleepDurationSeconds, bodyBatteryMorning, trainingReadinessScore, receivedAt }`. `localDate` — `YYYY-MM-DD` в `timeZone` атлета. Числа — `number | null`.
2. Приёмник без cookie сессии: подлинность через секрет webhook из окружения (тот же `GARMIN_WEBHOOK_SECRET`, что Spec 024, или отдельный ключ — зафиксировать в коде и в README мока при сборке). Тело несёт `garminUserId` и поля снимка. Атлет — через `findAthleteIdByGarminUserId` Spec 023. Без согласия запись не создаётся.
3. `GET /api/wellness` принимает query `athleteId`, `from`, `to` как Spec 024. Тренер — только своя пара. Атлет не вызывает. Ответ `200`: `{ athleteId, from, to, days: [...] }`, сортировка по `localDate` убыванию. Чужой атлет — `403`. Нет сессии — `401`. Окно длиннее 31 суток — те же правила, что у активностей.
4. `npm run test:run` без базы; `npm run test:db` — персистентность вторым пулом.
5. Клиентское чтение — `injectEndpoints` сущности `wellness`, тег `Wellness`, `providesTags` у запроса. Хук из `index.ts`, модуль в `src/app/store`.

## Контракт

Типы в `server/`:

```ts
type WellnessDay = {
  athleteId: string;
  localDate: string;
  restingHeartRate: number | null;
  hrvLastNight: number | null;
  sleepDurationSeconds: number | null;
  bodyBatteryMorning: number | null;
  trainingReadinessScore: number | null;
  receivedAt: string;
};
```

Миграция `server/migrations/007_garmin_wellness.sql` — таблица `garmin_wellness` с уникальным `(athlete_id, local_date)`.

## Размещение

- `server/wellnessStore.ts` — память и PostgreSQL.
- `server/app.ts` — приёмник и `GET /api/wellness`.
- `src/entities/wellness` — типы и хук чтения.

Экран тренера эта спека не меняет. Spec 032 читает wellness через хук или серверную агрегацию.

## Out of Scope

- Расчёт сигналов и флагов. Spec 032.
- Отображение сырых маркеров атлету на `/today`.
- LLM и черновик комментария.
- События M1–M6.
- Правка Spec 024 для полей активности, уже приходящих в activity push.

## Тесты

- Push при согласии upsert по `localDate`; повтор обновляет `hrvLastNight`, не плодит строки.
- Без согласия — пустое хранилище.
- `coach` читает wellness `ivanov`, не `smirnov`.
- `from` позже `to` — `400`.
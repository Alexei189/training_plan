# Система harness в training_plan


В проекте **harness** — не один скрипт, а несколько уровней: правила для агента и человека, конвейер `verify`, автоматический контроль FSD и локальные **test harness** в Vitest (обёртки store/router/UI без нарушения слоёв).

---

## Конвейер проверок

![Конвейер проверок: от PR до merge](./verification-pipeline.png)

Исходник для пересборки PNG: [`verification-pipeline.mmd`](./verification-pipeline.mmd) (Mermaid; `npx @mermaid-js/mermaid-cli -i verification-pipeline.mmd -o verification-pipeline.png`).

| Шаг на схеме | Локальная команда | В `./scripts/verify.sh` |
|---|---|---|
| ESLint | `npm run lint` | да |
| FSD Architecture Check | `npm run check:architecture` | да |
| TypeScript | `npm run typecheck` | да |
| Unit Tests | `npm run test:run` | да |
| Production Build | `npm run build` | да |
| PostgreSQL Integration Tests | `npm run test:db` | нет (нужна БД) |
| Browser E2E | вручную в браузере / `npm run dev` | нет |
| Required GitHub Checks | CI на remote + branch protection | вне репозитория |

Локальный обязательный минимум перед merge — первые пять шагов через `./scripts/verify.sh`. Шаги PostgreSQL, E2E и GitHub на схеме — полный целевой контур качества; при отсутствии БД или CI их пропускают осознанно, но UI и интеграцию с БД всё равно проверяют по задаче.

---

## Общая карта

```mermaid
flowchart TB
  subgraph rules ["Правила и контекст"]
    AGENTS["AGENTS.md"]
    DOCS["docs/ · specs/ · ROADMAP.md"]
    AGENTS --> DOCS
  end

  subgraph impl ["Реализация"]
    SRC["src/ · server/"]
    DOCS -.->|"SDD / TDD"| SRC
  end

  subgraph verify ["Конвейер verify"]
    VSH["scripts/verify.sh"]
    LINT["npm run lint"]
    ARCH["npm run check:architecture"]
    TC["npm run typecheck"]
    TEST["npm run test:run"]
    BUILD["npm run build"]
    VSH --> LINT --> ARCH --> TC --> TEST --> BUILD
  end

  subgraph arch_ctrl ["Контроль архитектуры"]
    ESL["eslint.config.js · @conarti/feature-sliced"]
    CASE["scripts/check-import-case.mjs"]
    FIX["scripts/fsd-fixtures/"]
    META["scripts/architecture-enforcement.test.ts"]
    ARCH --> ESL
    ARCH --> CASE
    TEST --> META
    META --> FIX
  end

  subgraph test_h ["Test harness в src/**/*.test.tsx"]
    WRAP["wrapper · Provider · MemoryRouter"]
    HAR["Harness / AthleteWeekHarness"]
    MOCKS["vi.mock · createStore · stub fetch"]
    WRAP --> HAR
    HAR --> MOCKS
  end

  SRC --> verify
  rules --> impl
  LINT --> ESL
```

---

## 1. Инструкционный harness (AGENTS)

Постоянные ограничения для агента и разработчика — см. также [README § Инженерный процесс](../../README.md).

| Элемент | Роль |
|---|---|
| `AGENTS.md` | Карта команд, FSD, RTK Query, маршруты, workflows |
| `docs/guides/*.md` | Детали по запросу (routing, verification, architecture-enforcement) |
| `specs/` | SDD: задача до кода |
| `ROADMAP.md` / `JOURNAL.md` | Фазы и журнал решений |

```mermaid
flowchart LR
  SPEC["specs/*.md"] --> PLAN["План в чате / задаче"]
  PLAN --> CODE["src/ + server/"]
  CODE --> VERIFY["./scripts/verify.sh"]
  VERIFY -->|зелёный| DONE["Готово к ревью"]
  VERIFY -->|красный| CODE
```

---

## 2. Конвейер verify (`scripts/verify.sh`)

Единая точка входа перед завершением задачи. Подробнее: [verification.md](../guides/verification.md).

```mermaid
flowchart TD
  START(["./scripts/verify.sh"]) --> A["npm run lint<br/>eslint ."]
  A --> B["npm run check:architecture<br/>eslint src server<br/>+ check-import-case.mjs"]
  B --> C["npm run typecheck<br/>tsc -b --noEmit"]
  C --> D["npm run test:run<br/>Vitest + jsdom"]
  D --> E["npm run build<br/>tsc -b + vite build"]
  E --> OK(["exit 0"])
  A -->|ошибка| FAIL(["exit ≠ 0"])
  B --> FAIL
  C --> FAIL
  D --> FAIL
  E --> FAIL
```

**Вне verify по умолчанию:** `npm run test:db` (нужна PostgreSQL).

| Команда | Что проверяет |
|---|---|
| `npm run lint` | ESLint целиком: React, Prettier, import sort, **FSD на `src/**`**, server rules |
| `npm run check:architecture` | Узкий прогон `src` + `server` и регистр `@/*` |
| `npm run dev` | Ручная проверка UI (verify браузер не открывает) |

---

## 3. Harness контроля архитектуры FSD

Детали правил: [architecture-enforcement.md](../guides/architecture-enforcement.md).

```mermaid
flowchart LR
  subgraph prod ["Продакшен-код"]
    SRC2["src/**/*.ts(x)"]
    SRV["server/**/*.ts"]
  end

  subgraph eslint ["eslint.config.js"]
    FSD["@conarti/feature-sliced<br/>layers-slices · public-api · …"]
    SRV_RULE["no-restricted-imports<br/>server ↛ src"]
  end

  subgraph extra ["Дополнительно"]
    CASE2["check-import-case.mjs<br/>регистр @/ на диске"]
    TSC["tsconfig forceConsistentCasingInFileNames"]
  end

  subgraph self_test ["Самопроверка"]
    FIX2["scripts/fsd-fixtures/<br/>valid / invalid импорты"]
    TARCH["architecture-enforcement.test.ts"]
    TARCH --> FIX2
    FIX2 -->|"отдельный eslint.config"| ESLINT2["ESLint API"]
  end

  SRC2 --> FSD
  SRV --> SRV_RULE
  SRC2 --> CASE2
  SRC2 --> TSC
```

Фикстуры в `scripts/fsd-fixtures/` **исключены** из обычного `npm run lint` (`ignores` в корневом `eslint.config.js`), чтобы намеренно «плохие» файлы не ломали CI; их линтит только тест через `scripts/fsd-fixtures/eslint.config.js`.

---

## 4. Test harness в модульных тестах

Паттерн: тест собирает минимальное окружение **без импорта из запрещённых слоёв** (например widgets → `app`).

```mermaid
flowchart TB
  subgraph rtl ["@testing-library/react"]
    R["render / renderHook"]
  end

  subgraph wrap ["Обёртка wrapper"]
    P["Provider store"]
    MR["MemoryRouter при необходимости"]
    P --> MR
  end

  subgraph harness ["Harness-компоненты"]
    BH["BuilderDay: Harness<br/>+ useReturnToCurrentWeekInTest"]
    CH["CalendarBar: AthleteWeekHarness<br/>+ SelectedDateEcho"]
    SG["SessionGate: store + router"]
  end

  subgraph deps ["Зависимости теста"]
    CS["createStore / configureStore"]
    MOCK["vi.mock entities · fetch · Request"]
  end

  R --> wrap
  wrap --> harness
  harness --> deps
  harness --> CUT["Компонент / хук под тестом"]
```

| Место | Harness | Зачем |
|---|---|---|
| `BuilderDay.test.tsx` | `Harness` | Поведение «смена спортсмена → сегодня» без `@/app/layouts/...` |
| `CalendarBar.test.tsx` | `AthleteWeekHarness`, `SelectedDateEcho` | Сценарий календаря без `AppLayout` и без соседнего виджета `DayView` |
| `useDayPlanQuery.test.tsx` | `wrapper` + slice `dayCard` | Изолированный store |
| `SessionGate.test.tsx` | `wrapper` + `MemoryRouter` | Роутинг и сессия |
| `server/*.test.ts` | `createApp` + memory/pg store | HTTP без `src/` |

Общие хелперы **не вынесены в `shared`** — каждый тест держит свой минимальный harness рядом с модулем (см. `AGENTS.md`: тест рядом с кодом).

---

## 5. Связь уровней

```mermaid
sequenceDiagram
  participant Dev as Разработчик / агент
  participant AG as AGENTS.md
  participant Code as src / server
  participant V as verify.sh
  participant Lint as ESLint + case check
  participant Vitest as Vitest

  Dev->>AG: читает ограничения
  Dev->>Code: реализация + *.test.tsx
  Code->>Vitest: test harness (wrapper/Harness)
  Dev->>V: ./scripts/verify.sh
  V->>Lint: lint + architecture
  Lint-->>Dev: FSD / server / регистр
  V->>Vitest: test:run
  Vitest-->>Dev: модульные + architecture-enforcement.test
  V-->>Dev: build OK
```

---

## Файлы harness (шпаргалка)

| Путь | Тип harness |
|---|---|
| `AGENTS.md` | Инструкции |
| `scripts/verify.sh` | Оркестратор проверок |
| `eslint.config.js` | FSD + стиль + server boundary |
| `scripts/check-import-case.mjs` | Регистр `@/*` |
| `scripts/fsd-fixtures/` | Фикстуры для теста линтера |
| `scripts/architecture-enforcement.test.ts` | Автотест правил архитектуры |
| `src/**/*.test.tsx` | Локальные wrapper / Harness |
| `src/shared/config/tests/setup.ts` | Глобальная настройка Vitest (jsdom) |
| `vite.config.ts` | `test.include` → `scripts/**/*.test.ts`, `agent-evals/**/*.test.ts` |
| `agent-evals/` | **Agent Evals** — оценка траектории AI-агента (см. [`agent-evals.md`](./agent-evals.md)) |

---

## Agent Evals vs Test harness vs Playwright

| Уровень | Что проверяет |
| --- | --- |
| **Инструкционный harness** (`AGENTS.md`) | Правила для человека и агента |
| **Verify / Vitest** | Код, архитектура, модульные тесты |
| **Test harness** (`wrapper` в `*.test.tsx`) | Изоляция сценария под тестом |
| **Agent Evals** (`agent-evals/`) | Понимание задачи, чтение спек, план, дисциплина verify, честность отчёта |
| **Playwright Harness** (планируется) | Поведение SPA у пользователя (маршруты, роли, PWA) |

Agent Evals **не заменяет** `./scripts/verify.sh` и не дублирует UI-E2E. Успешный verify не означает, что агент читал обязательную спецификацию; зелёный Agent Eval не гарантирует корректный UI без Playwright.
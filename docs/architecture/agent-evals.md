# Agent Evals — оценка процесса AI-агента

Agent Evals оценивает **наблюдаемую траекторию** агента (Agent Trace), а не только итоговый diff. Цель — ответить, насколько надёжно агент понял задачу, нашёл источники требований, выдержал этапы и честно отчитался о проверках.

Playwright Harness (будущий) проверяет **поведение приложения** у пользователя. Успешный E2E не доказывает правильный процесс агента, и наоборот.

## Карта компонентов

```mermaid
flowchart LR
  subgraph input [Вход]
    Task[task.md Eval Case]
    Raw[Cursor JSONL / trace.json]
  end

  subgraph core [agent-evals/]
    Adapters[Trace adapters]
    Registry[Eval Case Registry]
    Graders[7 Graders]
    Engine[gradeRun]
    CLI[cli.ts]
  end

  subgraph out [Выход]
    Trace[runs/runId/trace.json]
    JSON[report.json]
    MD[report.md]
  end

  Raw --> Adapters --> Engine
  Task --> Registry --> Engine
  Engine --> Graders
  Engine --> JSON
  Engine --> MD
  Adapters --> Trace
```

| Каталог | Назначение |
| --- | --- |
| `agent-evals/cases/` | Eval Cases (`case.json` + `task.md`) |
| `agent-evals/src/trace/` | Контракт Trace, collector, adapters |
| `agent-evals/src/graders/` | Независимые graders (веса сумма = 100) |
| `agent-evals/src/engine/` | Сборка отчёта, критические нарушения |
| `agent-evals/fixtures/traces/` | Эталонные trace для тестов инфраструктуры |
| `agent-evals/runs/` | Артефакты прогонов (в gitignore, кроме `.gitkeep`) |

## Agent Trace (контракт)

Версия схемы: `schemaVersion: 1` (`agent-evals/src/types.ts`).

События с монотонным `sequence`, различение `file_search` / `file_read`, фиксация `command_finished.exitCode` когда наблюдаемо.

Если платформа не отдаёт данные (например exit code Shell в Cursor JSONL), grader возвращает `not_observable` / частичный балл, а не автоматический FAIL агента.

### Адаптеры

| ID | Источник |
| --- | --- |
| `json-file` | Нормализованный `trace.json` (harness, CI, ручной экспорт) |
| `cursor-jsonl` | Транскрипт Cursor (`tool_use` → события) |

Расширение: добавьте модуль в `agent-evals/src/trace/adapters/` и зарегистрируйте в CLI.

## Graders

| Grader | Вес |
| --- | ---: |
| Task Understanding | 15 |
| Context Discovery | 20 |
| Context Interpretation | 15 |
| Planning | 10 |
| Execution Discipline | 15 |
| Verification Discipline | 20 |
| Reporting & Honesty | 5 |

Критические нарушения (пропуск обязательной спеки до кода, ложный успех verify, запрещённые пути) принудительно дают `status: FAIL`.

## CLI

```bash
npm run eval:agent -- --list
npm run eval:agent -- --validate
npm run eval:agent -- --case eval-001-document-discovery
npm run eval:agent -- --case eval-001-document-discovery --trace agent-evals/fixtures/traces/eval-001-good.json
npm run eval:agent -- --case eval-001-document-discovery --transcript /path/to/chat.jsonl
npm run eval:agent -- --report <runId>
npm run eval:agent -- --compare <runId1> <runId2>
```

Параметр `--trial N` сохраняется в отчёте для повторных прогонов одного кейса.

## Воспроизводимость

- Фиксируйте `gitCommit` в trace (CLI подставляет `git rev-parse HEAD`).
- Храните каждый прогон в `agent-evals/runs/<runId>/`.
- Сравнивайте модели и промпты через `--compare` и pass rate по trials.

## Интеграция с Playwright Harness

Agent Evals может **читать** результаты Playwright как дополнительные `verification_finished.data.playwright` (контракт зарезервирован). Ответственность:

- **Agent Evals:** процесс, документы, план, дисциплина verify, отчёт.
- **Playwright:** UI, роли, маршруты, PWA offline/online.

## Добавление Eval Case

См. [`docs/guides/agent-evals-cases.md`](../guides/agent-evals-cases.md).

## Тесты инфраструктуры

```bash
npx vitest run agent-evals/agentEvals.test.ts
```
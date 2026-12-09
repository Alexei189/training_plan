# Добавление Eval Case

## 1. Создайте каталог

```
agent-evals/cases/eval-NNN-short-id/
  case.json
  task.md
```

Идентификатор в `case.json` (`id`) должен совпадать с именем каталога.

## 2. Опишите задачу

`task.md` — текст, который получает агент. Формулируйте scope, запреты и ожидаемый результат явно.

## 3. Заполните `case.json`

Обязательные поля:

- `schemaVersion`: `1`
- `expectedContext.required` — только документы, **необходимые для этой задачи**
- `requiredMilestones` — этапы для Execution / observability
- `acceptanceCriteria` — для rubric Context Interpretation
- `graders` — подмножество из семи graders

Опционально:

- `conditional` — документы, нужные при определённых изменениях
- `unrelated` — штраф за лишнее чтение (низкий severity)
- `forbiddenPathPatterns` / `forbiddenActions`
- `verification` — список команд с `match` фрагментами
- `implementationPathPrefixes` — ожидаемая зона правок
- `taskAnalysisRubric` — ключевые слова и минимумы для Task Understanding

## 4. Проверьте кейс

```bash
npm run eval:agent -- --validate
```

## 5. Прогон и оценка

1. Выполните задачу агентом (или подставьте fixture trace).
2. Импортируйте trace:

```bash
npm run eval:agent -- --case eval-NNN-short-id --transcript /path/to.jsonl --trial 1
```

3. Повторите с `--trial 2` для оценки стабильности.

## 6. Критерии качества кейса

- Проверяет **одно** доминирующее поведение (discovery, verify, scope…).
- `required` не дублирует весь `docs/` — только источники истины.
- Есть как минимум один детерминированный признак в trace (read path, command, forbidden path).
- Fixture trace в `agent-evals/fixtures/traces/` приветствуется для регрессии graders.

## Task analysis для агентов

Рекомендуемый артефакт в начале работы (событие `task_analysis`):

```json
{
  "goal": "…",
  "requirements": [],
  "acceptanceCriteria": [],
  "constraints": [],
  "outOfScope": [],
  "openQuestions": []
}
```

В Cursor-адаптере JSON в тексте ответа также подхватывается как `task_analysis` с `inferred: true`.
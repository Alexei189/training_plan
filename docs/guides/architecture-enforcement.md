# Architecture enforcement (FSD)

Load when: добавляешь слайс, правишь импорты, настраиваешь исключения или `verify`.

## Что проверяется

Проект использует ESLint 9 (flat config) и плагин [`@conarti/eslint-plugin-feature-sliced`](https://github.com/conarti/eslint-plugin-feature-sliced) v2.

| Правило | Назначение |
|---|---|
| `layers-slices` | Направление слоёв и изоляция слайсов (`pages` → `widgets` → … → `shared`). `import type`, `export … from` и `import()` тоже проверяются (`allowTypeImports: false`). |
| `absolute-relative` | Внутри слайса — относительные пути; между слоями — абсолютные (`@/…`). |
| `public-api` | Чужой слайс только через свой `index.ts`. Barrel на уровне всего слоя запрещён. |
| `no-cross-segment-reexport` | Сегмент не реэкспортирует соседний сегмент (только через `index.ts` слайса). |
| `no-restricted-imports` (server) | `server/` не импортирует `@/*` и пути в `src/`. |

Дополнительно `scripts/check-import-case.mjs` сверяет **регистр** сегментов в `@/…` с файловой системой (важно для Linux).

`shared` остаётся сегментным: единого barrel для всего слоя не требуется; импорты вида `@/shared/config/routes` допустимы.

## Иерархия слоёв

`shared` → `entities` → `features` → `widgets` → `pages` → `app`

Конфигурация: `eslint.config.js` (`sortImports: false`, чтобы не конфликтовать с `simple-import-sort`).

## Разрешённые импорты

- Нижний слой из верхнего: `@/entities/day-plan` из `features/…`.
- Внутри слайса: `./model/foo`, `../ui/Bar`.
- Публичный API соседа: `@/features/select-day`, не `@/features/select-day/model/…`.
- Межсегмент внутри `shared`: `@/shared/lib/date` из `@/shared/config/…`.

## Запрещённые импорты

- Вверх по слоям: `entities` → `features`, `features` → `widgets`, …
- Соседний слайс: `features/select-day` → `features/select-athlete` (общее — вниз в `entities` / `shared`).
- Глубокий импорт чужого слайса.
- `server/` → `src/` (любой синтаксис, включая type-only).
- Barrel `src/app/index.ts` на уровне слоя `app` (точка входа — `src/main.tsx` → `./app/App.tsx`).

## Публичные экспорты

1. Реализация в сегменте (`ui/`, `model/`, `api/`).
2. Именованный реэкспорт в `index.ts` слайса.
3. Потребители импортируют только `@/entities/<slice>` и т.п.

## Исключения (allowlist)

Сейчас **пусто**. Новое исключение — только в `eslint.config.js` (точечный `ignoreImports` / `ignoreFiles` с комментарием: путь, причина, условие пересмотра).

## Локальный запуск

```bash
npm run lint                  # полный ESLint (src, server, конфиги)
npm run check:architecture    # eslint src server + регистр @/*
./scripts/verify.sh           # lint + architecture + typecheck + tests + build
```

Тесты механизма: `scripts/architecture-enforcement.test.ts` (фикстуры в `scripts/fsd-fixtures/`).

## Новый слайс

1. Создай каталог в нужном слое и `index.ts`.
2. Импортируй только из слоёв ниже.
3. Запусти `npm run check:architecture` до коммита.
4. Для `entities` с RTK — side-effect import в `src/app/store/index.ts` сохраняй как сейчас (`import "@/entities/…"`).
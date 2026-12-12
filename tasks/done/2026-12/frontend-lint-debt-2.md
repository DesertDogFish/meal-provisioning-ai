# Задача: фронтовый lint-долг, раунд 2

Status: DONE
Closed: 2026-12-12
Created: 2026-12-08
Closed:
Источник: `tasks/done/2026-12/audit-2026-12-quality-tests.md` (остаток), `tasks/audit-round-2.md`.

## Цель
Довести warning'и до нуля без регрессий и без правок UI во время редизайна.

## Факты (08.12.2026)
- **486 warnings**, 0 errors; ratchet `--max-warnings 489`.
- Разбивка: `any` **400**, a11y **82** (`control-has-associated-label` 24, `label-has-associated-control` 15,
  `click-events-have-key-events` 13, …), `exhaustive-deps` **4**. `import-order`, `unused-vars`,
  `no-console` — 0.
- Пробное `tsc --noUnusedLocals --noUnusedParameters` даёт десятки TS6133 (в основном лишний
  `import React` в тестах и мёртвые переменные).

## Подзадачи
- [ ] 1. `any` 400: `src/api/mock*` → `src/pages` → `src/components`, пачками с прогоном тестов.
- [ ] 2. a11y 82: сфокусироваться на `control-has-associated-label` и `label-has-associated-control`.
- [ ] 3. `exhaustive-deps` 4 (UI-файлы — после редизайна).
- [ ] 4. `noUnusedLocals`: убрать лишние `import React`/мёртвые переменные и включить флаги в `tsconfig.json`.
- [ ] 5. Понижать ratchet после каждого этапа (486 → ниже), не поднимать без причины.

## Заметки
- UI-файлы не трогать до окончания редизайна.
- Не трогать `src/api/mock*` без согласования с владельцем моков.

## Результаты (заполнить при закрытии)

### k1670, coder-b2, 12.12.2026 (lint-долг: 21 error → 0, exit 0)

**Вердикт до правки: ЧАСТИЧНО.** Предыдущие раунды убрали ошибки в src/, но `npm run lint` оставался красным: 21 error / 188 warning, все в `scripts/**`.

**Что исправлено по-настоящему (не подавлено)**
- `no-useless-assignment` ×17: `let out = ''` → `let out` в тест-хелперах (значение всё равно присваивается в try/catch до использования): `scripts/{board-lib,brief,card-context,drift,feedback-verify,feedback,flow,guard-git,install-hooks,iteration-close,kanban,metrics,spawn-guard,typecheck-scope,worktree}.test.mjs`; в `scripts/typecheck-scope.mjs:129` (`let output`).
- `no-unused-vars` ×3: удалены мёртвые `CYCLE` (`scripts/iterations.mjs`), дубль-функция `summaryOf` (`scripts/kanban.mjs`, её заменил `summaryOf2`), `cardNoPaths` (`scripts/typecheck-scope.mjs` — не читалась нигде, пояснение уже в `source`).
- `preserve-caught-error` ×1: `scripts/lib/board.mjs:84` — `throw new Error(…, { cause: err })`.
- Ratchet: `npx eslint . --prune-suppressions` убрал 5 устаревших подавлений из `eslint-suppressions.json` (только удаление, ничего не добавлено).

**Числа**
| Проверка | До | После |
|---|---|---|
| `npm run lint` | **21 error / 188–189 warning, exit 2** | **0 errors / 189 warnings, exit 0** |
| `npm run test:scripts` | 22 файла / 170 тестов (baseline) | **22 файла / 170 тестов passed** |
| `npm test` | — | **258 файлов / 2105 тестов passed**, exit 0 |
| `npm run typecheck:all` | — | **exit 0** |
| `eslint-suppressions.json` | — | **−5 строк** (prune) |

**Что осталось / не проверял**
- 189 warnings (a11y, `any`, import-order, exhaustive-deps) — цель карточки шире; ratchet `--max-warnings 489` не понижал: в общем дереве идёт редизайн UI, понижение после него (предложение: 189 + запас).
- UI-файлы не трогал (правило задачи), `src/api/mock*` не трогал.
- Полигон: `--reset` → эталон ДА.

## [BOARD]
- Предлагаемая карточка: **Todo** «Frontend: lint-долг раунд 2 (any/a11y/exhaustive-deps)».
- Была заведена как k1019; доска перезаписывается UI владельца.

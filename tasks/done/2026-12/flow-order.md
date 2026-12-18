# Задача: валидация порядка этапов флоу

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5272
Источник: AGENTS.md п.4 (план → апрув → реализация → отчёт → тесты).

## Что сделать
1. `scripts/flow.mjs`: явная машина состояний: none → started → plan → approved → reported → tested (done).
   - `plan` только после `start`; `approve` только после `plan`; `report` только после `approve`; `tests` только после `report`;
   - повтор того же этапа - отказ «этап уже пройден» (с номером);
   - прыжок через этап - отказ с подсказкой «сначала <этап>»;
   - `--force-reason "..."` разрешает прыжок с записью причины в журнал флоу.
2. Состояние - из существующего журнала флоу (не новый файл).
3. Тесты: каждый переход по порядку, прыжок, повтор, force с причиной, done после tests.

## Файлы среза
файлы: scripts/flow.mjs scripts/flow.test.mjs tasks/flow-order.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/flow.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

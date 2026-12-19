# Задача: verify-all перед миграцией

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4947
Повод: критерии готовности §19 и миграция F - нужен один честный прогон всех гейтов.

## Что сделать
1. `scripts/verify-all.mjs`: последовательно
   - `npm run test:scripts` с Git-bash в PATH (или warn, если bash нет - с указанием),
   - `npm run test` (фронт),
   - `npm run typecheck:all`,
   - `node scripts/guard.mjs --strict`.
2. Для каждой проверки: имя, PASS/FAIL, числа (файлов/тестов/секунд), время. Отчёт в конце одной таблицей; `--json`.
3. exit 1 при любом FAIL; `--keep-going` прогоняет все и всё равно возвращает 1.
4. `--skip front` и т.п. флаги для быстрого прогона, но пропущенное явно пишется в отчёт (не молча).
5. Тест: на фейковых командах - все PASS → 0, один FAIL → 1, keep-going прогоняет остальные, пропуск помечен.

## Файлы среза
файлы: scripts/verify-all.mjs scripts/verify-all.test.mjs tasks/verify-all.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/verify-all.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

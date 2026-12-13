# Задача: vitest.scripts.config.ts не включает scripts/lib/*.test.mjs

Status: DONE
Created: 2026-12-13
Closed: 2026-12-13
Источник: отчёт coder-12 по k2143 (13.12.2026).

## Проблема
Тесты модулей из `scripts/lib/` не попадают в include конфига scripts-тестов. Из-за этого тест нового `slice-rules` положили в `scripts/`, а не рядом с модулем; тесты рядом с lib-модулями просто не прогоняются.

## Что сделать
- [x] 1. Расширить include `vitest.scripts.config.ts` на `scripts/lib/**/*.test.mjs`.
- [x] 2. Проверить, что существующие lib-тесты находятся и проходят: `npx vitest run --config vitest.scripts.config.ts scripts/lib`.
- [x] 3. Убедиться, что нет дублей (файл в двух include-паттернах).
- [x] 4. `npm run test:scripts` - числа до/после в файл.

## Приёмка
- `scripts/lib/*.test.mjs` видны в прогоне, счётчик файлов вырос ровно на их число, падений 0.

## Заметки
- Карточка: k2443
- Связано: k2143, k2381.

## Результаты

До правки (worktree wt-coder-18, 13.12.2026):
- `npx vitest run --config vitest.scripts.config.ts scripts/lib` → «No test files found» (0 файлов, exit 1).
- `npm run test:scripts` → Test Files 50 passed (50), Tests 514 passed (514).

Найдено при работе: все 6 lib-тестов были написаны на `node:test` (`import test from 'node:test'`), vitest их не исполняет («No test suite found in file»). Переведены на `import { test } from 'vitest'` (assert остался `node:assert/strict`), иначе include не давал бы зелёного прогона.

После правки (worktree wt-coder-18, 13.12.2026):
- include: `['scripts/*.test.mjs', 'scripts/lib/**/*.test.mjs']`; пересечение паттернов = 0 (tinyglobby: 56 уникальных файлов = 50 + 6).
- `npx vitest run --config vitest.scripts.config.ts scripts/lib` → Test Files 6 passed (6), Tests 30 passed | 2 skipped (32).
- `npm run test:scripts` → Test Files 56 passed (56), Tests 544 passed | 2 skipped (546). Прирост ровно +6 файлов / +32 теста, падений 0.
- 2 skipped: `scripts/lib/hooks.test.mjs` требует `tmp/catalog.json`, которого нет в worktree (тесты сами пропускаются, не падают).

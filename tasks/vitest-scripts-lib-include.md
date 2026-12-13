# Задача: vitest.scripts.config.ts не включает scripts/lib/*.test.mjs

Status: IN_PROGRESS
Created: 2026-12-13
Closed:
Источник: отчёт coder-12 по k2143 (13.12.2026).

## Проблема
Тесты модулей из `scripts/lib/` не попадают в include конфига scripts-тестов. Из-за этого тест нового `slice-rules` положили в `scripts/`, а не рядом с модулем; тесты рядом с lib-модулями просто не прогоняются.

## Что сделать
- [ ] 1. Расширить include `vitest.scripts.config.ts` на `scripts/lib/**/*.test.mjs`.
- [ ] 2. Проверить, что существующие lib-тесты находятся и проходят: `npx vitest run --config vitest.scripts.config.ts scripts/lib`.
- [ ] 3. Убедиться, что нет дублей (файл в двух include-паттернах).
- [ ] 4. `npm run test:scripts` - числа до/после в файл.

## Приёмка
- `scripts/lib/*.test.mjs` видны в прогоне, счётчик файлов вырос ровно на их число, падений 0.

## Заметки
- Карточка: k2443
- Связано: k2143, k2381.

## Результаты

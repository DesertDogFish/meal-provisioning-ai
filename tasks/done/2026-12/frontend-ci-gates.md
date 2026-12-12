# Задача: красные фронт-гейты CI (coverage, coverage-include, bundle)

Status: REVIEW
Created: 2026-12-08
Closed:
Источник: `tasks/audit-round-2.md` (первый проход 08.12.2026), карточка k1017.
Связанные: `tasks/done/2026-12/frontend-lint-debt.md`, `datepicker-lazy.md` (закрыта).

## Цель
Вернуть зелёный frontend-job: три гейта красные на 08.12.2026.

## Факты (08.12.2026)
- `npm run test:coverage` → exit 1, perFile lines < 80:
  `src/api/client.ts` 79.56%, `src/components/ManualItemsModal.tsx` 73.68%, `src/utils/preferences.ts` 43.75%.
- `npm run check:coverage-include` → exit 1: 17 файлов отсутствуют в `coverage.include`
  (`src/utils/url.ts`, `mockProductImport*`, `userProfile*`, `ProductThumb`, `RecipeThumbnail`,
  `RecipeUrlImportModal` и их тесты).
- Bundle-size gate: **361.08 KB gzip** против baseline 300.13 (лимит 315.14).
- Всё остальное зелёное: lint 0 errors / 489 warnings, typecheck:all, 207 файлов / 1656 тестов, e2e 65 passed.

## Подзадачи
- [ ] 1. Покрытие: закрыть тестами `client.ts`, `ManualItemsModal.tsx`, `preferences.ts` до ≥80% lines (или документировать исключение для legacy с причиной).
- [ ] 2. `coverage.include`: добавить 17 файлов (новые в `src/utils|api|components`) или внести legacy-исключения в `scripts/coverage-include-legacy.txt` с обоснованием.
- [ ] 3. Bundle: измерить, что раздулось, и решить — осознанно поднять baseline с комментарием или уменьшить (datepicker/date-fns, крупные чанки).
- [ ] 4. Финальный прогон: `test:coverage`, `check:coverage-include`, `build` + bundle-гейт; CI frontend зелёный.

## Заметки
- Порог perFile 80% и гейт bundle вводились как защита от роста, не для галочки: повышать baseline только после разбора, что именно выросло.
- Не трогать UI-файлы, пока идёт редизайн; `preferences.ts` и `client.ts` к UI не относятся.

## Результаты (заполнить при закрытии)

## [BOARD]
- Предлагаемая карточка: **Todo** «CI: красные фронт-гейты (coverage, coverage-include, bundle)».
- Была заведена как k1018, но доска перезаписывается UI владельца — статус вести здесь.

# Задача: мёртвый TripDayShoppingTab

Status: READY (генерируется, не править руками)
Created: 2026-12-15
Источник: план k3452 (P3), coder-3.

## Проблема
src/components/TripDayShoppingTab.tsx:35 не импортируется ни одним прод-экраном; единственная ссылка - src/components/TripDetailComponentsTabs.test.tsx:11. Мёртвый код держит тест и бюджет покрытия.

## Что сделать
- Решить: удалить компонент и его тест (если функционал не нужен) или вернуть в экран (если нужен).
- Проверить, что вкладка магазина в экране дня работает без него.

## Приёмка
- Нет мёртвого импорта; тесты и бюджет покрытия не хуже.

## Файлы среза
файлы: src/components tasks/dead-trip-shopping-tab.md
Оценка: C1 · 10 мин

## Результаты S3 (coder-17, 16.12.2026)
- `src/components/TripDayShoppingTab.tsx` удалён (`git rm`), импорт и describe-блоки убраны из `TripDetailComponentsTabs.test.tsx`; живые тесты `TripMealCard` (2) оставлены.
- `TripDetailComponentsTabs.test.tsx` 2/2 passed; полный `npm run test` 313 файлов / 2469 passed; `npm run typecheck:all` exit 0; `npm run lint` exit 0 (0 errors, 181 warnings).
- Вкладка магазина дня проверена живым e2e `e2e/recheck-trips.spec.ts`: 12/12 passed (в т.ч. «магазин: правка количества сохраняется после reload», «чеки», «итог»).
- Из `eslint-suppressions.json` удалена освободившаяся запись `TripDetailComponentsTabs.test.tsx` (`--prune-suppressions`).

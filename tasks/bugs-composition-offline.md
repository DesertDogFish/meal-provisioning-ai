# Пачка багов: офлайн-состав и мок API

Status: IN_PROGRESS
Created: 2026-12-10
Closed:

## Цель

Починить падение полного фронтенд-сьюта vitest, найденное при QA задачи
`tasks/mobile-trip-parity.md` (шаг 9).

## Подзадачи

- [x] BUG 1. `npm run test` красный: `src/components/useMealCompositionModal.offline.test.tsx`
  падает 7/9 тестов — `[vitest] No "getTripRecipes" export is defined on the "../api/client"
  mock`; источник — `useMealCompositionModal.tsx:195` использует `getTripRecipes`, добавленный
  коммитом `4894e1f6`, но мок в тесте не обновлён. Файлы:
  `src/components/useMealCompositionModal.offline.test.tsx` (строки 16–23).
  Приёмка: red→green — тот же файл 9/9, затем весь `npm run test` зелёный.
- [x] BUG 2. `tripLoader` теперь сортирует/клонирует days через `sortTripMeals`, а три теста
  всё ещё требуют `toBe(tripFixture)` (ссылочное равенство). Файлы:
  `src/utils/tripLoader.test.ts:76,127`, `src/utils/tripLoader.timeout.test.ts:107`.
  Приёмка: `toEqual(tripFixture)`, оба файла зелёные.
- [x] BUG 3. `loadTripBundle` при падении `/admin/products` намеренно фолбэчится на
  ингредиенты рецептов похода (комментарий в `tripLoader.ts:117–119`), а тест ожидает
  пустой массив. Файл: `src/utils/tripLoader.test.ts:100`.
  Приёмка: ожидание фолбэка (i1/i2), файл зелёный.

## Заметки

- RED воспроизведён 10.12.2026: `npx vitest run src/components/useMealCompositionModal.offline.test.tsx`
  → `Test Files 1 failed (1); Tests 7 failed | 2 passed (9)`.
- По сути баг не связан с CSS-правками mobile-trip-parity: тесты шагов 2–8 зелёные,
  этот файл ни в одном из них не трогался.
- [BOARD] Карточка не создавалась: инструменты доски недоступны, work by file + [BOARD] note.

- RED→GREEN 1: было 7/9 падений из-за отсутствующего экспорта в моке; стал `getTripRecipes: vi.fn(async () => [])`; защищено `useMealCompositionModal.offline.test.tsx` 9/9.
- RED→GREEN 2: было 3 падения `toBe(tripFixture)` после клонирования в `sortTripMeals`; стали `toEqual`; защищено `tripLoader.test.ts` + `tripLoader.timeout.test.ts`.
- RED→GREEN 3: было 2 падения на ожидании `products === []` после добавленного фолбэка из рецептов (коммит `4894e1f6`); ожидание и название теста обновлены; защищено `tripLoader.test.ts`.

## Результаты (заполнить при закрытии)

- `npx vitest run src/components/useMealCompositionModal.offline.test.tsx src/utils/tripLoader.test.ts src/utils/tripLoader.timeout.test.ts` — 3 файла, 19/19.
- `npm run test` — 180 файлов, 1392/1392 теста (в логе безобидный AbortError при teardown happy-dom, тесты зелёные).

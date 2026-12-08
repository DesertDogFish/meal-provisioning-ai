# k1319 — Числа, даты и склонения

## Замены
- `formatDateRange(start,end)` в `utils/format.ts`: «14 ноября — 20 ноября» (день + длинный месяц).
  Использован в `TripsPage` (карточки) и в шапке `TripDetailBody` (было `month:'short'`).
- `RecipesWebView`: `{n} блюд · {n} категорий` → `dishesWord` / `categoriesWord`.
- `TripsPage` (строка похода): `дней`/`блюд` → `pluralize`.
- `TripDetailBody`: `чел / дн / блюд` → `pluralize` («44 блюда», «2 человека», «7 дней»).
- `TripDayShoppingTab`: `дн.` → `pluralize`.
- `TripSummaryPanel`: `дн` → `pluralize`.
- `RecipeCookView`: «на N человека» → `pluralize`; заодно восстановлены `Link`/импорт типов
  и поведение шагов (нумерованные без дубля, пустое состояние без `cook-steps`).

## Тесты
`src/utils/numbersFormat.test.ts`: `pluralize` 1/2/4/5/11/21, `formatRub` (округление, `-0`, `null`),
`formatDateRange` (14→20 ноября, разные месяцы/годы).

## Grep-остаток
```
src/pages/TripsPage.tsx:271  «{n} дн.» (диалог удаления)
src/components/products/ProductsWebView.tsx:97  «в {n} блюдах» (подпись usage)
```
Эти два места не переводил — вне основного текста (danger-диалог и title-подпись).

## Гейты
```
typecheck  чисто
lint       0 errors / 488 warnings (лимит 489)
build      ok
тесты      180 файлов / 1387 тестов
```
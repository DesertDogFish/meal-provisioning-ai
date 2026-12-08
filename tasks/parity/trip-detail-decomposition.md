# k1303 — Декомпозиция TripDetailPage

Было **487** строк, стало **108** (<120).

## Вынесено
| Файл | Строк | Содержимое |
|---|---|---|
| `pages/TripDetailPage.tsx` | **108** | хуки, guard'ы, loading/error, `done`, сборка Body+Modals |
| `pages/trip/TripDetailBody.tsx` | 294 | desktop/mobile шапка, стеклянная карточка, StageTabBar, все ветки этапов, CTA «Далее» |
| `pages/trip/TripDetailModals.tsx` | 122 | AddMeal, Composition, RecipeViewSheet, Confirm, Conflict, ManualItems |

Поведение и разметка не менялись: компоненты получают `d`, `trip`, `view`, `stage`, `done`,
`isMobile`; состояние осталось в `useTripDetail`.

## Гейты
```
typecheck  чисто
lint       0 errors / 489 warnings (лимит 489)
build      ok
тесты      179 файлов / 1376 тестов (прогон ниже)
```
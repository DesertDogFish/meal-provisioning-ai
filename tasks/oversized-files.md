# Задача: декомпозиция oversized-файлов (R8)

Status: READY
Created: 2026-12-08
Closed:
Источник: `tasks/audit-2026-12-quality-tests.md`, пункт 12; правило R8 (`skills/coding-rules.md`).

## Цель
Привести крупные файлы к лимиту R8: жёсткий предел **500 строк** (сейчас нарушают 5 фронтовых),
цель **300** — у backend-файлов 300–429 строк. Декомпозиция по ответственности, поведение
не меняется, тесты остаются зелёными.

## Факты (пересчёт 08.12.2026)
- Жёсткий предел 500 нарушают (все frontend): `useMealCompositionModal.tsx` 643, `mockComposition.ts` 549,
  `useTripDetail.tsx` 535, `ProductFormModal.tsx` 535, `mockCatalog.ts` 528.
  Близко: `MealCompositionModalView.tsx` 497, `RecipeEditorModal.tsx` 493, `TripsPage.tsx` 487, `SyncManager.ts` 456.
- Backend > 300: `SdmxStreamParser` 429, `ProductService` 394, `MealCompositionService` 366, `EmisUnit` 347,
  `IntegrationService` 346, `RosstatEmisProvider` 344, `IngredientPhraseParser` 317, `PriceSyncService` 314,
  `DevTripsInitializer` 304, `RecipeCsvImportService` 302.

## Подзадачи
- [ ] 1. Политика: по одному файлу на PR; сначала backend (не пересекается с редизайном), фронт — после него.
- [x] 2. Backend `SdmxStreamParser` 429: выделить разбор значений/единиц и работу со StAX-потоком. **Сделано 08.12.2026:** `XmlNode` → `SdmxXmlNode`, `LimitedInputStream` → отдельный класс, `SdmxState` → отдельный класс; `SdmxStreamParser` **429 → 145**, `SdmxState` 242. Тесты `SdmxStreamParserTest`+`RosstatEmisProviderTest` 37/0/0 (1 opt-in benchmark skipped).
- [ ] 3. Backend `ProductService` 394: разделить чтение/маппинг/удаление (или вынести usage-check).
- [x] 4. Backend `MealCompositionService` 366: загрузка контекста vs диф-коммит. **Сделано 08.12.2026:** сборка ответа (`buildResponse` + `toItem`/`withKcal`) вынесена в `CompositionResponseBuilder`; сервис **366 → 208** строк, билдер 191. Полный backend-набор 548/0/0/1.
- [x] 5. Backend `EmisUnit` 347: разбор единицы vs пересчёт цены/предупреждения. **Сделано 08.12.2026:** разбор суффикса вынесен в `EmisUnitParser` (паттерны + `of` + `decimal`), `EmisUnit` 347 → **280** строк; публичный API прежний, `EmisUnitTest` 20/20. Пересчёт цены и предупреждения остались в `EmisUnit`.
- [ ] 6. Backend `IntegrationService` 346: оркестрация синка vs upload/асинхронный dispatch.
- [ ] 7. Backend остальные (`RosstatEmisProvider`, `IngredientPhraseParser`, `PriceSyncService`, `DevTripsInitializer`, `RecipeCsvImportService`) — по потребности. **08.12.2026:** `IngredientPhraseParser` 317 → **276** (разбор количества вынесен в `IngredientAmountParser`, тесты 8/8).
- [ ] 8. Frontend после редизайна: 9 файлов из списка выше, начать с `useMealCompositionModal`, `mockComposition`, `useTripDetail`, `ProductFormModal`.
- [ ] 9. Приёмка: ≤500 строк или документированное исключение; полный backend-набор и фронт vitest зелёные.

## Заметки
- Не смешивать декомпозицию с фичами/фиксами: чистый move + тесты.
- UI-файлы не трогать, пока идёт редизайн.
- R8 не требует ломать рабочий код ради 300 строк — приоритет у файлов >500 и у тех, где реально несколько ответственностей.

## Результаты (заполнить при закрытии)
## Порядок с редизайном (решение 08.12.2026)
Редизайн переписывает экраны, поэтому декомпозиция экранных файлов идёт ВМЕСТЕ с ним:
- сначала backend (идёт сейчас, с редизайном не пересекается);
- затем фронт-файлы, которых редизайн не касается: `mockComposition`, `mockCatalog`, `SyncManager`, data-хуки;
- экранные файлы (`TripsPage`, `ProductFormModal`, `useTripDetail`, `useMealCompositionModal`,
  `RecipeEditorModal`, `MealCompositionModalView`) — в рамках переноса макетов: разбить на компоненты
  по новым макетам, затем наполнять UI. Отдельная декомпозиция до редизайна = двойная работа.
- Карточка: k757 (декомпозиция), связана с k739 (веб-экраны) и k743 (компоненты).

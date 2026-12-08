# Задача: декомпозиция oversized-файлов (R8)

Status: IN_PROGRESS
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
- [ ] 8. Frontend после редизайна: 9 файлов из списка выше, начать с `useMealCompositionModal`, `mockComposition`, `useTripDetail`, `ProductFormModal`. **Частично 08.12.2026 (k757):** разбиты три неэкранных файла — `mockComposition` 585 → 70, `mockCatalog` 587 → 22, `SyncManager` 485 → 339; экранные файлы ждут редизайн.
- [ ] 9. Приёмка: ≤500 строк или документированное исключение; полный backend-набор и фронт vitest зелёные.

## Заметки
- Не смешивать декомпозицию с фичами/фиксами: чистый move + тесты.
- UI-файлы не трогать, пока идёт редизайн.
- R8 не требует ломать рабочий код ради 300 строк — приоритет у файлов >500 и у тех, где реально несколько ответственностей.

## [BOARD] Отчёт девелопера (08.12.2026, k757)

### Что сделано (только фронт, без экранов)
Behaviour-preserving декомпозиция трёх файлов: код перенесён дословно, публичный API
каждого модуля сохранён реэкспортом из прежнего файла; новых фич/фиксов нет.

1. **`src/api/mockComposition.ts` — 585 → 70 строк.**
   - `mockCompositionTypes.ts` 95 — типы запроса/ответа composition;
   - `mockCompositionEdits.ts` 64 — `classifyMealEdits`, `normQty`, `mockWeightGrams`, `mockKcalOf`;
   - `mockCompositionPut.ts` 274 — `applyCompositionPutImpl` (диф-коммит);
   - `mockCompositionResponse.ts` 129 — `buildCompositionResponseImpl` (сборка ответа);
   - `mockComposition.ts` 70 — `handleMealCompositionImpl` + реэкспорт публичного API.
2. **`src/api/mockCatalog.ts` — 587 → 22 строки.**
   - `mockCatalogTypes.ts` 116 — тело запроса, формы ответов, `CatalogServer` (плюс явный `CurrentPrice` вместо `ReturnType`);
   - `mockCatalogHelpers.ts` 59 — `mockError`, `isGlobalProduct`/`isGlobalRecipe`, `findUsedIn`, `currentPriceOfImpl`;
   - `mockProductRoutes.ts` 237 — категории и продукты;
   - `mockRecipeRoutes.ts` 196 — рецепты и `recipeToResponseImpl`;
   - `mockCatalog.ts` 22 — реэкспорт публичного API.
3. **`src/sync/SyncManager.ts` — 485 → 339 строк.**
   - `syncRoutes.ts` 120 — карта маршрутов, `isSyncableEntityType`, `resolveSyncRoute`, `syncPathFor`;
   - `syncCompositionMark.ts` 26 — `COMPOSITION_OFFLINE_MEAL`, `compositionOfflineEntityId`, `isCompositionTripMark`;
   - `SyncManager.ts` 339 — класс очереди/автосинка, типы `SyncState`/`SyncRunResult`/`SyncOutcome` + реэкспорт.

Примечание: на момент старта файлы были больше, чем в «Фактах» задачи (`mockComposition` 585,
`mockCatalog` 587, `SyncManager` 485 вместо 549/528/456) — пересчёт перед работой.

### Проверки (после каждого из трёх шагов, все зелёные)
| Проверка | Результат |
|---|---|
| `npm run lint` | **0 errors, 489 warnings** (ratchet 489 не превышен, новых warning'ов нет) |
| `npm run typecheck` | **чисто** (`tsc --noEmit`, exit 0) |
| `npm run test` | **189 файлов / 1543 теста passed** (после каждого шага) |
| `npm run build` | **успешно** (`vite build`) |

### R8: строки до/после
| Файл | До | После |
|---|---:|---:|
| `src/api/mockComposition.ts` | 585 | **70** |
| `src/api/mockCatalog.ts` | 587 | **22** |
| `src/sync/SyncManager.ts` | 485 | **339** |

Все три ≤ 500 (жёсткий предел R8); до 300 доведены `mockComposition` и `mockCatalog`.
`SyncManager` 339 — класс + типы + реэкспорт, дальнейшее дробление класса без риска
смешения ответственности не делал (R8 допускает 300 как цель, приоритет — 500).

### Изменённые / новые файлы
- Изменены: `src/api/mockComposition.ts`, `src/api/mockCatalog.ts`, `src/sync/SyncManager.ts`,
  `tasks/oversized-files.md`.
- Новые: `src/api/mockCompositionTypes.ts`, `src/api/mockCompositionEdits.ts`,
  `src/api/mockCompositionPut.ts`, `src/api/mockCompositionResponse.ts`,
  `src/api/mockCatalogTypes.ts`, `src/api/mockCatalogHelpers.ts`, `src/api/mockProductRoutes.ts`,
  `src/api/mockRecipeRoutes.ts`, `src/sync/syncRoutes.ts`, `src/sync/syncCompositionMark.ts`.

### Что не сделано / не проверено
- Экранные файлы (`useMealCompositionModal`, `useTripDetail`, `ProductFormModal`,
  `MealCompositionModalView`, `RecipeEditorModal`, `TripsPage`) не трогались — по решению
  задачи они разбиваются вместе с переносом макетов (design-v2).
- E2E и backend не запускались; `provisions/**`, канбан и backend не менялись.
- В рабочем дереве параллельно есть непринадлежащие мне изменения (`backend/**`,
  `ARCHITECTURE.md`, `.dsh-kanban.json`) — не трогал.

## Результаты (заполнить при закрытии)
## Порядок с редизайном (решение 08.12.2026)
Редизайн переписывает экраны, поэтому декомпозиция экранных файлов идёт ВМЕСТЕ с ним:
- сначала backend (идёт сейчас, с редизайном не пересекается);
- затем фронт-файлы, которых редизайн не касается: `mockComposition`, `mockCatalog`, `SyncManager`, data-хуки;
- экранные файлы (`TripsPage`, `ProductFormModal`, `useTripDetail`, `useMealCompositionModal`,
  `RecipeEditorModal`, `MealCompositionModalView`) — в рамках переноса макетов: разбить на компоненты
  по новым макетам, затем наполнять UI. Отдельная декомпозиция до редизайна = двойная работа.
- Карточка: k757 (декомпозиция), связана с k739 (веб-экраны) и k743 (компоненты).

## [BOARD] Отчёт девелопера (backend)

Поток: `dev-backend` (саб-агент, без доступа к канбану). Задача: k757, backend-часть декомпозиции
oversized-файлов. Правила соблюдены: поведение и публичный API не менялись (чистый move),
коммитов/пушей нет, `provisions/**` и канбан не тронуты, текст других разделов этого файла
не правился.

### Строки до/после (backend)

| Файл | Было | Стало | Новые файлы |
|---|---:|---:|---|
| `service/IntegrationService.java` | 382 | **174** | `IntegrationSyncLauncher` 289 |
| `service/ProductService.java` | 435 | **310** | `ProductResponseMapper` 148, `ProductUsageChecker` 61 |
| `service/importcsv/RecipeCsvImportService.java` | 335 | **99** | `RecipeCsvRowMapper` 259 |
| `integration/RosstatEmisProvider.java` | 369 | **278** | `EmisPortalDownload` 148 |
| `service/PriceSyncService.java` | 337 | **299** | `EmisSnapshotLoader` 58, `SyncRunMetrics` 37 |

Все файлы ≤ 500 (R8 hard limit). `ProductService` 310 — на 10 строк выше цели 300: остальное —
чтение/фильтры страницы, запись и soft-delete; дробить дальше без потери связности не стал.

### Что именно вынесено
- `IntegrationService`: запуск синка, приём файла выгрузки, guard до чтения тела и граница
  `@Async` (`executePriceSync`/`executeUploadSync`) → `IntegrationSyncLauncher` (свой
  self-`ObjectProvider`, чтобы прокси Spring работал). В сервисе остались карточка интеграции
  (connect/disconnect/список) и журнал; публичные `syncPrices`/`uploadSnapshot`/
  `assertUploadCanStart` остались делегатами, старый 6-аргументный конструктор для unit-тестов
  сохранён (собирает launcher на месте).
- `ProductService`: сборка `ProductResponse` (пакетная и точечная) и `countByEmisCodes`/
  `emisSharedWithOthers` → `ProductResponseMapper`; проверки «продукт занят» (рецепты + ручные
  позиции похода, `usedIn` для 409) → `ProductUsageChecker`. Логика/сообщения/порядок проверок
  не менялись.
- `RecipeCsvImportService`: строка CSV → `RecipeRequest` (парсинг состава через
  `IngredientPhraseParser`/`IngredientMatcher`, единицы, тип приёма, порог 0.75) →
  `RecipeCsvRowMapper`; в сервисе остались `importRows`, records и построчная отчётность.
- `RosstatEmisProvider`: скачивание с портала (страница → CSRF-токен → POST-форма → потоковый
  разбор, диагностика 3xx/HTML) → `EmisPortalDownload`; в провайдере остались конфиг,
  `testConnection`, разбор загруженного файла и `parseSdmx`. `ANTIBOT_403` стал package-private
  (общий текст для обоих классов), публичный API провайдера не менялся.
- `PriceSyncService`: получение слепка (портал/файл) → `EmisSnapshotLoader`, метрики запуска →
  `SyncRunMetrics`; оркестрация, `statusOf`, `finalizeSyncLog` (REQUIRES_NEW) остались в сервисе.

### Проверки (команды и числа)
Все прогоны — из `backend/`, после `set -a; . ../.env; set +a`, через `cmd.exe /c "mvn ..."`.
Docker/PostgreSQL доступны — интеграционные тесты шли на Testcontainers.

| Шаг | Тесты |
|---|---|
| `mvn -B -o -q compile` (после каждого файла) | OK |
| IntegrationService | `IntegrationUploadTest` 6/6, `AsyncConfigTest` 2/2, `PriceSyncPayloadTest` 3/3 = **11/11** |
| ProductService | `ProductServiceTest` 2/2, `ProductPageQueryCountTest` 2/2, `ProductEmisBindingIntegrationTest` 4/4, `ConflictIntegrationTest` 3/3, `EmisSharedCountIntegrationTest` 5/5 = **16/16** |
| RecipeCsvImportService | `RecipeCsvImportTest` 7/7, `RecipeImportPipelineTest` 6/6 = **13/13** |
| RosstatEmisProvider | `RosstatEmisProviderTest` 20/20, `RosstatEmisProviderTransportTest` 8/8, `RosstatEmisProviderParsingTest` 9/9 = **37/37** |
| PriceSyncService | `PriceSyncPayloadTest` 3/3, `SyncLogServiceTest` 4/4, `IntegrationUploadTest` 6/6 = **13/13** |
| Полный backend-набор `mvn -B -o test -DforkCount=0` | **557 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS |

Примечание: `ProductServiceTest` — единственный тест, который пришлось поправить по DI:
вместо удалённых репозиториев он теперь собирает `ProductResponseMapper`/`ProductUsageChecker`
на тех же моках. Проверяемое поведение (allowlist сортировки, зажим size) не менялось.

### Документация
Обновлены только комментарии-ссылки на переехавшие методы: `AsyncConfig` (javadoc пула),
`PriceSyncService` (`executePriceSync`), `SyncLogService` (`startSyncLog`/`dispatch`) —
теперь ссылаются на `IntegrationSyncLauncher`. Новых MD не создавал.

### Что не проверено / осталось
- Новых тестов не добавлял: декомпозиция — чистый move, поведение покрыто существующими тестами
  (R2: слой теста = слой изменения; новых веток логики не появилось).
- `DevTripsInitializer` 325, `JsonLdRecipeImporter` 349, `SummaryService` 366, `TripService` 376,
  `LoginAttemptService` 321, `SyncLogService` 317, `AuthService` 303, `EmisUnit` 302,
  `RecipeService` 301 — не трогал (вне объёма этого прохода, все < 500).
- Фронтовая часть k757 — не мой объём (в дереве параллельно идут правки `src/api/mock*`,
  `src/sync/*` другого потока; их не касался).
- p95/бенчмарки не снимались: правки не про производительность.

### Изменённые файлы (backend)
`service/IntegrationService.java`, `service/IntegrationSyncLauncher.java` (новый),
`service/ProductService.java`, `service/ProductResponseMapper.java` (новый),
`service/ProductUsageChecker.java` (новый), `service/importcsv/RecipeCsvImportService.java`,
`service/importcsv/RecipeCsvRowMapper.java` (новый), `integration/RosstatEmisProvider.java`,
`integration/EmisPortalDownload.java` (новый), `service/PriceSyncService.java`,
`service/EmisSnapshotLoader.java` (новый), `service/SyncRunMetrics.java` (новый),
`test/.../service/ProductServiceTest.java` (DI), `config/AsyncConfig.java`,
`service/SyncLogService.java` (комментарии).

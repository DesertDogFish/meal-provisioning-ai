# Задача: декомпозиция oversized-файлов (R8)

Status: DONE
Closed: 2026-12-13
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

### Срез 3 (coder-a, 12.12.2026): офлайн-сохранение

**Важный факт до работы: `planCostOf` и `withCompositionTimeout` УЖЕ вынесены.**
Оба живут в `src/components/mealCompositionOffline.ts` (472 строки) вместе с
`applyLocalComposition`, `enqueueCompositionWrite`, `hasPendingComposition`, `isOfflineLikeError`,
`CompositionTimeoutError`, `forgetComposition`, `loadCompositionSnapshotMap` — хук их только импортирует.
Повторно выносить нечего: это была бы имитация работы.

**Что реально осталось в хуке:** тело `save` (строки ~560-640) — оркестрация, замкнутая на
8 сеттеров React (`setServer`, `setDrafts`, `setQueued`, `setSaveProblem`, …). Вынести её целиком
значит протащить в модуль весь API состояния — файл станет не чище, а размазаннее.

**Выношу решение, а не оркестрацию:** правило «прямой PUT или очередь» (`decideSaveRoute`) —
чистая функция от трёх флагов. Именно оно содержит тонкость из комментария k1651:
при офлайн-снимке ИЛИ недосланных правках прямой PUT затирает чужие онлайн-правки,
поэтому тем же телом пишем в очередь. Сеттеры остаются в хуке.

**Сделано: правило «прямой PUT или очередь» вынесено в чистую функцию + 4 теста.**

| файл | было | стало |
|---|---|---|
| `src/components/mealCompositionOffline.ts` | 472 | **498** |
| `src/components/mealCompositionOffline.saveRoute.test.ts` | — | **31** (новый, 4 теста) |
| `src/components/useMealCompositionModal.tsx` | 702 | **704** |

**Честно про счёт строк: хук НЕ уменьшился (702 → 704, +2).** Вынесено правило из 6 строк,
взамен добавились вызов `decideSaveRoute` и импорт. Выигрыш здесь не в строках, а в том, что
ветка «куда писать» стала проверяемой без рендера хука — раньше она проверялась только через
полный сценарий офлайн-сохранения.

**`planCostOf` и `withCompositionTimeout` выносить не пришлось: они уже были вынесены**
в `mealCompositionOffline.ts` (вместе с `applyLocalComposition`, `enqueueCompositionWrite`,
`hasPendingComposition`, `isOfflineLikeError`, `CompositionTimeoutError`, `forgetComposition`).
Хук их только импортирует — повторный вынос был бы имитацией работы.

**Почему не вынесено всё тело `save` (строки ~560-640):** это оркестрация, замкнутая на 8 сеттеров
React (`setServer`, `setDrafts`, `setExtraRows`, `setSubstitutes`, `setQueued`, `setOfflineNotice`,
`setSaveProblem`, `setSaving`). Вынос потребовал бы протащить в модуль весь API состояния —
файл стал бы не чище, а размазаннее. Правило вынесено, сеттеры остались в хуке.

**Тесты (4, `mealCompositionOffline.saveRoute.test.ts`)** на ветки, где ошибка тихо затирает
чужие онлайн-правки:
- свежий онлайн-снимок без очереди → `direct`;
- есть недосланные правки → `pending`;
- открыто офлайн, очередь пуста → `offline`;
- офлайн **важнее** очереди: база устарела в любом случае → `offline`.

### Гейты

- `npm run typecheck` — **0 ошибок**
- `npm run test` — **260 файлов / 2123 теста passed** (было 259/2119, +4 моих), 0 failed
- `npx eslint` — **0 errors**; 1 warning `import-x/order` (оставлен по решению оркестратора, H10)

### Остаток по R8 (лимит 500)

`useTripDetail.tsx` 899 · `useMealCompositionModal.tsx` 704 · `ProductFormModal.tsx` 618 ·
`SyncManager.ts` 589 · `tripStaging.ts` 565 · `TripsPage.tsx` 548.
### Срез 2 (coder-a, 12.12.2026): `useMealCompositionModal.tsx` 732

Выношу **модель строки состава** — чистый слой без состояния:
`fmtQty`, `ratioFromAmount`, `MEAL_TYPE_LABELS`, типы `DraftState`/`RowDraft`,
`effOf` (эффективное количество с учётом черновика) и `badgeOf` (бейдж состояния строки).

Почему это связный блок, а не кусок по строкам: все шесть — **чистые функции от одной строки
состава** (`CompositionItem & { draft?: RowDraft }`). Они не трогают ни состояние хука, ни сеть,
ни эффекты, и их можно проверить тестом без рендера компонента. `badgeOf` вообще зависел от
`effOf` только по ссылке — тащить его вместе логично.

Поведение не меняется: код переносится как есть, экспорт добавляется к старому файлу для
совместимости (импорты других модулей не ломаются).

**Сделано: модель строки состава вынесена. 732 → 702 строки, новый модуль 72 + 89 тестов.**

| файл | было | стало |
|---|---|---|
| `src/components/useMealCompositionModal.tsx` | 732 | **702** |
| `src/components/compositionRowModel.ts` | — | **72** (новый) |
| `src/components/compositionRowModel.test.ts` | — | **89** (новый, 14 тестов) |

**Что вынесено** (чистый слой без состояния): `MEAL_TYPE_LABELS`, `DraftState`, `RowDraft`,
`fmtQty`, `ratioFromAmount`, `effectiveAmountOf` (в старом файле — `effOf`), `badgeOf`.
Всё это — правила отображения одной строки состава; проверяются без рендера хука.

**Поведение не менялось**: функции перенесены как есть; старый файл реэкспортирует имена,
поэтому импорты других модулей не пострадали.

**Тесты (14 новых, `compositionRowModel.test.ts`)** фиксируют именно те правила, что легко
сломать при переносе:
- `EXCLUDED`/`REMOVED` → 0 (а не исходное количество);
- `RECIPE` → количество из рецепта, а не серверное (защита от регресса «Сбросить»);
- бейдж изменённой строки — «изменено», без множителя;
- строка-замена → «замена», а не направление;
- `fmtQty(null)` → «—», а `fmtQty(0)` → «0» (пусто ≠ ноль);
- `ratioFromAmount` при нулевом основании → 1, без деления на ноль.

### Гейты

- `npm run typecheck:all` — **0 ошибок**
- `npm run test` — **259 файлов / 2119 тестов passed** (было 258/2105, +14 моих), 0 failed
- `npx eslint` по трём файлам — **0 errors**, 1 warning `import-x/order`

**Про этот warning честно:** в HEAD у файла было **2 ошибки** — `max-lines` (631 > 500) и
`boundaries/dependencies` (components → offline). После среза — **0 errors**: файл стал 702
строкой (считаются без комментариев — под лимит ещё не встал) и лишняя зависимость границ
ушла вместе с вынесенным кодом. Оставшийся warning — порядок импортов `../offline` и `./`, где
`import-x/order` требует пустую строку между группами `parent` и `sibling`, но не даёт поставить
её внутри одной группы; оба состояния дают по одному предупреждению. Косметика, не влияет на код.

### Остаток по R8 (лимит 500)

`useTripDetail.tsx` 899 · `useMealCompositionModal.tsx` 702 · `ProductFormModal.tsx` 618 ·
`SyncManager.ts` 589 · `tripStaging.ts` 565 · `TripsPage.tsx` 548.
### k1687, срез 1: `useTripDetail.tsx`

**Сделано: вынесено авто-подтверждение стадий. 949 → 897 строк, новый модуль 112.**

| файл | было | стало |
|---|---|---|
| `src/pages/useTripDetail.tsx` | 949 | **897** |
| `src/pages/useStageApprovals.ts` | — | **112** (новый) |

**Что именно вынесено** (`useStageApprovals.ts`): `approvals`-очередь POST, `postApproval`,
`confirmTransition`, `invalidateApprovals`, `STAGE_ORDER`, флаг `approvalsStale`.
Это законченная ответственность «переход вперёд = подтверждение пройденной части»;
инварианты (toggle-эндпоинт, цепочка ①→③, behaviour без сети) перенесены **как есть**, поведение не менялось.

`approvalsStale` отдаётся наружу как ref: его переключает и загрузка данных хука
(свежий ответ сервера — снять, упавшая перечитка — поднять). Дублировать состояние не стали.

**Гейты:**
- `npm run typecheck:all` — **0 ошибок**
- `npm run test` — **258 файлов / 2105 тестов passed**, 0 failed
- `npx eslint` по обоим файлам — **0 errors**; 2 warnings предсуществующие (`dayDate` в `useTripDetail:430`)

**Паритет** — не применим: логика хука не влияет на разметку; экраны похода гейт не трогал.

**Найденная по дороге проблема:** `tools.ops_edit_file` на `src/pages/useTripDetail.tsx`
стабильно возвращает `ACCESS_DENIED` (os error 5) даже при верном `expectedRevision` — то же,
что в карточке **k1848**. Уточнение к k1848, которого там не было: при НЕсовпадающем `oldText`
плагин отдаёт `EDIT_CONFLICT`, при совпадающем — `ACCESS_DENIED`. То есть проверка текста идёт
первой, а отказ происходит на записи. Правка выполнена нативным `edit`, как и в других карточках.

**Остаток по R8 (лимит 500) — 5 файлов**, все frontend:
`useMealCompositionModal.tsx` 732, `ProductFormModal.tsx` 618, `SyncManager.ts` 589,
`tripStaging.ts` 565, `TripsPage.tsx` 548, плюс `useTripDetail.tsx` 897 (дальше — новые срезы).
`useTripDetail` не уложился в 500 за один заход: внутри остаются загрузка данных, чеки,
закупка и ручные позиции — это отдельные дочерние срезы.

## [BOARD] k1687 (coder-a, 12.12.2026) — план среза

**Вердикт: ЧАСТИЧНО.** Подзадачи 2 (SdmxStreamParser 429→145), 4 (MealCompositionService 366→208),
5 (EmisUnit 347→280), 7 (IngredientPhraseParser 317→276) сделаны ранее. На 12.12.2026 лимит R8 (500)
нарушают **5 файлов**:

| файл | строк |
|---|---|
| `src/pages/useTripDetail.tsx` | **949** |
| `src/components/useMealCompositionModal.tsx` | 732 |
| `src/components/ProductFormModal.tsx` | 618 |
| `src/sync/SyncManager.ts` | 589 |
| `src/utils/tripStaging.ts` | 565 |

**Срез этого захода: `useTripDetail.tsx` (самый крупный, 949 → цель ≤700).**

Выношу **авто-подтверждение стадий** (строки 150–222): `approvals`-очередь, `tripRef`,
`approvalsStale`, `invalidateApprovals`, `postApproval`, `confirmTransition`, `setActiveTab`.
Это законченная ответственность «переход вперёд = подтверждение пройденной части», связанная
с остальным хуком только через `api`, `setTrip`, `showError` и текущую стадию.

**Что НЕ выношу в этом срезе:** загрузку данных, чеки, закупку, ручные позиции — там высокая
связность, отдельные дочерние карточки.

**Поведение не меняется**: код переносится как есть, публичный API хука прежний.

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
### Срез 4 (coder-a2, 13.12.2026): стадия этапа из useTripDetail

| файл | было | стало |
|---|---|---|
| `src/pages/useTripDetail.tsx` | 892 | **816** |
| `src/pages/useTripStage.ts` | — | **71** (новый) |

Вынесен связный блок «стадия этапа» (stageState, activeTab, applyStage, 3 эффекта URL/миграции) в
`useTripStage(id)`; хук возвращает `activeTab, applyStage, searchParams, setSearchParams, stageResolved`.
Поведение не менялось: тесты - **288 файлов / 2248 тестов passed**, `npm run typecheck:all` - **0 ошибок**.

**R8 не достигнут:** 816 > 500. Следующие связные блоки: цены чеков (`commitChecksGrand`,
`commitCheckTotal`, `clearCheckPrice`), канал «взято»/факт (`toggleBought`, `commitActualQty`, `setAllBought`), `loadData`.
### Срез 5 (coder-a2, 13.12.2026): цены чеков из useTripDetail

| файл | было | стало |
|---|---|---|
| `src/pages/useTripDetail.tsx` | 816 | **674** |
| `src/pages/tripDetail/useCheckPriceActions.ts` | — | **180** (новый) |

Вынесены `commitChecksGrand`, `commitCheckTotal`, `clearCheckPrice` в `useCheckPriceActions(deps)`
(локальный стейдж + серверный PUT price-overrides + офлайн-очередь; 409-откат локальной записи сохранён).
Поведение не менялось: `npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

**R8 не достигнут:** 674 > 500. Осталось: канал «взято»/факт (`toggleBought`, `commitActualQty`, `setAllBought`), `loadData`.
### Срез 6 (coder-a2, 13.12.2026): «взято»/факт из useTripDetail

| файл | было | стало |
|---|---|---|
| `src/pages/useTripDetail.tsx` | 674 | **651** |
| `src/pages/tripDetail/useChecklistMarks.ts` | — | **56** (новый) |

Вынесены `toggleBought`, `commitActualQty`, `setAllBought` в `useChecklistMarks(deps)`
(перенос отметки по ingredientId — k1681; снятие отметки снимает и цену чека).
`npm run typecheck:all` — **0 ошибок**, `npm run test` — **288 файлов / 2248 passed**.

**R8 не достигнут:** 651 > 500. Осталось: `loadData` и остальные мутации.
### Срез 7 (coder-a2, 13.12.2026): загрузка данных из useTripDetail

| файл | было | стало |
|---|---|---|
| `src/pages/useTripDetail.tsx` | 651 | **585** |
| `src/pages/tripDetail/useTripLoadData.ts` | — | **118** (новый) |

Вынесен `loadData` в `useTripLoadData(deps)`: единый загрузчик бандла, защита от ответа старой
загрузки, кэш-флаги подтверждения (k332/P2), гидрация очереди (amounts/checksGrand).
`npm run typecheck:all` — **0 ошибок**, `npm run test` — **288 файлов / 2248 passed**.

**R8 не достигнут:** 585 > 500. Осталось ~86 строк: `reloadAfterConflict`, `commitAmountOverride`, `handleDeleteMeal`.
### Срез 8 (coder-a2, 13.12.2026): мутации - R8 ДОСТИГНУТ

| файл | было | стало |
|---|---|---|
| `src/pages/useTripDetail.tsx` | 585 | **492** (−93, < 500) |
| `src/pages/tripDetail/useTripMutations.tsx` | — | **148** (новый) |

Вынесены `handleDeleteMeal`, `commitAmountOverride`, `reloadAfterConflict`, `refreshManual`, `handleSortField`
в `useTripMutations(deps)`. `confirm` передаётся со страницы: второй `useConfirm` создал бы невидимый диалог
(поймано тестом `TripDetailPage.backgroundReload`). Тосты берутся контекстом внутри модуля.
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

**Итог по useTripDetail:** 892 → **492**, вынесено 6 модулей (`useTripStage` 71, `useCheckPriceActions` 180,
`useChecklistMarks` 56, `useTripLoadData` 118, `useTripMutations` 148).
### Срез 9 (coder-a2, 13.12.2026): useMealCompositionModal - модель сохранения

| файл | было | стало |
|---|---|---|
| `src/components/useMealCompositionModal.tsx` | 690 | **654** |
| `src/components/mealCompositionModel.ts` | — | **58** (новый) |

Вынесены чистые `buildPutBody` (тело PUT: позиции по черновикам + замены) и `buildBaseFromRows`
(базовый ответ для локального применения) без React-состояния.
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

**R8 не достигнут:** 654 > 500. Следующие блоки: `rows` (derive), `liveTotals`, `save` с `resolveFreeRows`/`affectedResetNames`.
### Срез 10 (coder-a2, 13.12.2026): rows (derive)

| файл | было | стало |
|---|---|---|
| `src/components/useMealCompositionModal.tsx` | 654 | **628** |
| `src/components/mealCompositionModel.ts` | 58 | **100** |

`deriveRows({ server, drafts, extraRows, substitutes, removedSubs })` добавлен в ТОТ ЖЕ модуль
(не новый файл - общая модель состава переиспользуется). useMemo в хуке стал одной строкой.
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

**R8 не достигнут:** 628 > 500. Следующие блоки: `liveTotals`, `save` с `resolveFreeRows`/`affectedResetNames`.
### Срез 11 (coder-a2, 13.12.2026): liveTotals

| файл | было | стало |
|---|---|---|
| `src/components/useMealCompositionModal.tsx` | 628 | **611** |
| `src/components/mealCompositionModel.ts` | 100 | **117** |

`liveTotalsOf({ server, rows, prices })` - в том же модуле модели (переиспользование, не новый файл):
ккал/вес по черновику, план по прайсам похода или серверный с пометкой planUnknown (k581).
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

**R8 не достигнут:** 611 > 500. Следующий блок: `save` с `resolveFreeRows`/`affectedResetNames`.
### Срез 12 (coder-a2, 13.12.2026): affectedResetNames

| файл | было | стало |
|---|---|---|
| `src/components/useMealCompositionModal.tsx` | 611 | **590** |
| `src/components/mealCompositionModel.ts` | 117 | **150** |

`affectedResetNamesFor({ drafts, substitutes, tripId, server, extraRows })` - в модуль модели
(переиспользует те же `loadActualPrices/loadBought/loadActualQty`, без копии логики).
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

**R8 не достигнут:** 590 > 500. Осталось: `save` (с `resolveFreeRows`) - ~90 строк.
### Срезы 13-15 (coder-a2, 13.12.2026): Чеки и строки состава - R8 ДОСТИГНУТ

| файл | было | стало |
|---|---|---|
| `src/components/useMealCompositionModal.tsx` | 590 | **499** (< 500) |
| `src/components/mealCompositionModel.ts` | 150 | **282** |

Вынесены: `resolveFreeRowsFor` (заведение свободных продуктов админом), `createRowActions`
(`onQuantityChange`, `toggleExclude`, `resetRow`, `removeExtra`, `setDraft`); тип `ExtraRow` унифицирован
с хуком (переиспользование типа, не копия). `npm run typecheck:all` - **0 ошибок**, `npm run test` - **288/2248 passed**.

`save` целиком НЕ выносился: оно замыкает ~30 привязок хука, и цель R8 (<500) достигнута без него -
дальнейший вынос дал бы риск поведения без пользы для лимита.
### Срез 16 (coder-a2, 13.12.2026): ProductFormModal - форматтеры цен

| файл | было | стало |
|---|---|---|
| `src/components/ProductFormModal.tsx` | 618 | **569** |
| `src/components/productPriceFormat.ts` | — | **65** (новый) |

Вынесены чистые `normalizeProduct`, `SHORT_MONTHS`, `PricePoint`, `toPricePoints`, `unitWord`,
`formatPrice`, `describePricePeriod`, `describePricePoints`; компонент импортирует их обратно.
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

**R8 не достигнут:** 569 > 500. Осталось ~69 строк: блоки формы/графика в самом компоненте.
### Срез 17 (coder-a2, 13.12.2026): ProductFormModal - handleSave (R8 ДОСТИГНУТ)

| файл | было | стало |
|---|---|---|
| `src/components/ProductFormModal.tsx` | 569 | **498** (< 500) |
| `src/components/productFormSave.ts` | — | **116** (новый) |

`createProductSave(deps)` - валидация обязательных полей, PUT/POST продукта, установка цены, тосты.
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

### Срез 18 (coder-a2, 13.12.2026): SyncManager - разбор сбоя и повтор (R8 ДОСТИГНУТ)

| файл | было | стало |
|---|---|---|
| `src/sync/SyncManager.ts` | 589 | **494** (< 500) |
| `src/sync/syncFailure.ts` | — | **115** (новый) |
| `src/sync/retryPolicy.ts` | 91 | **107** |

Вынесены `handleSyncItemFailure` (+ `recordStuck`, `isGoneError`, `describeFailure`) в `syncFailure.ts`;
`withSyncRetry` - в `retryPolicy.ts` (там же политика ретраев; `replayBackoff.ts` оставлен чистым
модулем пауз, чтобы его мок в тестах не ломался). `npm run typecheck:all` - **0 ошибок**,
`npm run test` - **288 файлов / 2248 passed**.
### Срез 19 (coder-a2, 13.12.2026): TripsPage - прогресс карточек (R8 ДОСТИГНУТ)

| файл | было | стало |
|---|---|---|
| `src/pages/TripsPage.tsx` | 578 | **465** (< 500) |
| `src/pages/tripsProgress.ts` | — | **126** (новый) |

Вынесены `hydrateBoughtBounded` (+ константа параллельности), `STAGE_META`, `buildProgressMap`, `TripProgress`.
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

Остаток k1687: `src/components/RecipeEditorModal.tsx` (507).
### Срез 21 (coder-a2, 13.12.2026): mockTripsPart1 - trip-роуты

| файл | было | стало |
|---|---|---|
| `src/api/mockTripsPart1.ts` | 545 | **526** |
| `src/api/mockTripsRoutes.ts` | — | **31** (новый) |

Вынесена ветка `PUT /trips/:id/days/:dayId` (`handleDayPeoplePut`) - единственная цельными отвечающая
ветка в 426-строчной функции. `npm run typecheck:all` - **0 ошибок**, `npm run test` - **288/2248 passed**.

**R8 не достигнут:** 526 > 500. Файл - одна функция с переплетёнными mock-роутами; нужен групповой
разнос (состав приёма → mockTripsMeals), это отдельный срез с планом.
### Срез 22 (coder-a2, 13.12.2026): RecipeEditorModal - предпросмотр итогов (R8 ДОСТИГНУТ)

| файл | было | стало |
|---|---|---|
| `src/components/RecipeEditorModal.tsx` | 507 | **496** (< 500) |
| `src/components/recipeEditorModel.ts` | — | **28** (новый) |

`previewTotals({ rows, baseServings, productById, parseAmount })` - чистый расчёт ккал/граммов на порцию.
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.
### Срез 23 (coder-a2, 13.12.2026): mockTripsPart1 - групповой разнос приёмов (R8 ДОСТИГНУТ)

| файл | было | стало |
|---|---|---|
| `src/api/mockTripsPart1.ts` | 526 | **417** (< 500) |
| `src/api/mockTripsMeals.ts` | — | **144** (новый) |

Вынесен весь блок приёмов дня (`handleMealsRoutes` + `isMealsRoute`, `TripsMealBody`) и `MEALS_BATCH_LIMIT`;
в исходном файле остался ре-экспорт константы - дубля нет. `npm run typecheck:all` - **0 ошибок**,
`npm run test` - **288 файлов / 2248 passed**.
### Срез 24 (coder-a2, 13.12.2026): TripService - сборка ответов (R8 ДОСТИГНУТ)

| файл | было | стало |
|---|---|---|
| `backend/src/main/java/com/provision/service/TripService.java` | 531 | **482** (< 500) |
| `backend/src/main/java/com/provision/service/TripResponseMapper.java` | — | **72** (новый) |

Статический маппер без состояния: репозиторий подмен передаётся аргументом, поэтому конструктор
TripService и тесты не менялись. Maven (5 классов): **23 теста, 0 падений, BUILD SUCCESS**.

### Цель R8 по активному дереву ДОСТИГНУТА (coder-a2, 13.12.2026)

Полный скан `src/**` + `backend/**` (1085 файлов `.ts/.tsx/.js/.mjs/.java`, `git ls-files | xargs wc -l`):
файлов > 500 строк - **0**; максимум - `backend/.../TripService.java` 482.
Последние два: `SettingsWebView.behavior.test.tsx` 527 → **497** (`settingsTestHarness.tsx` 41),
`catalogSync.test.ts` 509 → **434** (`catalogSyncFixtures.ts` 91); полный прогон - **288 файлов / 2248 passed**.
### Срез 20 (coder-a2, 13.12.2026): tripStaging - локальный слой стейджа (R8 ДОСТИГНУТ)

| файл | было | стало |
|---|---|---|
| `src/utils/tripStaging.ts` | 565 | **499** (< 500) |
| `src/utils/tripStagingLocal.ts` | — | **77** (новый) |

Вынесены цены/исключения/замены, ключи, `readJson`/`writeJson`, `notify`, `STAGE_EVENT`; `tripStaging`
ре-экспортирует их (`export *`), поэтому 60+ внешних импортов не менялись. Общая логика не копировалась.
`npm run typecheck:all` - **0 ошибок**, `npm run test` - **288 файлов / 2248 passed**.

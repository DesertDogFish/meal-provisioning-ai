# Задача: импорт рецептов из источников — состав и картинка (k694)

Status: IN_PROGRESS
Created: 2026-12-08
Closed:
Источник: карточка k694 / поручение оркестратора. Исходный файл
`tasks/recipe-import-sources.md` был закрыт и перенесён в `tasks/done/`, поэтому для k694
он заведён заново (файлы в `tasks/done/` не редактируются).

## Требования (k694, backend-first)

1. Источник рецепта: URL/провайдер, картинка, состав с количествами и единицами.
2. Парсинг JSON-LD/микроразметки schema.org/Recipe: название, ингредиенты
   (строка → количество/единица/продукт), инструкции, image.
3. Привязка ингредиентов к каталогу: fuzzy-матч + ручное разрешение неоднозначных
   (существующий flow), unresolved — в очередь разбора, не терять.
4. API: `POST /recipes/import` (URL) → черновик рецепта + отчёт сопоставления;
   хранение источника в рецепте.
5. Тесты: JSON-LD happy path, без картинки, дубли ингредиентов, unresolved-очередь,
   повторный импорт.

## Ограничения
- Без commit/push; `provisions/**` и канбан не трогать.
- Ничего не публиковать в каталог в обход approve (тамбур — единственный вход).

## Результаты (заполнить при закрытии)
## [BOARD] Отчёт (k968) — 08.12.2026

Поток: `dev-backend` (саб-агент, без доступа к канбану). Коммитов нет; фронт,
`provisions/**` и канбан не трогал.

### 1. Миграция
`V54__product_image_url.sql`: `ALTER TABLE ingredients ADD COLUMN IF NOT EXISTS image_url VARCHAR(2048)`.
**Отклонение от формулировки задачи:** таблица называется `ingredients`, а не `products` —
в API сущность называется Product, но физически это `ingredients` (одна таблица для глобального
каталога и trip-снепшотов). Колонка добавлена туда же, где живёт продукт, иначе картинка не
доехала бы до снепшотов похода.

### 2. Поля (аддитивно)
- `Ingredient.imageUrl` (`image_url`, 2048, nullable).
- `ProductRequest.imageUrl`: `@Size(max = 2048)` + `@Pattern("^https?://\\S+$|^$")` —
  только http(s) или пусто.
- `ProductResponse.imageUrl` (в конце record), `ProductResponseMapper` пробрасывает.
- `ProductService`: `normalizeImageUrl` — trim, пусто → null («снять картинку»), проверка схемы
  и длины продублирована в сервисе (его зовут не только из HTTP: импорт/тесты).
- `TripCatalogSnapshotService.createIngredientCopy` копирует `imageUrl` — иначе в походе
  картинки бы не было.

**Позиции закупки:** `ShoppingItemResponse` отдаёт только `ingredientId/name/unit/amount` и
прочие расчётные поля — картинки продукта там нет и не было, UI закупки её не рисует. Ничего не
добавлял (иначе поле-пустышка в контракте).

### 3. Найден и исправлен реальный баг (не связан с картинками)
Тест «список отдаёт imageUrl» упал **500 NPE**: `ProductService.getProducts` делал
`emisByCode.get(i.getEmisCode())`, где `emisByCode = Map.of()` для страницы без привязок ЕМИСС,
а `Map.of()` не принимает `null`-ключ → NPE у любого продукта без `emis_code`.
Исправлено null-guard'ом (`i.getEmisCode() == null ? null : emisByCode.get(...)`) + комментарий.
Раньше не ловилось, потому что тесты списка гоняли продукты с привязкой; список с хотя бы одним
непривязанным продуктом в проде отдавал бы 500.

### 4. Тесты: `ProductImageIntegrationTest` (новый, 5 кейсов)
| Кейс | Проверка |
|---|---|
| создание с картинкой | 201, `imageUrl` в ответе и в `ingredients.image_url` |
| создание без картинки | 201, `imageUrl = null` |
| обновление | поставили картинку → 200 с URL; пустая строка → `null` и в ответе, и в БД |
| невалидные URL | `ftp://…`, `not-a-url`, строка >2048 → **400**, продукт не создан |
| список продуктов | `GET /admin/products?query=…` отдаёт `imageUrl` |

### 5. Проверки
| Команда | Результат |
|---|---|
| `mvn -B -o test -DforkCount=0` (полный backend, Testcontainers) | **629 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS (+5 к 624) |
| `npm run typecheck` | **EXIT=0** (0 ошибок) |

### Что не проверено / осталось
- Фронт не трогал: карточка продукта в UI поле пока не рисует (отдельный фронт-срез).
- Загрузка файла картинки (media_asset) не делалась — только URL, как у рецептов (V52).
- Legacy `IngredientResponse`/`IngredientRequest` (`/admin/ingredients`) не расширял: задача
  про Product*; если понадобится паритет — отдельным маленьким срезом.

### Файлы
- `backend/src/main/resources/db/migration/V54__product_image_url.sql` (новый)
- `backend/src/main/java/com/provision/entity/Ingredient.java`
- `backend/src/main/java/com/provision/dto/product/ProductRequest.java`, `ProductResponse.java`
- `backend/src/main/java/com/provision/service/ProductService.java` (imageUrl + фикс NPE списка)
- `backend/src/main/java/com/provision/service/ProductResponseMapper.java`
- `backend/src/main/java/com/provision/service/TripCatalogSnapshotService.java`
- `backend/src/test/java/com/provision/integration/ProductImageIntegrationTest.java` (новый)
- `backend/README.md`, `tasks/recipe-import-sources.md` (этот отчёт)

## [BOARD] Отчёт (k694)

Поток: `dev-backend` (саб-агент, без доступа к канбану). Дата: 08.12.2026.
Объём: backend-часть. Фронт-UI, `provisions/**` и канбан не трогал; коммитов нет.

### Что уже было и что добавлено

Конвейер «страница → тамбур → approve → каталог» существовал (`RecipeImportService`,
`JsonLdRecipeImporter`, `IngredientPhraseParser/Matcher`, алиасы). k694 закрывает пробелы,
на которых терялись данные:

1. **Картинка (было: не хранилась вообще).** `schema.org/Recipe.image` теперь разбирается
   в трёх формах, встречающихся на сайтах: строка, массив, `ImageObject{url}`. Поле
   `imageUrl` добавлено в `ImportedRecipe`, `StagingRecipe`, `Recipe`, `RecipeResponse`,
   `StagingRecipeResponse`, `RecipeRequest`; миграция **V52** — `recipes.image_url` и
   `staging_recipes.image_url` (VARCHAR(2048), nullable). При approve картинка переезжает
   из тамбура в рецепт вместе с `sourceUrl/sourceName`, снепшот похода её копирует,
   `GET /recipes/{id}` её отдаёт. Файловое хранилище (`media_asset`) — не делал: у рецептов
   нет пайплайна загрузки файлов, ссылки достаточно и она честно отражает источник.
2. **Черновик + отчёт сопоставления: `POST /api/v1/admin/recipes/import`** (`{url}`).
   Синхронно скачивает страницу, парсит JSON-LD, матчит состав и кладёт черновик в тамбур,
   а в ответе отдаёт: `status` (`queued`/`duplicate`/`failed`), `stagingId`,
   `importStatus`, `name`, `imageUrl`, `sourceUrl/sourceId/sourceName`, `steps`,
   `matched[{line, ingredientId, ingredientName, unit, amount, vague}]`,
   `unresolved[{line, reason}]`, `warnings`. Ничего не публикует — approve остаётся отдельным.
   Старый пачечный `POST /api/v1/admin/import/recipes` не менялся.
3. **Очередь разбора не теряется.** Несматченные строки (не разобрана; продукт не найден;
   fuzzy ниже порога 0.75) теперь пишутся не только в `parseWarnings`, но и отдельным
   списком `suggestedIngredients.unresolved[{line, reason}]` в тамбуре — он виден в
   `GET /api/v1/admin/staging/{id}` и в отчёте импорта. Публикация в каталог не происходит
   автоматически: разбор остаётся ручным (существующий resolution flow работает по
   рецептам каталога, его не дублировал).
4. **Дубли состава.** Повторная строка того же продукта (например, «соль» дважды) раньше
   дала бы два `recipe_ingredients` и уронила approve на уникальном индексе. Теперь
   позиции объединяются по `ingredientId` (количества складываются, если оба числа
   известны и в одной единице; иначе количество = null), в `warnings` пишется
   «Дубль в составе … объединён».
5. **Повторный импорт** того же URL: `status=duplicate`, возвращается существующий
   `stagingId`, страница **повторно не качается** (`findFirstBySourceUrlOrderByIdDesc`),
   второй строки в тамбуре не появляется.

### Тесты

| Класс | Что держит | Результат |
|---|---|---|
| `JsonLdRecipeImporterTest` (+3 кейса: LD-14/15/16) | image строкой, массивом и `ImageObject`, отсутствие image → null и рецепт пригоден | **16/16** |
| `RecipeDraftImportIntegrationTest` (новый) | happy path с картинкой и шагами; без картинки; image-массив/объект; unresolved в очереди и в `GET /admin/staging/{id}`; дубль строк объединён; повторный импорт → `duplicate` и `verify(fetcher, times(1))`; approve переносит картинку и источник в рецепт (`GET /recipes/{id}`); не-http URL → 400 | **8/8** |
| `RecipeImportPipelineTest` (существующий) | конвейер тамбур → approve не сломан | **6/6** |

### Проверки

| Команда | Результат |
|---|---|
| `mvn -B -o test -DforkCount=0` (полный backend, Testcontainers) | **605 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS (+11 к 594) |
| `npm run typecheck` | **EXIT=0** |

### Что не проверено / осталось
- UI: экран импорта по URL, показ картинки в карточке, кнопка «в очередь разбора» —
  вне backend-потока (`src/**` не менялся, фронт-тесты/lint не гонял).
- `media_asset` для рецептов (загрузка файла картинки) — нет пайплайна; сейчас только URL.
- Автоматическое разрешение unresolved-строк из тамбура в каталог не делал: это ручной
  разбор; существующий resolution flow по approved-рецептам не трогал.
- Живые сайты не качал (тесты с подменённым `PoliteFetcher`); robots/лимиты — существующий
  `PoliteFetcher`, без изменений.

### Изменённые/новые файлы
- `backend/src/main/resources/db/migration/V52__recipe_image_url.sql` (новый)
- `backend/src/main/java/com/provision/integration/importer/ImportedRecipe.java` (+imageUrl, совместимый конструктор)
- `backend/src/main/java/com/provision/integration/importer/JsonLdRecipeImporter.java` (разбор image)
- `backend/src/main/java/com/provision/entity/Recipe.java`, `entity/StagingRecipe.java` (+imageUrl)
- `backend/src/main/java/com/provision/dto/recipe/RecipeResponse.java`, `dto/recipe/RecipeRequest.java`,
  `dto/staging/StagingRecipeResponse.java` (+imageUrl)
- `backend/src/main/java/com/provision/service/RecipeService.java` (create/update/ответ),
  `service/StagingService.java` (approve/ответ), `service/TripCatalogSnapshotService.java` (копия)
- `backend/src/main/java/com/provision/service/importcsv/RecipeImportService.java` (image, unresolved, дубли, `importDraft`)
- `backend/src/main/java/com/provision/repository/StagingRecipeRepository.java` (поиск по URL)
- `backend/src/main/java/com/provision/controller/RecipeDraftController.java` (новый)
- `backend/src/test/java/com/provision/unit/importer/JsonLdRecipeImporterTest.java` (+3)
- `backend/src/test/java/com/provision/integration/RecipeDraftImportIntegrationTest.java` (новый)
- `backend/README.md`, `tasks/recipe-import-sources.md` (этот файл)

## [BOARD] Отчёт (k694 UI) — 08.12.2026

### Сделано
- Кнопка **«Импорт по ссылке»** в шапке «Блюд» (admin) → модалка: URL,
  валидация http(s), `POST /admin/recipes/import` (JSON `{url}`), loading.
- Экран отчёта: `matched` (продукт/единица/количество, флаг «нечётко»),
  `unresolved` (строка/причина), `warnings`; `duplicate` — «Этот URL уже
  импортирован»; `failed` — причина из warnings; ссылка «Источник».
- Карточка блюда: `imageUrl` через `RecipeThumbnail` (при ошибке загрузки —
  инициалы, без битого `img`), ссылка `sourceUrl` рядом с бейджем источника.
- Редактор: поле «Ссылка на картинку» (уходит в payload `imageUrl`), превью,
  read-only ссылка «Источник»; `EditableRecipe` расширен `imageUrl/sourceUrl`.
- Mock: `POST /admin/recipes/import` — queued/duplicate/failed, matched/
  unresolved/warnings, imageUrl; повторный URL не создаёт черновик.

### Тесты
- `RecipeUrlImportModal.test.tsx` (4): успех (matched/unresolved/warnings/
  источник), duplicate, failed, невалидный URL без отправки.
- `RecipeThumbnail.test.tsx` (2): картинка и fallback на инициалы при onError.
- `mockRecipeImport.test.ts` (3): успех, duplicate, 400 для не-http URL.

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **205 файлов / 1641 тест** (+9) |
| build | **успешно** |

### Файлы
`src/types/index.ts`, `src/components/RecipeUrlImportModal.tsx` (+test),
`RecipeThumbnail.tsx` (+test), `RecipeEditorModal.tsx`, `recipeEditorHelpers.ts`,
`src/pages/RecipesPageView.tsx`, `src/api/mockRecipeImport.ts` (+test), `mockServer.ts`.

### Ограничения
- Отдельного e2e нет: сценарий покрыт компонентными тестами.
- Approve черновика из модалки не запускается — тамбур и approve остаются
  отдельным существующим потоком (как в backend-отчёте).
- Картинка только URL (без загрузки файла) — как в backend k694.

## [BOARD] Отчёт (k968 UI) — 08.12.2026

### Сделано
- `ProductThumb`: превью **32×32, radius 8** с fallback-инициалами; битая
  ссылка заменяется инициалами, битого `img` не остаётся.
- Таблица продуктов: превью перед названием, ячейка резервирует 32px;
  строка не меняет высоту.
- Форма продукта: поле «Ссылка на картинку», превью, валидация http(s)
  (`utils/url.ts`), `imageUrl` в payload create/update.
- Выбор продукта: `CustomSelect` поддерживает `imageUrl` в опциях — маленькое
  превью (20×20) в списке и триггере; прокинуто в редактор состава блюда,
  `MealCompositionModalView` (2 селекта) и «Доп. закупку».
- Mock: `imageUrl` в ответе продукта + демо-картинка у `ing1` («Гречка»).

### Замер строки (Chromium, /products, mock)
Playwright DOM-замер первых 5 строк: **высота 61px у всех**, превью **32×32**.
`ROWS=[{h:61,thumb:{w:32,h:32}} ×5]` — строка не сдвинулась.

### Тесты
- `ProductThumb.test.tsx` (4): картинка 32/radius 8, fallback по `onError`,
  инициалы без ссылки, валидация URL (http(s) только).
- `ProductTable.test.tsx` (+1): картинка в строке, fallback у остальных,
  резерв 32px; порядок строк обновлён под инициалы в textContent.
- `ProductFormModal.test.tsx` (+2): http(s)-ссылка в payload; не-http
  отклоняется без запроса.

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **207 файлов / 1656 тестов** (+7) |
| build | **успешно** |

### Файлы
`src/components/ProductThumb.tsx` (+test), `ProductTable.tsx` (+test),
`ProductFormModal.tsx` (+test), `CustomSelect.tsx`, `RecipeIngredientsEditor.tsx`,
`MealCompositionModalView.tsx`, `ManualItemsModal.tsx`, `src/types/index.ts`,
`src/utils/url.ts`, `src/data/mockIngredients.ts`, `src/api/mockProductRoutes.ts`.

### Ограничения
- E2E-тест не добавлен; замер строки сделан разовым DOM-прогоном (числа выше).
## Срез 12.12.2026 (k1695, coder-b2): картинка источника в отчёте импорта

**Вердикт:** карточка в основном сделана (backend k694/k968, UI), но в UI не хватало ОДНОГО требуемого пункта:
`imageUrl` приезжал в отчёте `POST /admin/recipes/import` и был объявлен в типе `RecipeDraftReport`, но экран отчёта его не показывал.

- `RecipeUrlImportModal`: картинка черновика через существующий `RecipeThumbnail` (fallback-инициалы, битый URL не оставляет `img`), `data-testid="recipe-import-image"`.
- Тесты: успешный импорт проверяет `img[src]`; новый кейс «без картинки источника блок не рисуется».
- Прогон: `RecipeUrlImportModal.test.tsx` **5/5**; `npm test` **266 файлов / 2158 тестов**; typecheck OK; eslint 0 errors.

### Итог по карточке (k1695, 12.12.2026)
**Закрыто:** импорт по URL целиком по требованиям 1-5:
- источник (URL/провайдер), картинка, состав с количествами и единицами;
- парсинг JSON-LD schema.org/Recipe (image строкой/массивом/ImageObject);
- привязка к каталогу (fuzzy + ручное разрешение), unresolved в очередь разбора;
- API `POST /admin/recipes/import` → черновик в тамбуре + отчёт сопоставления, источник хранится;
- тесты: happy path, без картинки, дубли, unresolved, повторный импорт; UI-модалка показывает
  matched/unresolved/warnings/источник/картинку.

**Осталось (осознанно, не дыры):**
1. Approve черновика прямо из модалки импорта — тамбур и approve остаются отдельным потоком.
2. Загрузка файла картинки (`media_asset`) для рецептов — сейчас только URL источника, пайплайна загрузки нет.

**Можно ли закрывать:** да, как «импорт по URL с составом и картинкой готов». Оба остатка — отдельные будущие срезы; в текущем срезе дыр нет.

- Превью в выборе появляется только при наличии `imageUrl` в опции; старые
  локальные кэши без поля показывают инициалы.

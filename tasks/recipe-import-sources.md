# Задача: импорт рецептов из источников — состав и картинка (k694)

Status: IN PROGRESS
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

# Задача: категории блюд как сущность + чистка дублей по регистру

Status: IN_PROGRESS
Created: 2026-12-07
Closed:
Источник: решения владельца 07.12.2026 (обсуждение витрины блюд) — «категории в сущность
надо будет, а заодно пофиксить что сейчас категории дублируются в разном кейсе при тех же
буквах». «Любимые» — отдельное обсуждение, сюда не входит.

## Цель
Превратить `Recipe.category` (строка) в нормальную сущность `recipe_categories` с
картинкой, убрать дубли по регистру и заложить основу для витрины каталога блюд.

## Факты (проверено в коде 07.12.2026)
- `Recipe.category` — `@Column(name="category", length=40) String` (`entity/Recipe.java:29-30`).
- `RecipeRepository.findByCategory(String)` — фильтр по точной строке.
- В сидах ровно 7 значений, все в ВЕРХНЕМ регистре:
  `КАШИ`, `ВТОРОЕ`, `ВЫПЕЧКА`, `БУТЕРБРОДЫ`, `СУПЫ`, `ПЕРЕКУСЫ`, `НАПИТКИ`
  (`V3__seed_catalog.sql`, `V18__seed_catalog_ext_recipes.sql`).
- **Источник дублей — ввод**: `RecipeEditorModal.tsx:146` отправляет `category.trim()`
  без нормализации регистра. «Выпечка» и «ВЫПЕЧКА» станут разными категориями.
- Отображение: `humanizeCategory` (`src/utils/text.ts:56`) приводит регистр только на экране —
  то есть система уже знает о проблеме, но чинит её в последний момент.
- Таблица `product_categories` относится к **продуктам**, блюд не касается.
- Миграция `V48` свободна (последняя — `V47__catalog_soft_delete.sql`).

## Подзадачи
- [ ] 1. **Миграция `V48__recipe_categories.sql`**: таблица `recipe_categories`
      (`id`, `name` UNIQUE, `slug` UNIQUE, `image_id` nullable, `sort_order`);
      у `recipes` — `category_id` FK. Бэкфилл: 7 существующих значений → записи;
      `upper(trim(category))` как ключ слияния, чтобы дубли склеились.
      Приёмка: после миграции `SELECT count(*) FROM recipe_categories` = 7;
      ни один рецепт не потерял категорию.
- [ ] 2. **Сущность + репозиторий + сервис**: `RecipeCategory` (Entity), репозиторий,
      эндпоинты `GET /api/v1/recipe-categories`. `Recipe.category` → `category_id`.
      Приёмка: интеграционный тест — фильтр рецептов по `categoryId`.
- [ ] 3. **Нормализация на входе**: при создании/изменении рецепта категория ищется
      по `slug`/нормализованному имени (case-insensitive), а не создаётся как новая строка.
      Приёмка: RED-тест — «Выпечка» и «ВЫПЕЧКА» дают одну запись в БД.
- [ ] 4. **Контракт API**: `RecipeResponse.category` (строка) сохраняется как
      deprecated-алиас; добавляется `categoryId` + `categoryName`. Фронт переводится
      на id. Приёмка: контрактные тесты, фронт не падает на старом поле.
- [ ] 5. **Картинка категории**: поле `image_id` заложено, но **не заполняется** —
      реализация `media_assets` отдельной задачей (см. `recipe-image-sources.md`).
      Приёмка: `image_id` nullable, UI категорий работает без картинок.
- [ ] 6. **Обновить `humanizeCategory`** — после переезда на сущность становится не нужен
      для хранения, остаётся только для печати. Приёмка: нет вызовов, влияющих на данные.

## Что НЕ входит
- **«Любимые» блюда** — отдельное обсуждение (личные для каждого пользователя).
  Решение владельца перенесено туда, чтобы не мешать две темы.
- Генерация и загрузка картинок — отдельная задача `media_assets`.
- Переделка витрины каталога блюд — после этой задачи, отдельным файлом.

## Заметки
- Код не писать до подтверждения владельцем объёма.
- Порядок миграций: `V48` (эта задача), затем `V49` под `media_assets`.

## Результаты (заполнить при закрытии)
## [BOARD] Отчёт (k698)

Поток: `dev-backend` (саб-агент, без доступа к канбану). Дата: 08.12.2026, HEAD `84a4e6dc`.
Объём: backend-first — миграция, сущность, чтение категорий, сохранение через `categoryId`
с легаси-строкой в API. `provisions/**` и канбан не тронуты, коммитов нет.

### 1. Миграция V51 (`V51__recipe_categories.sql`)
Номер V51: V48/V49/V50 уже заняты (`recipes_category_partial_index`, soft-delete).

- `recipe_categories (id, name VARCHAR(40), slug, image_id BIGINT NULL, sort_order, created_at)`;
  уникальность по регистру — `uq_recipe_categories_name_lower (lower(name))` + `uq_recipe_categories_slug`
  (`slug = lower(name)`; транслитерация кириллицы — отдельная задача). `image_id` заложен под
  `media_assets` и намеренно не заполняется (п.5 задачи).
- `recipes.category_id BIGINT REFERENCES recipe_categories(id)` + `idx_recipes_category_id`.
- **Бэкфилл:** 7 сидовых значений → строки справочника; ключ слияния — `upper(btrim(category))`,
  каноническое написание — самое частое, при равенстве — с минимальным `id` (детерминированно);
  `sort_order` 1..7 по алфавиту; затем `UPDATE recipes SET category_id` для всех непустых категорий.
- **`recipes.category` не удаляю** (по правилам `skills/db-migration`: DROP COLUMN только с явным
  подтверждением): колонка остаётся легаси-зеркалом для старого API, офлайн-синка и фильтров
  `findWithFilters`/`findCatalogIdPage`; сервис держит её в синхроне при каждой записи.
- Миграция rerun-safe: всё `IF NOT EXISTS`, `INSERT ... ON CONFLICT DO NOTHING`, UPDATE только
  `category_id IS NULL`; блокирующих операций на больших таблицах нет (ADD COLUMN без дефолта,
  индексы на новой таблице).

### 2. Сущность, репозиторий, сервис, эндпоинт
- `entity/RecipeCategory`, `repository/RecipeCategoryRepository` (`findByNameIgnoreCase`, `maxSortOrder`).
- `service/RecipeCategoryService`: список, `get(id)`, `resolve(category, categoryId)`; нормализация
  входа — поиск без учёта регистра, неизвестная строка создаётся (прежний UX ручного ввода),
  гонка двух вставок ловится `DataIntegrityViolationException` → повторный поиск.
- `GET /api/v1/recipe-categories` (`RecipeCategoryController`) — `[{id,name,slug,imageId,sortOrder}]`.
- `Recipe`: добавлена `@ManyToOne recipeCategory` (`category_id`, LAZY); во все читающие запросы
  каталога/похода добавлен `LEFT JOIN FETCH r.recipeCategory`, чтобы не ловить N+1 при сериализации.
- `RecipeService.create/update`: `categoryId` главнее строки; строка ищется без учёта регистра;
  легаси-колонка заполняется каноническим именем категории; снепшот похода копирует связь.
- Фильтр каталога: `?categoryId=` (оба режима — легаси-массив и `?page=`) резолвится в имя и идёт
  по легаси-колонке (она в синхроне), `?category=` работает как раньше; неизвестный id → 404.

### 3. Контракт API и фронт-типы
- `RecipeResponse`: `category` сохранён (deprecated-алиас), добавлены `categoryId` и `categoryName`
  (аддитивно; старые клиенты не ломаются). `RecipeRequest`: добавлен `categoryId` в конец записи;
  прежние 7- и 9-аргументные конструкторы сохранены — существующие вызовы не правились.
- `src/types/index.ts`: у `Recipe` добавлены `categoryId?`/`categoryName?` как optional (UI не
  трогал, `normalizeRecipe` не менял). `src/api/mockCatalogTypes.ts`: `categoryId` исключён из
  наследования `Recipe` в `CatalogRequestBody` (там строковый id категории ПРОДУКТА).
- **Расхождение mock (осознанно, вне объёма):** mock по-прежнему не принимает числовой `categoryId`
  рецепта и не отдаёт `categoryId`/`categoryName` (у него нет справочника категорий); поля во
  фронт-типе optional, поэтому UI и тесты не падают. Паритет mock — отдельная задача.

### 4. Тесты
| Класс | Что держит | Результат |
|---|---|---|
| `RecipeCategoryMigrationTest` | после миграции 7 категорий и `slug=lower(name)`; ни один рецепт не потерял `category_id`; зеркало совпадает со справочником; БД не даёт вставить «выпечка» второй раз; повторный бэкфилл не создаёт дублей и не рвёт связь | **4/4** |
| `RecipeCategoryIntegrationTest` | `GET /recipe-categories` (7, поля, порядок); легаси-строка «Выпечка» → существующая «ВЫПЕЧКА», ответ с `categoryId`; `categoryId` главнее строки; неизвестный id → 404 без создания рецепта; новая категория «Десерты»/«десерты» — одна запись; PUT меняет категорию и зеркало; фильтр `?categoryId=`/`?category=`/`?page=&categoryId=` даёт тот же набор; рецепт без категории — оба поля null | **8/8** |

### 5. Проверки
| Команда | Результат |
|---|---|
| `mvn -B -o test -DforkCount=0` (полный backend, Testcontainers) | **575 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS (+12 тестов к 563) |
| `npm run typecheck` | **EXIT=0** |
| `npm test` | **192 файла / 1593 теста passed** |
| `npm run lint` | **EXIT=0**, 0 errors, 489 warnings (ratchet не превышен) |
В полном прогоне также прошли `FlywayUpgradeIntegrationTest` (миграция с прежней схемы) и
`SnapshotIsolationIntegrationTest` — V51 не ломает апгрейд существующей БД.

### Что не проверено / ограничения
- E2E и фронт-UI не трогал (перенос фронта на `categoryId` — отдельная задача/редизайн).
- Миграция проверена на пустой БД и на апгрейде (Flyway upgrade test), но не на копии
  прод-объёма: `recipes` там небольшая, ADD COLUMN nullable — мгновенный, индексы на новой таблице.
- CRUD самих категорий (создание/переименование/удаление админом) не делал: по задаче категории
  создаются миграцией и неявно при сохранении рецепта; `image_id` пуст (media_assets — отдельно).
- `humanizeCategory` на фронте не трогал (п.6 задачи): после переезда на сущность он влияет только
  на печать, а UI в этом потоке вне объёма.

### Изменённые / новые файлы
- **новые:** `db/migration/V51__recipe_categories.sql`, `entity/RecipeCategory.java`,
  `dto/recipe/RecipeCategoryDto.java`, `repository/RecipeCategoryRepository.java`,
  `service/RecipeCategoryService.java`, `controller/RecipeCategoryController.java`,
  `test/.../RecipeCategoryMigrationTest.java`, `test/.../RecipeCategoryIntegrationTest.java`
- **изменены:** `entity/Recipe.java`, `dto/recipe/RecipeRequest.java`, `dto/recipe/RecipeResponse.java`,
  `repository/RecipeRepository.java`, `service/RecipeService.java`, `service/TripCatalogSnapshotService.java`,
  `controller/RecipeController.java`, `backend/README.md`, `ARCHITECTURE.md`, `src/types/index.ts`,
  `src/api/mockCatalogTypes.ts`, `tasks/recipe-categories.md` (этот отчёт)

## [BOARD] Отчёт (k837) — 08.12.2026

### Сделано
- `src/api/recipeCategories.ts`: `getRecipeCategories()` → `GET /recipe-categories`,
  нормализация `{id,name}`, сортировка, **дедуп по имени без учёта регистра**.
- `RecipeEditorModal`: вместо свободного ввода — `<select>` из справочника
  (`categoryId` + `category` в payload); legacy-рецепт без id предвыбирает категорию
  по имени; карточка блюда показывает `categoryName`.
- `useRecipesPage`: категории грузятся из справочника (офлайн-fallback — из рецептов);
  фильтр хранит **id категории**, матчинг `recipeMatchesCategory` (id, иначе имя
  без регистра); выбранная категория больше не сбрасывается при перезагрузке.
- `RecipesPageView`: опции фильтра строятся из `{id,name}`, значение — id.
- mock: `GET /recipe-categories` (справочник), `POST/PUT /admin/recipes` принимают
  `categoryId`, ответ содержит `categoryId/categoryName`; для сидов id выводится
  из имени, поэтому фильтр по id работает и на старых данных.

### Тесты
- `RecipeEditorModal.test.tsx`: выбор из справочника → payload `categoryId: 2`,
  `category: 'Каши'`; legacy-рецепт `category: 'Супы'` → предвыбран id 1.
- `src/api/recipeCategories.test.ts` (3): справочник без дублей по регистру;
  создание с `categoryId` отдаёт id/name; матчинг по id и fallback по имени.

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **196 файлов / 1611 тестов** (+3) |
| build | **успешно** |

### Файлы
`src/api/recipeCategories.ts`, `src/utils/recipeCategories.ts`, `src/types/index.ts`,
`src/pages/useRecipesPage.tsx`, `src/pages/RecipesPageView.tsx`,
`src/components/RecipeEditorModal.tsx`, `src/components/recipeEditorHelpers.ts`,
`src/components/RecipeEditorModal.test.tsx`, `src/data/mockRecipeCategories.ts`,
`src/api/mockServer.ts`, `src/api/mockRecipeRoutes.ts`, `src/api/recipeCategories.test.ts`.

### Ограничения
- E2E-кейс не добавлял: фильтр категорий — `CustomSelect` (не нативный select),
  сценарий требует кликов по портальному меню; покрыто unit-тестами.
- Backend не трогал; используется уже существующий `GET /recipe-categories`.

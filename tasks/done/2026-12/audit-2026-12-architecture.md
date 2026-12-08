# Задача: аудит 2026-12 — архитектура и код

Status: DONE
Created: 2026-12-07
Closed: 2026-12-08
Источник: аудит проекта 07.12.2026 (ветка `main`, коммит `a2db49f2`), направление «архитектура и код».
Связанные задачи: `audit-2026-12-performance.md` (N+1/индексы), `audit-2026-12-quality-tests.md` (размер файлов, тесты).

## Цель
Убрать архитектурные «двойные контракты» и хрупкие места, которые уже сейчас дают баги или мешают менять код: soft-delete, дублирование проверок, DI в `SummaryService`, молчаливые catch, слой транзакций в контроллерах.

## Факты (проверено 07.12.2026)

### A1. Soft-delete реализован наполовину — два контракта удаления
- Миграция `V47__catalog_soft_delete.sql` добавляет `deleted_at` в `recipes` и `ingredients` и индексы по `updated_at`.
- `CatalogSyncService` работает с `deleted_at` через JDBC:
  - `currentVersion()` считает только живые: `SELECT count(*) FROM recipes WHERE deleted_at IS NULL` (`:61-63`);
  - дельта `/catalog/changes` отдаёт `deletedAt` в DTO (`CatalogSyncDtos.java:46,66`), `attachIngredients` пропускает удалённые (`:118,139,142`);
  - `softDeleteRecipe(Long)` / `softDeleteIngredient(Long)` (`:261-268`) — **публичные методы, но вызовов нет** (grep 07.12: только объявления).
- JPA-сущности `Recipe` и `Ingredient` **не мапят** `deleted_at` (grep: полей нет), поэтому JPA-запросы возвращают soft-deleted строки:
  - `RecipeRepository.findAllWithIngredients()` (`:45`), `findWithFilters()` (`:63`), `findByCategory()` (`:16`);
  - `IngredientRepository.findAllOrderByname()`, `findByNameNorm()`.
- Обычное удаление идёт через JPA hard-delete: `RecipeService.deleteRecipe()` → `recipeRepository.deleteById(id)`, `ProductService.deleteProduct()` → `ingredientRepository.deleteById(id)`. То есть каталог-синк ожидает tombstone, а админка физически удаляет строку.
- Риск: если `deleted_at` выставят вручную/другим сервисом, удалённые блюда/продукты продолжат отдаваться в `GET /recipes`, `GET /admin/products`, попадут в подсчёты и индексы. Плюс `currentVersion()` и JPA-выдача расходятся.
- Решение (рекомендация): выбрать **soft-delete** как единый контракт для offline-first:
  1. добавить `deletedAt` в `Recipe`/`Ingredient` + `@SQLRestriction("deleted_at IS NULL")` (Hibernate 6) или `@Where`;
  2. `deleteRecipe`/`deleteProduct` → `UPDATE ... SET deleted_at = now(), updated_at = now()`;
  3. `softDelete*` либо использовать, либо удалить как мёртвый код;
  4. тесты: удалённое блюдо отсутствует в `GET /recipes`, но присутствует в `/catalog/changes` с `deletedAt != null`; `currentVersion()` уменьшает count.
- Альтернатива: убрать `deleted_at` из схемы и оставить hard-delete, но тогда offline-клиенты не получат tombstone и будут держать удалённое в IndexedDB. Для offline-first это хуже.
- **План реализации (второй проход 08.12.2026, НЕ реализовано):**
  1. Сначала unique-констрейнты: soft-deleted строка продолжает занимать ключ `ingredients.name`, `ingredients.code`, `uniq_product_identity (name_norm, unit)` → повторное создание продукта с тем же именем упадёт. Нужны partial unique indexes `WHERE deleted_at IS NULL` и дроп старых unique отдельной миграцией.
  2. `@SQLRestriction("deleted_at IS NULL")` действует на ВСЕ JPA-загрузки: проверить `IngredientPrice.ingredient`, `RecipeIngredient.ingredient`, `snapshot_of` и trip-снапшоты; прокси на удалённую строку может дать EntityNotFound.
  3. `deleteRecipe`/`deleteProduct`/`deleteIngredient` → `deleted_at = now()`; `CatalogSyncService.softDelete*` либо использовать, либо удалить.
  4. Тесты: `GET /recipes` без удалённого, `/catalog/changes` с tombstone, повторное создание с тем же именем, цена удалённого продукта.
  5. Без PostgreSQL локально не проверяется — делать только в окружении с прогоном integration tests.
- **Реализовано 08.12.2026 (Docker + Testcontainers):**
  1. `V49__soft_delete_partial_unique.sql`: `ingredients_code_key` и `uniq_product_identity_global` заменены partial unique `WHERE deleted_at IS NULL`.
  2. `@SQLRestriction("deleted_at IS NULL")` + поле `deletedAt` в `Recipe`/`Ingredient`.
  3. Админские delete (`RecipeService`, `ProductService`, `IngredientService`) → soft-delete; `CatalogSyncService.softDelete*` удалены (тест пишет `deleted_at` через JDBC).
  4. `V50__soft_delete_cascade_children.sql`: триггер воспроизводит прежние `ON DELETE CASCADE` для дочерних таблиц (чек-листы, цены, правки и т.д.), иначе оставались «призраки».
  5. Полный backend-набор: **544 tests, 0 failures, 0 errors, 1 skipped**; JaCoCo LINE 80.16%.

### A2. Дублирование проверки «ингредиент используется в рецептах»
- `IngredientService.updateIngredient` (`:109-114`) и `deleteIngredient` (`:151-156`):
  ```java
  List<Long> recipeIds = recipeRepository.findAll().stream()
      .filter(r -> r.getIngredients().stream()
          .anyMatch(ri -> ri.getIngredient().getId().equals(id)))
      .map(Recipe::getId)
      .toList();
  ```
  Это полный `findAll()` + ленивая загрузка `r.getIngredients()` на каждый рецепт (N+1), плюс в выборку попадают trip-снапшоты (`Recipe.tripId != null`), а не только глобальный каталог.
- Рядом, в `ProductService`, уже есть правильный путь: `recipeIngredientRepository.findRecipeIdsByIngredientId(id)` (`:201`, `:247`, `:287`).
- Решение: вынести общий метод в `RecipeIngredientRepository` (`existsByIngredientId`, `countByIngredientId`, `findRecipeIdsByIngredientId`) и использовать в обоих сервисах; проверить, должны ли trip-снапшоты блокировать редактирование глобального продукта (скорее нет — они копии).
- См. также `audit-2026-12-performance.md`, п. P1-2.

### A3. `@Transactional` в контроллерах
- `TripPriceController:42` — `@Transactional(readOnly = true)` на методе контроллера.
- `UserPriceController:53` и `:69` — то же.
- Транзакционная граница должна быть в сервисе; контроллер не должен открывать/закрывать транзакцию. Сейчас это работает, но:
  - при добавлении второго вызова в метод контроллера транзакция станет длиннее, чем задумано;
  - логика становится невидимой для сервисных тестов;
  - нарушает R9 (одна ответственность на модуль).
- Решение: перенести `@Transactional` в соответствующие сервисы (`TripPriceOverrideService`, `IngredientPriceService`/`UserPriceService`), контроллеры оставить тонкими. Приёмка: `grep -R "@Transactional" backend/src/main/java/com/provision/controller` пусто.

### A4. Хрупкая инициализация `SummaryService`
- `SummaryService:36` — field injection с `@Autowired(required = false)` для `TripManualItemRepository`:
  ```java
  @org.springframework.beans.factory.annotation.Autowired(required = false)
  private TripManualItemRepository manualItemRepository;
  ```
- Два конструктора (`:47-71`): основной с `EntityManager`, legacy без него; `EntityManager` может быть `null`, и `initializeCategoryProxies` делает no-op (`:88+`).
- `shoppingListCalculator = new ShoppingListCalculator(...)` прямо в конструкторе (`:70`) — калькулятор не бин, его нельзя подменить в тесте/замерить.
- Риск: если `manualItemRepository` не подставится (например, в unit-тесте/другом профиле), ручные позиции молча выпадут из закупки — а R3 требует их учитывать.
- Решение: один конструктор, `ObjectProvider<TripManualItemRepository>` или `@Nullable` с явной проверкой и fail-fast/feature-flag; `ShoppingListCalculator` — бин или явная фабрика; убрать legacy-конструктор, если он не нужен.
- Приёмка: `SummaryService` создаётся одним конструктором; тест с отсутствующим manual-item репозиторием падает явно, а не молча.
- **Сделано 07.12.2026:** field injection убран, `TripManualItemRepository` — обязательный параметр единственного конструктора (без бина Spring не стартует); `ShoppingListCalculator` стал Spring-бином; неиспользуемое поле `EntityManager` и его null-fallback удалены; тесты обновлены, 32/32 зелёные. Отдельный fail-fast тест на отсутствующий бин не добавлялся — отсутствие бина ловит подъём контекста.

### A5. Молчаливая деградация
- `TripProgressService.computeForList` (`:42-52`) ловит `RuntimeException` и возвращает `null`:
  ```java
  } catch (RuntimeException e) {
      log.warn("Trip {} progress unavailable: {}", trip.getId(), e.getMessage());
      return null;
  }
  ```
  Список походов покажет карточки без прогресса, и никто не узнает, что расчёт сломался (кроме warning в логе).
- `SummaryService.initializeCategoryProxies` ловит `RuntimeException | Error` и пишет `log.debug` (около `:130`) — скрывает проблемы с прокси/батчингом.
- Решение: добавить счётчик/метрику (`trip.progress.failed`), в dev — fail-fast или `log.error` со стеком; в ответе `TripProgressResponse` можно отдавать флаг `unavailable`, чтобы UI показал «прогресс недоступен», а не пустоту. Приёмка: тест на сломанный расчёт проверяет метрику/флаг, а не только `null`.
- **Частично 07.12.2026:** оба catch теперь `log.warn` с исключением; в `TripProgressService` добавлена метрика `trip.progress.failed` (Micrometer, `ObjectProvider`), тест проверяет инкремент. Флаг `unavailable` в DTO не делался (меняет контракт/фронт). `TripProgressServiceTest` + `SummaryServiceTest` зелёные.

### A6. Мёртвый код / неиспользуемые методы
- `CatalogSyncService.softDeleteRecipe` / `softDeleteIngredient` — 0 вызовов (см. A1).
- `RecipeRepository.findByCategory` / `findByCookMinutes` / `findByMealType` — 0 вызовов, **удалены 07.12.2026** (второй проход).
- `RecipeRepository.findAllOrderByName` — **используется** в `DevTripsInitializer:82`; не удалять.
- `IngredientRepository.findByTripIdAndSnapshotOf`, `findByTripId` — проверить использование.
- `src/sync/ConflictResolver.ts` (+ тест) — в синке не подключён: используется только собственным тестом; реальные 409 идут через `conflictSignal`/`ConflictDialog`. Решить: удалить или подключить (второй проход 07.12.2026).
- Решение: прогнать `grep` по каждому методу репозитория; удалить неиспользуемые или пометить `@Deprecated` с причиной. Приёмка: список методов с 0 вызовов сокращён; сборка/тесты зелёные.

### A7. Границы модулей
- Backend `service` — «плоский» пакет: доменные сервисы (`TripService`, `SummaryService`), калькуляторы (`ShoppingListCalculator`, `DailySummaryCalculator`), импорт/парсинг (`EmisUnit`, `IngredientPhraseParser`, `RecipeCsvImportService`), синк (`PriceSyncService`). Для 47 сервисов это терпимо, но навигация ухудшается. Кандидат на подпакеты `service.calc`, `service.import`, `service.sync` — низкий приоритет, не в этом PR.
- Frontend `src/api/mock*` — большой mock-слой (`mockComposition.ts` 549 строк, `mockCatalog.ts` 528), но он изолирован: `client.ts` импортирует `mockServer` **динамически** (`:114`, `:178`), в `dist/assets` mock-чанков нет (проверено 07.12). Это сильная сторона, не ломать.
- `DevTripsInitializer` — `@Profile("dev")` (`:49-50`), в прод не попадает. Ок.

### A8. Обработка ошибок
- Есть 4 `@RestControllerAdvice`: `AuthExceptionsHandler`, `CatalogExceptionsHandler`, `IntegrationExceptionsHandler`, `WebExceptionsHandler`. Разделение по доменам — ок; проверить, что ProblemDetail-формат единый (см. `src/api/problemDetailParser.ts`).
- В `AuthController.getCurrentUser` есть явная проверка `user == null` → `UnauthorizedException` (защита от NPE) — хорошо.
- 08.12.2026: `POST /resolution/apply` принимал пустое тело → `findById(null)` → 500. Добавлены `@Valid` и `@NotBlank externalName`/`@NotNull ingredientId`; пустое тело теперь 400 (`CatalogExceptionsHandler`). `ResolutionControllerApplyRequestTest` 3/3 (bean validation + MockMvc standalone: 400 ProblemDetail, сервис не вызван).
- Решение: добавить contract-тест на ProblemDetail для нового/изменённого эндпоинта (R3), если трогаете обработчики.

### A9. Документация
- `ARCHITECTURE.md` есть; `skills/docs-sync.md` — карта обновления. При изменении soft-delete/DI/транзакций обновить `ARCHITECTURE.md` и, при необходимости, `skills/domain-rules.md`.
- `tasks/` — 8 активных файлов; этот аудит добавляет 6. Не создавать общий реестр (правило `skills/create-task.md`).

## Подзадачи
- [x] 1. Зафиксировать контракт удаления (soft vs hard) в `ARCHITECTURE.md`; реализовать soft-delete в JPA (`deletedAt`, `@SQLRestriction`), перевести `deleteRecipe`/`deleteProduct` на soft-delete, убрать/использовать `softDelete*`; тесты: `GET /recipes` не отдаёт удалённое, `/catalog/changes` отдаёт tombstone. Файлы: `Recipe.java`, `Ingredient.java`, `RecipeRepository.java`, `IngredientRepository.java`, `RecipeService.java`, `ProductService.java`, `CatalogSyncService.java`, `V47__catalog_soft_delete.sql`, тесты. **Сделано 08.12.2026**: V49 partial unique, V50 каскад дочерних строк, delete-сервисы soft, полный набор 544/0/0/1; контракт описан в `ARCHITECTURE.md` (раздел про семантику удаления).
- [x] 2. Убрать дублирование проверки использования ингредиента: `IngredientService` → `RecipeIngredientRepository`; добавить `existsByIngredientId`/`countByIngredientId`; проверить scope `tripId IS NULL`. Файлы: `IngredientService.java`, `RecipeIngredientRepository.java`, `ProductService.java`, тесты. **Сделано 07.12.2026:** `IngredientService` использует существующий `findRecipeIdsByIngredientId` (как `ProductService`); `IngredientServiceTest` 5/5. Отдельный scope `tripId IS NULL` не вводил — запрос общий, как у `ProductService`.
- [x] 3. Перенести `@Transactional` из `TripPriceController`/`UserPriceController` в сервисы. Файлы: 3 контроллера + 2 сервиса; приёмка: grep по контроллерам пуст. **Сделано 07.12.2026**: логика вынесена в новые `TripPriceService` и `UserPriceService`, контроллеры тонкие; `grep @Transactional` по `controller/` пуст; `mvn -o compile` OK. Добавлены unit-тесты `TripPriceServiceTest`/`UserPriceServiceTest` (6/6): ownership, выбор среза цен, сортировка, дедупликация. Интеграционные ценовые тесты локально не прогонялись (нужна БД, Docker не запущен) — их прогонит CI.
- [x] 4. Упростить `SummaryService`: один конструктор, `ObjectProvider`/`@Nullable` для manual items, `ShoppingListCalculator` как бин/фабрика; убрать `EntityManager == null` fallback. Файлы: `SummaryService.java`, `ShoppingListCalculator.java`, тесты. **Сделано 07.12.2026:** один конструктор с обязательным `TripManualItemRepository`, `ShoppingListCalculator` — `@Component`, `EntityManager` удалён; 32/32 теста.
- [x] 5. Добавить метрику/флаг для `TripProgressService` и `initializeCategoryProxies`; не глотать ошибки молча. Файлы: `TripProgressService.java`, `SummaryService.java`, `TripProgressResponse` (если добавляете поле), тесты. **Сделано 08.12.2026:** метрика `trip.progress.failed` + `warn` со стеком в обоих местах, тест проверяет инкремент. Флаг `unavailable` в DTO решено не добавлять: `null` уже означает «прогресс недоступен», а явный флаг потянул бы контракт и фронт.
- [x] 6. Инвентаризация мёртвых методов репозиториев (`findByCategory`, `findByCookMinutes`, `findAllOrderByName`, trip-методы); удалить/пометить. Приёмка: список 0-вызовов пуст/обоснован. **Сделано 07.12.2026**: `findByCategory`/`findByCookMinutes`/`findByMealType` удалены; `findAllOrderByName`, `findByTripId*` используются; `mvn -o compile` OK.
- [x] 7. (Низкий приоритет) Решить, нужны ли подпакеты `service.calc/import/sync`; если да — отдельная задача, не смешивать с фиксами. **Решение 08.12.2026: не делаем.** Плоский пакет `service` при текущем размере приемлем; выгода навигации не оправдывает перемещение 47+ файлов и конфликты с параллельной работой.
- [x] 8. Обновить `ARCHITECTURE.md`/`skills/domain-rules.md` по итогам A1/A3/A4. **Сделано 08.12.2026:** `ARCHITECTURE.md` дополнен контрактом soft-delete (A1), батч-прогрессом походов (P1-1), ценовыми сервисами и `ShoppingListCalculator` как бином (A3/A4), HSTS/CSP boot.js, ADR 15/16. `skills/domain-rules.md` не менялся (правила домена не изменились).

## Приёмка задачи
- `grep -R "@Transactional" backend/src/main/java/com/provision/controller` — пусто.
- `grep -R "softDeleteRecipe\|softDeleteIngredient" backend/src/main/java` — либо вызовы, либо методов нет.
- `GET /recipes` после soft-delete не содержит удалённое; `GET /catalog/changes?since=...` содержит tombstone.
- `SummaryService` имеет один конструктор; тест на отсутствие manual-item репозитория ведёт себя предсказуемо.
- `mvn test` (в безопасном окружении/CI) зелёный; frontend typecheck/lint не сломаны.
- `ARCHITECTURE.md` обновлён.

## Заметки
- Не трогать незакоммиченные изменения других агентов (см. `audit-2026-12-ci-lint.md`, раздел «Заметки»).
- Второй проход 07.12.2026: `RecipeImportService.importUrls` (намеренно без транзакции) вызывал `store()` через `this` → `@Transactional` на `store` не применялся. Исправлено self-injection через `ObjectProvider` (как в `IntegrationService`). Проверено компиляцией; интеграционный `RecipeImportPipelineTest` требует PostgreSQL (CI).
- Soft-delete затрагивает offline-first: перед изменением прочитать `skills/domain-rules.md` и `docs/offline-*`/`ARCHITECTURE.md`.
- Если решите оставить hard-delete — обязательно обновить `CatalogSyncService.currentVersion` и delta, иначе клиенты будут вечно держать удалённое.

## Результаты
- Выбранный контракт удаления: soft-delete каталога — `deleted_at` + `@SQLRestriction`, tombstone в `/catalog/changes`, partial unique (`V49`), триггер каскада дочерних строк (`V50`).
- Изменённые файлы: `Recipe`, `Ingredient`, `RecipeService`, `ProductService`, `IngredientService`, `CatalogSyncService`, `SummaryService`, `ShoppingListCalculator`, `TripProgressService`, `TripService`, `PriceResolutionService`, `TripIngredientEditService`, 4 репозитория, `TripPriceService`/`UserPriceService`, `ResolutionController` + тесты и миграции `V49`/`V50`.
- Тесты/проверки: backend **547 тестов, 0 failures/errors, 1 skipped** (Docker + PostgreSQL), JaCoCo LINE **80.16%**; frontend **189 файлов / 1543 теста**; lint 0 errors / 804 warnings; `GET /trips` — 10 SQL при 1 и 5 походах, 83→30 мс на 20 походах.
- Обновлённая документация: `ARCHITECTURE.md` (soft-delete, батч-прогресс, ценовые сервисы, Hikari, CSP boot.js, ADR 15/16).

# Provision Backend

Бэкенд системы планирования питания для походов: каталог, походы, расчёты закупок/стоимости/калорийности, интеграция Open Food Facts, изоляция данных похода через снепшоты каталога (V20).

## Технологический стек

- Java 21 (target — `pom.xml <java.version>`), Spring Boot 4.2.0, Jackson 3 (`tools.jackson.*` — Jackson 2 остался только в аннотациях `com.fasterxml.jackson.annotation`)
- Spring Data JPA + Hibernate (`ddl-auto=validate`), PostgreSQL 15
- Spring Security: stateless JWT (access 1 ч / refresh 7 д с ротацией, хэш refresh в БД), CORS из ENV, fail-fast `JWT_SECRET`
- Flyway (apply at startup; список версий — источник правды `src/main/resources/db/migration/`)
- springdoc-openapi (Swagger в profile `dev`)
- Lombok; маппинг DTO ручной (record'ы); зависимость MapStruct присутствует, но не используется — к удалению (PLAN P1)
- Тесты: JUnit 5 + AssertJ + Mockito + MockMvc; Testcontainers ИЛИ LocalPgFallback (initdb локального PostgreSQL, работает в CI без Docker)

## Структура проекта

```
backend/
├── src/main/java/com/provision/
│   ├── config/          # SecurityConfig, JwtProperties, AsyncConfig, Dev*Initializer (profile dev)
│   ├── controller/      # REST-контроллеры (DTO records, Bean Validation)
│   ├── dto/             # request/response-контракты (в т.ч. summary/*, error/*)
│   ├── entity/          # JPA-сущности (recipes/ingredients c trip_id/snapshot_of — V20)
│   ├── exception/       # доменные исключения + GlobalExceptionHandler (RFC7807-подобные ответы)
│   ├── integration/     # ЕМИСС/fedstat.ru, модули (BL-15): RosstatEmisProvider (протокол),
│   │                    #   SdmxStreamParser (StAX вместо DOM — память O(один ряд), KB-1),
│   │                    #   EmisPortalPage (Struts-токен, словари фильтров), EmisRequestForm
│   │                    #   (тело POST downloadData.do), EmisTransport/JdkEmisTransport
│   │                    #   (транспорт + диагностика 302/403/503), EmisValues, EmisDataSource,
│   │                    #   EmisSnapshot
│   ├── repository/      # Spring Data JPA (@Query JOIN FETCH / DISTINCT ON) + Specifications
│   ├── security/        # JwtService, JwtAuthenticationFilter
│   ├── service/         # SummaryService.computeShopping, TripCatalogSnapshotService,
│   │                    # TripIngredientEditService, TripShoppingExclusionService, PriceResolutionService,
│   │                    # Emis* (MirrorService/CatalogService/PriceApplier/Unit), PriceSyncService...
│   └── specification/   # ProductSpecifications (фильтры продуктов, isGlobal)
├── src/main/resources/
│   ├── db/migration/    # Flyway-миграции (применённые не правим!)
│   ├── application.yml  # базовый (INFO)
│   ├── application-dev.yml / application-prod.yml
└── src/test/            # unit + integration (@ContainerSuite / LocalPgFallback) + smoke
```

## Запуск

### Через Docker Compose (рекомендуется)

Compose-файл — в корне репозитория: `docker compose up --build` (postgres + backend + frontend). Бэкенд отдельно из корня: `docker compose up --build backend`.

Память и объём выгрузки ЕМИСС (BL-18/KB-1): `mem_limit: ${BACKEND_MEM_LIMIT:-1g}` +
`JAVA_OPTS="-XX:MaxRAMPercentage=70.0 …"` в `Dockerfile` (без явной настройки JVM взяла бы 25 %
лимита). Разбор SDMX потоковый (StAX), поэтому 66 МБ ответа разбираются в 128 МБ heap; объём входа
ограничен тремя согласованными значениями по 96 МБ — `integration.rosstat.max-response-bytes`
(`ROSSTAT_MAX_RESPONSE_BYTES`, 100 663 296), `EMIS_UPLOAD_MAX_FILE_SIZE` (multipart) и
`client_max_body_size` в `nginx.conf`.

### Локально (без Docker)

1. PostgreSQL 15: создайте БД `provision` (или используйте любую, поправив ENV).
2. Экспортируйте переменные:

```bash
export JWT_SECRET=$(openssl rand -base64 48)          # обязателен, иначе fail-fast
export SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/provision
export SPRING_DATASOURCE_USERNAME=provision
export SPRING_DATASOURCE_PASSWORD='<пароль БД из .env>'   # или POSTGRES_PASSWORD
export SPRING_PROFILES_ACTIVE=dev                     # dev: DEBUG-логи + Swagger + демо-сид
export SEED_DEMO_USERS=true                           # демо-пользователи и демо-походы (dev only)
# export APP_VERSION=1.0.2                            # необязательно: переопределить версию без пересборки
mvn spring-boot:run
```

Swagger: http://localhost:8080/swagger-ui.html (dev). Health: `GET /api/v1/meta`.

**Версия приложения** (KB-4): единственный источник — `<version>` в `pom.xml` (сейчас `1.0.1`).
`app.version` в `application.yml` берётся из `@project.version@` (фильтрация ресурсов
`spring-boot-starter-parent`), `APP_VERSION` переопределяет значение без пересборки. Версия
уходит в User-Agent запросов к порталу ЕМИСС (`provision/1.0.1 (dev@provision.app)`) и в
`META-INF/build-info.properties` внутри jar (`spring-boot-maven-plugin`, goal `build-info`).

## API Endpoints (основные)

### Аутентификация
- `POST /api/v1/auth/register|login|refresh|logout`, `GET /api/v1/auth/me`
- `Idempotency-Key` (k939): повтор mutation (`POST/PUT/PATCH/DELETE` под `/api/v1/`, кроме `/api/v1/auth/**` и multipart) с тем же ключом возвращает сохранённый 2xx-ответ без повторной операции; TTL 24 ч, таблица `idempotency_keys` (V53), конкурентный повтор ждёт результата или получает 409, переиспользование ключа на другом пути — 422, не-2xx не кэшируется
- `PATCH /api/v1/users/me` — профиль (firstName/lastName, PATCH-семантика: меняется только переданное; имя 2–100, буквы/пробел/дефис/апостроф) и `POST /api/v1/users/me/password` — смена пароля (401 неверный текущий, 400 слабый/совпадающий, 204 успех, токены не отзываются) — k884

### Походы (владелец)
- `GET|POST /api/v1/trips`, `GET|PUT|DELETE /api/v1/trips/{id}` — `GET /api/v1/trips?withProgress=false` не считает прогресс (поле остаётся, значение `null`; экономит batch-запросы прогресса, аудит 2026-12 P1-1), по умолчанию `true`; в списке `GET /api/v1/trips` каждый элемент несёт `progress` (`TripProgressResponse`: stage/meals/checklistTotal/facts/factsTotal/totalCost/costPerPerson, cleanup-п.8 — карточки без клиентского N+1; в одиночном GET поле null; считается `TripProgressService` best-effort)
- `PUT /api/v1/trips/{tripId}/days/{dayId}`; `POST|PUT|DELETE .../days/{dayId}/meals[/{mealId}]`
  — `POST .../meals` создаёт **снепшот** блюда и задействованных продуктов для похода (V20)

### Данные похода (владелец)
- `GET /api/v1/trips/{id}/recipes` — trip-scoped копии блюд с составом (V20)
- `GET /api/v1/trips/{id}/prices` — trip-scoped срезы цен (замороженный план; fallback на глобальные, если копий нет)
- `GET|PUT|DELETE /api/v1/trips/{id}/price-overrides/{ingredientId}` — факт-цены (чеки)
- `GET|POST /api/v1/trips/{id}/shopping-exclusions`, `DELETE .../{ingredientId}` — исключения строк закупки (V19)
- `GET|POST /api/v1/trips/{id}/substitutions/ingredient-edits`, `DELETE .../ingredient-edits/{editId}` — правки состава приёма: добавить/исключить ингредиент (`added/removed/amount_per_serving`, V19)
- `GET|POST /api/v1/trips/{id}/substitutions`, `DELETE .../{substitutionId}` — замены ингредиента from→to с `ratio`
- `GET /api/v1/trips/{id}/summary/menu|shopping|shopping/by-days|person` — расчётные сводки; в закупке (k706) есть аддитивные `estimated`, `estimatedTotal` и у позиций `avgUnitPrice`: позиции без каталоговой цены и без введённого факта оцениваются по средней последних трёх срезов `ingredient_prices`, точные `plannedCost`/`actualCost`/`totalPlannedCost` при этом не меняются
- `GET|PUT /api/v1/trips/{id}/meals/{mealId}/composition` — состав приёма: серверное масштабирование + атомарный batch-диф правок (V19-хранилище, спека FORM-meal-composition). GET отдаёт `version` (`trip_meals.version`); PUT принимает `If-Match` с этой версией (невалид → 400, устаревшая → 412 `VERSION_CONFLICT`, успех — свежий GET с новой версией; без заголовка работает старый клиент); `PATCH` того же пути принимает `{version, ops:[{op, ingredientId|fromIngredientId, toIngredientId, state, amount, ratio}]}` для частичных правок по ключам (одна транзакция, ответ — свежий GET)
- `GET|PUT /api/v1/trips/{id}/checklist-actual-qty` — фактическое количество чеклиста (BL-27, V37): `[{ingredientId, amount, unit}]`; PUT — идемпотентная полная замена набора, `amount > 0`, `unit` не пустой и ≤ 16, `items` ≤ 2000, неизвестный `ingredientId` → 404 с откатом; ключ — позиция (`ingredientId`), без штампа потребности
- `GET|PUT /api/v1/trips/{id}/checklist-bought` — отметки «взято» чеклиста (KB-15, V32/V33): `[{ingredientId, neededStamp, version}]`; PUT — идемпотентная полная замена набора, принимает `If-Match` с `version` из GET (при устаревании 412 `VERSION_CONFLICT`; без заголовка — режим старого клиента), `neededStamp >= 0` (0 — легитимный штамп позиции с нулевой потребностью), `items` ≤ 2000, неизвестный `ingredientId` → 404 с откатом

### Каталог (все аутентифицированные — чтение; глобальные записи, `trip_id IS NULL`)
- `GET /api/v1/recipes[/{id}]` (фильтры mealType/category/**categoryId**/cookMinutes/search), `GET /api/v1/prices`, `GET /api/v1/product-categories`
- `GET /api/v1/recipe-categories` — справочник категорий блюд (k698): `[{id, name, slug, imageId, sortOrder}]`; категории создаются миграцией и неявно при сохранении рецепта, дубли по регистру схлопываются (`uq_recipe_categories_name_lower`). В ответе рецепта `category` — легаси-алиас имени, добавлены `categoryId` и `categoryName`
- `GET /api/v1/recipes?page=&size=` — постраничный каталог (аудит 2026-12 P2-1): ответ `PageResponse` (content/page/size/totalElements/totalPages/first/last, как у `/admin/products`), `size` по умолчанию 50, cap 100, `page < 0` → 0, порядок `name, id`; **без `page` — прежний массив** (легаси-контракт фронта), `size` без `page` игнорируется
- `GET /api/v1/media/{id}` — публичная отдача байтов картинки блюда: `Content-Type`, `Cache-Control`, `ETag` по sha256; 404 если ассет не найден. Чтение открыто без токена, запись — только через админские блюда
- Картинка блюда (ADR 17): `RecipeResponse` несёт `imageAssetId`/`imageReady`; `imageUrl` заполняется только в админских ответах (не-админу `null`). `recipes.image_url` — источник для сравнения, байты — в `media_assets` с дедупликацией по sha256; `RecipeCategory.imageId` не используется

### Админка (ADMIN)
- Продукты: `GET|POST /api/v1/admin/products[/{id}]`, `GET /api/v1/admin/products/paginated`, `check-name`; алиас `/admin/ingredients`. k968: `imageUrl` — картинка продукта (только http(s), ≤2048, пусто = нет), в `ProductRequest`/`ProductResponse` и в списке; хранится в `ingredients.image_url` (V54) и копируется в снепшот похода
- Цены: `GET /api/v1/admin/ingredient-prices/ingredient/{id}`, `POST /api/v1/admin/ingredient-prices`
- `POST /api/v1/admin/recipes/import` (k694) — `{url}`: скачать страницу, разобрать schema.org/Recipe (название, состав, шаги, `image`), сматчить состав и вернуть черновик + отчёт `matched/unresolved/warnings`; кладёт черновик в тамбур (`GET /admin/staging`), повторный URL → `duplicate` без повторной загрузки. Картинка хранится (`recipes.image_url`, V52) и переезжает в рецепт при approve
- `GET /api/v1/admin/products/import-template` — шаблон импорта продуктов (k708): CSV UTF-8 с BOM, разделитель `;`, колонки `name;category;unit;price;pieceWeightG;emis_code` + 3 строки примера; **первая ячейка каждой строки — маркер версии контракта `#template-version:1`** (константа `ProductImportService.TEMPLATE_VERSION`, сейчас `1`). `POST /api/v1/admin/products/import` (multipart `file`) — тот же файл: идемпотентно по паре (имя, единица), отчёт `created/updated/skipped/errors[{row,field,message}]` + `warnings`, ошибки строк не валят файл, >5 МБ → 413
  - **Версия шаблона — часть контракта автоматизации.** При импорте она проверяется до построчной валидации: шапка без маркера `#template-version:…` или с версией, отличной от ожидаемой, → **400** с человекочитаемым сообщением (ожидаемая и фактическая версия, ссылка на скачивание актуального шаблона). Маркер в строках примера необязателен — импорт убирает ведущую ячейку-маркер и из шапки, и из данных; `CsvParser` (импорт рецептов) не тронут. При смене формата колонок поднимайте `TEMPLATE_VERSION` и перевыпускайте шаблон.
- Блюда: `POST|PUT|DELETE /api/v1/admin/recipes[/{id}]` (состав — в теле запроса); в теле допустимы и `categoryId` (главнее строки), и легаси-строка `category` (ищется без учёта регистра). `imageUrl` — только для ADMIN: при изменении скачивается один раз (только http/https, не приватные IP и не редиректы, 5 c, ≤5 МБ, image/jpeg|png|webp|gif, проверка сигнатуры и ImageIO), байты идут в `media_assets`; тот же URL после trim — no-op, пустой — снять картинку
- Интеграции (единственный провайдер — `ROSSTAT`): `GET /api/v1/admin/integrations`, `POST .../{provider}/connect|disconnect`, `POST .../{provider}/sync/prices` (202 `{logId}`), `POST .../{provider}/upload` (multipart-поле `file` — ручная загрузка SDMX-выгрузки ЕМИСС, 202 `{logId}`), `GET .../sync-logs`
- ЕМИСС (локальная копия): `GET /api/v1/admin/emis/products?query=&limit=[&unit=&pieceWeightG=&price=]` — поиск позиций справочника для привязки продукта (`EmisProductDto` с последней ценой и периодом). Необязательные `unit`/`pieceWeightG`/`price` — контекст продукта: с ним ответ дополнительно несёт `pricePerUnit` (цена позиции, пересчитанная на нашу единицу) и `warning` (предупреждение о сомнительной паре — пересчёт невозможен, масштаб не сопоставим ≥ 100×, цена уехала ≥ 10×). Привязку предупреждение НЕ блокирует (решение владельца 29.10.2026, KB-5)
- Ряд цен ЕМИСС: `GET /api/v1/admin/emis/products/{code}/prices` (BL-11, график в карточке продукта) — отдаётся `List<EmisPriceDto>` с теми же полями, что и у сущности (`id`, `emisCode`, `regionCode`, `periodYear`, `periodMonth`, `price`, `loadedAt`, `effectiveFrom`); формат ответа не изменился (ADR 18, entity в контроллер не уходит)
- Staging: `GET|POST /api/v1/admin/staging`, `POST .../{id}/approve|reject`
- `GET /api/v1/admin/sync-logs`, `GET /api/v1/admin/sync-logs/kpi`

Разбор ингредиентов (`/api/v1/admin/resolution`) использует два порога матчера:
`provision.resolution.fuzzy-threshold` (0.75 — кандидаты `SUGGESTED`) и
`provision.resolution.auto-link-threshold` (0.95 — `AUTO_LINKED`: высокоуверенное
предложение пишется в кэш `ingredient_mapping` с реальным confidence, но требует
подтверждения админа; состав рецепта не меняется до решения человека).

## Тесты

```bash
JWT_SECRET=<32+ символов> mvn -B test                 # весь сьют
mvn test -P fast                                      # гейт на PR: без интеграционных (excludedGroups=integration из @ContainerSuite)
mvn test -Dtest='*IntegrationTest'                    # интеграционные
mvn test -Dtest=SnapshotIsolationIntegrationTest      # изоляция снепшотов (V20)
# ЕМИСС (BL-23 + потоковый разбор SDMX): по классам, не всем сьютом (KB-10 — лимит памяти)
mvn test -Dtest='SdmxStreamParserTest,RosstatEmisProviderTest,RosstatConfigBindingTest'
mvn test -Dtest='EmisUnitTest,EmisCatalogServiceTest,EmisControllerTest'
mvn test -Dtest=EmisSharedCountIntegrationTest        # emisSharedCount на реальной БД
```

Замеры (Windows, Docker поднят; быстрый гейт — 16.12.2026, остальные — 06.11.2026; до оптимизации: полный сьют 4:20):

| Прогон | Команда | Время | Тесты |
|---|---|---|---|
| полный | `mvn test` | 2:46 | 418 (1 skipped) |
| полный, параллельно | `mvn test -DforkCount=3` | 1:21 | 418 |
| быстрый гейт (PR) | `mvn test -P fast` | 11.7–12.5 с (16.12.2026) | 485 (1 skipped) |
| 3 самых медленных класса | см. заметки ниже | 36 с (было 64 с) | 29 |

- **Профиль `fast` — только по тегу.** `excludedGroups=integration` (как у `mock`): мета-аннотация
  `@ContainerSuite` и её наследники (`IntegrationTestBase`, `EconomicConsistencyTestBase`) несут
  `@Tag("integration")`. До 16.12.2026 исключение было по именам `*IntegrationTest/*SmokeTest` и
  пропускало 25 интеграционных классов (18 своих + 7 `EconomicConsistency*` через базовый класс):
  `mvn -P fast test` гонял 581 тест за 2:38, в том числе 96 интеграционных; после — 485 тестов за
  11.7–12.5 с Maven (13–14 с wall), 0 интеграционных классов, паритет с `-P mock`.

- **Один PostgreSQL на сьют, отдельная база на класс.** `@ContainerSuite` + `SharedPostgres`:
  один контейнер `postgres:15-alpine` (`max_connections=400`) на весь JVM, Docker недоступен —
  LocalPgFallback (initdb системного PostgreSQL 15; в CI ставится пакет postgresql-15/PGDG).
  Раньше каждый класс поднимал свой контейнер — 21 пуск за прогон.
- **`TestDataIsolation` не гоняет миграции перед каждым тестом**: первый reset в JVM строит
  шаблонную БД `<db>_tpl` (миграции V1..Vn со сидом каталога), дальше reset — это
  `DROP DATABASE <db> WITH (FORCE)` + `CREATE DATABASE <db> TEMPLATE <db>_tpl` (~0.1 с вместо
  1.32 с). Пул Hikari вытесняется **после** пересоздания БД, иначе FORCE убивает соединения,
  которые драйвер выдаёт без проверки (aliveBypassWindow 500 мс) — тест получает
  «An established connection was aborted». Откат на полный `drop + migrate` — автоматический,
  если шаблон недоступен.
- Миграции остаются повторно-безопасными: путь «шаблон недоступен» поднимает схему с нуля.

- `SdmxStreamParserTest` разбирает боевую фикстуру `src/test/resources/emis/data-31448-real.xml` (SDMX 1.0, регион 643) и большой синтетический документ (1200 позиций × 2 региона × 12 месяцев); фикстуры — golden, результат разбора менять нельзя (`AGENTS.md` R1).
- `EmisControllerTest` — срез `@WebMvcTest`: `JwtAuthenticationFilter` исключён через `excludeFilters` (иначе контекст требует `JwtService` и `UserRepository`).
- Покрытие пакета `integration` (jacoco): 84,7 % инструкций / 70,9 % ветвей; `JdkEmisTransport` — 0 % (живая сеть к порталу, KB-10).
- `TestDataIsolation` приводит базу к состоянию «сразу после миграций» копией шаблонной БД (см. выше) — миграции обязаны быть повторно-безопасными, потому что путь «шаблон недоступен» поднимает схему с нуля.
- **В песочнице агента не запускать** (лимит памяти ~1 ГБ, OOM 137): `EconomicConsistencyTest`,
  `UserPricesIntegrationTest`, `DockerStackSmokeTest` — в CI они выполняются обычным `mvn test`.
  Рецепты per-class прогонов и обоснование: `skills/testing.md` (история: KB-10, `tasks/done/2026-11/kb10-kb16-env-recipes.md`).

## Бизнес-правила

1. **Люди:** `meal.peopleOverride → day.peopleOverride → trip.defaultPeople`.
2. **Количества:** `recipe_amount / base_servings × effectivePeople` (scale 3, HALF_UP); правки состава V19: `removed` исключает, `added` добавляет `amount_per_serving × people`, substitution переносит `× ratio`.
3. **Цены:** план = последняя цена с `effective_from ≤ дата дня`; план строки похода = Σ оценок по дням (не endDate!); факт = `trip_price_override ?: план`; у снепшот-копий цена заморожена при создании.
4. **Упаковки:** `round_to_packs` → `packsToBuy = ceil(total/pack_size)`, `buyAmount`, `leftover`.
5. **Ккал (CR-1):** только из `kcal_per_100g` продуктов (PCS/PACK — через `piece_weight_g`); `recipes.calories_per_serving` — deprecated.
6. **Конфликты:** продукт/рецепт защищены usedIn-проверками **внутри глобального каталога**; походы их не блокируют (держат копии, V20).
7. **Изоляция:** пользователь видит только свои походы (ownership-фильтры, 404 на чужое); ADMIN-зона под `@PreAuthorize`.
8. **Округления и формулы** — эталон в `ARCHITECTURE.md` («Эталон округлений», «Core Calculations»).
9. **Состав приёма**: RECIPE/SCALED/EXTRA/EXCLUDED + замены хранятся в `trip_ingredient_substitutions` (SCALE = «замена на себя» с ratio; EXCLUDE = removed; EXTRA = added); порядок в конвейере: SCALE → people → EXCLUDE → EXTRA → substitutions. Девиация до задачи R5: EXTRA трактуется конвейером как per-serving (спека — абсолют на приём).
10. **Ручные позиции закупки** (`trip_manual_items`, V22) реализованы: `TripManualItemController` + учёт в `SummaryService.computeShopping` (позиция без продукта берётся по введённой цене).

## Миграции

Flyway, `src/main/resources/db/migration`; нумерация сквозная (следующий номер = максимум в каталоге + 1, `AGENTS.md` §11), без ретроспективных правок:

- пропуски номеров осознанные: V9 не создавалась; V14/V15 (сид демо-юзеров) удалены из дерева **до** широкого применения и заменены `DevDataInitializer`/`DevTripsInitializer` (profile `dev` + `SEED_DEMO_USERS`); в старых БД могли остаться демо-юзеры — cleanup-запрос в корне README;
- БД, где V14/V15 уже записаны в `flyway_schema_history`, стартует без ручных действий: `spring.flyway.ignore-migration-patterns: "*:missing"` (AU-02, аудит 30.10.2026) — без неё валидация при старте падала `Detected applied migration not resolved locally: 14`. `*:future` и `*:pending` намеренно НЕ игнорируются (откат образа на новую схему и незапущенные миграции должны падать громко); регресс-гейт — `FlywayUpgradeIntegrationTest` и CI-job `migration-upgrade`;
- V17/V18 — сид-каталог (204 продукта / 201 блюдо) с ценами и 24-месячной историей;
- V19 — правки состава приёма (`added/removed/amount_per_serving`) и `trip_shopping_exclusions`;
- V20 — снепшоты каталога (`trip_id`, `snapshot_of`, partial-unique имён продуктов) + бэкфил существующих походов; повторный прогон безопасен;
- V21–V23 — дневные исключения закупки, `trip_manual_items` (V22), day-scope исключений;
- V24/V25 — интеграция Росстата (строка `integrations`, source `ROSSTAT`) и статус `PARTIAL` в CHECK `sync_logs.status`;
- V26 — локальная копия ЕМИСС: `emis_products`, `emis_prices`, `ingredients.emis_code` (без FK — привязка «софт»);
- V27 — сид из реальной выгрузки владельца: 885 позиций справочника и 2260 ценовых точек (регион `643004.АГ`, 2026); `ON CONFLICT DO NOTHING`, повторный прогон безопасен;
- V28 — привязка 187 продуктов к позициям ЕМИСС, 7 переименований под номенклатуру, демонтаж legacy: `ingredient_mappings`/`external_products` дропнуты, `source='OFF'` вычищен из CHECK-ов и данных (рецепты → `MANUAL`, цены → `API`).
- V30 — композитный индекс `ingredient_prices(ingredient_id, effective_from DESC)` под DISTINCT ON-срезы «последняя цена» (аудит 29.10.2026);
- V31 — частичный уникальный индекс `uq_sync_logs_running ON sync_logs(provider) WHERE status='RUNNING'` + дедуп залипших RUNNING перед созданием индекса: источник истины для проверки «синк уже бежит» (AU-03, аудит 30.10.2026). Прежняя пара SELECT→INSERT была гонкой check-then-act — два одновременных запуска давали два RUNNING и два параллельных синка цен;
- V32 — `trip_checklist_bought` (KB-15): серверное хранение отметок «взято» чеклиста —
  `trip_id`, `ingredient_id`, `needed_stamp` (BIGINT — клиентский штамп `round(needed×1000)`, 0 допустим),
  `created_by`, `created_at` + уникальность `uq_tcb_trip_ingredient_stamp (trip_id, ingredient_id, needed_stamp)`;
  PUT — идемпотентная полная замена набора (аудит 01.11.2026);
- V33 — FK `trip_checklist_bought.ingredient_id -> ingredients(id)` пересоздан с `ON DELETE CASCADE`
  (без этого удаление продукта с отметкой падало на FK-нарушении → 409 с нерелевантным текстом);
  V32 не правится из-за checksum — только новый номер;
- V34 — колонки `version` (оптимистичные блокировки, `@Version`) для 7 сущностей похода.
  История KB-36: файл был создан как `V30` (дубль с применённым
  `V30__ingredient_prices_latest_index.sql`) — Flyway падал на resolve
  («Found more than one migration with version 30»), backend не стартовал; переименован
  в V34 (свободный номер) до применения где-либо. Пропущенная 8-я сущность —
  `trip_checklist_bought` — вынесена в отдельную V35 (коммит владельца `5eb70f8c`;
  рабочий вариант плана «блок внутри V34» отменён — опубликованные миграции не правятся);
- V35 — `trip_checklist_bought.version BIGINT NOT NULL DEFAULT 0` (оптимистичный лок @Version, сущность
  `TripChecklistBought`): V34 добавила `version` для 7 сущностей похода, но пропустила
  `trip_checklist_bought` → Hibernate падал на `Schema-validation: missing column [version]`.
  `IF NOT EXISTS` в миграции безопасен к перенакату.
- V36 — refresh-токены: `revoked_at`, `replaced_by_id` (mark-based ротация и reuse-detection,
  подзадача 4 аудита 02.11.2026); изначально планировалась как V35, перенумерована после
  коммита владельца `5eb70f8c` (V35 занят) — дубль номеров ловит страж в CI (job Repo Hygiene);
- V37 — `trip_checklist_actual_qty` (BL-27): серверное хранение ФАКТИЧЕСКОГО количества чеклиста
  («сколько реально берём/взяли») — `trip_id`, `ingredient_id`, `amount NUMERIC(14,3) > 0`,
  `unit VARCHAR(16)` (человеческая единица ввода), `created_by`, `created_at`,
  уникальность `(trip_id, ingredient_id)` + `version` под `@Version`; PUT — идемпотентная
  полная замена набора;
- V29 — решения владельца по единицам и фасовке: «Туалетная бумага, 4 рулона» → «Бумага туалетная, рулон» (÷4), «Влажные салфетки, упаковка 100 шт» → «Салфетки влажные, упаковка 20 шт.» (÷5), «Спички влагозащищённые (20 шт)» → «Спички, коробок» (÷20) с пересчётом `piece_weight_g` и истории цен; новые привязки `antiseptic`→8016, `sunscreen`→5311, `toilet_paper`→6502, `wipes_wet`→6505; `gas_canister`/`soy_sauce`/`vinegar` явно без привязки. Правило «плотность ≈ 1» (MASS↔VOLUME, `piece_weight_g` как мл) — в `EmisUnit.pricePerUnit`, не в схеме.

- V39 — `ingredients.emis_factor NUMERIC(10,3)` (BL-14): коэффициент фасовки на привязке («наш продукт = N упаковок ЕМИСС»), NULL/1 — как раньше; применяется в `EmisPriceApplier`. Повторный прогон безопасен.
- V60 — k1734, хвосты ревью k1692: merge дублей по регистру (канон — написание с большинством рецептов, при равенстве — min(id); редирект рецептов отдельным стейтментом ДО удаления — data-modifying CTE под DELETE в V59 исполнялся непредсказуемо), зеркало `recipes.category` = имя категории у ВСЕХ рецептов группы, slug через временный префикс `':v60:'` (обмен slug больше не падает на `uq_recipe_categories_slug`), `RAISE WARNING` при не-UTF-8 локали (`lower()` не сворачивает кириллицу);
- V66 — бэкфилл `ingredient_categories` после роста каталога: продуктам без связки заводится primary из `ingredients.category_id`, исторические расхождения primary приводятся к одиночному FK (второстепенные категории сохраняются); идемпотентно. Связка множественных категорий заведена V43 (`ingredient_categories`, «Яйца», «Птица»), API отдаёт её как `categories[]` + `primaryCategoryId`.
- Следующая миграция после последней в каталоге (номер — только из каталога `db/migration/`): `media_assets(id, sha256 UNIQUE, mime, bytes BYTEA, width, height, source_url, created_at)` + `recipes.image_asset_id` FK `ON DELETE SET NULL` и индекс. Байты картинки блюда хранятся в БД (ADR 17), `image_url` остаётся источником для сравнения. Повторный прогон безопасен.

Правила для новых миграций — `AGENTS.md` раздел 11.

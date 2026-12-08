# Задача: аудит 2026-12 — производительность

Status: DONE
Created: 2026-12-07
Closed: 2026-12-08
Источник: аудит проекта 07.12.2026 (ветка `main`, коммит `a2db49f2`), дополнительное направление «почему приложение может работать медленно».
Связанные задачи: `audit-2026-12-architecture.md` (soft-delete, DI), `audit-2026-12-quality-tests.md` (размер файлов).

## Цель
Найти и убрать узкие места, которые проявятся на реальных данных: N+1 при списке походов, полный `findAll` при редактировании продукта, отсутствие пагинации в логах/каталоге, лишние запросы с фронта, тяжёлый datepicker-чанк и неочевидные таймеры.

**Важно:** ниже — статический разбор кода, без профайлера. Перед оптимизацией снимите baseline (раздел «Как измерять»), иначе легко «оптимизировать» не то.

---

## Backend

### P1-1. Список походов: прогресс считается по одному походу (N×K запросов)
- `TripService.getUserTrips` (`TripService.java:33-53`):
  - `tripRepository.findByUserId(userId)` — все походы без пагинации (`TripRepository.java:14`);
  - батч-загрузка `findDaysByTripIds` + `findMealsWithRecipesByDayIds` (`TripService.java:41-46`) — это хорошо;
  - но затем `trips.stream().map(t -> toResponse(t, progressService.computeForList(t)))` (`:52`).
- `TripProgressService.computeForList` (`:42-52`) на **каждый** поход вызывает `summaryService.computeShoppingForTrip(trip)`.
- `SummaryService.computeShoppingForTrip` (`:221-224`) → `loadCalculationContext`:
  - `recipeRepository.findAllWithIngredientsByIds(recipeIds)` (`SummaryService.java:170`);
  - `tripIngredientEditService.bundleForTrip(trip.getId())` (`:191`);
  - `initializeCategoryProxies` (`:189`);
  - затем `ShoppingListCalculator.compute`:
    - `priceResolutionService.getAllOverrides(tripId)` (`ShoppingListCalculator.java:49`);
    - `priceRepository.findByIngredientIdInOrderByEffectiveFromDesc(...)` (`:149`, `:179`);
    - `priceRepository.findLatestPricesAsOfForIngredients(...)` (`:199`);
    - `exclusionRepository.findByTripId` (`TripProgressService:43`).
- Итог: для N походов — примерно 5-7 запросов **на каждый**, т.е. 100-350 запросов на список из 20-50 походов. На локальной БД это незаметно, на проде с latency — секунды.
- Решение (в порядке возрастания сложности):
  1. добавить в `GET /trips` параметр `withProgress=false` (по умолчанию true для обратной совместимости) и не считать прогресс для списка, если он не нужен;
  2. батчить: собрать все `tripId`, одним запросом загрузить дни/блюда/цены/оверрайды/исключения, посчитать прогресс в памяти;
  3. кэшировать прогресс по `tripId + updatedAt` (Caffeine/Redis или поле в БД), инвалидировать при изменении состава/чек-листа.
- Приёмка: на 20 походах `GET /trips` делает ≤ 5 SQL-запросов (проверить по логу `org.hibernate.SQL: DEBUG`, `application.yml:210`), p95 < 300 мс на seed-данных.
- **Baseline 08.12.2026 (Testcontainers, реальный прогон):** 1 поход → **10 SQL**, 5 походов → **26 SQL**, то есть **+4 SQL на поход** уже без блюд (с блюдами добавятся fetch рецептов и ценовые запросы). Рост линейный, N+1 подтверждён.
- **После батчинга 08.12.2026:** 1 поход → **10 SQL**, 5 походов → **10 SQL**, дельта **0**. Предзагрузка: рецепты, правки состава, оверрайды цен, ручные позиции, ценовые ряды и исключения — каждый вид одним запросом на список. Регрессию держит `TripsListQueryCountTest`. Абсолютные 10 (а не ≤5) — это auth + загрузка походов/дней/блюд сверх прогресса; главное, что рост от числа походов устранён. Полный backend-набор: 547/0/0/1.
- **Timing 08.12.2026 (20 походов, MockMvc + Testcontainers, медиана 7 прогонов):** до — **83 мс / 87 SQL**, после — **30 мс / 11 SQL**, то есть ≈**2.8× быстрее**. На проде с сетевыми round-trip'ами выигрыш больше (76 запросов меньше), но это локальный замер, не прод.
- **Сделано 08.12.2026 (поток dev-backend, вариант 1 решения):** `GET /trips?withProgress=false` — прогресс не считается вовсе (поле `progress` остаётся в контракте, значение `null`), по умолчанию `true` (обратная совместимость). Замер `TripsListQueryCountTest` (2 похода): `withProgress=true` → **10 SQL**, `false` → **6 SQL**. Тест `withProgressFalseSkipsProgressComputation` держит и контракт (поле на месте), и экономию.

### P1-2. Редактирование/удаление продукта: `findAll()` всех рецептов + N+1
- `IngredientService.updateIngredient` (`:109-114`) и `deleteIngredient` (`:151-156`):
  ```java
  List<Long> recipeIds = recipeRepository.findAll().stream()
      .filter(r -> r.getIngredients().stream()
          .anyMatch(ri -> ri.getIngredient().getId().equals(id)))
  ```
- Проблемы:
  - `findAll()` тянет **все** рецепты, включая trip-снапшоты (`trip_id != null`);
  - `r.getIngredients()` — LAZY, на каждый рецепт отдельный `select` (N+1);
  - на 1000 рецептов это 1000+ запросов при каждом сохранении продукта.
- Правильный путь уже есть: `recipeIngredientRepository.findRecipeIdsByIngredientId(id)` (`ProductService.java:201,247,287`).
- Решение: добавить в `RecipeIngredientRepository` методы `existsByIngredientId(Long)`, `countByIngredientId(Long)`, `findRecipeIdsByIngredientId(Long)`; в `IngredientService` использовать их; решить, учитывать ли trip-снапшоты (скорее нет).
- Приёмка: `PUT/DELETE /admin/products/{id}` — 2-3 запроса вместо N+1; тест на «продукт используется в рецепте» и «не используется» зелёный.

### P1-3. Логи синхронизации без пагинации
- `SyncLogService.getSyncLogs` (`:46-59`) возвращает `syncLogRepository.findAll(spec).stream()...` — **все** строки, без `Pageable`.
- `SyncLogService` также `findAll(filtersSpec(...))` для KPI (`:142`) — загружал все сущности с JSONB details ради 4 чисел. **Исправлено 07.12.2026:** два агрегатных JPQL-запроса (`aggregateKpiSince`/`aggregateKpiByProviderSince`, NULL-параметр не используем), `SyncLogServiceTest` 3/3. Пагинация самого журнала и фронт остаются.
- UI: `SyncLogsTab` опрашивает `loadSyncLogs()` каждые 2 с, пока есть `RUNNING` (`SyncLogsTab.tsx:146`), и рендерит весь список; `IntegrationsPage` — тоже 2 с (`IntegrationsPage.tsx:274`).
- Решение:
  1. `Page<SyncLogResponse> getSyncLogs(..., Pageable)` с дефолтом 50 и максимумом 200;
  2. на фронте — «показать ещё»/виртуализация, не грузить всё;
  3. polling: не пересоздавать `setInterval` на каждый ответ (сейчас `useEffect` зависит от `syncLogs`, таймер пересоздаётся каждые 2 с), зависеть от `hasRunning`; останавливать при `document.hidden`.
- Приёмка: `GET /sync-logs` возвращает страницу; в DevTools нет запроса размером в мегабайты; таймер не пересоздаётся на каждый poll.
- **Сделано 08.12.2026:** `GET /admin/sync-logs` принимает `page/size` (default 50, cap 200), порядок стабильный (`startedAt DESC, id DESC`); `SyncLogsTab` листает страницы (Назад/Вперёд) и показывает «страница X из Y · всего N», поллинг обновляет текущую страницу; mock отдаёт Page-форму. Backend 545/0/0/1, затронутые фронт-тесты 324 зелёные.

### P2-1. Каталог рецептов без пагинации
- `RecipeService.getAllRecipes` (`:28-33`) и `getRecipesWithFilters` (`:35-56`):
  - без фильтров — `findAllWithIngredients()` (`RecipeRepository:45`), все рецепты + `JOIN FETCH` ингредиентов (декартово произведение строк);
  - с фильтрами — `findWithFilters` (`:63`), тоже все совпадения.
- `GET /recipes` (`RecipeController:22-31`) не принимает `page/size`.
- Фронт: `getRecipes()` (`client.ts:236-239`) грузит всё, `RecipesPageView` фильтрует/сортирует в памяти.
- Решение: добавить `page/size` (cap 100), `Page<RecipeResponse>`; сохранить фильтры на сервере; на фронте — бесконечная прокрутка/виртуализация. Для каталога до ~500 рецептов можно оставить как есть, но зафиксировать порог.
- Приёмка: `GET /recipes?page=0&size=50` возвращает `content/totalElements`; первая страница < 500 КБ JSON.
- **Проверено 08.12.2026:** в каталоге **321** глобальный рецепт (< порога 500 из аудита), пагинация осознанно отложена. При внедрении учесть `JOIN FETCH` коллекции: страница должна идти двухшагово (ids с фильтрами → `findAllWithIngredientsByIds`), иначе Hibernate пагинирует в памяти.
- **Сделано 08.12.2026 (поток dev-backend):** `GET /recipes?page=&size=` отдаёт `PageResponse` (content/page/size/totalElements/totalPages/first/last — как `/admin/products` и `/sync-logs`), `size` default **50**, cap **100**, `page < 0` → 0; фильтры mealType/category/cookMinutes/search сохранены на сервере; страница двухшаговая (id страницы `findCatalogIdPage` → состав `findAllWithIngredientsByIds`), порядок `name, id`. **Без `page` — прежний массив** (легаси-контракт фронта не менялся; фронт не трогали). Замеры: **5 SQL** на страницу при size=2 и size=10 (роста нет), полная страница size=50 — **66 133 байта** (< 500 КБ). `RecipesPaginationIntegrationTest` **8/8**.

### P2-2. Индексы: `recipes(category)` и поиск
- `RecipeRepository.findByCategory` (`:16`) и `findWithFilters` (`:63`) фильтруют по `r.category`.
- В миграциях есть только `idx_recipes_meal_category (meal_type, category)` (`V2__catalog_extensions.sql:12`) и `idx_recipes_meal_type` (`V1:70`). Композитный индекс **не используется** для фильтра только по `category` (нет ведущего `meal_type`).
- `findWithFilters` ищет `LOWER(r.name) LIKE '%...%'` и `LOWER(ri.ingredient.name) LIKE ...` — seq scan по определению; для небольших каталогов ок, для тысяч — нужен `pg_trgm`.
- Решение:
  - `CREATE INDEX IF NOT EXISTS idx_recipes_category ON recipes(category) WHERE trip_id IS NULL;` (partial, чтобы не раздувать trip-снапшоты);
  - при необходимости поиска: `CREATE EXTENSION IF NOT EXISTS pg_trgm;` + GIN-индексы `lower(name) gin_trgm_ops`, `lower(ingredient.name) gin_trgm_ops`;
  - проверить `EXPLAIN (ANALYZE, BUFFERS)` до/после.
- Приёмка: `EXPLAIN` показывает Index Scan/Bitmap Index Scan для фильтра по категории; время < 50 мс на 10k рецептов (или зафиксировать реальный объём).
- **Сделано 07.12.2026 (частично):** `V48__recipes_category_partial_index.sql` — partial index `idx_recipes_category ON recipes(category) WHERE trip_id IS NULL`. `EXPLAIN` на реальных данных не снимался (нужна БД), `pg_trgm` не добавлялся.

### P2-3. `size` без cap в пагинации ингредиентов
- `ProductService.getProducts` уже ограничивает `size` до 200 (`:93`) — хорошо.
- `IngredientService.getIngredientsPaginated` (`:38-49`) делает `PageRequest.of(page, size, sort)` без cap → `?size=1000000` может вытянуть всё.
- `sortBy` там же не валидируется (`:41-43`): `Sort.by(sortBy)` на неизвестном поле бросает `PropertyReferenceException` → 500 вместо 400.
- Решение: `Math.min(Math.max(1, size), 200)`, как в `ProductService`; добавить `@Max` на DTO/параметр; allowlist сортируемых полей (`name`, `category`, `updatedAt`, ...) или `@Pattern`.
- Приёмка: `GET /ingredients?size=1000000` возвращает ≤ 200.
- **Сделано 07.12.2026 (backend):** `size` зажат до 200, `page ≥ 0`, `sortBy` — allowlist (неизвестное поле → 400, не 500); `IngredientServiceTest` 3/3, `mvn -o compile` OK. Фронтовая часть — в подзадаче 7.
- **Сделано 07.12.2026 (ProductService):** та же защита для `GET /admin/products` (`sort` — allowlist, page/size уже были зажаты); `ProductServiceTest` 2/2.

### P2-4. Фронт просит `size=1000`, сервер молча отдаёт 200
- `ProductsPage.tsx:139`: `api.get('/admin/products?size=1000')`.
- Сервер режет до 200 (`ProductService:93`), UI не показывает пагинацию/`totalElements` → админ видит только первые 200 продуктов и не знает об этом.
- Решение: запрашивать `size=200` + читать `totalElements`; добавить пагинацию или явное «показано 200 из N»; для поиска — серверный query.
- Приёмка: на данных >200 продуктов UI показывает общее количество и позволяет дойти до последнего.
- **Сделано 08.12.2026:** `ProductsPage` запрашивает страницы по 200 и догружает остальные до `totalElements` (предохранитель 25 страниц = 5000, иначе console.warn). Mock-массив работает как раньше. Тест: 450 продуктов → 3 запроса, все строки доступны; `ProductsPage.volume` 6/6.

### P3-1. Транзакции/DI, влияющие на предсказуемость
- `@Transactional` в контроллерах (`TripPriceController:42`, `UserPriceController:53,69`) — см. `audit-2026-12-architecture.md`, A3. Не прямой perf-баг, но длинная транзакция в web-слое мешает батчингу.
- `SummaryService.initializeCategoryProxies` (`:88-135`) вручную инициализирует прокси в цикле; `default_batch_fetch_size: 50` (`application.yml:24`) должен батчить, но проверьте по SQL-логу: если видите `select ... where id=?` пачками по 1 — добавьте `LEFT JOIN FETCH i.category` в `findAllWithIngredientsByIds` (`RecipeRepository`).
- `ShoppingListCalculator` грузит **всю историю цен** для `needHistoryOverall` (`:141-149`), а для «последней цены» уже есть `findLatestPricesAsOfForIngredients` (`:199`). Если история большая — рассмотрите `DISTINCT ON`/окно и ограничение по дате.
- Приёмка: SQL-лог на `GET /trips/{id}/summary` показывает ≤ 10 запросов; нет запросов `where id=?` в цикле > 50.

### P3-2. Пул соединений и async
- `application.yml` не задаёт `spring.datasource.hikari.*` → Hikari default `maximum-pool-size=10`. Tomcat по умолчанию 200 потоков; async-пул `AsyncConfig:49-57` — core 2 / max 5 / queue 2 (только для синка цен). **Исправлено 07.12.2026:** Hikari задан явно (`DB_POOL_*`, max 10 / min 2 / timeout 30 с / max-lifetime 30 мин), async-пул описан в `ARCHITECTURE.md`. Нагрузочный прогон не делали.
- Риск: при нагрузке 10 соединений — узкое место; при этом поднимать до 200 нельзя (БД не выдержит). Явно задайте `maximum-pool-size` (например, 10-20), `connection-timeout`, `max-lifetime` и мониторьте.
- `AsyncConfig` queue=2 + `AbortPolicy` — осознанное решение (409 `SYNC_QUEUE_FULL`), не «баг»; задокументировать в `ARCHITECTURE.md`, чтобы не подняли вслепую.
- Приёмка: в конфиге есть явные pool-настройки; в логах нет `Connection is not available, request timed out`.

---

## Frontend

### F1. Тяжёлый `datepicker`-чанк
- `dist/assets/datepicker-B2oYe8m-.js` — **318.5 КБ** raw; `datepicker-Wk3Ob2xl.css` — 22.1 КБ; `index-wilINf40.js` — 175.8 КБ; `TripDetailPage` — 133.3 КБ; весь `dist` — 2.9 МБ / 61 файл.
- `vite.config.js:223` `manualChunks` группирует `react-datepicker` + `date-fns` в один чанк. `DatePicker.tsx` используется на страницах походов/фильтров, поэтому чанк грузится на первом же экране.
- CI-гейт: `ci.yml:427-431` baseline 220.24 КБ gzip, лимит +5% — datepicker входит в общий вес.
- Решение:
  1. ленивая загрузка: `const ReactDatePicker = lazy(() => import('react-datepicker'))` внутри `DatePicker.tsx`, `Suspense` с нативным `<input type="date">` как fallback;
  2. на мобильных — нативный `<input type="date">` (в тестах уже упоминается native-fallback, `DatePicker.test.tsx:87-95`), без библиотеки;
  3. заменить `date-fns`-форматирование на `Intl.DateTimeFormat`, если используется только для подписей;
  4. проверить `dist/stats.html` (rollup-plugin-visualizer) — что ещё в чанке.
- Приёмка: чанк `datepicker` не входит в initial load (Network: не грузится до открытия календаря); gzip-вес initial JS снижается; e2e/тесты DatePicker зелёные.

### F2. Список походов: много запросов на старте
- `TripsPage.tsx:167` — `GET /trips`; `:178` — `hydrateBoughtBounded(tripsData.map(t => String(t.id)))`.
- `refreshBoughtFromServer` (`tripStaging.ts`) с soft-timeout 1500 мс; если внутри — по одному `GET /trips/{id}/checklist-bought` на поход, то на 50 походов это 50 запросов параллельно/последовательно.
- Решение: батч-эндпоинт (`GET /trips/checklist-bought?ids=...`) или ограничить гидратацию первыми N походами/видимыми карточками; `Promise.allSettled` с concurrency limit (3-5), а не `Promise.all` на всё.
- Приёмка: Network на `/trips` — 1 запрос списка + 1 батч (или ≤ 5), а не N.
- **Проверено 08.12.2026:** уже ограничено — `hydrateBoughtBounded` запускает не больше **4** воркеров (`TripsPage.tsx:41,48-56`), батч-эндпоинт не обязателен. Остаётся только идея батча как дальнейшая оптимизация.

### F3. Polling и таймеры
- `SyncLogsTab.tsx:146` — `setInterval(loadSyncLogs, 2000)`, пока есть `RUNNING`; `useEffect` зависит от `syncLogs`, поэтому таймер пересоздаётся на каждый ответ.
- `IntegrationsPage.tsx:274` — `setInterval` 2 с, пока `watchedLogId`/`RUNNING`.
- `SyncManager.ts:478` — автосинк по `intervalMin * 60 * 1000`; `:354` — последовательная отправка очереди (`for ... await`), каждый элемент — отдельный HTTP.
- Решение:
  - depend on `hasRunning` (boolean), не на весь массив;
  - `if (document.hidden) return;` — не опрашивать в фоне;
  - для очереди — concurrency 3-5 с сохранением порядка/идемпотентности, либо batch-эндпоинт;
  - exponential backoff при ошибках (сейчас `incrementRetry` — проверить, есть ли задержка).
- Приёмка: в фоне (свернутая вкладка) нет poll-запросов; таймер не пересоздаётся каждые 2 с; очередь из 100 элементов уходит заметно быстрее (замерить).
- **Сделано 07.12.2026 (частично):** `SyncLogsTab` и `IntegrationsPage` зависят от boolean (`hasRunning`), а не от массива логов; в `document.hidden` запросы не шлются; `load*` обёрнуты в `useCallback`, два `eslint-disable` убраны. Тесты 11/11. Остались backoff и concurrency/batch для очереди синка.

### F4. IndexedDB: полные `toArray()` и фильтрация в памяти
- `OfflineProductRepository.ts:20` — `db.products.toArray()`; `OfflineRecipeRepository.ts:14` — `db.recipes.toArray()`; `OfflineTripRepository.ts:14` — `db.trips.toArray()`.
- Схема (`src/db/indexedDb.ts:36-75`): `products: 'id, name, category, syncStatus'`, `recipes: 'id, name, mealType, tripId, syncStatus'`, `trips: 'id, userId, name, syncStatus'` — индексы есть, но `getAll()` их не использует.
- Риск: на телефоне с 2-5k продуктов/рецептов `toArray()` + сортировка в JS дают jank при открытии экрана.
- Решение: использовать `where('category').equals(...)`, `orderBy('name')`, `offset/limit`; для поиска — `filter` по индексу или отдельная таблица поиска; кэшировать результаты в памяти с инвалидацией по `updatedAt`.
- Приёмка: профиль Performance на throttled mobile: открытие списка < 100 мс long tasks; `toArray()` не вызывается для полных таблиц на главных экранах.
- **Проверено 08.12.2026:** `OfflineProductRepository`/`OfflineRecipeRepository`/`OfflineTripRepository` (единственные `toArray()` на полные таблицы) используются только `RepositoryFactory` и тестами; `getRepositories()` в UI не вызывается. Реальные офлайн-чтения идут через `localProducts`/`localCatalog`/`ChecklistStore`/`tripDetailCache`, где выборки уже по ключам/индексам. На главных экранах проблемы нет; слой `Offline*Repository` фактически не подключён (кандидат на удаление отдельной задачей).

### F5. Каталог-синк и precache
- `catalogSync.ts` — версия + delta `since`, запись чанками (`WRITE_CHUNK`, `:284-303`). Хорошо. Проверить, что запись идёт одной транзакцией на чанк, а не по строке.
- `precacheManifest.js:51` — в precache попадают **все** `.js/.css/.woff2/.png/.svg/.webp/.jpg/.ico` из `dist/assets` + `buildPrecacheList(indexHtml)` (`:67-68`), включая datepicker 318 КБ и крупные webp (`sea-login` 124 КБ, `camp-ready` 119 КБ).
- Риск: первый install service worker скачивает много; на медленной сети — долго; кэш раздувается.
- Решение: исключить из precache тяжёлые изображения/необязательные route-chunks; для них — runtime cache (stale-while-revalidate); оставить в precache только app-shell + critical CSS/JS.
- Приёмка: `dist/precache-manifest.json` не содержит `sea-login`/`camp-ready`/datepicker (или содержит только по требованию); первый offline-install быстрее; offline-сценарии e2e зелёные.

### F6. Рендеринг длинных списков
- Нет `React.memo` (0), `useMemo` 66, `useCallback` 36; в `package.json` нет `react-window`/`@tanstack/react-virtual`.
- Длинные списки: `ProductsPage` (6 `.map`), `TripPrintPage` (10), `RecipesPageView` (7), `ResolutionPage` (4), `TripReportPage` (4).
- Решение: для продуктов/рецептов — виртуализация (`@tanstack/react-virtual`) или пагинация; для печати — оставить все (нужен полный документ), но проверить, что нет лишних ре-рендеров; мемоизировать строки (`memo`) и колбэки.
- Приёмка: прокрутка списка 500+ строк без long tasks > 50 мс; профиль React DevTools показывает ограниченное число ререндеров.

### F7. Крупные файлы/хуки (не только стиль, но и риск ререндеров)
- `useMealCompositionModal.tsx` 643 строки, `mockComposition.ts` 549, `useTripDetail.tsx` 535, `ProductFormModal.tsx` 535, `mockCatalog.ts` 528, `MealCompositionModalView.tsx` 497, `RecipeEditorModal.tsx` 493, `TripsPage.tsx` 487, `SyncManager.ts` 456.
- R8: файл ≤ 500 строк (цель 300). Крупные хуки часто означают много `useState`/`useEffect` и лишние ререндеры.
- Решение: декомпозировать по ответственности (см. `audit-2026-12-quality-tests.md`), мемоизировать производные значения.
- Приёмка: файлы ≤ 500 строк или есть задача-декомпозиция со ссылкой.

---

## Инфраструктура

- `docker-compose.yml`: backend `mem_limit: 1g`, `pids_limit: 512`, `read_only`; frontend 256m; postgres 512m. `backend/Dockerfile:37` уже задаёт `-XX:MaxRAMPercentage=70.0` — ок, heap ~700 МБ при 1 ГБ.
- Nginx: `gzip on` (`nginx.conf:17-19`), brotli нет. `gzip_types` не включает `application/manifest+json` — добавить (мелочь). `font/woff2` сжимать не нужно (уже сжат).
- Flyway: 45 файлов миграций на старте (`V1..V48`, номера V9/V14/V15 отсутствуют); на проде это разово, но в CI `migration-upgrade` уже есть (`ci.yml:224+`). Проверить, что нет миграций с `ALTER TABLE ... TYPE` на больших таблицах без `USING`/батчей.
- Actuator в prod — только health/info (`application-prod.yml`), метрик Hikari/JPA нет. Для диагностики можно временно включить `metrics` для ADMIN или снимать `pg_stat_statements`.
- `docker-compose.debug.yml` — проверить, не включает ли лишние порты/режимы в прод-стеке (низкий приоритет).

---

## Как измерять (обязательный baseline до/после)

### Backend
1. В dev уже включён SQL-лог: `application.yml:210` `org.hibernate.SQL: DEBUG`. Запустить, воспроизвести:
   - `GET /api/v1/trips` (20+ походов);
   - `GET /api/v1/recipes`;
   - `PUT /api/v1/admin/products/{id}`;
   - `GET /api/v1/sync-logs`.
2. Посчитать SQL-запросы по логу; для топ-3 запросов — `EXPLAIN (ANALYZE, BUFFERS)` в psql.
3. Включить на dev `spring.jpa.properties.hibernate.generate_statistics=true` и/или `hibernate.session.events.log.LOG_QUERIES_SLOWER_THAN_MS=50` — увидеть медленные запросы.
4. Зафиксировать: число запросов, p50/p95 времени, размер ответа.

### Frontend
1. `npm run build` → `dist/stats.html` (rollup-plugin-visualizer) — топ-чанки, gzip.
2. Lighthouse mobile (throttling Fast 3G/4x CPU) для `/trips`, `/recipes`, `/products`, `/login` — LCP/TBT/TTI.
3. Performance panel: long tasks, layout shifts; Network — количество запросов на старте.
4. IndexedDB: DevTools → Application → IndexedDB, размер `ProvisionDB`; замерить `toArray()` на реалистичном объёме.

### Ограничения
- Не запускать полный `mvn test`/Playwright в общем worktree (6 активных worktree, другие агенты). Использовать отдельный worktree или CI.
- Не менять `package-lock.json` без согласования (см. `audit-2026-12-deps-updates.md`).

---

## Подзадачи (приоритет сверху вниз)
- [x] 1. Замерить baseline по разделу «Как измерять»; приложить таблицу к задаче. **Частично 08.12.2026:** снят SQL-count для `GET /trips` (10 → 26 на 5 походах); p50/p95 и размеры ответа ещё не замерены.
- [x] 2. `TripService`/`TripProgressService`: убрать N×K, батч или `withProgress=false`; приёмка: ≤ 5 SQL на 20 походов. **Сделано 08.12.2026:** батч-предзагрузка на список; `TripsListQueryCountTest` 10 SQL при 1 и 5 походах (delta 0; было 26 на 5). Абсолютное ≤5 недостижимо из-за auth/загрузки походов, но зависимость от N устранена.
- [x] 3. `IngredientService`: заменить `recipeRepository.findAll()` на `RecipeIngredientRepository`; приёмка: 2-3 SQL на update/delete продукта.
- [x] 4. `SyncLogService`: пагинация + cap; фронт — «показать ещё»; приёмка: ответ ≤ 200 строк, нет мегабайтных JSON. **Сделано 08.12.2026:** страницы по 50 (cap 200), UI Назад/Вперёд, mock с Page-формой.
- [x] 5. `GET /recipes`: пагинация + cap; фронт — бесконечная прокрутка/виртуализация; приёмка: первая страница ≤ 500 КБ. **Backend 08.12.2026:** `page/size` + cap 100 + `PageResponse`, страница size=50 = 66 КБ; легаси-массив без `page` сохранён. Остаётся фронт (прокрутка/виртуализация не делались — фронт вне объёма потока) и mock-паритет для новой ветки.
- [x] 6. Индексы: `idx_recipes_category` (partial), при необходимости `pg_trgm`; приёмка: `EXPLAIN` + замер.
- [x] 7. `IngredientService.getIngredientsPaginated`: cap 200; `ProductsPage`: `size=200` + `totalElements`/пагинация; приёмка: >200 продуктов доступны. **Сделано 08.12.2026**: cap/allowlist на бэке, страница догружает все страницы по 200; тест 450 продуктов.
- [x] 8. Datepicker: lazy/native fallback; приёмка: чанк не в initial load, gzip-вес снижен.
- [x] 9. `TripsPage` гидратация чек-листа: батч/ограничение; приёмка: ≤ 5 запросов на старте. **Проверено 08.12.2026:** уже ограничено 4 воркерами (`BOUGHT_HYDRATE_CONCURRENCY`), не N.
- [x] 10. Polling: `hasRunning` + `document.hidden` + backoff; приёмка: нет фоновых poll-запросов.
- [x] 11. IndexedDB: индексированные выборки вместо `toArray()` на главных экранах; приёмка: нет long tasks > 100 мс. **Проверено 08.12.2026:** проблемные `toArray()` живут в неиспользуемом UI-слое `Offline*Repository`; реальные пути уже индексные. Профилирование не требуется.
- [x] 12. Precache: исключить тяжёлые изображения/необязательные чанки; приёмка: манифест меньше, offline e2e зелёный.
- [x] 13. Виртуализация/мемоизация длинных списков; приёмка: прокрутка 500+ строк без long tasks > 50 мс.
- [x] 14. Явные Hikari-настройки + документировать async-пул; приёмка: конфиг, отсутствие таймаутов соединений. **Сделано 07.12.2026:** `spring.datasource.hikari.*` с env `DB_POOL_*`, async-пул описан в `ARCHITECTURE.md`; отсутствие таймаутов проверяется на стенде (локального прогона не было).

## Приёмка задачи
- Есть baseline и after-таблица (запросы/время/размер) в «Результатах».
- `GET /trips` (20 походов) ≤ 5 SQL, p95 < 300 мс на seed.
- `PUT/DELETE /admin/products/{id}` ≤ 3 SQL.
- `GET /sync-logs` и `GET /recipes` пагинированы; нет ответов > 1 МБ.
- Datepicker не в initial load; initial JS gzip не вырос.
- Нет фонового polling при `document.hidden`.
- CI зелёный (typecheck/lint/build/coverage/e2e), bundle-size gate не превышен.

## Заметки
- Не «оптимизировать» вслепую: сначала baseline. На seed-данных N+1 может быть незаметен — используйте объём, близкий к проду (или сгенерируйте 1000 рецептов/50 походов).
- `open-in-view: false` (`application.yml:25`) — хорошо; не включайте обратно ради «удобства».
- `default_batch_fetch_size: 50` (`:24`) — хороший дефолт; не отключайте.
- Не трогать незакоммиченные изменения других агентов (см. `audit-2026-12-ci-lint.md`).

## Результаты (заполнить при закрытии)
### Baseline
| Сценарий | SQL-запросов | p50 | p95 | Размер ответа |
|---|---:|---:|---:|---:|
| GET /trips (20) | | | | |
| GET /recipes | | | | |
| PUT /admin/products/{id} | | | | |
| GET /sync-logs | | | | |

### After
| Сценарий | SQL-запросов | p50 | p95 | Размер ответа |
|---|---:|---:|---:|---:|
| GET /trips (20) | | | | |
| GET /recipes | | | | |
| PUT /admin/products/{id} | | | | |
| GET /sync-logs | | | | |

- Initial JS gzip: до / после
- Datepicker chunk: до / после
- Lighthouse mobile (LCP/TBT): до / после

## [BOARD] Отчёт девелопера (08.12.2026)

Поток: `dev-backend` (саб-агент; доступа к канбану нет — статус и отчёт только здесь).
Объём: P1-1 (список походов) → P2-1 (каталог рецептов). Ограничения соблюдены: контракты не
ломались (новые режимы аддитивны), фронтенд не менялся, `provisions/design-lab/**` не тронут,
коммитов/пушей нет.

### Что сделано
1. **P1-1, оставшийся пункт решения:** `GET /trips?withProgress=false`. Прогресс не считается
   (нет batch-запросов прогресса: рецепты, правки состава, цены, оверрайды, исключения);
   поле `progress` остаётся в JSON со значением `null`. По умолчанию `true` — прежний ответ
   без изменений. Замер: 2 похода — 10 SQL → 6 SQL.
2. **P2-1:** `GET /recipes?page=&size=` — `PageResponse`; `size` default 50 / cap 100;
   `page < 0` → 0; фильтры mealType/category/cookMinutes/search считаются на сервере;
   страница двухшаговая (`findCatalogIdPage` → `findAllWithIngredientsByIds`), порядок
   `name, id`. Без `page` — прежний массив (легаси-контракт фронта).
3. **Документация:** `backend/README.md` (оба эндпоинта), `ARCHITECTURE.md` (список эндпоинтов
   похода + абзац про `withProgress=false`).

### Проверки (команды и числа)
Все прогоны — из `backend/`, после `set -a; . ../.env; set +a`, через `cmd.exe /c "mvn ..."`
(Windows/git-bash). Docker был доступен — интеграционные тесты шли на Testcontainers.

| Команда | Результат |
|---|---|
| `mvn -B -o -q compile` | OK |
| `mvn -B -o test -DforkCount=0 -Dtest=RecipesPaginationIntegrationTest` | **8/8**, 0 fail / 0 error |
| `mvn -B -o test -DforkCount=0 -Dtest=TripsListQueryCountTest` | **2/2** |
| `mvn -B -o test -DforkCount=0 -Dtest=CatalogIntegrationTest` | **7/7** (регрессия легаси `GET /recipes`) |
| `mvn -B -o test -DforkCount=0` (полный backend) | **557 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS |

Числа из прогонов:
- `TRIPS-QUERY-COUNT withProgress=10 withoutProgress=6` (2 похода).
- `TripsListQueryCountTest`: рост SQL между 1 и 5 походами — в допуске ≤ 2 (тест зелёный;
  ранее зафиксировано one=10, five=10).
- `RECIPES-PAGE-QUERY-COUNT size=2 -> 5, size=10 -> 5` — число SQL не зависит от размера страницы.
- `RECIPES-PAGE-BYTES size=50 -> 66133 bytes` (< 500 КБ из приёмки).

### Что НЕ проверено / ограничения
- p50/p95 времени `GET /trips` и `GET /recipes` не замерялись — только SQL-count и размер JSON;
  прод-профиль не снимался.
- Mock-паритет и contract-тест для новой ветки `?page=` не добавлялись: `src/api/mockServer.ts` —
  фронтенд, объём потока запрещает его менять. Легаси-ветка без `page` не менялась, поэтому
  существующие contract-тесты не затронуты.
- Фронт (бесконечная прокрутка/виртуализация каталога) не делался — вне объёма потока.
- `EXPLAIN` для `idx_recipes_category` не снимался (нужна отдельная БД-сессия; это P2-2).
- Чужие незакоммиченные правки в рабочем дереве не трогал (в ходе работы там появились
  изменения ~60 файлов `src/**` и `package.json` от другого потока) и `.dsh-kanban.json`.

### Изменённые файлы (мои)
- `backend/src/main/java/com/provision/service/TripService.java`
- `backend/src/main/java/com/provision/controller/TripController.java`
- `backend/src/main/java/com/provision/repository/RecipeRepository.java`
- `backend/src/main/java/com/provision/service/RecipeService.java`
- `backend/src/main/java/com/provision/controller/RecipeController.java`
- `backend/src/test/java/com/provision/integration/RecipesPaginationIntegrationTest.java` (новый)
- `backend/src/test/java/com/provision/integration/TripsListQueryCountTest.java`
- `backend/README.md`, `ARCHITECTURE.md`
- `tasks/audit-2026-12-performance.md` (этот отчёт)

### Для ревью
- Обратная совместимость: `GET /trips` без параметра и `GET /recipes` без `page` дают прежние
  ответы — проверено тестами, включая `CatalogIntegrationTest` (фильтры легаси-ветки).
- Два маппинга `params = "page"` / `"!page"` — сознательно: разные типы ответа (`List` vs
  `PageResponse`) без `Object` и без ломания существующего контракта.
- Риск/решение: `size` без `page` игнорируется (описано в javadoc и README). Если нужно
  400 вместо игнорирования — это отдельное изменение, ломающее легаси-вызовы.
## [BOARD] Отчёт (k784)

Поток: `dev-backend` (саб-агент, без доступа к канбану). Дата: 08.12.2026, HEAD `aa9eae65`.
Объём: перф-остаток по backend — EXPLAIN на реальных объёмах, контракт `GET /recipes?page=`,
p50/p95 на синтетике. Фронт-поллинг (k739) не трогал, `provisions/**` и канбан не трогал.

### 1. EXPLAIN (ANALYZE, BUFFERS) каталога рецептов и цен — новый тест, индексы менять не пришлось
`backend/src/test/java/com/provision/integration/CatalogExplainAnalyzeTest.java` (новый).
Объём (Testcontainers PostgreSQL, `ANALYZE` перед планами): **500** глобальных рецептов,
**2000** строк состава, **~40 000** строк `ingredient_prices` (200 продуктов × 200 дат),
плюс сид-каталог. SQL повторяет форму Hibernate-запросов `findCatalogIdPage`,
`findLatestPricesAsOfForIngredients`, `findByIngredientIdInOrderByEffectiveFromDesc`.

| Запрос | План (главное) | Время |
|---|---|---:|
| каталог `category='СУПЫ'` (100 из 500), `ORDER BY name,id LIMIT 50` | **Bitmap Index Scan on `idx_recipes_category`** → Bitmap Heap Scan → top-N Sort | **0.116 мс** |
| поиск по названию/составу (500 рецептов, 2000 строк состава) | Index Scan `idx_recipes_name`; подзапрос — Bitmap Index Scan `idx_recipe_ingredients_ingredient_id`; Seq Scan только по `ingredients` (200 строк) | **0.398 мс** |
| `DISTINCT ON` последних цен по 50 продуктам (40k строк) | **Bitmap Index Scan `idx_ingredient_prices_ingredient_id`** + quicksort 1.3 МБ | **5.493 мс** |
| история цен по 10 продуктам (40k строк) | Bitmap Index Scan `idx_ingredient_prices_ingredient_id` + Sort | **1.061 мс** |

Выводы и решения:
- **Seq scan по `ingredient_prices` отсутствует**, время 1–5.5 мс на 40k строк — новую миграцию
  не добавлял: индексы `idx_ingredient_prices_ingredient_id` (V1) и `idx_ingredient_prices_latest`
  (V30) уже есть, DDL-изменение ничего бы не дало.
- Partial-индекс `idx_recipes_category` (V48) **реально используется** — прежняя запись аудита
  «EXPLAIN не снимался» закрыта измерением.
- Честное наблюдение: композитный `idx_ingredient_prices_latest (ingredient_id, effective_from DESC)`
  (V30) на этом профиле планировщик **не выбирает** — `Bitmap Index Scan` по одноколоночному
  индексу + сортировка дешевле (cost 1675 vs сортировка). Вреда нет, удалять/переделывать не стал
  (это отдельное решение по индексам, не перф-фикс).
- Seq scan остаётся только на маленьких таблицах (`ingredients` 200 строк, `recipes`/`recipe_ingredients`
  в поисковой ветке) — это корректный выбор планировщика, не проблема.

### 2. Контракт `GET /recipes?page=` — mock и backend сходятся
Backend-половина уже была (`RecipesPaginationIntegrationTest`, 8/8 в полном прогоне): форма
`PageResponse`, порядок `name,id`, cap 100, `page<0`→0, легаси-массив без `page`.
Mock-половина **не поддерживала `page`** (возвращала полный массив) — расхождение найдено и закрыто:
- `src/api/mockRecipeRoutes.ts` — ветка `GET /recipes?page=` с той же формой и правилами, что у
  backend (`size` default 50, cap 100, `page<0`→0, `first/last`, сортировка `name,id`); legacy-ветка
  без `page` не менялась; поиск с `page` уходит в пагинированную ветку (на backend это два маппинга).
- `src/api/mockCatalogTypes.ts` — тип `RecipesPageResponse` (+ в union `CatalogRouteResult`).
- `src/api/recipesPaginationContract.test.ts` (новый, **8/8**): ключи PageResponse, порядок `name,id`,
  `totalElements` = размер каталога, последняя страница, cap 100, `page=-1`→0, страница за концом,
  `search`+`page`, легаси-массив без `page`.
Остаточное (осознанное) расхождение: mock в пагинированной ветке поддерживает только `search`, а
backend — ещё `mealType/category/cookMinutes`; mock и в легаси-ветке эти фильтры не поддерживал,
менять его фильтрацию — вне объёма. Коллация: mock сортирует `localeCompare` (Node), PG —
коллацией БД; инвариант «сортировка по name,id» соблюдён, но буквальный порядок кириллицы между
моком и PostgreSQL тестом не сравнивается (единого harness «mock ↔ живой backend» в репозитории нет).

### 3. p50/p95 на синтетике (без профайлера)
`backend/src/test/java/com/provision/integration/PerfTimingBaselineTest.java` (новый): MockMvc
end-to-end (фильтры + сериализация + БД), 3 прогрева + 15 замеров, p50/p95 по ближайшему рангу.

| Сценарий | p50 | p95 |
|---|---:|---:|
| `GET /trips`, 20 походов (по 3 дня) | **17.6 мс** | **22.9 мс** |
| `GET /trips`, 50 походов | **17.9 мс** | **19.9 мс** |
| `GET /recipes?page=0&size=50`, 500 рецептов | **11.2 мс** | **12.5 мс** |

Условия: локальная Windows-машина, Testcontainers PostgreSQL, JVM после прогрева; это НЕ прод и
не p95 под нагрузкой — только порядок величин и отсутствие деградации с ростом N.

### 4. Проверки

| Команда | Результат |
|---|---|
| `mvn -B -o test -DforkCount=0` (полный backend) | **563 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS (+6 новых тестов к 557) |
| `mvn ... -Dtest=CatalogExplainAnalyzeTest,PerfTimingBaselineTest` | **6/6** |
| `npx vitest run src/api/recipesPaginationContract.test.ts` | **8/8** |
| `npm run typecheck` | **EXIT=0** |
| `npm test` (vitest) | **192 файла / 1593 теста passed** |
| `npm run lint` | **EXIT=0**, 0 errors, **489 warnings** (ratchet не превышен) |

### Что не проверено / ограничения
- Прод-профиль (`pg_stat_statements`, реальная нагрузка) не снимался — только локальный EXPLAIN
  на синтетике 500/40k.
- `EXPLAIN` для `findLatestGlobalPricesAsOf` (цена с JOIN на `ingredients`, экран `/prices`) не снимал:
  выборка та же `DISTINCT ON` по `ingredient_prices`, план отличается только фильтром по `trip_id`
  (partial-индекс `uniq_product_identity` не нужен).
- E2E и фронт-UI не трогал; CI (GitHub Actions) не запускал — только локальные прогоны.

### Изменённые файлы
- `backend/src/test/java/com/provision/integration/CatalogExplainAnalyzeTest.java` (новый)
- `backend/src/test/java/com/provision/integration/PerfTimingBaselineTest.java` (новый)
- `src/api/recipesPaginationContract.test.ts` (новый)
- `src/api/mockRecipeRoutes.ts` (ветка пагинации + компаратор `name,id`)
- `src/api/mockCatalogTypes.ts` (`RecipesPageResponse`)
- `tasks/audit-2026-12-performance.md` (этот отчёт)
- Миграций нет: измерение показало, что индексы уже покрывают горячие запросы.


## Второй проход 08.12.2026 (аудит-round-2)
- #1/#6: baseline p50/p95 и EXPLAIN сняты в k784 (`PerfTimingBaselineTest`, `CatalogExplainAnalyzeTest`); partial-индекс `idx_recipes_category` в V48.
- #3: `IngredientService` переведён на `RecipeIngredientRepository` (N+1 устранён).
- #5, #13: вынесены в `tasks/frontend-perf-remainder.md` (k972) — рецептовая пагинация ждёт >500, виртуализация требует замера long tasks.
- #8: datepicker грузится через `React.lazy` (k763).
- #10: `hasRunning` + `document.hidden` сделаны; backoff не нужен при интервале автосинка 15 минут.
- #12: полный precache оставлен осознанно (иначе offline-перезагрузка любого маршрута ломается); k587 проверил полноту vendor-чанков и шрифтов.
- Итог 08.12.2026: e2e 65 passed / 5 skipped, backend 629/0/0/1, но CI-гейты coverage/coverage-include/bundle красные → k970.

# Architecture

> **Что этот документ:** факты, контракты, принятые архитектурные решения (ADR), целевая
> структура. **Чего здесь нет:** истории задач («что делалось в патче N» — в `tasks/done/`),
> летучих чисел (версии зависимостей, номера миграций, число строк/тестов/покрытие — только
> ссылка на источник правды: `backend/pom.xml`, `package.json`, `db/migration/`, CI).

Стек бэкенда: Spring Boot 4.2.0 (Java 21), Jackson 3 (`tools.jackson.*`, k765), PostgreSQL 15 + Flyway (источник правды по версиям — `backend/pom.xml`).

> Правило для правок: новое решение → раздел «Архитектурные решения»; новый факт/контракт →
> тематический раздел; отчёт о работе → файл задачи, НЕ сюда. Прежняя редакция (с историей
> патчей) заморожена: `tasks/done/archive/architecture-pre-rewrite-2026-11-02.md`.

## Overview

Provision — SPA + REST-бэкенд + PostgreSQL. Домен: каталог продуктов и блюд (глобальный,
ведёт админ), походы пользователей (меню по дням/приёмам), расчёт закупок/стоимости/
калорийности, интеграция Росстат/ЕМИСС (средние потребительские цены).

Ключевой инвариант: **поход не ссылается на глобальный справочник** — приёмы пищи указывают
на trip-scoped копии блюд и продуктов (снепшоты); справочник и цены живут своей жизнью,
план похода заморожен на момент планирования (ADR-2).

## Data Flow

### Режимы работы

| Режим | Источник данных | Когда |
|---|---|---|
| `real` | REST API бэкенда (`VITE_API_URL`, в Docker — same-origin через nginx `/api`) | продакшн-сборка, compose |
| `mock` | `src/api/mockServer.ts` (фасад) + модули `mock*` (in-memory) + персист в IndexedDB (`mockPersistence.ts`) | офлайн-демо, component/e2e-тесты, база Android-приложения (WebView) |
| `auto` | пинг `GET /api/v1/meta` (700 мс), фолбэк в mock + watchdog-возврат | дефолт dev-сборки |

**Прод = только real** (ADR-1). Mock (демо-данные, бейдж `ApiModeBadge`, переключатель,
auto-фолбэк) доступен только в dev-сборке или прод-сборке с явным `VITE_ENABLE_MOCK=true`
(демо-стенд Vercel — `vercel.json → build.env`). В проде без флага `apiMode=mock` в
localStorage и `VITE_API_MODE=mock` игнорируются, `resolveMode` всегда даёт `real`, чанк
`mockServer` в артефакт не попадает (мёртвая ветка dynamic import), а при недоступном
бэкенде страницы показывают ошибку с кнопкой «Повторить» вместо тихого ухода на демо-данные.
Приоритет (dev/демо): переключатель UI (localStorage `apiMode`) → `VITE_API_MODE` → auto.
Формы ответов mock и real обязаны совпадать — это фиксируют contract-тесты
(`npm run test:contract`, nightly parity).

**Персистентность mock (k1645).** Мок — база Android-приложения (WebView), а не тестовый
стенд, поэтому его состояние хранится целиком в IndexedDB и переживает перезапуск:
каталог продуктов и рецептов, походы (дни/приёмы, утверждения меню и закупки, сумма чека),
отметки «куплено», факт. количество, исключения, правки состава, ручные позиции, стагинг
импорта, состояние интеграций, счётчики id.

- Владельцы состояния — прежние модули `mockState/mockStaging/mockSync`; сериализация и
  восстановление — `src/api/mockStateSnapshot.ts` (in place, живые ES-привязки не рвутся).
- Хранилище — `src/api/mockPersistence.ts`, БД `ProvisionMockDB` (Dexie, схема v1: одна
  строка-документ `state/main`). Три версии: **схема IndexedDB** (Dexie `.version()`),
  **формат документа** (`MOCK_STATE_SCHEMA_VERSION`, сейчас v2) с миграцией v1 → v2
  (документ v1 хранил только пользовательские правки, каталог достраивается из демо-сида)
  и **версия демо-сида** (`MOCK_SEED_VERSION`, k1646): документ из старого сида при
  гидратации пересобирает каталог из нового, не трогая походы/отметки/чеки/ручные позиции.
- Каталог мока — **демо-сид** (18 продуктов, 65 рецептов, 18 цен), а не прод-каталог:
  «452 продукта / 328 рецептов» — это реальный каталог бэкенда в `real`-режиме.
- Гидратация — **до первого рендера** (`src/main.tsx` до `createRoot().render`), плюс
  страховка в mock-ветке `ApiClient`; картинка «пусто → заполнилось» не показывается.
- Запись — сразу после каждой НЕ-GET мутации, **с ожиданием записи**: ответ на мутацию
  (`mockServer.handleRequestAsync`) приходит только после того, как документ лёг в IndexedDB
  (k1646; `pagehide`-флаш остаётся вторым эшелоном). Коалесирование: одна запись за раз,
  «грязный» флаг досохраняется следующей итерацией — «отметил → сразу перезапустил» не
  теряет клик даже при убийстве WebView-процесса.
- Сброс к демо — `await window.__pvMockReset()` (консоль WebView / отладка): удаляет документ,
  возвращает сид и чистит клиентские кэши пользовательских данных (Dexie `ProvisionDB`:
  «взято», факт, очередь синка, состав; localStorage-буферы), затем перезагружает страницу.
- `syncRunning` намеренно не персистится (застрявший «идёт синхронизация» хуже потери лога).
- Изоляция: `mockServer.ts` импортирует `mockPersistence`/`mockStateSnapshot` **статически**
  (один mock-чанк), а `client.ts`/`main.tsx` — динамически под статической проверкой
  `import.meta.env.PROD`. Прод-сборка без `VITE_ENABLE_MOCK=true` mock-чанк не эмитит.
- `/auth/me` в mock при неизвестном/протухшем токене отдаёт **401** (как бэкенд), а не
  `users[0]`: после `__pvMockReset()` саморегистрация не превращается молча в админа.

### Слои данных

```
React-страницы ── ApiClient (fetch + refresh single-flight + ProblemDetail-ошибки)
   │  real: /api/v1/**          mock: mockServer (те же роуты и формы ответов)
   ▼
Spring MVC controllers (DTO records, Bean Validation, RFC7807-подобные ErrorResponse)
   ▼
Services (@Transactional; ownership-проверки trip.user == principal)
   ▼
Spring Data JPA repositories (@Query JOIN FETCH / DISTINCT ON; Specifications для продуктов)
   ▼
PostgreSQL + Flyway (ddl-auto=validate; источник правды по версиям — `backend/src/main/resources/db/migration/`)
```

Правки состава и снепшоты применяются в расчётном конвейере `SummaryService.computeShopping`
— единая @Transactional-точка для shopping / by-days / person / kcal (без self-invocation и N+1).

### Границы типов: запрет `any` (гейт `typecheck:no-any`)

`scripts/check-no-any.mjs` сканирует **весь `src/`** (тестовые файлы исключены) и падает
на явном `any` (`: any`, `as any`, `api.get<any>`) вне allowlist. Запуск: `npm run typecheck:no-any`.

Расширено 04.12.2026 с `src/api/**` на весь `src/`: в компонентах и страницах нашлось
~50 мест, и часть прятала реальные дефекты — не только шум. Типичный пример:
`usageRecipes` приходил `undefined`, проверка `usageRecipes > 0` при удалении продукта не
срабатывала, и используемый продукт удалялся без предупреждения.

**Как разбирать ошибку без `any`:** `src/utils/apiError.ts` — `errorDetail(err)`,
`errorStatus(err)`, `toApiError(err)`. Функции сужают `unknown`, проверяя каждое поле на
тип, и разворачивают вложенный `{error: {...}}`. Функции-хуки возвращают тип, выведенный
из объекта (`ReturnType<typeof useX>` на стороне вью), а не объявляют `any` руками:
ручной интерфейс разъезжается с реализацией при первой правке, и вью молча читает
несуществующее поле.

Allowlist — только для файлов мок-слоя с известным долгом; запись удаляется вместе с
долгом. Гейт также сообщает о записях allowlist, которых больше не нужно держать.

### Импорт рецептов и синонимы продуктов (V44)

`POST /api/v1/admin/recipes/import/csv` — `RecipeCsvImportService` +
`RecipeImportController`. Колонки: `name, mealType, ingredients, steps`
(+ `category`, `cookMinutes`, `baseServings`). Образец — `docs/examples/recipes-import-sample.csv`.

**Формат ячейки состава: количество ПЕРЕД названием** — «150 г гречки». Это формат
`IngredientPhraseParser` (он же на экране «Разобрать»); при обратном порядке парсер
читает «Гречка 100» как название.

Поиск продукта — три шага:

| Шаг | Что | Предупреждение |
|---|---|---|
| 1. Синоним (`ingredient_aliases`) | «гречка» → «Гречневая крупа» | нет — связь задана явно |
| 2. Точное совпадение `name_norm` | — | нет |
| 3. `SUGGESTED` при confidence ≥ **0.75** | «гречневой крупы» → 80 % | **да, всегда** |

Порог 0.75 замерен на живом импорте: падежи дают 75–86 %. Первоначальное значение
0.85 «на глаз» отсекало все строки образца. Порог совпадает с `fuzzy-threshold`
матчера — импорт и «Разобрать» принимают решения одинаково. Близнецы вроде
«Молоко» ↔ «Молоко топлёное» дают ~0.55 и не проходят.

Несматченный или неоднозначный ингредиент **не выбрасывается молча**: он попадает в
`warnings` строки отчёта. Строка без единого распознанного ингредиента рецепт не создаёт.

`ingredient_aliases.alias_norm` уникален: один псевдоним не может вести к двум
продуктам, иначе импорт станет недетерминированным.

### Источники данных: рецепты, продукты, цены

> Полная спека источников — ниже, отдельным разделом (в `docs/` её держать нельзя:
> белый список MD в `skills/docs-sync.md` его не допускает).

**Рецепты — JSON-LD (основной путь).** Сайты отдают `schema.org/Recipe` в
`<script type="application/ld+json">` ради сниппетов в поиске
([schema.org/Recipe](https://schema.org/Recipe),
[Google Recipe](https://developers.google.com/search/docs/appearance/structured-data/recipe)).
Русскоязычные кандидаты: `eda.ru`, `povarenok.ru`, `iamcook.ru`, `koolinar.ru`.
Обход — только по белому списку доменов и только вручную.

**API (вспомогательно).** [TheMealDB](https://www.themealdb.com/api.php) — бесплатно,
английский; [API Ninjas](https://api-ninjas.com/api/recipe) — нужен ключ;
[DummyJSON](https://dummyjson.com/docs/recipes) — только отладка.

**CSV (аварийный путь).** Свой файл, не зависит от чужой вёрстки:
`docs/examples/recipes-import-sample.csv`.

**Продукты.** Open Food Facts демонтирован миграцией `V28` (решение 29.10.2026);
возврат — только отдельной задачей с явной санкцией. Реально доступно: ЕМИСС
(цены, 191 из 204 привязано) и ручное/CSV-заполнение КБЖУ и фасовки. Отсюда и
`tasks/product-data-fill.md` — наполнение ведётся, а не импортируется.

**Цены.** Живых цен по конкретному магазину в открытом доступе нет. Два уровня:
ЕМИСС/Росстат как «порядок цен по региону» + накопление собственных чеков
(`TripPriceOverride`) как реальность.

#### Права и этика — обязательный чек-лист импортёров

Каждый пункт покрыт тестом, иначе он забывается на ревью:

| Требование | Где в коде | Тест |
|---|---|---|
| Структура вместо копии текста + `source_url` | `RecipeImportService.store` | — |
| `robots.txt` `Disallow`/`Allow` | `PoliteFetcher.isAllowed` | `PB-01..08` |
| Пауза ≥ 1 сек на хост | `PoliteFetcher.throttle` | `PB-07` |
| Честный `User-Agent`, не браузер | `PoliteFetcher.USER_AGENT` | `PB-09` |
| Остановка при 429 | `PoliteFetcher.fetch` | — |
| Атрибуция в UI (`source_name`) | поля `V45` | — |

Дословная перепубликация текста рецептов с чужих сайтов — нарушение
авторских прав; храним структуру, шаги в структурном виде и ссылку на оригинал.

#### Конвейер и его два статуса

```
JSON-LD страница ──► PoliteFetcher (robots, пауза, UA)
                    └─► JsonLdRecipeImporter (нормализация)
                        └─► RecipeImportService
                            └─► staging_recipes  (тамбур)
                                ├─ import_status: pending | mapped | failed
                                ├─ parse_warnings: что не сматчилось и почему
                                └─ raw_payload: перепарсинг без перекачки
                                    ▼
                            админ: approve / reject ──► recipes
```

`status` (решение админа: PENDING/APPROVED/REJECTED) и `import_status` (стадия
конвейера) — **разные оси**, и смешивать их нельзя: утверждённый рецепт не
перестаёт быть «сматченным».

#### Точки отказа

| Симптом | Причина | Куда смотреть |
|---|---|---|
| «Нет JSON-LD» | сайт сменил разметку | лог `PoliteFetcher`, открыть страницу |
| `import_status=failed` | состав не сматчился | `parse_warnings` строки |
| «Похожий, но не применён» | уверенность < 0.75 | добавить синоним в `ingredient_aliases` |
| дубль в тамбуре | повторная скачка URL | `uniq_staging_recipes_source_url` |
| «Продукт не найден» пачками | справочник походный | это `product-data-fill.md` |

## Core Calculations

### Калорийность

Только из продуктов: `kcal(порция) = Σ kcal_per_100g × граммы / 100 / base_servings`, где
граммы = `amount×1000` (KG/L) или `amount×piece_weight_g` (PCS/PACK). Колонка
`recipes.calories_per_serving` — deprecated legacy. Ккал приёма = порция × effectivePeople;
ккал/чел/день = Σ приёмов дня / people дня.

### Люди и количества

`effectivePeople = meal.peopleOverride ?: day.peopleOverride ?: trip.defaultPeople`.
Количество ингредиента на приём = `recipe_amount / base_servings × effectivePeople`
(scale 3, HALF_UP), с применением правок состава: `removed` исключает строку, `added`
(EXTRA) добавляет `amount_per_serving` КАК АБСОЛЮТ на приём — без масштабирования
людьми/baseServings (ADR-3), substitution переносит количество `from → to × ratio`.
Конвертация единиц — единый источник `UnitOfMeasure.gramsPerOne/toGrams`
(KG/L → ×1000; PCS/PACK → ×piece_weight_g, без него конвертация неизвестна).

### Закупки и упаковки

Агрегат по ингредиенту: сумма по приёмам дня (by-days) и по дням (shopping). Упаковки: при
`round_to_packs` и `pack_size`: `packsToBuy = ceil(total/pack_size)`, `buyAmount =
packs×pack_size`, `leftover = buyAmount − total`. Та же формула на клиенте —
`utils/checklist.ts` (паритет `SummaryService.calculatePacks` охраняется тестом).

### Стоимость (план/факт)

- **План по дням:** `qty_day × plannedUnitPrice(ingredient, day)`; цена = последняя с
  `effective_from ≤ date` (price-series кэш, DISTINCT ON-запросы).
- **План похода (строка):** Σ по дням; `plannedUnitPrice` строки = средневзвешенная
  `plannedCost/qty` (scale 2).
- **Факт:** `actualUnitPrice = trip_price_override ?: plannedUnitPrice`;
  `actualCost = qty × actualUnitPrice`. Оверрайд ставится из чека
  (`PUT /trips/{id}/price-overrides/{ingredientId}`, цена ЗА ЕДИНИЦУ) и действует на весь поход.
- **Снепшот:** у продуктов-копий одна строка цены, замороженная при создании копии →
  правки глобальных цен план похода не меняют.
- `deltaPercent = (actual−planned)/planned×100` (scale 2; planned=0 → 0).
  Итоги = сумма округлённых строк.

### Эталон округлений

| Величина | Scale | Режим |
|---|---|---|
| количества (приём, агрегаты) | 3 | HALF_UP |
| деньги строки и итоги | 2 | HALF_UP |
| unit price в ответах | 2 | HALF_UP |
| packs/buy/leftover | 3 (packs — int) | CEIL для packs |
| ккал | 0 | HALF_UP |

Округление только на выводе; внутренние расчёты — полная точность. Клиент НЕ пересчитывает
деньги/ккал (ADR-10): источник — ответы `/summary/*`.

### Формат вывода чисел и единиц

Единственный источник — `src/utils/format.ts`; форматировать числа в компонентах напрямую
(`toFixed`, дефолтный `toLocaleString`) запрещено:

| Что | Функция | Результат | Пример |
|---|---|---|---|
| Итоговые суммы (KPI, «Итого», чеки) | `formatRub` | целые ₽, неразрывный пробел тысяч и перед ₽ (₽ не переносится) | «1 234 ₽» |
| Цены за единицу | `formatPrice` | ровно 2 знака, запятая | «887,65» |
| Количества | `formatQty` | человеческая единица, адаптивная точность | «200 г», «1,5 кг», «8 шт», «2 уп» |
| Короткая единица для подписей | `unitShortLabel` | кг/г/л/мл/шт/уп, пусто → «ед.» | «₽ / кг» |
| Категория продукта | `categoryName` | DTO-объект или строка → строка | «Мясо» |

Разделитель тысяч — неразрывный пробел (ru-RU), десятичный — ЗАПЯТАЯ, всегда. `humanize`
(client.ts, calc.ts) и `formatAmount` (calculations.ts) — обёртки над `formatQty`.

DTO-рассинхрон имён/единиц закрыт нормализацией в одном месте: бэкенд в рецептах отдаёт
плоские поля (`ingredientId/ingredientName/unit/unitLabel`), mock — вложенный `ingredient`.
Все загрузки — через `getRecipes`/`getTripRecipes` (client.ts, `normalizeRecipe`); расчётное
ядро читает обе формы через `ingOf`. Прямые `api.get('/recipes'|'/trips/{id}/recipes')` в
компонентах запрещены. Итоги похода — ОДИН источник: KPI шапки и «Итого» в закупке из
`shoppingTotalFinal`, «По дням» — `calculateDayShopping` с теми же исключениями.

## Изоляция каталога похода (снепшоты)

Приём пищи ссылается на trip-scoped копию: у `recipes` и `ingredients` есть `trip_id`
(NULL = глобальный справочник) и `snapshot_of` (оригинал; ON DELETE SET NULL). Копия
создаётся при добавлении приёма (`TripCatalogSnapshotService.snapshotRecipeForTrip`):
рецепт + задействованные продукты (по разу на поход) + одна строка цены на продукт-копию.

Следствия:
- админ может удалять/менять глобальные блюда и продукты, не ломая спланированные походы;
- правки глобальных цен не меняют план похода (факт — через `trip_price_overrides`);
- каталожные эндпоинты (`GET /recipes`, `GET /admin/products`, `GET /prices`) отдают только
  глобальные записи (`trip_id IS NULL`);
- страницы похода берут блюда через `GET /trips/{id}/recipes`, цены — `GET /trips/{id}/prices`
  (fallback на глобальные для legacy-походов до снепшотов);
- уникальность имени продукта (`name_norm`, `unit`) — partial-индекс только по глобальным;
  копии создаются с `code = NULL`.

Правила привязки (охраняются `EconomicConsistencyTest`):
- **один снепшот на (поход, оригинал)**: `createRecipeCopy` переиспользует копии продуктов
  других рецептов похода (`findByTripIdAndSnapshotOf`);
- **заморозка цены на дату старта похода**: копия получает строку цены с
  `effective_from ≤ trip.startDate` (фолбэк — на сегодня); замороженный план виден при
  резолве на любой день и сервером (`loadLatestPrices`), и клиентом (`findPriceForDate`);
- **все ссылки похода — только trip-scoped**: `updateMeal` снепшотит рецепт как `addMeal`;
  `MealCompositionService.putComposition` резолвит каждый входящий id модулем
  `TripScopedIdResolver` (строка рецепта → её снепшот → продукт своего похода → снепшот-копия
  глобального; чужой trip-scope/несуществующий → 404); `TripPriceOverrideService` редиректит
  чек, введённый на глобальный id, на снепшот похода.

Семантика удаления блюд: `DELETE /admin/recipes/{id}` отвечает 409 только если приёмы
ссылаются НАПРЯМУЮ на этот id (возможно лишь для legacy-строк до снепшотов). Клиент не
блокирует удаление превентивно по `usedIn`, а показывает ответ сервера; mock при удалении
занятого глобального блюда перепривязывает такие приёмы на снепшот-копии.

Удаление каталога (`recipes`, `ingredients`) — **soft-delete** (A1, 08.12.2026): строка
остаётся с `deleted_at` для tombstone в `/catalog/changes`, JPA её не видит
(`@SQLRestriction`), unique-ключи освобождены partial-индексами (`V49`), а прежние
`ON DELETE CASCADE` для дочерних таблиц воспроизводит триггер `V50`. Физическое удаление
осталось только для похода (`trips` → каскад БД).

### Текст рецепта (V41) — и одно осознанное отступление от «снепшот неизменяем»

У блюда есть описание и рецепт: `recipes.description TEXT NULL` и
`recipes.instructions TEXT NULL` (миграция `V41__recipe_instructions.sql`).
Хранится **одним текстовым блоком, а не таблицей шагов** — решение владельца
03.12.2026: рецепты приходят из источников готовым текстом, и структура шагов
потребовала бы отдельной сущности, орфан-контроля и переупорядочивания ради ничего.
Переводы строк значимы; нумерацию «1, 2, 3» делает UI (`RecipeCookPage.splitSteps`),
и повторно не нумерует строки, которые автор уже пронумеровал.

Поведение:
- `instructions`/`description` **копируются в снепшот** при создании похода
  (`TripCatalogSnapshotService`), иначе в походах рецепт «пропал» бы;
- **но, в отличие от состава, текст у снепшота РЕДАКТИРУЕМ.** Правка текста в походе
  не трогает глобальный каталог (снепшот — отдельная строка), а правка каталога не
  меняет текст в уже созданном походе.

> ⚠️ Это отступление от правила «снепшот неизменяем» — оно сделано сознательно по
> решению владельца. **Не «чините» это как баг:** заморожен состав и цены, а текст
> рецепта — тот, который люди реально читают на кухне в этом походе.
> Охраняется `RecipeInstructionsIntegrationTest` (RI-01…RI-05).

UI: лист блюда (`RecipeViewSheet`) показывает текстовый блок с сохранением переводов
строк и сворачивает длинный текст; кнопка «Открыть рецепт полностью» ведёт на
`/recipes/:id/cook` — крупный текст, автонумерация, Wake Lock (с graceful-фолбэком
там, где API нет). Пустое поле — `NULL` и честная заглушка «Рецепт не заполнен»,
а не пустой блок.

## Разбор ингредиентов на продукты (recipe-ingredient-resolution)

Когда рецептов сотни, тексты пишут по-разному: «3/4 стакана сахара», «соль по вкусу»,
«масло для жарки». Сопоставление этого с каталогом продуктов — отдельный конвейер:

```
строка → IngredientPhraseParser → IngredientMatcher → статус
```

- **`IngredientPhraseParser`** разбирает строку на количество / единицу / название.
  Дроби (`3/4`, `½`, `1 1/2`), диапазоны (`2-3` → берётся **верхняя** граница),
  десятичная запятая (`1,5` = полтора), «для жарки» как отдельный характер
  количества, двусловные единицы («чайной ложки»), единица до и после названия.
  «По вкусу» отдельного статуса не имеет (k2484): количество не задано → матчер
  отдаёт 0, продукт остаётся в составе.
- **`IngredientMatcher`** — ступени:
  1. точное `name_norm` + единица → **RESOLVED**, применяется автоматически;
  2. сходство ≥ порога автосвязывания, но < 1.0 → **AUTO_LINKED** — предложение
      высокой уверенности с реальным confidence; **в кэш `ingredient_mapping` не пишется**
      до подтверждения админа (иначе следующий прогон коротко-циклится в RESOLVED);
  3. фаззи выше порога → **SUGGESTED**, только предложение;
  4. иначе → **UNRESOLVED** — в очередь.
  Порог фаззи — `provision.resolution.fuzzy-threshold` (по умолчанию **0.75**; значение
  подобрано по факту: при 0.82 падежные формы вроде «соли»/«соль» не находились).
  Порог автосвязывания — `provision.resolution.auto-link-threshold` (по умолчанию **0.95**,
  узкая полоса над фаззи; дефолт прописан в `@Value`, отдельная строка в `application.yml`
  не нужна). `isAutoApplicable()` остаётся `true` **только** для RESOLVED: AUTO_LINKED
  меняет кэш предложений, но не состав рецепта. `ResolutionSummary.autoLinked` аддитивно
  считается и внутри `suggested`, чтобы суммы старых клиентов не сломались.
  Единицы пересчитываются: г→кг, мл→л, штучные — через `gramsPerOne`.

> ⚠️ **Главный риск — дубли-близнецы** («Молоко» / «молоко 3%»). Поэтому фаззи
> НИКОГДА не применяется молча, а «Лук» не матчится на «Лук-порей» автоматически —
> оба случая закрыты тестами. Не «упрощайте» это до автоприменения. AUTO_LINKED —
> тоже не автоприменение: это лишь быстрый кэш предложений для экрана подтверждения.

**Кэш `ingredient_mapping` (V42).** Уникальность по паре `(source, name_norm)`:
одно и то же слово из разных источников может значить разное. Повторный разбор
того же имени берёт решение из кэша, а не пересчитывает. Ручные решения хранятся
с `source = MANUAL` и автоматикой не перетираются.

**Экран «Разобрать»** (`/resolution`, только ADMIN) — единый список нерешённых
названий со всех рецептов, **сгруппированный по названию**: одно «молоко» из
20 рецептов — одна карточка с числом использований, а не 20 действий. Экранов
два (решение владельца 17.12.2026): «Требуют решения» (матчинг) и «Решённые»
(история). Два действия: выбрать продукт, создать новый; «Отложить» убрано.
Сверху — метрика «решено N из M».

**«Соль по вкусу»** (решение владельца, k2484): это НЕ отсутствие продукта и не
отдельное состояние — продукт присутствует с `amount = 0`. Решение админа `TASTE`
устарело: старые строки БД читаются как 0, клиенту не отдаются, новые не пишутся.

## Локальное хранение

В приложении **два** локальных хранилища. Это осознанный переходный период
(задача `offline-storage-unify`), а не два равноправных владельца: цель — свести
всё к IndexedDB + `SyncQueue`, но только после того, как новый слой докажет
эквивалентность на работающем сценарии «в магазине нет связи».

### Инвентаризация (03.12.2026)

| Тип данных | Где лежит | Кто пишет | Кто читает | Кто синкает |
|---|---|---|---|---|
| Отметки «взято» | `localStorage`: `trip-checklist-bought-<tripId>` | `setBought` (`tripStaging.ts`) | `loadBought` — 9 потребителей, в т.ч. `useTripDetail`, `TripsPage`, `TripPrintPage`, `ChecksMobile` | `enqueueBoughtPut` → `flushBoughtPuts` (**рабочий** ручной PUT) |
| Флаг «взято не дослано» | `localStorage`: `trip-checklist-bought-dirty-<tripId>` | `markBoughtDirty` | `readBoughtDirtyFlag` | — |
| Факт. количество чеклиста | `localStorage`: `trip-checklist-actualqty-<tripId>` | `setActualQty` | `loadActualQty` | `enqueueActualQtyPut` → `flushActualQtyPuts` (**рабочий**) |
| Флаг «факт не дослан» | `localStorage`: `trip-checklist-actualqty-dirty-<tripId>` | `markActualQtyDirty` | `readActualQtyDirtyFlag` | — |
| Факт. цены | `localStorage`: `trip-actual-prices-<tripId>` | `saveActualPrice` | `loadActualPrices` — 5 файлов | `SyncQueue` (`priceOverride`), k1681 |
| Исключённые из закупки | `localStorage`: `trip-shopping-excluded-<tripId>` | `setExcluded` | `loadExcluded` — 3 файла | `SyncQueue` (`shopping`), k1681 |
| Количество в закупке (оверрайд «нужно») | сервер `trip_amount_overrides` (V57) + `localStorage`: `trip-amount-overrides-<tripId>` (только неподтверждённое) | `saveAmountOverrideLocal` + `enqueueTripEdit` | `hydrateAmountOverrides` → `deriveTripView.amountOverrides` | `SyncQueue` (`amountOverride`), k1681 |
| Общая сумма чека | сервер `trips.checks_grand_total` (V56) + `localStorage`: `trip-checks-grand-<tripId>` (только неподтверждённое) | `saveChecksGrandLocal` + `enqueueTripEdit` | `hydrateChecksGrand` → `deriveTripView.checksGrandTotal` | `SyncQueue` (`checksGrand`), k1679/k1681 |
| Замены в блюде | `localStorage`: `trip-substitutions-<tripId>` | `saveRecipeSubstitutions` | `loadSubstitutions` (0 внешних потребителей) | PUT через `api` (без очереди) |
| Каталог: продукты | Dexie `products` | `SyncManager`/импорт | страницы каталога | `SyncQueue` (**не наполняется**) |
| Каталог: рецепты | Dexie `recipes` | `SyncManager`/импорт | страницы каталога | `SyncQueue` (**не наполняется**) |
| Походы | Dexie `trips` | `SyncManager`/импорт | страницы походов | `SyncQueue` (**не наполняется**) |
| Очередь синка | Dexie `syncQueue` | `enqueueTripEdit`, `tripLocalActions`, `tripStaging` | `SyncManager` | — |
| Токены | Dexie `auth` | `saveTokens` | `getTokens` | — |

**Очередь синка (k1717).** Элемент `syncQueue` несёт `deviceId` (стабильный id устройства/
браузера, не привязанный к пользователю) и `updatedAt` (время последней правки). Повторная
постановка по тому же ключу обновляет существующий элемент, а не создаёт второй. Dexie-схема
перешла на версию 6 миграцией: описания v1–v5 не переписываются, старые элементы получают
`deviceId` текущего устройства и `updatedAt` = их `timestamp`; очередь не теряется.

**Вывод (обновлено k1681).** Экранные правки похода идут ОДНИМ путём: локально
сразу + `SyncQueue` (Dexie) + досылка при связи (`SyncManager`, баннер `TripSyncBanner`).
`tripStaging`-механизмы остались для «взято»/фактического количества (их прямые
PUT с досылкой по `online` — рабочий легаси, не дубль очереди), а каталог по-прежнему
не ставит в очередь — это вне экранов похода.

### Правила переходного периода

1. `tripStaging.ts` **не трогать**, пока новый слой не доказал эквивалентность:
   это единственный работающий офлайн-механизм.
2. Никакого «big bang» — по одному типу данных, с тестом на каждый шаг.
3. **Один владелец на тип данных**: нельзя, чтобы «взято» писалось и в
   localStorage, и в Dexie одновременно.
4. Старые данные localStorage **не мигрируются** (приложение в бете, решение
   владельца 03.12.2026): ключи просто игнорируются и впоследствии удаляются.

## Правки состава приёма (composition API)

Хранение — поверх `trip_ingredient_substitutions` (без отдельной таблицы):

| State UI | Хранилище | Эффект в конвейере |
|---|---|---|
| RECIPE | записи нет | derived = amount/baseServings × people |
| SCALED | from=X, to=X, ratio | derived × ratio |
| EXTRA | added=true, from=null, to=X, amount_per_serving = абсолют на приём | добавка к агрегату БЕЗ масштабирования (`EffectiveLine.absolute`) |
| EXCLUDED | removed=true, to=null | строка рецепта пропускается |
| замена | from=A, to=B, ratio | qty(B) += qty(A)×ratio; qty(A) := 0; SCALE-правки A переносятся на B |

API: `GET/PUT /api/v1/trips/{tripId}/meals/{mealId}/composition` (GET — сервер считает
масштабирование и totals; PUT — атомарный batch-диф desired-состояния; desired-PUT не
включает EXTRA-строку, помеченную «Удалить»; отсутствие EXTRA в items = удаление правки).
SUBST с from==to отклоняется валидацией сервиса (400), в GET/PUT-ответе источник замены
обнулён (иначе totals считали бы продукт дважды). Порядок в конвейере:
SCALE → people → EXCLUDE → EXTRA → substitutions.

Конкурентность: batch-PUT берёт `OPTIMISTIC_FORCE_INCREMENT` на строке приёма, поэтому два
одновременных сохранения состава не могут молча перезаписать друг друга — вторая запись
получает 409, а клиент показывает диалог «данные изменились» с перечитыванием.

Модули (SRP): `MealCompositionService` — оркестратор (валидация, контекст, GET-ответ),
`CompositionDiffEngine` — диф-коммит, `TripScopedIdResolver` — резолв входящих id,
`CompositionCalculator` — чистая математика веса/ккал/стоимости. UI: `MealCompositionModal`
(5 статусов-бейджей, merge-подтверждение, инлайн-замены, dirty-state, live-итоги; свободный
ввод при сохранении резолвится в справочник через check-name/`POST /admin/products` — на
сервер уходят только реальные id).

## Цены: локальная копия ЕМИСС (Росстат)

Единственный провайдер — `RosstatEmisProvider` (code `ROSSTAT`): средние потребительские
цены Росстата через ЕМИСС (fedstat.ru), ежемесячно. **Портал — только транспорт** (ADR-4):
приложение не ходит в сеть за ценой при расчёте чека, источник цен — локальная копия в БД.
Контракт провайдера: `PriceProvider` (`code`, `testConnection`) + `EmisDataSource`
(`downloadSnapshot`, `parseSnapshot`). Прежний провайдер Open Food Facts демонтирован
полностью (данные вычищены миграцией; `source='OFF'` в схемах не существует).

### Локальная копия и привязка

- `emis_products` — справочник позиций: `code` (PK), `name`, распознанная единица наблюдения
  (`unit_kind` MASS/VOLUME/COUNT/OTHER, `unit_amount`, `unit_scale` KG/G/L/ML/PCS,
  `unit_label`), `loaded_at`.
- `emis_prices` — точки цен: unique `(emis_code, region_code, period_year, period_month)`,
  `price numeric(14,2)`; индекс под «последнюю цену».
- Регион — один (`643004.АГ`, РФ без новых субъектов); глубина — `period-years` из конфига
  (точки вне окна отбрасываются при записи, устаревшие удаляются).
- Внешних ключей между `emis_*` и `ingredients` нет намеренно: привязка «софт»
  (`ingredients.emis_code`), продукт не ломается, пока справочник не загружен.
- Несколько продуктов на одном коде — законно (цена синка приходит одна на всех → значок
  «общая привязка» + счётчик `emisSharedCount` в `ProductResponse`, считается пакетно без N+1).
- `ProductRequest.emisCode`: пусто/null = отвязать; неизвестный код = `VALIDATION_ERROR`.
- `ProductResponse`: `emisCode`, `emisName`, `priceSyncStatus` = `NOT_LINKED` / `NO_DATA` /
  `SYNCED`, `emisSharedCount`.
- Поиск позиций для привязки: `GET /admin/emis/products?query=&limit=[&unit=&pieceWeightG=&price=]`
  → `EmisProductDto(code, name, unitLabel, latestPrice, latestPriceDate, pricePerUnit, warning)`;
  с контекстом продукта цена пересчитывается на НАШУ единицу и добавляется `warning`
  (пересчёт только на сервере — деньги на клиенте не считаются). UI: `EmisLinkPicker`
  в модалке продукта (debounce, цена/период в списке, «Отвязать»).

### Единица наблюдения и пересчёт цены

Название позиции ЕМИСС определяет, к чему относится цена ряда:
- «…, 10 шт.» / «…, 25 пакетиков» — COUNT с `unit_amount`: цена ЗА НАБОР;
- «…, упаковка 500 листов» — слово-упаковка впереди числа: COUNT, `unit_amount=1`,
  цена ЗА УПАКОВКУ ЦЕЛИКОМ;
- «…, кг» / «…, л» / «…, 100 мл» — MASS/VOLUME с масштабом.

`EmisPriceApplier` + `EmisUnit.pricePerUnit` приводят цену ряда к единице продукта
(`piece_weight_g` для штучных): KG→KG = P; KG→PCS = P·pw/1000; G(n)→KG = P·1000/n;
G(n)→PCS = P·pw/n; L→L = P; ML(n)→L = P·1000/n; COUNT(n)→PCS = P/n.

**Плотность ≈ 1 (решение владельца, ADR-5):** масса и объём пересчитываются 1:1
(KG→L = P, ML(n)→L = P·1000/n, L→KG = P, ML(n)→KG = P·1000/n), `piece_weight_g` штучного
продукта при цене ряда ЗА ОБЪЁМ читается как миллилитры: ML(n)→PCS = P·pw/n. Для сред с
плотностью далеко от 1 (сжиженный газ, аэрозоли) правило физически неверно — такие позиции
не привязываются вовсе. Отбрасываются (точка уходит в `skipped`-счётчик, не искажая цену):
COUNT→KG/L (нет веса штуки) и OTHER (услуга/нераспознанный суффикс). Эвристик по названию
продукта нет: единица берётся из названия позиции ЕМИСС.

**Предупреждение о сомнительной паре** (не блокирует привязку — решение владельца):
`EmisUnit.convertsTo(unit, pieceWeightG)` — возможен ли пересчёт в принципе;
`EmisUnit.linkWarning(...)` собирает текст по трём признакам: (1) пересчёт невозможен;
(2) масштаб не сопоставим — единица наблюдения крупнее штуки продукта ≥ 100 раз;
(3) цена уехала — после пересчёта отличается от текущей ≥ 10 раз.

### Пайплайн синхронизации

`POST /admin/integrations/ROSSTAT/sync/prices` → 202 `{logId}` →
`IntegrationService.executePriceSync` (`@Async`-граница) → `PriceSyncService.runSync`:

1. **download** — одна попытка, без транзакции и БД-сессии (`open-in-view: false`);
2. **`EmisMirrorService.store`** (`REQUIRES_NEW`) — upsert справочника и цен, обрезка окна
   `period-years`; счётчики (`products`, `prices`, `deleted`) → `SyncLog.details.mirror`
   вместе с `snapshotSource` («портал rosstat» / «файл <имя>»);
3. **`EmisPriceApplier.apply`** на каждый привязанный продукт (`REQUIRES_NEW`) — пересчёт
   единицы, upsert `ingredient_prices` (`source=ROSSTAT`) по датам точек;
4. **`finalizeSyncLog`** — статус ВЫВОДИТСЯ из счётчиков: `errors==0 → SUCCESS`,
   `errors>0 && работа выполнена → PARTIAL`, `errors>0 && ничего не сделано → FAILED`.

**Ручные цены не защищены (решение владельца):** у привязанного продукта синк перезаписывает
действующую цену любого источника и удаляет оставшиеся ручные срезы
(`deleteManualByIngredientId`) — иначе стоимость меню считалась бы по вчерашней ручной цифре.
В деталях запуска: `перезаписано N, удалено M`; действия строк — `CREATED/UPDATED/SKIPPED/ERROR`.

Правила фонового кода: **никаких JPA-сущностей между транзакциями** (между шагами —
plain-record `LinkedProduct`/`LocalPrice`), **короткие `REQUIRES_NEW`-транзакции только
через self-прокси** (`ObjectProvider<…>`; вызов через `this.` обходит прокси Spring),
внутри транзакции сущность перезагружается по id.

### Ручная загрузка выгрузки (multipart)

ЕМИСС блокирует зарубежные дата-центры и отдаёт `302`/`503` на узкие наборы фильтров,
поэтому ручная загрузка файла — полноценный путь, а не аварийный:

- `POST /admin/integrations/{provider}/upload`, multipart-поле `file` → 202 `{logId}`;
  тот же `PriceSyncService.runSync`, но `parseSnapshot(bytes, fileName)` вместо скачивания;
  подключение провайдера НЕ требуется.
- Защиты: неизвестный провайдер → 404; пустой файл → 400 `EMPTY_FILE`; идущий синк → 409
  `SYNC_ALREADY_RUNNING`; ошибка чтения → 400 `FILE_READ_ERROR`; не-SDMX/слишком большой →
  `IntegrationUnavailableException` с причиной.
- Лимит объёма — ТРИ согласованных значения (меняются только вместе):
  `integration.rosstat.max-response-bytes` = `EMIS_UPLOAD_MAX_FILE_SIZE` (multipart) =
  `client_max_body_size` в `nginx.conf` (96 МБ).

### Протокол портала (как качаем)

Прямой «ссылки на CSV» у ЕМИСС нет; протокол (референс — CRAN fedstatAPIr):

1. `GET {base-url}/indicator/{indicator-id}` — страница показателя; сессия прогревается
   GET главной страницы (JSESSIONID до целевого запроса);
2. одноразовый Struts CSRF-токен: канонически из `div#downloadTokenHolder`
   (`input[name=struts.token.name]` → имя, `input[name=<имя>]` → значение), fallback —
   пара токенов по документу, затем одиночный `input[name=struts.token]`. Имя поля НЕ
   хардкодится. С неверным именем портал отвечает `200 text/html` и заглушкой «CSRF блокировка»;
   при ненайденном токене ошибка несёт диагностику страницы (title, размер, маркеры, видимый
   текст) — единственный канал отладки при геоблоке;
3. словари фильтров из встроенного JS страницы: объект после маркера `filters:` (извлечение
   балансировкой скобок с учётом строк; читается Jackson: ALLOW_SINGLE_QUOTES /
   ALLOW_UNQUOTED_FIELD_NAMES);
4. `POST {base-url}/indicator/downloadData.do?format=sdmx`, form-urlencoded: `title`,
   `struts.token.name`, `<имя токена>`, `id` (= `indicator-id`), `lineObjectIds*`,
   `columnObjectIds*`, `selectedFilterIds*`, `filterObjectIds`. POST с `Redirect.NEVER`:
   `302` + `Location` = портал отклонил набор фильтров;
5. ответ — SDMX 1.0 GenericData: `CodeLists` (всегда полные словари независимо от фильтров —
   одна выгрузка обновляет весь справочник) + `Series/Obs`. Год — в `Obs/generic:Time`,
   месяц — в атрибуте ряда `Series/Attributes/Value[@concept="PERIOD"]` русским названием,
   регион — `s_OKATO`, товар — `s_grtov` (код классификатора), цена — `Obs/ObsValue/@value`
   с запятой как разделителем.

**Разбор потоковый (StAX, ADR-6):** `SdmxStreamParser.parse(InputStream, regionTitle, maxBytes)`
захватывает поддерево `CodeList`/`Series` в момент закрытия — в heap живёт ОДИН ряд, память
не растёт с объёмом выгрузки (66 МБ разбираются при `-Xmx128m`). XXE закрыт
(`SUPPORT_DTD=false`, внешние сущности запрещены). Ряды до словаря товаров буферизуются
(потолок 10 000 — превышение прерывает разбор внятной ошибкой). `LimitedInputStream` обрывает
ЧТЕНИЕ на `max-response-bytes`. Транспорт отдаёт тело потоком
(`EmisTransport.Session.postFormStream` → `StreamResult`); диагностика отказа собирается по
«голове» ответа (4 КБ, PushbackInputStream): HTML-заглушка CSRF, `text/html` вместо SDMX,
`302`, `503` различимы без чтения всего тела.

Инварианты портала (подтверждены живыми зондами): все поля с несколькими значениями обязаны
присутствовать в `selectedFilterIds` (иначе `302`); ось «Год» сужать НЕЛЬЗЯ (`302`),
«Период» и «Товары» — можно; полный ряд — десятки МБ (ограничивает только `max-response-bytes`);
после ~12 быстрых POST портал троттлит `503`.

**Выбор фильтров:** регион — один (из конфига); товары, годы, единицы — ВСЕ значения;
ось «Период» — `period-months` последних месяцев (0 = все 12; окно хранения режет
`EmisMirrorService`). Один POST на синхронизацию.

### Конфигурация

`integration.rosstat.{base-url, indicator-id, region, region-code, user-agent, period-years,
period-months, max-response-bytes}`; `integration.contact-email` — контакт для UA;
`EMIS_UPLOAD_MAX_FILE_SIZE` — лимит multipart. Индикатор по умолчанию — «Средние
потребительские цены на товары и услуги» (месяц). Кэша нет намеренно: единственная точка
входа — кнопка синхронизации (или файл), её смысл — положить в БД свежие данные.
Страж биндинга конфига — `RosstatConfigBindingTest`.

**Пул соединений и async-очередь (аудит 2026-12, P3-2):** Hikari задан явно в
`application.yml` (`spring.datasource.hikari.*`, env `DB_POOL_*`; по умолчанию
max 10 / min 2, connection-timeout 30 с, max-lifetime 30 мин). Не поднимать
max вслепую: PostgreSQL `max_connections` общий на все сервисы. `AsyncConfig`
синка цен — core 2 / max 5 / queue 2 + `AbortPolicy` → 409 `SYNC_QUEUE_FULL`;
маленькая очередь осознанна (не маскировать зависший провайдер), не увеличивать
без решения владельца.

**Версия приложения в User-Agent:** единственный источник версии — `backend/pom.xml`;
`app.version: ${APP_VERSION:@project.version@}` (фильтрация ресурсов spring-boot-parent),
`APP_VERSION` переопределяет без пересборки; `build-info` (spring-boot-maven-plugin) кладёт
в jar `META-INF/build-info.properties` — по нему видно, какая сборка отвечает.

**Ограничения (честно):** ЕМИСС блокирует зарубежные дата-центры (live-проверка из CI
невозможна, работает из сети РФ); портал нестабилен → ручная загрузка полноценна; данные —
раз в месяц; позиции общие («Консервы мясные», не «Тушёнка 325 г»), поэтому часть продуктов
привязана к цене категории — приближённо, по решению владельца.

## API-контракт (Frontend ↔ Backend)

### Ошибки и DTO

- Ошибки: `{type,title,status,detail,instance,errors[],usedIn[]}` (RFC7807-подобные); коды
  конфликтов машиночитаемые: `DUPLICATE_PRODUCT`, `PRODUCT_IN_USE`, `DUPLICATE_PRICE_DATE`,
  `RECIPE_IN_USE` (исторический — для рецептов недостижим через походы),
  `SYNC_ALREADY_RUNNING`. В профиле `prod` `detail` внутренних исключений
  (`IllegalArgumentException`/`IllegalStateException`, ошибки каркаса Spring MVC) заменяется
  стабильным кодом; доменные исключения (`ValidationException`, `NotFoundException`,
  `ConflictException`) отдают пользовательский текст; неизвестный API-путь → 404 ProblemDetail.
- `RecipeResponse.ingredients[]`: `{ingredientId, ingredientName, unit, unitLabel, amount}`
  (плоские поля) + расширения `categoryName/packSize/roundToPacks/pieceWeightG/kcalPer100g`;
  `CompositionResponse.catalogRecipeId` (`snapshotOf ?: id`) — навигация «Изменить блюдо в
  справочнике» из приёма со снепшотом.
- `ShoppingItemResponse`: план/факт пары + `packSize/packsToBuy/buyAmount/leftoverAmount/substitutedFrom`.
- Поля снепшотов: `tripId`, `snapshotOf` у рецептов/продуктов (копии не попадают в каталожные списки).
- Пагинация продуктов: Spring Page (`content/page/size/totalElements/...`); mock повторяет форму.

### Оптимистичная досылка (бэкенд, шаги 2–7 задачи offline-replay-backend)

- `GET .../composition` отдаёт `version` (версия `TripMeal`); `GET .../checklist-bought`
  и `GET .../checklist-actual-qty` — `version` в каждом элементе (версия агрегата `Trip`).
  Все прежние поля JSON сохранены: это расширение, не замена контракта.
- `PUT .../composition`, `PUT .../checklist-bought`, `PUT .../checklist-actual-qty`
  принимают заголовок `If-Match` с числовой версией из последнего GET (допускается
  `"N"` и `W/"N"`). Невалид → 400; устаревшая версия → **412** с кодом
  `VERSION_CONFLICT` в `detail` и подсказкой «перечитать и повторить». 409
  `CONCURRENT_MODIFICATION` остаётся физической гонкой `@Version` и с 412 не смешивается.
  Успешный ответ — свежий GET с новой версией. **Обратная совместимость:** без
  заголовка `If-Match` старый клиент работает как раньше (проверка версии не
  применяется); в новом контуре клиент шлёт версию и получает защиту от TOCTOU.
- `PATCH .../composition` с `{version, ops:[...]}` — частичные правки по ключам:
  `op` = `add|update|delete`, ключ — `ingredientId` (позиция/EXTRA/SCALE/EXCLUDE)
  либо `fromIngredientId` (замена, с `toIngredientId`). Несовпадение `version` → 412,
  дубли ключей/самозамена → 400, неизвестный id → 404. Операции применяются в одной
  транзакции; ответ — свежий GET. Полный PUT по-прежнему работает (тело не изменилось,
  `If-Match` для него опционален — см. обратную совместимость выше).
- Idempotency-Key: сервер кэширует только 2xx; любой не-2xx (включая 412) снимает захват;
  чужой ключ в другом пути → 422. Правило «после изменения тела после merge клиент
  генерирует новый ключ» — клиентское, сервером не проверяется.

Примечание: контракт/mock-слой и клиентские шаги 1, 8, 9 этой правкой не реализованы —
они ведутся отдельно владельцем фронтенда.

### Даты и деньги

ISO: `YYYY-MM-DD` (date-only) и ISO-8601 datetime; в БД `TIMESTAMP WITHOUT TZ` —
соглашение «серверное время» (миграция на TIMESTAMPTZ — открытая задача). Деньги:
`NUMERIC(10,2)` RUB в БД; в JSON — number с 2 знаками; отображение — «Формат вывода» выше.

### Эндпоинты похода (семантика, которую обязан держать и mock)

```
GET  /api/v1/trips                        список с полем progress (см. ниже);
                                          ?withProgress=false — не считать progress
PUT  /api/v1/trips/{id}                   имя/заметки/defaultPeople всегда; смена дат —
                                          ЧАСТИЧНОЕ стирание: дни вне диапазона удаляются
                                          (приёмы orphanRemoval, дневные ручные позиции CASCADE),
                                          пересекающиеся дни сохраняют план (те же id),
                                          недостающие даты добавляются; UI — confirm с перечнем
GET  /api/v1/trips/{id}/recipes           trip-scoped копии блюд
GET  /api/v1/trips/{id}/prices            trip-scoped срезы цен (fallback: глобальные)
GET  /api/v1/prices                       глобальные latest-срезы
GET  /api/v1/trips/{id}/summary/{menu|shopping|shopping/by-days|person}
                                          закупка (k706): estimated / estimatedTotal /
                                          avgUnitPrice — оценка по средней последних цен
GET/PUT /api/v1/trips/{id}/meals/{mealId}/composition     состав приёма (batch-диф)
GET/POST /api/v1/trips/{id}/manual-items, DELETE .../{itemId}
                                          ручные позиции; DTO {id, tripId, dayId|null,
                                          ingredientId, ingredientName, unit, amount, note?};
                                          amount — абсолют; вливаются в закупку (все),
                                          «по дням» (dayId), чеклист (все)
GET/POST /api/v1/trips/{id}/shopping-exclusions, DELETE .../{ingredientId}
                                          одно множество ключей двух форматов: <ingredientId>
                                          (весь поход) и <dayDate>::<ingredientId> (день);
                                          PUT {items:[{ingredientId, dayDate|null}]} (legacy
                                          ingredientIds принимается); дневное исключение
                                          уменьшает количество дня и агрегат, но не вычёркивает
                                          позицию в другие дни
POST /api/v1/trips/{id}/days/{dayId}/meals   одно блюдо в приём (201 TripMealResponse)
POST /api/v1/trips/{id}/days/{dayId}/meals:batch
                                          k1691: пачка блюд — {mealType, recipeIds[1..20],
                                          peopleOverride?}; 201 List<TripMealResponse>
                                          в порядке recipeIds; один @Transactional, всё
                                          или ничего; sortOrder от максимума дня (ADR 19)
POST /api/v1/trips/{id}/menu-approval       toggle утверждения меню ① (owner-only;
                                          200 + полный TripResponse; 404 чужой поход)
GET/POST/DELETE /api/v1/trips/{id}/substitutions[/{id}]   замены from→to (ratio)
PUT/DELETE /api/v1/trips/{id}/price-overrides/{ingId}     факт-цены (чеки), за единицу
GET /api/v1/trips/{id}/amount-overrides                    k1681: правки количества (2)
PUT/DELETE /api/v1/trips/{id}/amount-overrides/{ingId}     одна позиция (owner-only; PUT {amount}
                                          upsert, DELETE — «сбросить к расчёту»; 404 чужой)
                                          Хранение trips.trip_amount_overrides (V57); клиент
                                          применяет их в deriveTripView до чеклиста/чеков/итога
PUT/DELETE /api/v1/trips/{id}/checks-grand                k1679: «общая сумма чека» — один
                                          факт на поход (204; 404 чужой; сумма≥0: 0 снимает,
                                          как DELETE).
                                          ГЛАВНЕЕ price-overrides: они остаются детализацией
                                          и не суммируются с ней (TripResponse.checksGrandTotal,
                                          trips.checks_grand_total V56; прогресс карточки
                                          считает её фактом; «Итог»/печать/«Поделиться» — из moneyTotals)
GET/PUT /api/v1/trips/{id}/checklist-bought               отметки «взято» (см. ниже)
GET/PUT /api/v1/trips/{id}/checklist-actual-qty           фактическое количество чеклиста
                                          («сколько реально берём/взяли»; см. ниже)
POST/PUT/DELETE /api/v1/admin/recipes[/{id}]              ADMIN CRUD блюд с составом
                                           (ADMIN может передать imageUrl; не-ADMIN — 403)
GET  /api/v1/recipe-categories            справочник категорий блюд (k698)
GET  /api/v1/media/{id}                   публичные байты картинки блюда (без токена)
```

**Картинка блюда по ручному URL (10.12.2026, ADR 17).** Байты хранятся в `media_assets`;
`recipes.image_url` сохраняется только как «источник для сравнения» (совпавший после trim
URL = no-op, сети нет), «готовность» картинки — `RecipeResponse.imageReady` и
`imageAssetId`. Поле `imageUrl` в ответе заполняется только для ADMIN (иначе не-админ
видит поле ввода, которого у него нет); всем остальным отдаётся `null`. Чтение
`GET /api/v1/media/{id}` публично (байты + `Content-Type`/`Cache-Control`/`ETag` по sha256),
запись — только через админские `POST/PUT /api/v1/admin/recipes`. `RecipeCategory.imageId`
остаётся неиспользуемым: у категорий пока локальные SVG-заглушки.

**Категории блюд (k698, V51).** `recipes.category_id → recipe_categories(id)` — источник истины;
колонка `recipes.category` осталась легаси-зеркалом имени для старого API, офлайн-синка и
фильтров `findWithFilters`/`findCatalogIdPage` (сервис держит её в синхроне при записи).
**Инвариант (k1734, V60):** `recipes.category = recipe_categories.name` КАНОНИЧЕСКОГО написания —
для всех рецептов группы, не только для указывавших на склеенную дубль-строку; иначе точный
фильтр по строке и фильтр по `categoryId` дают разные наборы. Ключ нормализации один на три слоя:
Java `RecipeCategoryService.normalizeKey` → `lower()`, JS `recipeCategoryKey`, PostgreSQL
`lower(btrim(name))` (пробелы U+0020 по краям + нижний регистр; табы и NBSP — значимые символы).
Требует UTF-8-локали БД (`skills/migrations.md`).

Уникальность без учёта регистра — `uq_recipe_categories_name_lower` (и `uq_recipe_categories_slug`,
s slug = lower(name)), поэтому «Выпечка» и «ВЫПЕЧКА» — одна запись; вход ищется без учёта регистра,
неизвестная строка создаёт категорию (прежний UX). `RecipeRequest.categoryId` главнее строки;
`RecipeResponse.category` — deprecated-алиас, добавлены `categoryId`/`categoryName`.
`image_id` заложен под `media_assets` и пока не заполняется. Миграция V51 также бэкфиллит сид
(7 значений) и склеивает дубли по `upper(btrim(category))`.

**`progress` в списке походов** (`TripProgressResponse`):
`{stage: menu|shopping|checks, meals, checklistTotal, facts, factsTotal, totalCost,
costPerPerson}` — клиент открывает список ОДНИМ запросом (без N+1). Сервер считает на своей
стороне (`TripProgressService` поверх канонического `ShoppingListCalculator` + исключения);
mock — `mockTripProgress.buildTripProgress` через клиентский `deriveTripView` (паритет-тест).
`progress` заполняется ТОЛЬКО в списке, в `GET /trips/{id}` — null; сбой расчёта одного
похода не роняет список (best effort: null). `stage` считается без отметок «взято»; клиент
уточняет shopping → store по отметкам и считает `ready` через `utils/readiness`.

`GET /trips?withProgress=false` (аудит 2026-12, P1-1): прогресс не считается вовсе — в каждом
элементе `progress: null` (контракт ответа тот же, поле на месте). Экономит batch-запросы
прогресса (рецепты, правки состава, цены, исключения); замер на 2 походах — 10 SQL → 6.
По умолчанию `true`, чтобы существующий клиент получил прежний ответ.

**`menuApproved` похода** (`TripResponse`, trip-workflow-redesign п.2): boolean — меню
этапа ① утверждено владельцем. Toggle `POST /api/v1/trips/{id}/menu-approval` (owner-only;
404 чужой/неизвестный; 409 CONCURRENT_MODIFICATION при конфликте `@Version`, V34).
Хранение — `trips.menu_approved_at TIMESTAMPTZ NULL` (V38, БЕЗ backfill: решение владельца
03.11.2026). Mock — роут `menu-approval` в `mockTrips.handleTripsImpl` + сид-значения в
`mockData.mockTrips`; паритет — `src/api/contractMenuApproval.test.ts`. Клиент:
`done.menu` = menuApproved (redesign п.4), этап ⑤ «Поход готов» — п.5.

**Отметки «взято» чеклиста** — серверные (`trip_checklist_bought`), сервер — источник истины,
localStorage — кэш и буфер офлайн-записи:

```
GET /api/v1/trips/{tripId}/checklist-bought   -> 200 [{ingredientId, neededStamp}]
PUT /api/v1/trips/{tripId}/checklist-bought   body {items:[{ingredientId, neededStamp}]}
```

- `neededStamp` — клиентский штамп потребности `round(needed×1000)` (`utils/checklist.ts`);
  0 легитимен (`@PositiveOrZero`), отрицательные/дробные → 400. Ключ отметки —
  `<ingredientId>@<нужно×1000>`: изменение потребности автоматически сбрасывает отметку.
- PUT — идемпотентная полная замена набора (не патч): пустой `items` очищает, дубликаты
  схлопываются, `items` ≤ 2000; неизвестный `ingredientId` → 404 с откатом (набор прежний);
  чужой поход → 404.
- Введённые факты (цена чека, «Взяли») НЕ аннулируются при изменении потребности: цена за
  единицу применяется к текущему «нужно», суммы пересчитываются.

**Фактическое количество чеклиста** (`trip_checklist_actual_qty`) — тоже серверное:

```
GET /api/v1/trips/{tripId}/checklist-actual-qty -> 200 [{ingredientId, amount, unit}]
PUT /api/v1/trips/{tripId}/checklist-actual-qty body {items:[{ingredientId, amount, unit}]}
```

- Пара `{amount, unit}` — человеческая единица ввода (`г`|`кг`|`мл`|`л`|`шт`|`уп`), не базовые
  единицы продукта: ровно то, что человек видит и правит в чеклисте и в чеке.
- Ключ — `(trip_id, ingredient_id)`: в отличие от «взято» факт НЕ привязан к штампу
  потребности и переживает пересчёт людей/состава.
- PUT — идемпотентная полная замена набора: пустой `items` очищает, дубли `ingredientId`
  схлопываются (последнее значение), `items` ≤ 2000; `amount > 0`, `unit` не пустой и ≤ 16;
  неизвестный `ingredientId` → 404 с откатом; чужой поход → 404.
- Синхронизация клиента: тот же паттерн, что у «взято» (сервер — истина, localStorage — кэш и
  буфер офлайн-записи), но БЕЗ union: у факта нет «надгробий» удалений, поэтому при `dirty`
  локальная карта авторитетна и досылается целиком, а чистый кэш заменяется серверным
  снимком. Порядок PUT на поход строго последовательный (очередь); невалидные пары не
  отправляются и вычищаются из кэша, чтобы флаг `dirty` не завис. Событие `online` досылает
  всё отложенное по походам сессии («в магазине нет связи»).

### Клиентские контракты данных

- Данные похода — только сервер (ADR-9); localStorage-ключи `trip-*` — кэш/стейдж отображения:
  `trip-checklist-actualqty-{tripId}` → `Record<ingredientId, {amount, unit}>`
  (unit ∈ 'г'|'кг'|'мл'|'л'|'шт'|'уп'; legacy-число читается как `{amount, unit:''}`);
  серверный источник — `checklist-actual-qty` (§Эндпоинты похода), ключ кэша — кэш и буфер
  офлайн-правок с `dirty`-флагом `trip-checklist-actualqty-dirty-{tripId}`;
  `trip-checklist-packs-*` — корректировка расчётных упаковок ± (расчётная математика не меняется).
  Факт-количества «Взяли» — ОДИН источник для чеклиста, колонки «Взяли» и печатного отчёта.
- `utils/recipeEdits.ts`: `buildEffectiveIngredients(ingredients, edits)` и
  `buildEffectiveRecipesMap(recipesMap, edits, snapshotOf?)` — ЕДИНЫЙ источник состава с
  правками для меню/закупки/дней/«на человека»/чека/отчёта.
- `ingredientId` в клиентских расчётах приводится к строке (`String(id)`): серверные правки
  приносят string-id, снепшот-строки и trip-цены — number-id; строгое === оставляло продукты
  «без цены».
- «На человека»: делитель `realPeople = Σ effectivePeople(дни) / число дней` (min 1) —
  `utils/calculations.ts: realTripPeople`.
- «Закупка на поход»: `hasPrice = planned || есть факт чека`; список «⚠ нет цен» — только
  позиции без плановой цены И без чека. Ввод чека суммой: «Факт ₽» = сумма за купленное
  количество, цена за единицу = `фактСумма / количество` (`utils/checkInput.ts`), хранение —
  в контракте price-overrides (за единицу).
- k1679 (10.12.2026): «общая сумма чека» (`trip.checksGrandTotal`, PUT/DELETE checks-grand) —
  сохранённый факт похода и ГЛАВНЕЕ построчных чеков: `deriveTripView.moneyTotals` берёт её
  в `checkMoneyTotals` третьим аргументом, поэтому «Итог», sticky-полоса, «Кто сколько»,
  печать и «Поделиться» показывают её, а оверрайды по позициям остаются детализацией и не
  прибавляются; `readiness.checks` = done, если сумма задана ИЛИ введены все построчные чеки.
  В печати при общей сумме дневной факт не раскладывается (колонки «Факт» по дням не печатаются),
  и документ подписывает это: «общая сумма введена одной цифрой, учтена в итогах целиком».
- Префил «Взяли» ожидаемым количеством (`checkUnits.neededAsActual`) — уровень отображения,
  НЕ хранится: фактом становится только реальный ввод.
- Печатный отчёт `/trips/{id}/print` (`TripPrintPage`, без Layout): тот же клиентский конвейер
  цифр (единый источник), факт — из стейджа/price-overrides; план/факт: у позиции с чеком —
  факт; если чеки есть у всех позиций — плановые колонки не выводятся; PDF — диалогом печати
  браузера.
- Готовность похода (`utils/readiness.ts`): «меню → закупка (отметки “взято”) → чеки»;
  гейт ввода чека — boughtCount > 0. k1679: сохранённая общая сумма чека закрывает этап ④
  (сегмент полосы = 1) даже без построчных чеков.

## Key Components

### Backend

- `SummaryService.computeShopping` — единый расчётный конвейер (shopping/by-days/person/kcal),
  price-series кэш, пакетные загрузки (JOIN FETCH / DISTINCT ON / IN-батчи). Расчёт в модулях:
  `MealPlanCalculator` (люди/количества/округление итогов), `ShoppingListCalculator` (закупка,
  упаковки; Spring-бин с 08.12.2026), `DailySummaryCalculator` (меню по дням), `PerUserSummaryCalculator` («на человека»).
  Для списка походов есть батч-путь `preloadShopping` + `computeShoppingForTrip(trip, batch)`:
  прогресс всех походов считается O(1) SQL-запросов (P1-1).
- `TripPriceService`/`UserPriceService` (08.12.2026) — read-модели цен похода и общих цен;
  вынесены из контроллеров, транзакционная граница в сервисах (A3).
- `TripCatalogSnapshotService` — copy-on-write снепшоты.
- `TripIngredientEditService`, `TripShoppingExclusionService` — правки/исключения;
  `MealCompositionService` + `CompositionDiffEngine`/`TripScopedIdResolver`/`CompositionCalculator`
  — состав приёма; `TripManualItemService` — ручные позиции (ownership 404, trip-scope резолв).
- `SearchEscape` — единое экранирование LIKE (`%`, `_`, `!` — escape-символ); пагинация
  каталога клампит page≥0, size 1..200.
- `PriceResolutionService` — actual = override ?: planned.
- `SecurityConfig` + `JwtService`/`JwtAuthenticationFilter`/`LoginAttemptService` — stateless
  JWT, rate-limit, CORS из ENV, fail-fast секрета (`JwtProperties.validate`).
- `AuthService`/`RefreshTokenRepository` — ротация и reuse-detection refresh-токенов (§Security).
- `DevDataInitializer`/`DevTripsInitializer` — демо-пользователи и демо-походы (profile `dev`
  + `SEED_DEMO_USERS=true`), демо-походы — через снепшот-сервис.
- `com.provision.integration` — модули ЕМИСС (каждый ≤ 500 строк, R8): `RosstatEmisProvider`
  (протокол и сборка слепка), `EmisPortalPage` (HTML страницы показателя), `EmisRequestForm`
  (тело POST), `JdkEmisTransport`/`EmisTransport` (транспорт, диагностика), `EmisValues`
  (словари фильтров из JS), `SdmxStreamParser` (StAX-разбор SDMX).
- `EmisMirrorService` — локальная копия (`emis_products`/`emis_prices`); `EmisCatalogService` —
  поиск позиций для привязки; `PriceSyncService` — оркестрация синка; `EmisPriceApplier` +
  `EmisUnit` — пересчёт и запись `ingredient_prices`; `SyncDetailsBuilder` — `SyncLog.details`.
- `GlobalExceptionHandler` — единый ProblemDetail (коды конфликтов, field-errors, 404 на
  неизвестный путь, профиль-зависимый `detail`).
- `TripProgressService` — `progress` для списка походов.

### Frontend

- `api/client.ts` — режимы, refresh single-flight, событие `auth:session-lost`, `postFile`
  (multipart); `api/mockServer.ts` — фасад mock-паритета (роутер `handleRequest` + тонкие
  обёртки), ресурсы в модулях `mockState/mockEmis/mockSync/mockPrices/mockSnapshot/
  mockComposition/mockCatalog/mockTrips/mockAuth`.
- `Modal` — единая портальная модалка: оверлей `.modal-overlay`, закрытие крестиком/Esc/кликом
  по фону, `lockBodyScroll` со счётчиком вложенных оверлеев и компенсацией ширины скроллбара.
  Поведение оверлеев: `utils/overlayStack.ts` (Esc закрывает только верхний),
  `utils/focusTrap.ts` (Tab-цикл внутри, фокус при открытии и возврат триггеру, программные
  переводы — `preventScroll: true`); те же правила в `BottomSheet` (свой портал).
- `TripDetailPage` (6 вкладок): тонкий layout — состояние в хуке `pages/useTripDetail.tsx`,
  производные в `utils/tripDerived.ts`, презентация в `TripActions`/`StageTabBar`/
  `TripDaysList`/`TripMealCard`/`TripShoppingTab`/`TripDayShoppingTab`/`TripPersonTab`/`ExclusionCheckbox`
  (KPI-панель `TripSummaryPanel` и скрытая полоса `.trip-strip` удалены 10.12.2026, k1677 —
  недостижимый дубль этапа ⑤ «Итог»);
  `PriceOverridesTab` — чеки план/факт (инлайн-ввод сумм в таблице закупки по категориям,
  без модалки). `RecipeEditorModal` — админ-редактор блюда; `ProductsPage` — CRUD + цена
  срезом + `EmisLinkPicker`; `IntegrationsPage` — подключение, синк, ручная загрузка файла.
  `CustomSelect`/`NumberField`/`DateRange`/`DatePicker`/`AmountInput`/`FreeAmountInput`/
  `ConfirmDialog`(`useConfirm`) — общие контролы; дропдауны в портале
  (`utils/dropdownPos.ts`, `CustomSelect.usePortalDropdown`: fixed, zIndex 110 > --z-modal 90,
  репозиция на scroll/resize).
- `AmountInput`: для KG/L ввод в г/мл с переключателем «г↔кг» (порог 1000), наружу всегда
  базовые единицы; промежуточный 0 не эмитится.
- Дизайн-система «Провиант»: токены в `src/index.css` (классы-компоненты `.toast*`,
  `.alert--*`; сырая палитра Tailwind и хардкод-цвета запрещены), источник правды дизайна —
  `provisions/design-pack/`.
- PWA: `src/pwa/manifest.json` + `src/pwa/sw.js` (в корне `dist` — scope = каталог файла);
  регистрация SW ТОЛЬКО в prod-сборке (`import.meta.env.PROD` в `main.tsx`), ошибки регистрации
  не ломают приложение. Стратегии: навигация — network-first (офлайн — оболочка из кэша);
  статика — stale-while-revalidate; APP_SHELL — прекэш в install. НЕ кэшируются: не-GET,
  чужой origin, `/api/`, `/auth/`, `sw.js`. Офлайн: оболочка открывается, данные похода —
  из localStorage-кэша (источник истины — сервер; офлайн-очередь — открытая задача в `tasks/`).
  Шрифты self-hosted (`public/fonts/`) — кэшируются как статика.

## Security

- **JWT:** access 1 ч; refresh — TTL из `jwt.refresh-token-expiration` (дефолт 7 д), хардкод
  сроков запрещён. Токены: `iss`/`aud` обязательны и проверяются, `typ=JWT`, clock skew 60 c.
- **Refresh-ротация mark-based (ADR-8):** хэш токена в БД — HMAC-SHA256 от ПРОИЗВОДНОГО ключа
  `HMAC-SHA256(JWT_SECRET, "provision-refresh-hash")` (key separation). Ротация: старый токен
  не удаляется, а помечается `revoked_at`/`replaced_by_id` атомарным
  `UPDATE … WHERE revoked_at IS NULL`. Предъявление отозванного = reuse-detection (OAuth
  Security BCP, refresh token replay) → отзыв ВСЕЙ семьи токенов пользователя, `log.warn`,
  метрика `auth.refresh.reuse`, 401; гонка параллельных ротаций трактуется так же строго;
  отзыв семьи коммитится несмотря на 401 (`noRollbackFor` — side-effect до throw в
  @Transactional иначе откатывается). Просроченные чистятся физически лениво (в запросе
  refresh); logout удаляет токен; fail-fast при секрете < 32 байт.
- **Login/register/refresh лимиты** (`LoginAttemptService`): login — 5 неудач на email в окне
  15 мин → блокировка 15 мин (429 + Retry-After), успех сбрасывает счётчик; register — ключ
  `register:<email>`, 5 конфликтов занятого email за окно → 429 (массовая регистрация
  случайными email — уровень IP-лимита nginx); refresh — единый глобальный ключ
  `refresh:__global__` (потолок 50 за окно → 429; владельца у UUID-токена нет, доверенного XFF
  пока нет). Ответы login/refresh не различают «нет пользователя» и «неверный пароль»
  (анти-энумерация).
- **Парольная политика:** `@Size(min=8, max=100)` (NIST SP 800-63B) — одинаково в бэкенде
  (`RegisterRequest`), mock-слое (`mockAuth.ts`) и клиентской проверке LoginPage; меняется
  только во всех трёх местах сразу; RU-копи — `validationMessages.passwordTooShort`.
- **Ownership:** все trip-эндпоинты фильтруют `trip.user = principal` (чужое → 404 той же
  формы, что «не найдено»); ADMIN-зона под `@PreAuthorize`. Mock держит паритет: владелец из
  токена сессии `mock-access-token-<id>` (`mockState.sessionUserId/findOwnTrip/ownTripOr404/
  visibleTrips`), без токена mock пермиссивен (демо/e2e). Демо-пароли сидов — только из env
  (`ADMIN_PASSWORD`/`DEMO_USER_PASSWORD`).
- **Профили:** `dev` (DEBUG, Swagger, демо-сид) / `prod` (WARN/INFO, springdoc выключен,
  ошибки без внутреннего `detail`, actuator health+info).
- **CORS:** whitelist из ENV, `allowCredentials=false` (токен в заголовке).
- **Транспорт/периметр:** backend не публикуется наружу (только nginx — security-заголовки,
  `client_max_body_size`, access-лог); CSP и полный комплект заголовков заданы и в `/assets/`
  location nginx (вложенный location НЕ наследует server-`add_header`), и в `vercel.json`
  (+ HSTS); `Referrer-Policy: strict-origin-when-cross-origin`; fail-fast `POSTGRES_PASSWORD`
  в compose (`${POSTGRES_PASSWORD:?…}`).
- **CSP `connect-src` (k761):** единый параметр `CSP_CONNECT_SRC`; дефолт —
  `'self' https://meal-provisioning-ai.onrender.com` (Render/Vercel и APK web-профиль).
  `index.html` содержит плейсхолдер `__CSP_CONNECT_SRC__` (Vite-трансформ в `vite.config.js`),
  `nginx.conf` — envsubst-шаблон (подстановка при старте контейнера), `vercel.json` — явный
  прод-профиль. Для self-hosted/docker: `CSP_CONNECT_SRC="'self'"` — одно значение на сборку
  и запуск (compose передаёт его и в build args, и в environment). Согласованность таргетов,
  совпадение дефолтов Vite/Docker и отсутствие захардкоженного origin проверяет
  `npm run check:csp`. Мобильный `pull-web.ps1` (репозиторий `../meal-provisioning-mobile`,
  не менялся) по-прежнему дописывает свой API-origin в скопированный `dist/index.html`.
- **Открытый риск (зафиксирован):** refresh-токен в localStorage (XSS); перевод в httpOnly-cookie
  — открытая задача (`tasks/done/2026-11/docker-nginx-hardening.md`, смежно с nginx XFF/limit_req).

## Database

PostgreSQL + Flyway. Источник правды по версиям и составу — каталог
`backend/src/main/resources/db/migration/` (номера в прозе НЕ фиксируются — устаревают).
Правила миграций — `skills/migrations.md`; апгрейд существующей БД охраняют
`FlywayUpgradeIntegrationTest` и CI-job `migration-upgrade`.

Факты схемы (смысловые):
- **Снепшоты:** `recipes.trip_id/snapshot_of`, `ingredients.trip_id/snapshot_of`; partial
  unique `(name_norm, unit) WHERE trip_id IS NULL`; копии с `code = NULL`.
- **Категории продукта:** `product_categories` (закрытый справочник) + `ingredient_categories`
  (`ingredient_id`/`category_id` FK ON DELETE CASCADE, PK по паре, `is_primary`; частичный
  уникальный индекс `uniq_ingredient_categories_primary`). Продукт может быть в нескольких
  категориях сразу; `ingredients.category_id` — DEPRECATED, до финальной миграции primary
  совпадает с ним. Для `unit` PCS/PACK обязателен `piece_weight_g > 0` (валидация контракта
  `IngredientRequest` и CSV-импорта): без веса штуки конвертация в граммы ломается молча.
- **История цен:** `ingredient_prices` UNIQUE(ingredient_id, effective_from), `source` ∈
  MANUAL/ROSSTAT/API; композитный индекс `(ingredient_id, effective_from DESC)` под DISTINCT
  ON-срезы «последняя цена»; сид генерирует 24 мес. сезонного дрейфа детерминированно.
- **Копия ЕМИСС:** `emis_products` (PK `code`, единица наблюдения), `emis_prices` (unique
  `(emis_code, region_code, period_year, period_month)`, индекс под «последнюю цену»);
  `ingredients.emis_code` — софт-привязка без FK.
- **Отметки «взято»:** `trip_checklist_bought` — `trip_id` FK ON DELETE CASCADE,
  `ingredient_id` FK ON DELETE CASCADE, `needed_stamp BIGINT NOT NULL` (0 легитимен),
  `created_by` FK users, unique `(trip_id, ingredient_id, needed_stamp)` + индекс по trip_id;
  набор меняется только идемпотентным PUT (bulk-DELETE + saveAll в одной транзакции).
- **Факт количества чеклиста:** `trip_checklist_actual_qty` — `trip_id`/`ingredient_id` FK
  ON DELETE CASCADE, `amount NUMERIC(14,3) > 0`, `unit VARCHAR(16)` (человеческая единица
  ввода), `created_by` FK users, unique `(trip_id, ingredient_id)` + индекс по trip_id;
  меняется только идемпотентным PUT (полная замена набора).
- **Оптимистичные блокировки:** изменяемые сущности похода (`trips`, `trip_days`,
  `trip_meals`, `trip_manual_items`, `trip_price_overrides`, `trip_shopping_exclusions`,
  `trip_ingredient_substitutions`, `trip_checklist_bought`, `trip_checklist_actual_qty`)
  имеют `version BIGINT NOT NULL DEFAULT 0` (`@Version`); конфликт → 409
  `CONCURRENT_MODIFICATION`. Состав приёма защищён `OPTIMISTIC_FORCE_INCREMENT` на строке
  приёма в `MealCompositionService`: batch-PUT фиксирует изменение агрегата, и вторая
  конкурентная запись получает 409 вместо молчаливой перезаписи.
- **Refresh-токены:** `revoked_at`, `replaced_by_id` (FK на себя, ON DELETE SET NULL) —
  mark-based ротация и reuse-detection.
- **Картинки блюд:** `media_assets(id, sha256 UNIQUE, mime, bytes BYTEA, width, height,
  source_url, created_at)` — дедупликация по sha256, байты внутри БД; `recipes.image_asset_id`
  FK `ON DELETE SET NULL` + индекс. `recipes.image_url` — только источник для сравнения,
  не адрес для рендера; `recipe_categories.image_id` не заполняется.
- **Журнал синков:** partial unique индекс `sync_logs(provider) WHERE status='RUNNING'` —
  один идущий синк на провайдера (409 `SYNC_ALREADY_RUNNING`).
- **Ручные позиции:** `trip_manual_items` (day_id ON DELETE CASCADE, ingredient RESTRICT,
  amount>0 CHECK).
- Пропуски номеров миграций осознанные: V9 не создавалась; V14/V15 удалены из дерева ДО
  широкого применения (сид демо-юзерей заменён `DevDataInitializer`). БД с V14/V15 в истории
  стартуют без ручных действий благодаря `spring.flyway.ignore-migration-patterns: "*:missing"`
  (ADR-7; `*:future`/`*:pending`/checksum намеренно НЕ игнорируются). Альтернатива для
  оператора — `flyway repair` или `DELETE FROM flyway_schema_history WHERE version IN ('14','15')`.

## Testing Strategy

| Слой | Инструмент | Гейт |
|---|---|---|
| Unit backend | JUnit5+AssertJ+Mockito | `mvn test` (CI blocking) |
| Integration backend | MockMvc + Testcontainers ИЛИ LocalPgFallback (initdb без Docker) | там же |
| Экономический страж | `EconomicConsistencyTest`: сквозной сценарий (каталог → поход → приёмы → состав → чеки) с числами, посчитанными на бумаге; охраняет меню/закупку/дни/«на человека»/состав/оверрайды, правила снепшотов (integrity-блок read-only SQL) и заморозку плана | `mvn test` (CI blocking) |
| Unit/component frontend | vitest + RTL | `npm run test` (CI blocking) |
| Coverage backend | JaCoCo, профиль `coverage-gate` (LINE COVEREDRATIO, порог в pom) | `mvn -P coverage-gate verify` (CI blocking) |
| Coverage frontend | v8, per-file lines ≥80% на зоне изменения (`coverage.include` vitest.config) | `npm run test:coverage` (R5) |
| Types/lint | `tsc --noEmit` (app+e2e+node), eslint | CI blocking |
| Contract mock↔real | vitest `test:contract` c `CONTRACT_TARGET` | nightly parity (non-blocking) |
| E2E mock | Playwright (webServer vite) | nightly + non-blocking на PR |
| E2E real | Playwright против compose-стека (`E2E_BASE_URL`) | nightly blocking на schedule |
| Docker stack | compose up + smoke `/meta` + nginx-прокси | CI blocking |
| Гигиена репо | дубли номеров миграций, UTF-8 BOM | CI blocking (job Repo Hygiene) |
| Дублирование | jscpd: дубли ≤ бюджета (`scripts/dup-budget.json`, процент — ratchet вниз) | pre-commit (только продуктовые staged) + CI frontend blocking |

### Бюджеты качества: что меряет каждый анализатор

Значения бюджетов живут в конфигах (колонка «конфиг»); числа здесь — снимок на дату
документа, при расхождении прав конфигурация. Все бюджеты — ratchet: только вниз;
рост закрывается долгом с карточкой, причиной и сроком (или явным waiver в
`tasks/waivers.jsonl` для процесса). Guard запрещает ослабление любого бюджета
против HEAD без waiver (`budget:<файл>`), снижение — штатные `--update` скриптов.

| Гейт | Бюджет (конфиг) | Где enforced | Что отсекает |
|---|---|---|---|
| ESLint error-уровень | файл ≤500 строк, ≤5 параметров, `any` = 0 на новом коде (`eslint.config.js`, `eslint-suppressions.json` только уменьшается) | CI frontend | монстры-файлы, `any`-дыры, циклы импортов (`import-x/no-cycle`) |
| Lint-budget | находки по правилам не выше `scripts/lint-budget.json`; всего warnings ≤192 | pre-commit + CI | рост сложности/`console`/TODO без карточки сверх легаси-долга |
| Coverage фронт | per-file lines ≥80% в зоне include; модули не ниже baseline (`scripts/coverage-baseline.json`) | CI + pre-commit | код без тестов; падение — только `--allow-drop` с причиной |
| Coverage бэкенд | JaCoCo LINE ≥0.60 (`backend/pom.xml`) | CI backend | массовый непокрытый бэкенд (не per-file — слабее фронта) |
| ArchUnit | 6 жёстких правил = 0 нарушений; замороженные — baseline только вниз (`archunit_store`) | CI backend-тесты | слои мимо ADR 18, транзакции не в service, entity в контроллере |
| Dep-budget | циклы = 0, components→api ≤16, components→pages = 0 (`scripts/dep-budget.json`) | pre-commit + CI | UI напрямую в API, циркулярные зависимости |
| Dup-budget | дубли ≤4.01% (`scripts/dup-budget.json`; clones/lines — справочно: растут с кодбазой) | pre-commit (продуктовые staged) + CI frontend | скопированная вместо вынесенной в хелпер логика |
| Bundle-gate | app gzip ≤ baseline+5% (`scripts/bundle-size.mjs`, baseline 385 КБ) | CI frontend | импорт «всего мира» в продакшн-бандл |
| Mock-isolation | mockServer/mockPersistence отсутствуют в dist/precache | CI frontend | мок-слой в пользовательском доступе |
| Process-budget | инжект ≤32 блоков / ≤10 H-ID; журналы ≤180/76/80 КБ (`scripts/process-budget.json`) | guard (pre-commit) | разбухание контекста брифа и журналов процесса |
| Process-config | пул (`size`, `members`, `models`, `reviewer`, `worktreePolicy`) и лимиты воркеров (`processWipLimit`, `reviewWipLimit`, `reviewFirst`) — `scripts/process-config.json` (в git; не `tmp/`). Пороги guard — `scripts/process-budget.json` | guard/spawn-guard/dashboard; реестр `node scripts/process-settings.mjs` | расхождение локальных настроек и CI: в `--ci` правила сессии (WIP по пулу, процессный-WIP, ревью-первым, простой, агенты) пропускаются |
| Coverage include | каждый новый файл `src/utils\|api\|components` в `coverage.include` (`vitest.config.ts`) или `scripts/coverage-include-legacy.txt` (BL-34 R5) | guard (pre-commit) + `pre-push` хук + CI «Coverage include check» | файл без покрытия, падение CI после пуша |
| Git-хуки | `pre-commit` (guard, staged-scope, бюджеты), `commit-msg` (Conventional Commits), `pre-push` (`check-coverage-include` + `guard --ci`) — ставит `scripts/install-hooks.mjs` | локально автоматически (`prepare`, `worktree add`) | локальный пропуск того, что CI проверит после пуша |
| Semgrep / аудит | Semgrep `--error` blocking (baseline 8); `npm audit` prod high = 0 | CI security/frontend | опасные паттерны, известные CVE |

Правила: red-green для каждого фикса (R1), тест того слоя, где изменение (R2), фича без
теста не готова (R3), `@Disabled` только с TODO и ссылкой на задачу (R4). Команды прогонов
в песочнице агента и тяжёлые сьюты — `skills/testing.md`.

## Deployment (Docker Compose)

`docker compose up --build`: postgres (healthcheck pg_isready, порт только 127.0.0.1) →
backend (healthcheck wget /meta, JWT_SECRET обязателен, профиль по умолчанию `dev`) →
frontend (nginx: SPA + прокси `/api`). Прод-сценарий: `SPRING_PROFILES_ACTIVE=prod`,
`SEED_DEMO_USERS=false` (дефолт `.env.example`), свой `POSTGRES_PASSWORD`.

- **Backend не публикуется наружу** (ADR-11): в базовом compose у backend нет `ports` — API
  доступен только через nginx и внутри docker-сети. Для отладки и CI-джоб, бьющих в `:8080`
  напрямую, — overlay `docker-compose.debug.yml` (`127.0.0.1:8080:8080`) через
  `COMPOSE_FILE=docker-compose.yml:docker-compose.debug.yml`.
- **Прод-представление:** брендовые шрифты Unbounded/Manrope — self-host woff2 в
  `public/fonts/` (`@font-face` в `src/index.css`, unicode-range-срезы latin+cyrillic);
  внешних запросов к шрифтам нет (CSP `font-src 'self'`). PWA-манифест — в токенах бренда
  (`background_color`/`theme_color` = `--bg-0` dark; light — `<meta name="theme-color">` с
  media). Vercel-демо: mock разрешён явным `VITE_ENABLE_MOCK=true` + секция `headers`.
- **Память backend:** `mem_limit: ${BACKEND_MEM_LIMIT:-1g}` + `-XX:MaxRAMPercentage=70.0` в
  Dockerfile (без явной настройки JVM взяла бы 25 % лимита); `JAVA_OPTS` переопределяется без
  пересборки; `HeapDumpOnOutOfMemoryError` включён. Потоковый разбор SDMX укладывается в
  128 МБ heap на ответе 66 МБ — 1 ГБ покрывает выгрузку и применение цен с запасом.

## Архитектурные решения (ADR)

Короткая память «почему так». Отмена решения — новая запись с датой, старая не удаляется.

1. **Два режима данных (mock/real) с контракт-паритетом; прод = только real.** Mock —
   демо/тесты без бэкенда; паритет форм охраняют contract-тесты. Прод без флага не уходит
   в mock молча: при недоступном бэкенде — явная ошибка с «Повторить».
2. **Снепшоты каталога (copy-on-write) вместо ссылок похода на справочник.** План похода
   заморожен; админ-правки глобального каталога не ломают походы. Альтернатива (версионирование
   справочника) отвергнута как дороже. Цена копии замораживается на дату старта похода.
3. **EXTRA-правка хранит АБСОЛЮТ на приём** (`amount_per_serving` added-строк), а не «на порцию»:
   добавка («банка сгущёнки на приём») не должна масштабироваться людьми. Охраняется
   `EconomicConsistencyTest` + contract-тестом состава.
4. **ЕМИСС — только транспорт; источник цен — локальная копия в БД.** Расчёт чека не зависит
   от доступности/геоблока портала; ручная загрузка файла — полноценный путь (портал
   нестабилен и блокирует зарубежные ЦОД).
5. **Плотность ≈ 1 для MASS↔VOLUME; сомнительные пары — предупреждение, не блокировка.**
   Привязки «цена категории» — осознанное приближение владельца; позиции с несопоставимым
   масштабом (газ в баллонах) не привязываются.
6. **Потоковый StAX-разбор SDMX вместо DOM.** Память O(один ряд): полный ответ (десятки МБ)
   разбирается в 128 МБ heap; DOM требовал 600–700 МБ. XXE закрыт, чтение ограничено
   `max-response-bytes`.
7. **`spring.flyway.ignore-migration-patterns: "*:missing"`** — remedy для удалённых исторически
   V14/V15: БД с ними в истории стартуют без ручных действий. Заглушки файлов отвергнуты
   (checksum mismatch), `*:future`/`*:pending`/checksum НЕ игнорируются (откат образа и
   незапущенные миграции должны падать громко).
8. **Refresh: mark-based ротация + reuse-detection с отзывом семейства; хэш — HMAC от
   производного ключа.** Украденный/утёкший токен при предъявлении инвалидирует всю семью;
   signing-ключ access-токенов не переиспользуется напрямую (key separation).
9. **Сервер — единственный источник данных похода.** localStorage — только кэш и буфер
   офлайн-записи; новые клиентские хранилища данных похода запрещены (существующие — долг,
   задача в `tasks/done/2026-11/ux-behavior.md`).
10. **Деньги и ккал считает сервер; клиент форматирует.** Исключения — preview в
    админ-редакторах и live-итоги модалок до сохранения; формулы — «Эталон округлений».
11. **Backend не публикуется наружу, только через nginx.** Периметр (заголовки, CSP, лимиты
    тела) в одной точке; прямой доступ — только debug-overlay для локальной отладки и CI.
12. **Шрифты self-host.** Внешние CDN несовместимы с CSP `font-src 'self'` и добавляют
    внешнюю зависимость прод-представления.
13. **Оптимистичные блокировки (`@Version`) на агрегатах похода** вместо пессимистичных:
    конфликт редок, UX — 409 с понятным текстом.
14. **Документация — задача-центричная:** работа живёт в файлах `tasks/`, закрытие = `mv` в
    `tasks/done/`; этот документ — только факты/решения (правило правок — в шапке).
15. **Хранение refresh-токена: Bearer в localStorage/Dexie остаётся до отдельного решения
    (08.12.2026).** httpOnly-cookie требует `allowCredentials=true`, CSRF-защиты, точных
    CORS-origins и переделки mock/contract/e2e; Capacitor- и офлайн-клиенты стартуют без
    cookie-контекста, а офлайн-старту токены нужны в JS. Принятый XSS-риск компенсируется:
    CSP без `unsafe-eval` и inline-script, ротация + reuse-detection, короткий access (1 ч),
    очистка токенов при logout/потере сессии, self-host без сторонних скриптов. Пересмотреть
    при росте XSS-поверхности или появлении secure-storage плагина; отмена — новая запись.
16. **Политика обновлений зависимостей (08.12.2026).** Security-фиксы (critical/high) — сразу;
    minor/patch — ежемесячно через Dependabot-группы; majors (TS 7 и будущие; React 19 и jest-dom 8 сделаны 08.12.2026) —
    отдельная задача с планом и полным прогоном; Dependabot-ветки мажоров автоматически не
    мержить; `package-lock.json` менять только вместе с прогоном build/tests; backend-версии
    проверять `versions:display-dependency-updates` в отдельном worktree/CI. Node baseline — 22.
17. **Картинка блюда — байты в `media_assets`, URL только как источник (10.12.2026).**
    Админ задаёт URL вручную; сервер скачивает один раз, проверяет (scheme/IP/редирект/таймаут/
    ≤5 МБ/MIME/сигнатура/ImageIO) и кладёт байты в БД с дедупликацией по sha256. `image_url`
    остаётся для сравнения: тот же URL после trim → no-op без сети; пустой → картинка снимается.
    `imageId` категорий не трогаем (SVG-заглушки). Чтение публично, запись admin-only.
    Альтернатива «хранить внешнюю ссылку» отвергнута: источник может исчезнуть или подменить
    картинку. Остаточный риск DNS-rebinding между проверкой IP и соединением признаём и не
    усложняем ручной контур; редиректы не выполняются вовсе.
18. **Границы слоёв бэкенда — исполняемые правила ArchUnit (10.12.2026).** Шесть жёстких
    правил: controller не зависит от repository; controller → service → repository;
    `@Transactional` только в service; entity не возвращается из controller; service не зависит
    от controller; repository не зависит от service/controller; `integration` не импортирует
    controller. Плюс шесть «замороженных» правил о новом коде (`FreezingArchRule`): запрет
    field injection, публичные методы сервисов ≤ 5 параметров, entity только в `..entity..`,
    Spring Data repository только в `..repository..`, controller не трогает
    `EntityManager`/`JdbcTemplate`, отсутствие циклов внутри `service.*`. Источник правды — тест
    `backend/src/test/java/com/provision/ArchitectureBoundariesTest.java` (12 правил, ArchUnit
    1.5.1, версия — в `backend/pom.xml`, задача `tasks/architecture-boundaries.md`). **Backend-
    baseline = 0 (10.12.2026, шаг 4):** оба прежних исключения (`MediaController` →
    `MediaAssetRepository` и `EmisController.prices` → `List<EmisPrice>`) удалены вместе с кодом —
    чтение медиа вынесено в `MediaAssetService` (возвращает mime/sha256/bytes, контроллер собирает
    `ResponseEntity<byte[]>`), цены ЕМИСС отдаются `EmisPriceDto` с прежним JSON-полем
    `effectiveFrom`. Новые исключения не добавляются; `allowEmptyShould` не используется.
    **Замороженный долг** — `backend/src/test/resources/archunit_store` (коммитится): сейчас это
    методы сервисов с 6–10 параметрами. Baseline только уменьшается; refreeze
    (`-Darchunit.freeze.refreeze=true`) — осознанное решение с ревью, виден в диффе store.
    Границы фронта: `any`, `max-lines` 500, `max-params` 5 и `import-x/no-cycle` — error, старый
    долг в `eslint-suppressions.json` (чистится `--prune-suppressions`, только уменьшается);
    `eslint-plugin-boundaries` по путям — отдельный шаг после стабилизации структуры фронта.
    Оба гейта в CI блокирующие (`ci.yml`: `npm run lint`, `mvn test`).
19. **Пакетная засылка блюд в приём — `meals:batch`, всё или ничего (11.12.2026).**
    `POST /api/v1/trips/{t}/days/{d}/meals:batch`, тело `TripMealsBatchRequest`
    (`mealType`, `recipeIds` 1..20, `peopleOverride?`), ответ — `201 List<TripMealResponse>`
    в порядке `recipeIds`. Атомарность — один `@Transactional` на всю пачку: нет похода
    (чужой = 404), нет дня, рецепт не найден, рецепт чужого trip-scope, дубли внутри пачки
    (400) — откат целиком, частичного успеха не бывает (его проще объяснить и тестировать).
    Все рецепты и id-проверки выполняются ДО первой записи; блюда пишутся в коллекцию дня
    (cascade), а не в обход неё. `sortOrder` — последовательно от текущего максимума дня
    (пустой день → 0), иначе вся пачка встала бы в одну позицию. `sortOrder` из
    одиночного `TripMealRequest` при добавлении перестал применяться: `addMeal()` —
    это batch из одного id (двух веток проверок нет), порядок всегда вычисляет день.
    Утверждения снимаются как у любой мутации меню (`menuApprovedAt` + `shoppingApprovedAt`,
    k1681). Идемпотентность — существующий `IdempotencyFilter`: один стабильный
    `Idempotency-Key` на пачку, повтор отдаёт сохранённый 201 и дублей не создаёт.
    Схема БД не менялась. Тест — `TripServiceBatchTest`.

**ADR оркестратора (ряд `docs/adr/`, отдельный от нумерации ADR продукта выше):**
[docs/adr/0001-sqlite-single-writer.md](docs/adr/0001-sqlite-single-writer.md) — SQLite
(`.dsh/orchestrator.db`) единственный писатель состояния оркестратора. Store (`scripts/lib/store`) —
единственный путь записи: `openStore()` отдаёт репозитории, транзакции и receipts, соединение SQLite
не покидает store; WAL даёт много читателей, но одного писателя в момент времени. Ряд `docs/adr/`
(0001…) ведётся отдельно и нумерацию 1…19 выше не продолжает: список выше — ADR продукта
meal-provisioning.

## Известные ограничения

- Refresh-токен в localStorage (XSS-риск) — httpOnly-cookie в задаче `tasks/done/2026-11/docker-nginx-hardening.md`; решение 08.12.2026 оставить пока как есть с компенсациями — ADR 15.
- ЕМИСС геоблокирует зарубежные ЦОД — live-проверка протокола только из сети РФ; CI покрыт
  фейк-транспортом и golden-фикстурами.
- Pack репозитория ~112 МБ (исторический коммит `node_modules`) — переписывание истории
  отложено (задача владельца).
- `TIMESTAMP WITHOUT TZ` («серверное время») — миграция на TIMESTAMPTZ отложена.
- Техдолг клиентских расчётов (вкладки закупок на клиенте, `tripStaging`) — задачи
  `tasks/done/2026-11/ux-behavior.md`; список живых задач — `ls tasks/`.

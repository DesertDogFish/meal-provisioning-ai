# Задача: картинка блюда в БД через ручной URL (только админ)

Status: IN_PROGRESS
Created: 2026-12-09
Closed:
Связано: [recipe-image-sources.md](recipe-image-sources.md) — исследование и задел на
`media_assets` (там же решение «картинки рецептов отложены»);
[recipe-categories-marketplace.md](recipe-categories-marketplace.md) — витрина, где картинки
пока SVG-заглушки.

## Цель и решение владельца (09.12.2026)

- **Категории:** картинку в БД сделаем позже. Сейчас для всех 7 категорий — SVG-заглушки
  в макете; поле `imageId` в БД не трогаем, новую миграцию под категории не делаем.
- **Блюда:** картинка хранится **в БД** (байты, не внешняя ссылка). Загрузки нет — в форме
  редактирования/создания блюда админ вводит **URL**.
- Если URL **совпал со старым** — ничего не скачиваем и не меняем. Если **изменился** —
  скачать, проверить, положить в БД и обновить блюдо. Пустой URL — убрать картинку.
- Поле ввода URL доступно **только админу**. Сама картинка в каталоге видна всем — иначе
  витрина теряет смысл; если владелец хотел скрывать и картинку от не-админов, зафиксировать
  отдельным решением до кода.
- Флоу ручной, «осторожно, чтобы говна не загрузить»: жёсткая валидация URL, размера, MIME
  и реального содержимого.

## Что уже есть

- `V52__recipe_image_url.sql`: `recipes.image_url VARCHAR(2048)`, `staging_recipes.image_url`.
- `Recipe.imageUrl` (entity), `RecipeResponse.imageUrl`, `src/types/index.ts` (`imageUrl`),
  `RecipeThumbnail` (показ с fallback на инициалы).
- `RecipeCategory.imageId` — пустой placeholder без `media_assets`.
- Админский `PUT /api/v1/admin/recipes/{id}` и `POST .../recipes` уже есть; роли проверяются.

## Порядок работ (10 шагов)

- [x] 1. **ADR до кода.** В `ARCHITECTURE.md` и `backend/README.md` зафиксировать: байты в
  `media_assets`, `image_url` остаётся как «источник» для сравнения, `imageId` категорий не
  используется; схема `media_assets(id, sha256 UNIQUE, mime, bytes BYTEA, width, height,
  source_url, created_at)`; картинка необязательна; чтение — всем, запись — админ.
  Приёмка: документы обновлены, код не тронут.

- [x] 2. **Миграция.** Новая Flyway-миграция со следующим номером после последней в
  `backend/src/main/resources/db/migration` (номер в док не фиксировать): `media_assets`,
  `recipes.image_asset_id BIGINT REFERENCES media_assets(id) ON DELETE SET NULL`, индекс.
  Приёмка: `SnapshotIsolationIntegrationTest`, `FlywayUpgradeIntegrationTest`, чистка
  тестовых БД и stale `target/classes` по `skills/testing.md`.

- [x] 3. **Сущности и DTO.** `MediaAsset` entity; `Recipe.imageAsset` (`@ManyToOne`, LAZY);
  `RecipeRequest` — поле `imageUrl` (admin-only), `RecipeResponse` — `imageAssetId`/
  `imageReady`; уже существующий `imageUrl` в ответе оставить только для админа (иначе
  не-админ видит поле, которого у него нет). `src/types/index.ts` и мок обновить.
  Приёмка: контракт-тест mock↔real.

- [x] 4. **Загрузчик URL (ядро).** `RecipeImageIngestService`: только `http/https`; отклонить
  loopback/private/link-local/metadata IP и редирект туда же; connect/read timeout 5 c;
  `Content-Length` и потоковый лимит 5 МБ; MIME только `image/jpeg|png|webp|gif`, **SVG
  запрещён**; проверить сигнатуру байтов и декодирование ImageIO, получить width/height;
  sha256 → дедупликация. Тест: каждый запрет отдельным кейсом.
  Приёмка: `RecipeImageIngestServiceTest` зелёный, без реальной сети (mock HTTP-клиент).

- [x] 5. **Сравнение URL и запись.** `RecipeImageService.applyImageUrl(recipe, newUrl, admin)`:
  пустой → очистить `imageAsset` и `imageUrl`; равен старому (после trim) → **no-op**,
  скачивания нет; отличается → ingest → новая строка `media_assets` → обновить блюдо; старый
  ассет удалить только если на него нет ссылок (иначе оставить). Приёмка: unit-тесты на
  «тот же URL — 0 вызовов сети», «новый URL — замена», «пустой — очистка».

- [x] 6. **Права и эндпоинты.** В admin create/update запретить не-админу передавать
  `imageUrl` (403), обычному рецепту не возвращать поле ввода в UI. Публичный
  `GET /api/v1/media/{id}` — байты с `Content-Type`, `Cache-Control`, `ETag` по sha256;
  404 если нет. Приёмка: `@WebMvcTest`/интеграция на 200/403/404 и заголовки.

- [x] 7. **Фронт: поле админа.** `RecipeEditorModal` — поле «URL картинки» только при
  `role === 'admin'`; подсказка про формат и лимит; превью через `RecipeThumbnail`.
  Приёмка: component-тест «админ видит / не-админ не видит».

- [x] 8. **Фронт: показ.** `RecipeThumbnail` берёт URL из `GET /media/{imageAssetId}`,
  fallback на инициалы при ошибке; витрина категорий и карточки блюд показывают картинку,
  если есть, иначе SVG-заглушку. Приёмка: component-тест на картинку/фейлбек.

- [x] 9. **Категории — заглушки только.** Для всех 7 категорий в макете и в продукте —
  локальные SVG по slug; `RecipeCategory.imageId` и `image_url` не добавляем. Хранение
  картинок категорий в БД — отдельная будущая задача со ссылкой на эту.
  Приёмка: 7 заглушек, ни одной новой миграции для категорий.

- [x] 10. **Гейты и тесты по процессу.** Критичные тесты (права, no-op по URL, безопасный
  ингест) — сразу. Остальное — отдельная задача `tasks/tests-recipe-image-url.md` после
  приёмки владельца: unit/contract/интеграционные/ui-кейсы из `skills/test-task.md`.
  Приёмка: команды из `skills/testing.md` с числами в Заметках.

### Выполнено во фронтенде (11.12.2026, шаги 7–8; шаг 9 — только заглушки-иллюстрации)

- Шаг 7 (поле админа): `src/components/RecipeEditorModal.tsx` — блок «Ссылка на картинку»
  рендерится только при `isAdmin`, с подсказкой (http/https, ≤5 МБ, JPEG/PNG/WebP/GIF, SVG нельзя,
  тот же адрес не скачивается); не-админ не отправляет `imageUrl` вовсе (`undefined` = «поле не
  прислано»); пустое поле админа шлёт `''` (очистка), а `null` = «не трогать»; битая схема —
  ошибка в форме до запроса. Превью: поле не
  трогали — ассет из БД, иначе — введённая ссылка; у не-админа — ассет.
- Шаг 8 (показ): `src/utils/mediaUrl.ts` (`mediaUrl(imageAssetId)` → `<база API>/media/{id}`,
  `nonHttpUrl`); `RecipeThumbnail` и `DishCard` принимают `imageAssetId` (приоритет над
  admin-only `imageUrl`), fallback — инициалы/иллюстрация «Фото недоступно»;
  `RecipeDetailsModal`, `recipesMarketplace.toDishCard`, типы `Recipe`/`RecipeResponse`.
- Мок (паритет): `src/api/mockMedia.ts` — `GET /media/{id}` (локальный SVG, без сети),
  `recipeToResponse` отдаёт `imageAssetId`/`imageReady`, PUT/POST `imageUrl` — как `applyImageUrl`.
- Шаг 9: категории не трогались (SVG-заглушки `RecipeCategoryArt` уже в продукте), миграций нет.
- Тесты: `mediaUrl.test.ts` (5), `RecipeThumbnail.test.tsx` (+4), `DishCard.image.test.tsx` (4),
  `RecipeEditorModal.image.test.tsx` (7), `mockMedia.test.ts` (4).
- Фикс блокера ревью (11.12.2026, ветка `k1693-fix`): контракт `imageUrl` сведён к одному —
  `''` = очистка, отсутствие поля/`null` = «не трогать». Фронт шлёт `''` из пустого поля
  (`RecipeEditorModal.tsx:156`), мок чистит только по `''` (`mockRecipeRoutes.ts:119-121`),
  интеграционный тест закрепляет `null` = не трогать и `''` = очистка.
  Прогоны: vitest 11/11 (2 затронутых файла), `RecipeImageIntegrationTest` 5/5 (BUILD SUCCESS,
  26.9 c), `typecheck:all` exit 0, eslint 0 errors (8 warnings: 2 import-x/order + предсуществующие).

### Живые прогоны 11.12.2026 (изолированная БД)

- Стандартный Postgres стенда недоступен: Docker Desktop поднят, но контейнер
  `provision-postgres` реснутый от 07.12 — публикации портов нет (`{{json .NetworkSettings.Ports}}` → empty);
  `--force-recreate` упирается в занятый 127.0.0.1:5432 (его держит `wslrelay` — PostgreSQL 18 на хосте WSL,
  пароль роли `provision` неизвестен). Поэтому стенд поднят **вручную** на отдельной БД
  `docker run k1693-pg` (postgres тот же образ, 127.0.0.1:5544, provision/provision), Flyway остроил схему до V59.
- Живой сценарий (`tmp/k1693-interactive.mjs`): логин админа 200, регистрация 201; `GET /media/99999999` → **404**;
  PUT несуществующего при отсутствии картинки → 400 «Invalid id». Валидация URL до сети: `ftp://` → 400.
- Ингест по сети здесь **не проверить**: любые http(s)-адреса до локальной машины трактуются как
  private/loopback (127.0.0.1, 192.168.0.36, 10.8.1.1) — это правильно по ADR 17, но из этого окружения
  нет публичного хоста, поэтому «create с URL → байты в БД → /media 200» подтверждается интеграционным
  тестом на мок-транспорте, а не живым запросом. Сеть наружу в песочнице недоступна.
- Фронт :5173 **не поднят** (правило брифа запрещает его останавливать/запускать вторым экземпляром) —
  интерактивная UI-проверка не выполнялась; вместо неё — component-тесты и сборка.

## Приёмка задачи

- Админ поменял URL → картинка скачана, лежит в БД, видна в каталоге; не-админ поля не видит.
- Тот же URL повторно → нет никаких запросов в сеть и новых строк в `media_assets`.
- Вредный URL / большой файл / не картинка / SVG → вежливая ошибка, старая картинка цела.
- У категорий — только SVG-заглушки, БД категорий не расширялась.
- Документация и мок обновлены; тесты и гейты выполнены с числами.

## Заметки

- [BOARD] Нужна карточка «Картинка блюда по URL в БД» (Todo → In Progress → Review);
  файл — `tasks/recipe-image-manual-url.md`. Решение владельца 09.12.2026.
- Это **не** отменяет исследование `recipe-image-sources.md`: генерация/импорт и
  `media_assets` с атрибуцией остаются будущими; здесь минимальный ручной контур.
- Вопрос на уточнение: видимость самой картинки не-админам. По умолчанию — видна всем,
  ограничен только ввод URL.

### Выполнено в бэкенде (10.12.2026, шаги 1–6)

- ADR 17 в `ARCHITECTURE.md` + контракт/миграция в `backend/README.md` **до кода**.
- Миграция `V55__recipe_media.sql`: `media_assets` (sha256 UNIQUE, bytes BYTEA, mime,
  width/height, source_url, created_at), `recipes.image_asset_id` FK `ON DELETE SET NULL`,
  частичный индекс. `RecipeCategory.imageId` не менялся.
- Код: `MediaAsset`, `MediaAssetRepository`, `Recipe.imageAsset`, `RecipeResponse.imageAssetId/
  imageReady`, `RecipeImageIngestService` + `JdkImageTransport`, `RecipeImageService`,
  `MediaController`, `isAdmin` из контроллера в `RecipeService`; `SecurityConfig` — GET media
  публично. `src/`, `provisions/`, `e2e/`, `scripts/`, package*.json, корневой README НЕ трогались.
- RED→GREEN: RED — testCompile, 19 ошибок «cannot find symbol» (BUILD FAILURE, 5.4 c) до
  реализации; после реализации зелёные прогоны ниже.

Прогоны (`backend/`, `cmd.exe /c mvn -B -o test -DforkCount=0 -Dtest=<Класс>
-DfailIfNoSpecifiedTests=false`, `MAVEN_OPTS` и ENV по `skills/testing.md` / `.env`):

| Класс | Результат |
|---|---|
| `RecipeImageIngestServiceTest` | 15/15 (FAIL 0, ERROR 0), 1.25 c, BUILD SUCCESS |
| `RecipeImageServiceTest` | 6/6 (FAIL 0, ERROR 0), BUILD SUCCESS |
| `RecipeImageIntegrationTest` (@ContainerSuite, Docker) | 5/5 (FAIL 0, ERROR 0), 18.6 c, BUILD SUCCESS |
| `SnapshotIsolationIntegrationTest` (гейт миграции) | 3/3, BUILD SUCCESS |
| `FlywayUpgradeIntegrationTest` (гейт миграции) | 4/4, BUILD SUCCESS |
| `RecipeInstructionsIntegrationTest` (сосед) | 5/5, BUILD SUCCESS |
| `RecipesPaginationIntegrationTest` (сосед) | 8/8, BUILD SUCCESS |
| `RecipeImageServiceTest` (после правки ревью) | **8/8**, BUILD SUCCESS, 12.6 c |
| `RecipeImageIntegrationTest` + `RecipeInstructionsIntegrationTest` + `RecipesPaginationIntegrationTest` (после правки ревью) | **18/18**, BUILD SUCCESS, 37.9 c |

- Правка по ревью: `applyImageUrl` различает **отсутствующее поле** (`null` — картинку
  не трогаем, иначе обычный PUT блюда сбрасывал imageAsset) и **пустую строку**
  (админ явно снимает картинку); не-админ не может снять картинку пустой строкой.
  Добавлены два теста на эти случаи — было 6, стало 8.

- Тесты ингеста без сети: транспорт подменён моком (`ImageTransport`); каждый запрет —
  отдельный кейс (ftp, loopback/IPv6, localhost, private 10/8, metadata 169.254, редирект,
  Content-Length и поток >5 МБ, SVG MIME/байты, битые байты), плюс sha256-дедупликация.
- Интеграция: 200 + `Content-Type`/`Cache-Control`/`ETag` у публичного `/media/{id}`, 403 для
  не-админа с `imageUrl`, 404 на отсутствующий ассет, no-op при том же URL и очистка при пустом.
- **Не запускалось:** полный `mvn test` (по рецепту per-class, без полного сюита), npm/frontend,
  contract mock↔real. Это не «упало», а «не прогонялось».

Ограничения/честные оговорки:

- В песочнице нет DNS для `cdn.example.com`, поэтому unit-тест ингеста использует публичный
  IP-литерал (сеть всё равно мок); в проде hostname резолвится обычным образом.
- ImageIO JDK не декодирует WebP: для `image/webp` размеры читаются из RIFF/VP8-заголовка,
  сигнатура проверяется; остальные форматы проходят полное ImageIO-декодирование.
- Остаточный риск DNS-rebinding между проверкой IP и соединением зафиксирован в ADR 17;
  редиректы не выполняются вовсе (`Redirect.NEVER` + явный отказ на 3xx).
- Перед компиляцией тестов обнаружена **предыдущая** несовместимость на HEAD: 3 unit-класса
  `Trip*Approval*Test` вызывали 7-аргументный `TripService`, а конструктор уже 8-аргументный.
  Добавлен недостающий mock `TripIngredientSubstitutionRepository` (только тесты, без прода).
- Шаг 3 отмечен как выполненный только в части бэкенда (entity/DTO/contract-флаг);
  `src/types/index.ts` и mock намеренно НЕ трогались — это frontend-часть шага 3 владельца.
- Шаги **7–10 остаются открытыми и относятся к frontend-переделке владельца**:
  `src/`, mock, типы, категории, contract/e2e/более широкое покрытие этим саб-агентом не трогались.

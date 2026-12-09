# Задача: картинка блюда в БД через ручной URL (только админ)

Status: READY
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

- [ ] 1. **ADR до кода.** В `ARCHITECTURE.md` и `backend/README.md` зафиксировать: байты в
  `media_assets`, `image_url` остаётся как «источник» для сравнения, `imageId` категорий не
  используется; схема `media_assets(id, sha256 UNIQUE, mime, bytes BYTEA, width, height,
  source_url, created_at)`; картинка необязательна; чтение — всем, запись — админ.
  Приёмка: документы обновлены, код не тронут.

- [ ] 2. **Миграция.** Новая Flyway-миграция со следующим номером после последней в
  `backend/src/main/resources/db/migration` (номер в док не фиксировать): `media_assets`,
  `recipes.image_asset_id BIGINT REFERENCES media_assets(id) ON DELETE SET NULL`, индекс.
  Приёмка: `SnapshotIsolationIntegrationTest`, `FlywayUpgradeIntegrationTest`, чистка
  тестовых БД и stale `target/classes` по `skills/testing.md`.

- [ ] 3. **Сущности и DTO.** `MediaAsset` entity; `Recipe.imageAsset` (`@ManyToOne`, LAZY);
  `RecipeRequest` — поле `imageUrl` (admin-only), `RecipeResponse` — `imageAssetId`/
  `imageReady`; уже существующий `imageUrl` в ответе оставить только для админа (иначе
  не-админ видит поле, которого у него нет). `src/types/index.ts` и мок обновить.
  Приёмка: контракт-тест mock↔real.

- [ ] 4. **Загрузчик URL (ядро).** `RecipeImageIngestService`: только `http/https`; отклонить
  loopback/private/link-local/metadata IP и редирект туда же; connect/read timeout 5 c;
  `Content-Length` и потоковый лимит 5 МБ; MIME только `image/jpeg|png|webp|gif`, **SVG
  запрещён**; проверить сигнатуру байтов и декодирование ImageIO, получить width/height;
  sha256 → дедупликация. Тест: каждый запрет отдельным кейсом.
  Приёмка: `RecipeImageIngestServiceTest` зелёный, без реальной сети (mock HTTP-клиент).

- [ ] 5. **Сравнение URL и запись.** `RecipeImageService.applyImageUrl(recipe, newUrl, admin)`:
  пустой → очистить `imageAsset` и `imageUrl`; равен старому (после trim) → **no-op**,
  скачивания нет; отличается → ingest → новая строка `media_assets` → обновить блюдо; старый
  ассет удалить только если на него нет ссылок (иначе оставить). Приёмка: unit-тесты на
  «тот же URL — 0 вызовов сети», «новый URL — замена», «пустой — очистка».

- [ ] 6. **Права и эндпоинты.** В admin create/update запретить не-админу передавать
  `imageUrl` (403), обычному рецепту не возвращать поле ввода в UI. Публичный
  `GET /api/v1/media/{id}` — байты с `Content-Type`, `Cache-Control`, `ETag` по sha256;
  404 если нет. Приёмка: `@WebMvcTest`/интеграция на 200/403/404 и заголовки.

- [ ] 7. **Фронт: поле админа.** `RecipeEditorModal` — поле «URL картинки» только при
  `role === 'admin'`; подсказка про формат и лимит; превью через `RecipeThumbnail`.
  Приёмка: component-тест «админ видит / не-админ не видит».

- [ ] 8. **Фронт: показ.** `RecipeThumbnail` берёт URL из `GET /media/{imageAssetId}`,
  fallback на инициалы при ошибке; витрина категорий и карточки блюд показывают картинку,
  если есть, иначе SVG-заглушку. Приёмка: component-тест на картинку/фейлбек.

- [ ] 9. **Категории — заглушки только.** Для всех 7 категорий в макете и в продукте —
  локальные SVG по slug; `RecipeCategory.imageId` и `image_url` не добавляем. Хранение
  картинок категорий в БД — отдельная будущая задача со ссылкой на эту.
  Приёмка: 7 заглушек, ни одной новой миграции для категорий.

- [ ] 10. **Гейты и тесты по процессу.** Критичные тесты (права, no-op по URL, безопасный
  ингест) — сразу. Остальное — отдельная задача `tasks/tests-recipe-image-url.md` после
  приёмки владельца: unit/contract/интеграционные/ui-кейсы из `skills/test-task.md`.
  Приёмка: команды из `skills/testing.md` с числами в Заметках.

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

# Задача: картинка блюда видна всем (URL вводит только админ)

Status: IN_PROGRESS

Цель: не-админ видит картинку блюда. Поле ввода URL остаётся админским.

## Контекст
k1693 (done): `GET /media/{id}` публичный, но в ответе рецепта не-админу `imageAssetId`/`imageReady` = null, `imageUrl` - только админ. Фронт умеет показывать ассет из БД, но получает null.

## Подзадачи
- [x] Бэкенд: отдавать `imageAssetId` и `imageReady` всем, `imageUrl` - только админу (`RecipeResponse`, `RecipeController`)
- [x] Интеграционный тест: не-админ видит `imageAssetId`/`imageReady`, не видит `imageUrl`
- [x] Мок: тот же контракт
- [x] Проверить, что фронт показывает ассет у не-админа (DishCard/RecipeThumbnail)

## Заметки
Решение владельца 11.12.2026: «картинку блюда показывать всем».

### Отчёт кодер-прогона (k1735)
- **Вердикт по факту: частично.** Гейт на `imageAssetId`/`imageReady` ещё в k1693 убран — эти поля сервис отдавал всем уже в `ROOT`; `imageUrl` гейтится в `RecipeService.toResponse` (единственный владелец правила). В `RecipeController` гейта нет и не должно быть — ролью управляет `isAdmin(user)` → сервис.
- Правки: `RecipeResponse` (javadoc полей), `RecipeController` (javadoc `isAdmin`), `RecipeService.toResponse` (комментарий), `RecipeImageIntegrationTest` (+1 тест `nonAdminSeesImageEverywhere`), `src/api/mockRecipeRoutes.ts` (комментарий контракта), `mockMedia.test.ts` (+1), `DishCard.image.test.tsx` (+1). Поведение кода не менялось — только контракт закреплён тестами.
- Прогоны: `RecipeImageIntegrationTest` 6/6, `ArchitectureBoundariesTest` 12/12, vitest 252 файла / 2009 тестов (0 падений), `npm run typecheck:all` 0, `eslint` по 3 изменённым src — 0 errors.
- Живой стенд: не-админ `GET /recipes/{id}` и `GET /recipes?page=0` → `imageAssetId=2, imageReady=true, imageUrl=null`; админ → тот же ассет + URL; `/media/2` без токена 200 image/png; в браузере (Playwright, real-режим через :5173) модалка блюда показывает картинку из `/api/v1/media/2`.
- Замечание окружения: штатный `node scripts/backend.mjs up` не поднимает стенд (пустой tmp/backend.log, процесс падает), `localhost:5432` занят чужим PG; проверка шла на отдельном PG-контейнере с портом 55026 и бэкенде на :8080 (временные контейнеры удалены после прогона).

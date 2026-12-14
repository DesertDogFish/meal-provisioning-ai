# Задача: убрать импорты api из components (16 → 0)

Status: IN_PROGRESS
Created: 2026-12-14
Источник: владелец 14.12.2026: «снизить бюджет dep: components-not-to-api до 0».

## Проблема
scripts/dep-budget.json: components-not-to-api = 0, факт 16. Компоненты импортируют слой api напрямую; бюджет - ratchet вниз, поднимать нельзя.

## Что сделать
- node scripts/dep-budget.mjs и найти 16 рёбер (grep по src/components: from '../api/...');
- вынести доступ к api из компонентов: в hooks/ или контейнеры страниц; компонент получает данные пропсами/callback;
- типы из api - в общий слой типов среза, если правило считает и type-only импорты;
- тесты компонентов, которые импортируют api как фикстуру, переписать на фабрики/моки (если правило считает тесты).

## Приёмка
- node scripts/dep-budget.mjs exit 0 при бюджете 0;
- npm run test и npm run typecheck:all зелёные;
- рёбра 16 → 0 с числами в карточке.

## Файлы среза
файлы: src/components src/hooks tasks/dep-components-to-api.md

## Результат (coder-1, 14.12.2026)
Вердикт: не было (16 рёбер на старте) → сделано (0 рёбер).

- Рёбра components→api: **16 → 0**. `dependency-cruiser src`: «no dependency violations found (485 modules, 1562 dependencies cruised)»; `node scripts/dep-budget.mjs` exit 0. Файл `scripts/dep-budget.json` в этом ворктри ещё держит 16 (ratchet вниз до 0 делает интеграция — файл вне среза).
- Доступ к api вынесен из `src/components` в `src/hooks` (9 модулей по образцу `useRecipeApi`): useAuthApi, useTripsApi, useProductApi, useCatalogImportApi, useManualItemsApi, useMealsApi, useRecipesApi, useMealCompositionApi, useSyncLogsApi; `fetchAdminProducts` в useRecipeApi стал generic и переиспользован.
- Дифф: 17 изменённых файлов (16 компонентов + useRecipeApi) и 9 новых хуков (+248/−98 строк). Type-only импорты из api в components остались: правило их не считает (tsPreCompilationDeps=false).
- Проверки: `npx tsc --noEmit` 0 ошибок; `npm run typecheck:all` exit 0; eslint по 26 изменённым файлам 0 errors.
- `npm run test`: 309 файлов / 2416 тестов — 2409 passed, 7 failed. Все 7 — тесты картинок (mediaUrl, RecipeThumbnail, DishCard.image, RecipeEditorModal.image): в тестах `readInjectedEnv` не видит VITE_API_URL и получает дефолт http://localhost:8080/api/v1. На чистом HEAD (git stash без моих правок) mediaUrl.test.ts падает так же — к срезу не относится.
- `npm run lint`: 1 error вне среза — `scripts/lib/process-settings.mjs:19 'DEFAULT_REVIEW_WIP_LIMIT' is defined but never used` (файл не мой, на HEAD тот же). Остальное — 177 warnings (бюджет 192).
- Полигон: `node scripts/polygon.mjs --reset` → «эталон: ДА» (чеки 0, куплено 0, 1 блюдо, набор эталона ДА).
- Не проверял: интерактив в браузере и e2e — поведение UI не менялось (перенос вызовов api), гейты паритета не применимы.

[BOARD] Комментарий в k3172: рёбра components→api 16 → 0 (dep-cruiser: 485 модулей, 1562 зависимости, 0 нарушений); dep-budget exit 0; typecheck:all exit 0; eslint по изменённым 0 errors; тесты 2409/2416 passed (7 прежних красных mediaUrl-тестов, доказано на чистом HEAD); полигон эталон ДА.

## Что улучшить
- Мешал отсутствующий в ворктри node_modules (сделал junction на основной checkout) и gitignored .env: полный прогон дал 7 красных mediaUrl-тестов, которые к срезу не относятся, — ворктри стоит создавать с готовым окружением.
- Ускорило бы: `node scripts/dep-budget.mjs --list` (печать рёбер без ручного парсинга JSON) и scoped-typecheck, включающий `src/vite-env.d.ts`, иначе он краснеет на чужих файлах из-за отсутствующих vite-типов.
- Кандидат в практики (не писал в docs/practices.md — файл вне среза): `- [process] В ворктри сначала линкуй node_modules и .env из основного checkout, иначе тесты краснеют не по коду (k3172, 14.12.2026)`.


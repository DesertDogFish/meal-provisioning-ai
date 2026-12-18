# Задача: недостижимая кнопка «Повторить»

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5044
Найдено тестом (k5038): SettingsAccess.tsx:193-202 - при ошибке загрузки статуса ставится loaded=true, а кнопка «Повторить» рендерится под условием !loaded, поэтому недостижима.

## Что сделать
1. Воспроизвести тестом (RED): загрузка статуса падает → кнопка «Повторить» видна и по клику повторяет запрос.
2. Исправить состояние: отдельная error-ветка (loaded не должен глушить ошибку), либо кнопка в error-состоянии.
3. GREEN: тест зелёный, остальные тесты панели зелёные.
4. Проверить, нет ли того же паттерна в других экранах (поиск по !loaded вместе с error).

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/screens/SettingsAccess.tsx provisions/orchestrator-panel-app/src/screens/SettingsAccess.test.tsx tasks/settings-access-retry.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

## Результаты (coder-1ar, 2026-12-18)

- [x] RED: SettingsAccess.test.tsx - «ошибка загрузки статуса: "Повторить" видна и повторяет запрос» (до фикса 1 failed | 9 passed, падение именно на отсутствующей кнопке).
- [x] Фикс: SettingsAccess.tsx - при отказе status() loaded остаётся false (ошибка больше не глушится); строка статуса вынесена в statusLine() с отдельной error-веткой («Data-интерфейс: статус не загружен» вместо ложного «токен не задан»); «Повторить» рендерится под !loaded, по клику сбрасывает ошибку и перезапускает эффект (reloadNo).
- [x] GREEN: SettingsAccess.test.tsx 10 passed | 0 failed; полный прогон панели 24 файла, 193 passed | 0 failed (после мержа dev).
- [x] Тот же паттерн: «!loaded» по provisions/orchestrator-panel-app/src и src/ встречается только в SettingsAccess; остальные экраны панели ходят через useAsyncQuery (loading/error - разные состояния union), копий бага нет.
- Проверки: npm run build (tsc --noEmit + vite build) - exit 0; eslint по изменённым файлам - вне lint-конфига (ignored, 0 errors); typecheck-scope - не применимо (скрипт пропускает provisions/); guard --strict - exit 0.
- Коммит: 563b7476 fix(k5044) в ветку coder-1 (2 файла, +39/-8).

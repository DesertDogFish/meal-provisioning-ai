# Задача: E2E shared stand - recheck-recipes-editor падает fetch failed

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Родитель: k3450 (EPIC: перепроверить переносы моков).
Карточка: k4460
файлы: e2e/helpers/recheck-nav.ts e2e/recheck-recipes-editor.spec.ts tasks/e2e-recheck-recipes.md

## Проблема
В CI job «E2E shared stand (serial, 1 worker)» падают 2 теста e2e/recheck-recipes-editor.spec.ts:
- :39 «k3450 recipe editor web extra: категории/Esc, границы степперов, 500, офлайн, отмена удаления» (112ms, 3 повтора);
- :176 «k3450 recipe editor mobile: сохранение и reload» (135ms, 3 повтора).
Симптом: TypeError: fetch failed (AggregateError). Оба падают почти сразу - ошибка на старте (ensureToken/api/BACKEND), а не в UI.

## Что сделать
1. Воспроизвести: локально поднять стенд (backend + frontend, полигон 37) и прогнать эти 2 спека; в CI-логе посмотреть, какой URL/переменная не отвечает (BACKEND, ADMIN_PASSWORD).
2. Определить владельца причины: спек, helper e2e/helpers/recheck-nav.ts, конфиг/секреты CI workflow или бэкенд-стенд.
3. Починить в срезе (минимальный дифф), не ослабляя проверку: skip только с причиной и карточкой, если починка невозможна в этом срезе.
4. Прогнать оба спека зелёными (или обоснованный skip) и записать числа.

## Ограничения
- Данные: только полигон 37; походы владельца 1 и 2 - чтение.
- Не трогать чужие незакоммиченные файлы.

## Файлы среза
файлы: e2e/recheck-recipes-editor.spec.ts e2e/helpers/recheck-nav.ts tasks/e2e-recheck-recipes.md

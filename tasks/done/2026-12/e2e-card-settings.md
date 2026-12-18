# Задача: e2e /card/:id и /settings

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5758

## Что сделать
1. В `provisions/orchestrator-panel-app/e2e/panel.spec.ts`:
   - `/card/:id` с существующим id открывает drawer (и уводит на /board), с неизвестным - сообщение и никакого drawer;
   - `/settings`: секция «Все настройки» (реестр) видна, health-баннер при находках, кнопки экспорта/импорта;
   - `/sidebar`: этих элементов НЕТ (только фильтры и список);
   - 0 console-error/pageerror на каждом.
2. Если маршрута нет в сборке - test.skip с причиной.
3. npx playwright test.

## Файлы среза
файлы: provisions/orchestrator-panel-app/e2e/panel.spec.ts tasks/e2e-card-settings.md

## Проверки
- npx playwright test (в provisions/orchestrator-panel-app)

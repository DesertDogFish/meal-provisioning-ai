# Задача: e2e релизов и сайдбара

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5187

## Что сделать
1. В `provisions/orchestrator-panel-app/e2e/panel.spec.ts` добавить:
   - `/releases`: страница открывается, таблица релизов видна, выбор релиза показывает карточки, 0 console-error/pageerror;
   - `/sidebar`: живой Sidebar с фильтрами (не .raw-host), клик по чипу меняет список и адрес, «Сбросить» чистит;
   - если маршрута нет в сборке - test.skip с причиной.
2. Прогнать npx playwright test.

## Файлы среза
файлы: provisions/orchestrator-panel-app/e2e/panel.spec.ts tasks/e2e-releases-sidebar.md

## Проверки
- npx playwright test (в provisions/orchestrator-panel-app)

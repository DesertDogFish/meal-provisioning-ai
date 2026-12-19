# Задача: D5 - подключить панель к данным плагина

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4804
Источник: tasks/orchestrator-plugin-epic.md §16, Приложение K, UI-DATA-MODEL.md.

## Что сделать
1. Заменить mock.js на слой данных: `src/api/tools.ts` - тонкая обёртка над инструментами плагина (card_find/show/create/change/comment/ack/move/status, epic_*, flow_event, release_*, pool_show, setting_show/change, metric_show, log_tail, tick_report).
2. Состояния экранов: loading (скелетоны), empty, error (с причиной и «Повторить»), offline (полоса + запрет мутаций).
3. Realtime: обновление доски/журнала по событиям (SSE/поллинг - по итогам S0).
4. Все действия из Приложения J спеки идут через инструменты с оптимистичным обновлением и откатом при ошибке.
5. Тесты: слой данных на фейковом транспорте (все инструменты, ошибки, офлайн), компоненты - smoke.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/* provisions/orchestrator-panel-app/src/screens/* provisions/orchestrator-panel-app/src/mock/* tasks/panel-d5.md

## Проверки
- npm run build
- npx vitest run (если настроен)
- node scripts/guard.mjs --strict

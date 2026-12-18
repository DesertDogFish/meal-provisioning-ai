# Задача: фильтры журнала в панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5121

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. `src/api/journal.ts`: типы события {id, ts, type, actor, arm, cardId, payload}, контракт инструмента log_tail с мок-транспортом; функции фильтрации на клиенте (тип, актор, период, карточка).
2. Journal.tsx: панель фильтров (мультиселект типов, актор, диапазон дат, карточка), пагинация «показать ещё» по курсору, сохранение фильтров в query-параметрах (переживает перезагрузку), пусто «нет событий по фильтру», ошибка с «Повторить», loading.
3. Подсветка строки при клике - drawer с payload (JSON, читаемый).
4. Тесты: фильтры, пагинация, пусто, ошибка, query-параметры.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/journal.ts provisions/orchestrator-panel-app/src/screens/Journal.tsx provisions/orchestrator-panel-app/src/screens/Journal.test.tsx tasks/panel-journal-filters.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

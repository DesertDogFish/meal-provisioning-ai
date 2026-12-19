# Задача: экран «Очередь Review» в панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5096
Связка: review-drain.mjs (k5024) + Review 112 карточек.

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. `src/api/reviewQueue.ts`: типы {cardId, title, klass READY|WAIT_ITER|WAIT_REVIEW|NO_CODE, hasCommit, hasApprove, hasIteration, hasComment}, контракт инструмента review_queue_list с мок-транспортом, сводка {ready, waitIter, waitReview, noCode}.
2. Экран `src/screens/ReviewQueue.tsx`: KPI-строка, таблица «карточка · почему · что нужно», фильтр по klass, поиск, сортировка по klass, empty, error с «Повторить», клик по карточке - drawer с деталями.
3. Кнопка «Команда закрытия» для готовых: показывает сгенерированную команду (copy), НЕ закрывает.
4. Тесты: рендер классификаций, фильтр, сводка, пусто, ошибка, копирование команды.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/reviewQueue.ts provisions/orchestrator-panel-app/src/screens/ReviewQueue.tsx provisions/orchestrator-panel-app/src/screens/ReviewQueue.test.tsx provisions/orchestrator-panel-app/src/App.tsx tasks/panel-review-queue.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

# Задача: история событий карточки

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5232

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. api: cardEvents(cardId, {since}) через контракт log_tail с фильтром cardId; мок-транспорт.
2. В drawer карточки таб «История»: лента событий (тип-чип, время, актор, краткий payload), фильтр по типу, «показать ещё» по курсору, пусто «событий нет», ошибка с повтором, loading.
3. Дедуп по id (курсор), как в realtime.
4. Тесты: лента, фильтр, пагинация, пусто, ошибка.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/cardEvents.ts provisions/orchestrator-panel-app/src/components/CardDrawer.tsx provisions/orchestrator-panel-app/src/components/CardDrawer.events.test.tsx tasks/panel-card-events.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

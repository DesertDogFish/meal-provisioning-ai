# Задача: экран «Релизы»

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5159

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. `src/api/releases.ts`: типы Release {id, version, status planned|in_progress|published|archived, startedAt, publishedAt, cardCount} и ReleaseCard {cardId, title, column}; контракт releases_list с мок-транспортом.
2. Экран `src/screens/Releases.tsx`: список релизов (таблица: версия, статус-чип, карточек, даты), выбор релиза → панель карточек, KPI (всего релизов, опубликовано, карточек в текущем), пусто «релизов нет», ошибка с «Повторить», loading.
3. Маршрут /releases и таб в ShellHeader.
4. Тесты: рендер списка, выбор релиза, пусто, ошибка, KPI, таб.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/releases.ts provisions/orchestrator-panel-app/src/screens/Releases.tsx provisions/orchestrator-panel-app/src/screens/Releases.test.tsx provisions/orchestrator-panel-app/src/App.tsx provisions/orchestrator-panel-app/src/App.test.tsx provisions/orchestrator-panel-app/src/components/ShellHeader.tsx provisions/orchestrator-panel-app/src/styles/app.css provisions/orchestrator-panel-app/src/styles/components.css tasks/panel-releases.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

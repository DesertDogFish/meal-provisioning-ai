# Задача: маршруты и навигация панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4936

## Что сделать
1. `provisions/orchestrator-panel-app/src/App.tsx`: маршруты для новых экранов (эксперименты, метрики, журнал) внутри общего каркаса; табы хедера ведут на них.
2. Убедиться, что нет дублирующих legacy-маршрутов на те же экраны (старый интерактив остаётся как fallback «классический вид»).
3. Проверить каждую вкладку: открывается, тема light/dark, нет ошибок консоли.
4. Тест навигации: рендер App с MemoryRouter → клик по табам → ожидаемый экран.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/App.tsx provisions/orchestrator-panel-app/src/App.test.tsx tasks/panel-routes.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

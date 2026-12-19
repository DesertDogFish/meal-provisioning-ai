# Задача: сайдбар на маршруте

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5179
Граница из k5167: фильтры сделаны, но маршрут /sidebar не подключён (App.tsx/PanelViews.tsx не были в срезе).

## Что сделать
1. App.tsx/PanelViews.tsx: маршрут /sidebar рендерит Sidebar с фильтрами (как флайаут/страницу - по текущей структуре).
2. Проверить, что фильтры в query работают и на странице (не только в компоненте).
3. Тест маршрута: /sidebar открывается, фильтр меняет список, сброс.
4. Не переписывать сырые экраны владельца.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/App.tsx provisions/orchestrator-panel-app/src/components/PanelViews.tsx provisions/orchestrator-panel-app/src/screens/SidebarRoute.test.tsx tasks/panel-sidebar-route.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

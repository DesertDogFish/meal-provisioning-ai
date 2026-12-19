# Задача: маршрут /card/:id

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5742
Найдено при обновлении UI-спеки (k5727): в App.tsx есть только /card (legacy) и catch-all на /board; навигация на /card/:id живёт лишь в useEventCardOpen.

## Что сделать
1. App.tsx: маршрут `/card/:id` (перед catch-all) открывает drawer карточки с id (или переводит на доску с открытым drawer'ом).
2. `useEventCardOpen`: fallback ведёт на рабочий маршрут (проверить, что ссылка не мёртвая).
3. Тест: /card/k4687 открывает drawer этой карточки; неизвестный id - на доску с сообщением; /card без id - legacy как раньше.
4. UI-спека (notes) уже описывает /card/:id - код приводим к ней, а не наоборот.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/App.tsx provisions/orchestrator-panel-app/src/components/CardDrawer.tsx provisions/orchestrator-panel-app/src/screens/CardRoute.test.tsx tasks/panel-card-route.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

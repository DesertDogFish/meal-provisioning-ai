# Задача: настройки на своём маршруте

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5747
Найдено при обновлении UI-спеки (k5727): SettingsAll (health-баннер, экспорт/импорт) смонтирован в /sidebar, а не в /settings/*.

## Что сделать
1. Перенести монтаж SettingsAll (и health-баннера, и экспорта/импорта) из Sidebar.tsx на маршрут настроек (Settings.tsx / /settings) - по UI-спеке.
2. В Sidebar оставить только фильтры и список карточек.
3. Тест: /settings показывает реестр, health и экспорт/импорт; /sidebar их НЕ показывает; навигация табом «Настройки» активна.
4. Не переписывать сырые экраны владельца (raw/settings) - только живой слой.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/components/Sidebar.tsx provisions/orchestrator-panel-app/src/screens/Settings.tsx provisions/orchestrator-panel-app/src/screens/SettingsRoute.test.tsx tasks/panel-settings-route.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

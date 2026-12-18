# Задача: смонтировать новые настройки в маршруты

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4955
Хвост: k4943 (SettingsAccess) и k4931 (ExperimentsSettings) - компоненты есть, маршрутов нет.

## Что сделать
1. `provisions/orchestrator-panel-app/src/App.tsx`: маршруты `/settings/access` → SettingsAccess, `/settings/experiments` → ExperimentsSettings (если ещё нет).
2. В разделе «Настройки» (навигация внутри S6) - ссылки/пункты «Доступ» и «Эксперименты», ведущие на эти маршруты.
3. Тест навигации: из настроек клик по пункту открывает нужный экран, таб «Настройки» активен.
4. Не менять сами экраны владельца.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/App.tsx provisions/orchestrator-panel-app/src/App.test.tsx tasks/panel-mount-access.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

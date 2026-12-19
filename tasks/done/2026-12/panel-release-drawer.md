# Задача: drawer релиза

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5223
Граница из k5159: экран «Релизы» есть, деталей и переходов нет.

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. В Releases.tsx: клик по строке релиза открывает drawer (переиспользовать CardDrawer-паттерн или новый ReleaseDrawer): версия, статус, даты, список карточек с колонкой и переходом в drawer карточки.
2. Клавиатура: Esc закрывает, фокус возвращается на строку.
3. Тест: открыть, список карточек, переход, Esc, фокус.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/screens/Releases.tsx provisions/orchestrator-panel-app/src/components/ReleaseDrawer.tsx provisions/orchestrator-panel-app/src/components/ReleaseDrawer.test.tsx tasks/panel-release-drawer.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

# Задача: монтаж SettingsAll в S7

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5207
Граница из k5195: SettingsAll готова, но не смонтирована (Sidebar.tsx не был в срезе).

## Что сделать
1. `provisions/orchestrator-panel-app/src/components/Sidebar.tsx`: секция «Все настройки» с `<SettingsAll />` (сворачиваемая, чтобы не переполнять панель).
2. Проверить ширину/скролл на 1280 и 375 (check_design).
3. Тест: /sidebar → секция видна, открывается, поле меняется.
4. Не переписывать сырые экраны владельца.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/components/Sidebar.tsx provisions/orchestrator-panel-app/src/components/Sidebar.settings.test.tsx tasks/panel-settings-mount.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

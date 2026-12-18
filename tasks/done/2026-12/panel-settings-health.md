# Задача: health-check в панели

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5248
Связка: settingsHealth (k5184) + SettingsAll (k5195).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. api: тип SettingsHealth {known, unknown: [{key, preview}], deprecated: string[], invalid: [{key, error}]}; контракт settings_health с мок-транспортом (снимок с unknown и invalid).
2. В S7 над SettingsAll баннер: «unknown N · invalid K · deprecated M» со списком (аккордеон), unknown-превью маскирует секреты, для invalid - текст ошибки, кнопка «Скрыть».
3. Если всё ок - баннера нет.
4. Тесты: баннер с unknown/invalid, маска в превью, скрыть, всё ок - нет баннера, ошибка тихо.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/settingsHealth.ts provisions/orchestrator-panel-app/src/screens/Settings.tsx provisions/orchestrator-panel-app/src/screens/SettingsHealth.test.tsx tasks/panel-settings-health.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

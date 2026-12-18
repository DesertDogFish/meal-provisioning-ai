# Задача: экспорт/импорт настроек в панели

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5235
Связка: settings-transfer CLI (k5175) + SettingsAll (k5195).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. api: exportSettings() → {key, value}[] (секреты как "<secret>"), importSettings(plan) → {applied, skipped, unchanged}; контракт settings_export/settings_import с мок-транспортом.
2. В S7 (рядом с SettingsAll): кнопки «Экспорт» (скачивает JSON через blob) и «Импорт» (выбор файла → план «ключ: старое → новое» в модалке → применить/отмена, ошибка у строки).
3. Секреты: в экспорте "<secret>", в плане «секрет: не меняется».
4. Тесты: экспорт содержит маску, импорт показывает план, применение, отмена, неизвестный ключ - ошибка.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/settingsTransfer.ts provisions/orchestrator-panel-app/src/screens/Settings.tsx provisions/orchestrator-panel-app/src/screens/SettingsTransfer.test.tsx tasks/panel-settings-transfer.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

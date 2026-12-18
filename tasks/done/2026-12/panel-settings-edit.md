# Задача: редактирование настроек в панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5195
Связка: реестр §6.6 (settings.mjs) + S7.

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. api settings: тип SettingField {key, kind boolean|number|select|string|secret, value, defaultValue, description, options}, контракт settings_list/settings_set с мок-транспортом; секрет приходит как "<secret>".
2. В S7 секция «Все настройки»: группировка по префиксу ключа, поиск, форма по типу (toggle / число с units / select / text / secret с «задать» - ввод не отображается), кнопка «Сохранить» с валидацией и «Сбросить к дефолту», ошибка сервера - рядом с полем.
3. Показ описания и дефолта у каждого ключа.
4. Тесты: рендер групп, изменение boolean и числа, валидация (число вне диапазона), секрет маскируется и не уходит в открытом виде в запрос, ошибка сохранения, сброс.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/settings.ts provisions/orchestrator-panel-app/src/screens/SettingsAll.test.tsx provisions/orchestrator-panel-app/src/screens/Settings.tsx tasks/panel-settings-edit.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

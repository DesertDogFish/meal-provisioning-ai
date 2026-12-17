# Задача: инструменты пула и настроек

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4868
Источник: tasks/orchestrator-plugin-epic.md §16.3 и Приложение K.

## Что сделать
1. `scripts/lib/tools/pool.mjs`:
   - `poolShow()` → [{ model, count, maxWorkers, busy, free }] из settings pool.models + открытых замеров;
   - `poolChange({ model, count?, maxWorkers? })` - только владелец; оркестратор с `ownerInstruction`; агент - отказ; валидация (модель из профиля, целые >=0), событие `settings_change` с old/new.
2. `scripts/lib/tools/settings.mjs`:
   - `settingShow({ key? })` - один ключ или дерево без секретов;
   - `settingChange({ key, value, ownerInstruction? })` - владелец всегда; оркестратор при `automation.leadCanChangeSettings` (и ownerInstruction для чувствительных); агент - отказ при свитче, иначе `setting_proposed`; валидация по реестру O.6; событие `settings_change`.
3. Секреты (`secret.*`, `git.token`) через settingShow никогда не возвращаются (только «задан/не задан»).
4. Тесты: права по трём акторам, валидация, события, скрытие секретов, poolChange не меняет чужую модель.

## Файлы среза
файлы: scripts/lib/tools/pool.mjs scripts/lib/tools/settings.mjs scripts/lib/tools/pool-settings.test.mjs tasks/pool-settings-tools.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/pool-settings.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

# Задача: инструменты пула и настроек

Status: REVIEW (генерируется, не править руками)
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

## Заметки
- 18.12.2026, coder-2z (ветка coder-2): сделано - `scripts/lib/tools/pool.mjs` (pool_show/pool_change),
  `scripts/lib/tools/settings.mjs` (setting_show/setting_change), `scripts/lib/tools/pool-settings.test.mjs` (25 тестов).
- Права: владелец всегда; оркестратор - с ownerInstruction (пул) / при automation.leadCanChangeSettings
  (настройки, без свитча - setting_proposed); агент - отказ (пул) / setting_proposed без agentCannotChangeSettings.
- Секреты (secret.*, git.token, access.tokenHash) setting_show не возвращает: только {set: true|false}.
- Числа: 25/25 тестов файла, 112/112 по scripts/lib/tools; eslint изменённых файлов - 0 замечаний.
- Расхождение O.6 и реестра store (не этот срез): O.6 допускает count/maxWorkers 0..64, store - count 1..32,
  maxWorkers 1..64; pool_change валидирует целые >=0, а финальную форму пула проверяет реестр store
  (count=0 отклоняется там). Чинится задачей на store/settings.mjs.
- guard --strict в worktree: 2 проблемы вне среза - dev впереди origin/dev (16 коммитов) и
  незакоммиченный в главном checkout файл задачи; после git add своего файла pre-commit их не видит.

# Задача: провода эффективных настроек

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4899
Источник: tasks/orchestrator-plugin-epic.md §15.5, scripts/lib/experiments/effective-settings.mjs (k4739).

## Проблема
effectiveSettings(cardId) реализован, но не подключён: flow-runner и spawn читают глобальные настройки, поэтому эксперимент не влияет на поведение (A/B мертв).

## Что сделать
1. flow-runner: при выборе пресета/attention/checks читать effectiveSettings(cardId) (а не settings напрямую) - одна точка чтения.
2. spawn (chooseForStage): slotSemantics/maxWorkers брать через effectiveSettings(cardId).
3. Правило: effectiveSettings возвращает то же дерево, что settings, при отсутствии running-эксперимента (полная совместимость).
4. Тесты: без эксперимента - поведение идентично; с экспериментом на карточке рука B получает альтернативное значение и переход/слоты меняются; рука A - нет; rulesVersion меняется при разных значениях.

## Файлы среза
файлы: scripts/lib/flow-runner.mjs scripts/lib/services/spawn.mjs scripts/lib/experiments/effective-settings.mjs scripts/lib/experiments/effective-wiring.test.mjs tasks/effective-wiring.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/experiments/effective-wiring.test.mjs scripts/lib/flow-runner.test.mjs scripts/lib/services/services.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

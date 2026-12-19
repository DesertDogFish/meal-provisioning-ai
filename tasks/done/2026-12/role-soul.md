# Задача: Соул ролей - хранение и сборка брифа

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4703
Владелец 17.12: «настраивать воркеров по ролям через UI - Соул, который на старте рассказывает, кто они и зачем; можно использовать и для инжекта частично; UI надо докрутить».

## Что сделать
1. `scripts/lib/role-soul.mjs`:
   - `getSoul(store, role)` → текст владельца или '' (settings key `role.soul.<role>`);
   - `getInsertions(store, role)` → [{ author, text, ts }] (key `role.insertions.<role>`);
   - `addInsertion(store, role, { author, text })` и `removeInsertion(store, role, index)`;
   - `composeBrief({ soul, insertions, inject, task, card })` → единый текст: Соул → вставки (с автором) → инжект → задание → карточка.
   - Единый свитч: `setSoul`/мутации от агента отклоняются, если включён settings.agentCannotChangeSettings; в ответ - предложение владельцу.
2. Роли: `coder`, `reviewer`, `tester`, `orchestrator`.
3. `scripts/brief.mjs`: использовать composeBrief (если Соул пуст - поведение как раньше, совместимость).
4. Тесты (`role-soul.test.mjs`): пустой Соул → только инжект; Соул + 2 вставки → порядок и авторы; remove по индексу; агент не может setSoul при свитче; composeBrief не дублирует блоки.

## Файлы среза
файлы: scripts/lib/role-soul.mjs scripts/lib/role-soul.test.mjs scripts/brief.mjs tasks/role-soul.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/role-soul.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

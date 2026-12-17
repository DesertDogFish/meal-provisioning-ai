# Задача: инструменты оркестратора для карточки

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4709
Спека: tasks/orchestrator-plugin-epic.md §16.1

## Что сделать
1. `scripts/lib/tools/cards.mjs` поверх store:
   - `find({ query?, column?, status?, agent?, model?, type?, parent?, limit? })` - поиск по id, title, note, тегам;
   - `get(id)` - карточка + комменты + дети + события (кратко);
   - `create({ title, column?, type?, priority?, note?, parent?, orderNo? })`;
   - `update(id, patch)` - тип, C, теги, приоритет, агент, релиз, prev, order, статус;
   - `comment(id, text, { requiresAck })`;
   - `move(id, column, reason)`;
   - `status(id, status, reason)`;
   - `epicChildren(parent, [{ title, orderNo }])` и `epicStack(parent)`.
2. Все мутации: событие с `actor` (lead/user) и `rules_version`; опасные (move в Done, status release-block) требуют `confirm: true`.
3. Единый свитч: если `settings.agentCannotChangeSettings` - `update` по полям настроек отклоняется.
4. Тесты на temp-БД: каждый инструмент, поиск по тексту, ордер детей, отказ без confirm, событие записано.

## Файлы среза
файлы: scripts/lib/tools/cards.mjs scripts/lib/tools/cards.test.mjs tasks/card-tools.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/cards.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

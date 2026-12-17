# Задача: флоу + store - событие двигает карточку через движок

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4687
Владелец 17.12: карточка едет сама; оркестратор на этапе говорит ок/не ок; этапы без внимания проходят сами.

## Что сделать
1. `scripts/lib/flow-runner.mjs`: `applyEvent({ store, cardId, event, decision, actor })`:
   - читает карточку и её флоу (по типу карточки из пресета),
   - `nextState(flow, state, event)` из flow-engine,
   - если `needsOwner(flow, state)` и `decision` не передан - возвращает `{ ok:false, reason:'нужно решение оркестратора', state }` и НИЧЕГО не меняет,
   - если decision `accept` - переход вперёд; `return` - на этап `onFail.back`; `block` - пометка blocked,
   - при переходе: `store.cards.updateColumn` + `store.events.columnMove({from, to, reason})` одной транзакцией + событие `flow_transition` (от, куда, событие, кто решил).
2. Идемпотентность: повтор того же события на уже перешедшей карточке не двигает её второй раз (сверка по последнему событию).
3. Тесты: auto-этап двигается без decision; owner-этап без decision не двигается; accept/return/block; columnMove и flow_transition записаны; повтор идемпотентен; неизвестное событие не двигает.
4. Не подключать к текущему flow.mjs и CLI - ядро и тесты (интеграция - после).

## Файлы среза
файлы: scripts/lib/flow-runner.mjs scripts/lib/flow-runner.test.mjs tasks/flow-store-integration.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/flow-runner.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

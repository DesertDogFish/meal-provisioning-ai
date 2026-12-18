# Задача: общий хелпер ссылок

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5172
Повод: k5163 - обход ссылок на события/сущности повторяет prune.mjs; два места разойдутся.

## Что сделать
1. `scripts/lib/store/refs.mjs`: `eventRefs(resultJson) → number[]`, `cardRefs(resultJson) → string[]`, `entityRefs(resultJson) → string[]` (явные ключи eventId/eventIds/event{id}/events[], cardId/cardIds, entityIds), плюс `ENTITY_ID_SOURCES` (объединение сущностных таблиц).
2. Перевести `prune.mjs` и `receipt-audit.mjs` на хелпер (поведение не меняется: тесты обоих зелёные до/после).
3. Тесты хелпера: все формы ключей, мусор в JSON, пустой объект.
4. Один источник правды: в обоих файлах не остаётся собственного обхода.

## Файлы среза
файлы: scripts/lib/store/refs.mjs scripts/lib/store/refs.test.mjs scripts/lib/store/prune.mjs scripts/lib/store/receipt-audit.mjs tasks/entity-refs-helper.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/refs.test.mjs scripts/lib/store/prune.test.mjs scripts/lib/store/receipt-audit.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

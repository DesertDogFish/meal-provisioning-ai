# Задача: flow-engine и flow-runner к O.3/O.7

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4765
Полный чек-лист: tasks/revise-v41.md, раздел «Аудит 2», блок «flow-engine + flow-runner».

## Кратко
- канонические колонки и этапы (release не на c3, testing не на c2), пресеты O.3, attention auto + manualMode.
- flow.types[] вместо card.type → пресет; effective settings.
- checks исполняются; cards.status/blocked_reason; manual_move и восстановление по колонке; actor вместо agent; receipt-идемпотентность; возврат тестера в coding.

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/flow-engine scripts/lib/flow-runner.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

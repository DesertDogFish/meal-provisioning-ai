# Задача: движок флоу (ядро будущего плагина)

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4682
Владелец 17.12: «один движок переходов, без if на каждый тип»; пресеты lite/standard/full; для будущего плагина.

## Что сделать
1. `scripts/lib/flow-engine/types.mjs` (или .mjs без TS): описание этапа `{ id, column, attention: 'owner' | 'auto', checks: [ids], onFail: 'back' | 'block', transitions: { event: nextId } }`.
2. `scripts/lib/flow-engine/engine.mjs`: `nextState(flow, state, event)` - чистая функция по таблице; `needsOwner(flow, state)`; `validateFlow(flow)` - неизвестный этап в transition, цикл без выхода, этап без перехода по умолчанию, пустой id - ошибки с текстом.
3. Пресеты `scripts/lib/flow-engine/presets.mjs`:
   - lite: todo → coding(owner) → release(owner) → done;
   - standard: todo → coding(owner) → review(owner) → release(owner) → done;
   - full: todo → coding(owner) → review(owner) → testing(owner) → release(owner) → done;
   - `extends` + переопределение этапов (мерж, не с нуля).
4. Тесты: переходы каждого пресета, attention, валидация (плохие схемы), extends мержит, неизвестное событие не двигает состояние.
5. НЕ переписывать `scripts/flow.mjs` в этом срезе - новый движок живёт рядом и покрыт тестами; интеграция - отдельной карточкой.

## Файлы среза
файлы: scripts/lib/flow-engine/engine.mjs scripts/lib/flow-engine/presets.mjs scripts/lib/flow-engine/validate.mjs scripts/lib/flow-engine/flow-engine.test.mjs tasks/flow-engine.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/flow-engine/flow-engine.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

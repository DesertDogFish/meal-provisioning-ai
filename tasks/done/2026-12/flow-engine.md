# Задача: движок флоу (ядро будущего плагина)

Status: REVIEW (генерируется, не править руками)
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
## Заметки

Реализовано 17.12 (coder-3n, ветка coder-3), ядро рядом с `scripts/flow.mjs` - сам `flow.mjs` не тронут:
- `scripts/lib/flow-engine/engine.mjs` - типы этапа/флоу/состояния в JSDoc (отдельного `types.mjs` нет: файл не входит в срез), `nextState`, `needsOwner`.
- `scripts/lib/flow-engine/validate.mjs` - `validateFlow(flow) -> { ok, errors }`, все ошибки сразу строками «где: что не так».
- `scripts/lib/flow-engine/presets.mjs` - `preset(name)` + `PRESET_NAMES`: lite/standard/full, standard extends lite, full extends standard.
- `scripts/lib/flow-engine/flow-engine.test.mjs` - 31 тест: переходы пресетов, attention, onFail, extends-мерж, плохие схемы.

Решения движка (контракт будущего плагина):
- `transitions` - таблица «событие → этап». `default` действует, когда событие не передано; неизвестное событие состояние НЕ двигает (опечатка в имени не ведёт флоу дальше).
- `fail` - событие провала проверок, разбирается полем `onFail`: `back` - на предыдущий этап из history (или `start`), `block` - остаёмся на этапе с пометкой `blocked`.
- `final: true` - финальный этап: переход по умолчанию не обязателен. У нефинального этапа `default` обязателен, иначе схема красная.
- `checks` - только id проверок: движок их не исполняет, провал приходит событием `fail`.
- Мерж пресетов на уровне этапа: указанные поля заменяют родительские, `transitions` заменяется целиком (половинчатая таблица опаснее отсутствующей), остальные поля наследуются.

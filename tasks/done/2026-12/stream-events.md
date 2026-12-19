# Эпик-подготовка B: формат событий от потоков

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4638
Часть эпика k4618: контроль оркестратора по сообщениям от потоков.

## Что сделать
1. JSON-схема события (`scripts/lib/events/schema.mjs` или .json):
   ```
   { "ts": ISO, "kind": "started|stage|ready_for_accept|blocked|done", "card": "k1234",
     "agent": "coder-1", "stage": "study|implement|tests|gates|report|other",
     "sec": 123, "summary": "кратко", "numbers": { "passed": 0, "failed": 0 },
     "artifacts": ["tmp/report-k1234.md"], "reason": "только для blocked" }
   ```
2. Валидатор `validateEvent(obj)` → `{ ok, errors }`: обязательные поля по kind (ready_for_accept требует numbers и artifacts; blocked - reason; stage - stage+sec).
3. Правила приёмки для оркестратора `acceptanceOf(event)` → `accept | return | escalate`:
   - accept: ready_for_accept с numbers.failed = 0 и непустыми artifacts;
   - return: нет numbers, failed > 0, пустые artifacts;
   - escalate: blocked без reason или неизвестный kind.
4. Примеры (фикстуры) на каждый kind и тесты валидатора/правил.
5. Не подключать к потокам до реализации плагина - только формат и правила (шаг подготовки).

## Файлы среза
файлы: scripts/lib/events/schema.mjs scripts/lib/events/validate.mjs scripts/lib/events/acceptance.mjs scripts/lib/events/events.test.mjs tasks/stream-events.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/events/events.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

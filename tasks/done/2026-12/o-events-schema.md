# Задача: events schema/validate/acceptance к O.2

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4767
Полный чек-лист: tasks/revise-v41.md, раздел «Аудит 2», блок «events/schema.mjs + validate.mjs + acceptance.mjs».

## Кратко
- readAck в started, commitRef, kinds review_verdict/test_verdict.
- validate: sec > 0 и верхний предел; acceptance эскалирует отсутствие readAck при pendingAck.

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/events (Git-bash в PATH)
- node scripts/guard.mjs --strict

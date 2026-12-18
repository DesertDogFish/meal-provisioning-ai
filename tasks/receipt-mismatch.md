# Задача: отчёт расхождений receipts

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5163
Повод: receipts лежат в БД, но никто не проверяет, что заявленное ими состояние реально есть (eventId, cardId, entity ids из result_json).

## Что сделать
1. `scripts/lib/store/receipt-audit.mjs`: `auditReceipts(db, { limit }) → { checked, mismatches: [{key, command, kind, claimed, actual}] }`:
   - для receipt с eventId/eventIds - событие существует? (иначе MISSING_EVENT);
   - для cardId - карточка существует? (MISSING_CARD);
   - для result_json.entityIds - сущности существуют? (MISSING_ENTITY);
   - duplicate key - DUPLICATE_KEY.
2. CLI `scripts/receipts-audit.mjs --dry-run|--json`: таблица расхождений и итог «проверено N, расхождений M».
3. Ничего не удаляет и не правит: read-only отчёт.
4. Тесты: расхождение по событию, карточке, сущности, дубль; чистая БД - 0.

## Файлы среза
файлы: scripts/lib/store/receipt-audit.mjs scripts/lib/store/receipt-audit.test.mjs scripts/receipts-audit.mjs tasks/receipt-mismatch.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/receipt-audit.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

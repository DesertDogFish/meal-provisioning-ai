# Задача: retention событий

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5140

## Что сделать
1. Реестр settings: `storage.retentionDays` (целое ≥ 0, 0 = хранить всё; по умолчанию 90).
2. `scripts/lib/backup.mjs` (или отдельный `store/prune.mjs`): `pruneEvents(db, { beforeMs, keepKinds })` - удаляет события старше срока, кроме keepKinds (card_created, iteration_closed, release_published - история карточек) и событий, на которые ссылаются receipts.
3. Вызов из backup-сервиса (раз в N запусков) с событием prune_run (removedRows, sizeBefore/After).
4. Сухой прогон по умолчанию, --apply для удаления; отчёт «к удалению N событий старше D дней».
5. Тесты: старые удаляются, keepKinds остаются, receipts-связанные остаются, 0 = всё, сухой прогон не меняет.

## Файлы среза
файлы: scripts/lib/store/prune.mjs scripts/lib/store/prune.test.mjs scripts/lib/backup.mjs tasks/events-retention.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/prune.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

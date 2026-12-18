# Задача: retention событий

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5140

## Что сделать
1. Реестр settings: `storage.retentionDays` (целое ≥ 0, 0 = хранить всё; по умолчанию 90).
2. `scripts/lib/backup.mjs` (или отдельный `store/prune.mjs`): `pruneEvents(db, { beforeMs, keepKinds })` - удаляет события старше срока, кроме keepKinds (card_created, iteration_closed, release_published - история карточек) и событий, на которые ссылаются receipts.
3. Вызов из backup-сервиса (раз в N запусков) с событием prune_run (removedRows, sizeBefore/After).
4. Сухой прогон по умолчанию, --apply для удаления; отчёт «к удалению N событий старше D дней».
5. Тесты: старые удаляются, keepKinds остаются, receipts-связанные остаются, 0 = всё, сухой прогон не меняет.

## Файлы среза
файлы: scripts/lib/store/prune.mjs scripts/lib/store/prune.test.mjs scripts/lib/backup.mjs scripts/lib/store/settings.mjs tasks/events-retention.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/prune.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки
- 18.12.2026 (coder-1ba): реестр ключей - scripts/lib/store/settings.mjs (`storage.retentionDays`, целое ≥ 0; дефолт 90 - `DEFAULT_STORAGE_LIMITS` в backup.mjs). Файл дописан в «файлы:» среза: пункт 1 задачи прямо его требует.
- `pruneEvents`: защищает `keepKinds` и события, на которые ссылаются receipts - явные ключи в `command_receipts.result_json` (`eventId`, `eventIds`, `event{id}`, `events[]`); иного FK между receipts и events в схеме нет. Сухой прогон по умолчанию.
- backup(): ретенция раз в `BACKUP_RETENTION_EVERY` = 10 запусков (номер - по прошлым `backup_created`), `apply: true` = CLI `--apply`, событие `prune_run` пишется только при apply; `retentionDays = 0` - пропуск («хранить всё»).
- Тесты: scripts/lib/store/prune.test.mjs 13 passed; backup.test.mjs 22 passed; store.test.mjs 78 passed; events.test.mjs 7 passed.

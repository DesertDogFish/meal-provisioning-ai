# Задача: сервис backup/prune

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4925
Источник: tasks/orchestrator-plugin-epic.md §6.6 (хранилище, backup, retention).

## Что сделать
1. `scripts/lib/backup.mjs`:
   - `backup({ store, now })` → VACUUM INTO `.dsh/backups/<ts>/orchestrator.db` + индекс вложений; хранить 7 последних, старые удалять; событие `backup_created` (sizeBytesBefore/After, path - только в лог).
   - `prune({ store, now, maxBytes, keepDays })` → удалить события/замеры старше keepDays, затем самые старые до maxBytes; архив удалённого в `.dsh/archive/<YYYY-MM>/*.jsonl`; событие `prune_run`.
   - `restore({ store, path, confirm })` → проверка (открыть БД, прогнать reconcile), подтверждение обязательно.
2. Пороги из settings: storage.maxDbBytes (2 ГБ дефолт, минимум 256 МБ), retention.eventsDays/measurementDays; warn 700 МБ / prune 900 МБ - значения из конфига, не зашиты.
3. Тесты: prune по времени и объёму на фикстуре, архив содержит удалённое, backup окно 7, restore требует confirm и проверяет БД, события записаны.

## Файлы среза
файлы: scripts/lib/backup.mjs scripts/lib/backup.test.mjs tasks/backup-prune.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/backup.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

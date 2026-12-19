# Задача: integrity_check

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5203

## Что сделать
1. `scripts/lib/backup.mjs`: после VACUUM INTO - `PRAGMA integrity_check` на копии; 'ok' обязателен, иначе удалить копию и вернуть ошибку (BACKUP_INVALID уже есть - использовать).
2. Перед restore: integrity_check копии до reconcile/подмены; битый файл - отказ с числами (как reconcile).
3. Тест: подменить байты в копии → backup/restore отказывает, рабочая БД не изменена; целая копия - ok.
4. Не менять окно BACKUP_KEEP.

## Файлы среза
файлы: scripts/lib/backup.mjs scripts/lib/backup.test.mjs tasks/backup-integrity.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/backup.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

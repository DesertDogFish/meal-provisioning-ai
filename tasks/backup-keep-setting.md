# Задача: backupKeep из настроек

Status: README
Created: 2026-12-18
Карточка: k5268

## Что сделать
1. Реестр settings: `storage.backupKeep` (целое 1..100, дефолт `BACKUP_KEEP`).
2. `scripts/lib/backup.mjs`: окно берётся из настроек (fallback константа), prune использует его.
3. Тест: настройка 3 - остаётся 3 копии; без настройки - константа; 0/101 - ошибка валидации.
4. Отчёт в prune_run: keep.

## Файлы среза
файлы: scripts/lib/store/settings.mjs scripts/lib/backup.mjs scripts/lib/backup.test.mjs tasks/backup-keep-setting.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/backup.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

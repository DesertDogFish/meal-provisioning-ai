# Задача: миграция ключей настроек

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5191

## Что сделать
1. `scripts/lib/store/settings.mjs`: `migrateSettings(db, { renameMap }) → { renamed, skipped: [{from, reason}] }`:
   - для каждой пары старый → новый: если новый уже есть - старый удаляется с причиной 'duplicate'; иначе значение переименовывается с валидацией по реестру;
   - идемпотентно (повтор = 0 изменений), одна транзакция.
2. `scripts/settings-health.mjs` (из k5184, если влит) или CLI settings-migrate: таблица «from → to: renamed/duplicate/invalid».
3. renameMap - данные (const в settings.mjs со списком известных переименований); неизвестный ключ не трогается.
4. Тесты: rename, duplicate (новый есть), invalid значение, идемпотентность, неизвестный ключ.

## Файлы среза
файлы: scripts/lib/store/settings.mjs scripts/settings-migrate.mjs scripts/lib/store/settings-rename.test.mjs tasks/settings-rename.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/settings-rename.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

# Задача: health-check настроек

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5184

## Что сделать
1. `scripts/lib/store/settings.mjs`: `settingsHealth(db) → { known, unknown: [{key, valuePreview}], deprecated: [], invalid: [{key, error}] }`:
   - ключи в БД, которых нет в реестре §6.6 → unknown (не падать);
   - ключи из реестра с invalid значением → invalid с текстом ошибки валидации;
   - ключи, помеченные в реестре устаревшими (если есть) → deprecated.
2. CLI `scripts/settings-health.mjs [--json]`: таблица и итог «ok N, unknown M, invalid K»; exit 0 всегда (это диагностика), 2 на плохие аргументы.
3. Не удалять и не править ничего.
4. Тесты: чистая БД ok, неизвестный ключ, невалидное значение, пустая БД.

## Файлы среза
файлы: scripts/lib/store/settings.mjs scripts/settings-health.mjs scripts/lib/store/settings-health.test.mjs tasks/settings-health.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/settings-health.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

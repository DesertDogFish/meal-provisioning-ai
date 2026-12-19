# Задача: перенос настроек

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5175

## Что сделать
1. `scripts/lib/store/settings.mjs`: `exportSettings(db, { redacted = true }) → object` - все ключи с значениями; секретные (isSecret) при redacted заменяются на "<secret>"; `importSettings(db, data, { dryRun }) → { applied, skipped, unchanged }` с валидацией по реестру (неизвестный ключ - ошибка с именем).
2. CLI `scripts/settings-transfer.mjs export --out файл [--include-secrets] | import --file файл [--apply]`: dry-run по умолчанию, план «ключ: старое → новое».
3. Секреты: без --include-secrets не выгружаются никогда; при import "<secret>" пропускается.
4. Тесты: экспорт без секретов, импорт план и apply, неизвестный ключ, секрет не перезаписывается заглушкой.

## Файлы среза
файлы: scripts/lib/store/settings.mjs scripts/settings-transfer.mjs scripts/lib/store/settings-transfer.test.mjs tasks/settings-transfer.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/settings-transfer.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

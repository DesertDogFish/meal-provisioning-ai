# Задача: C0 schema v3

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4721
Источник требований: tasks/orchestrator-plugin-epic.md §6 (модель данных v3) - читать целиком.

## Что сделать (кодеру)
1. Прочитай §6 спеки (модель данных v3) и §6.6-6.8 (лимиты, backup, секреты, token).
2. Реализуй миграцию v2 → v3:
   - семантические column-id (triage|todo|in_progress|review|testing|pre_release|done|archive) с маппингом старых c1..c4 при миграции;
   - новые поля/таблицы из §6 (status/status_reason/attachments/release/prev/order на cards, releases, souls, experiments и остальное по §6);
   - receipts (идемпотентность мутаций);
   - запрет downgrade (старая версия схемы -> понятная ошибка);
   - валидация settings при загрузке;
   - шифрование секретов и token-контракт (§6.8).
3. Backup перед миграцией (`.dsh/backups/<ts>.db`), окно 7 копий.
4. Тесты: миграция v2→v3 на фикстуре без потерь; downgrade падает; backup создан; новая схема проходит store-тесты; невалидные settings отклоняются.

## Файлы среза
файлы: scripts/lib/store/schema.sql scripts/lib/store/db.mjs scripts/lib/store/store.test.mjs scripts/lib/store/cards.mjs scripts/lib/store/settings.mjs tasks/schema-v3.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

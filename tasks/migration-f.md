# Задача: F - миграция доски и бэкфилл журналов

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4847
Источник: tasks/orchestrator-plugin-epic.md §18 (срез F) и Приложение M.

## Что сделать
1. `scripts/migrate-to-store.mjs` (idempotent, --dry-run по умолчанию, --apply):
   - импорт .dsh-kanban.json: колонки (маппинг c3467→triage и т.д.), карточки (id, title, type, priority, C, note, parent/order, release-пометка), комментарии (author, source human|agent, requires_ack из текста «обязательный»).
   - бэкфилл events из tasks/metrics-raw.jsonl (stage-записи → measurements), tasks/retro-log.md и комментариев доски.
   - настройки из scripts/process-config.json → settings (pool.models, branch, лимиты, release.*), если ключ ещё не задан.
   - отчёт сверки: карточек N→N, комментов N→N, замеров N→N, настройки K→K; любое расхождение - ошибка.
2. Снапшот БД до импорта (backup), повторный запуск не дублирует (receipts).
3. Тест на фикстуре доски + фикстуре журнала: сверка чисел, идемпотентность, dry-run ничего не пишет.

## Файлы среза
файлы: scripts/migrate-to-store.mjs scripts/migrate-to-store.test.mjs tasks/migration-f.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/migrate-to-store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

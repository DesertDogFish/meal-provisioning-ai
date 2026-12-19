# Задача: ADR про SQLite

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5076

## Что сделать
1. `docs/adr/NNNN-sqlite-single-writer.md` (формат ADR проекта):
   - Контекст: состояние в 5 JSON/JSONL/md-реестрах, гонки двух писателей (панель и CLI), откаты панели, append-only журналы;
   - Решение: SQLite (`node:sqlite`) единственный источник состояния оркестратора (`.dsh/orchestrator.db`), прикладной слой через writer-порт (`createStore`), один писатель (тик/WAL), проекция доски в `.dsh-kanban.json` на время перехода;
   - Последствия: + атомарность, запросы, receipts; − нужен бэкап/прунинг, миграция, два режима до окончания перехода;
   - Долги: nullable-колонки против O.1, attachment_added вне O.2, панель-писатель до cutover;
   - Отвергнутые альтернативы: остаться на JSON-файлах, Postgres, LevelDB.
2. Ссылки на §§ спеки (§2 фазы, §5, §20).
3. ADR индекс (если есть таблица ADR) обновить.

## Файлы среза
файлы: docs/adr/NNNN-sqlite-single-writer.md tasks/adr-sqlite.md

## Проверки
- node scripts/guard.mjs --strict

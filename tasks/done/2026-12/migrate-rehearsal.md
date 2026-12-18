# Задача: репетиция миграции на копии

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4989

## Что сделать
1. Скопировать `.dsh/orchestrator.db` (если есть) и `.dsh-kanban.json` во временную папку tmp/rehearsal/ (НЕ трогая оригиналы).
2. Прогнать `node scripts/migrate-to-store.mjs --db tmp/rehearsal/orchestrator.db --board tmp/rehearsal/.dsh-kanban.json --dry-run`, затем `--apply`.
3. Проверить: отчёт сверки N→N совпал, маркер `migration.complete` записан, счётчики = числам доски.
4. Прогнать `node scripts/cutover-check.mjs --db tmp/rehearsal/orchestrator.db --panel-off` - ожидание: ГОТОВО (или перечислить оставшиеся fail с причиной).
5. Записать в отчёт числа: карточек в доске / в БД до / после, комментариев, замеров, время прогона; и что мешает настоящему cutover.
6. Удалить tmp/rehearsal после отчёта.

## Файлы среза
файлы: tasks/migrate-rehearsal.md

## Проверки
- node scripts/migrate-to-store.mjs --dry-run на копии
- node scripts/cutover-check.mjs на копии

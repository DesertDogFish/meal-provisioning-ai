# Задача: board_export / board_import

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4855
Источник: tasks/orchestrator-plugin-epic.md Приложение J (#24), §16.

## Что сделать
1. `scripts/lib/tools/board-io.mjs`:
   - `board_export({ path? })` - read-only дамп store в JSON: columns, cards (все поля), comments+acks, releases+checks, settings (секреты исключены), events за последние N дней (limit с аргументом), measurements.
   - `board_import({ path, confirm })` - восстановление: dry-run по умолчанию, требует confirm: true, идемпотентен через receipts (receipt_key = hash файла), отчёт сверки N→N по каждой таблице, отказ при несовпадении схемы (version).
2. Права: агент не может board_import (только владелец/оркестратор по настройке); board_export доступен всем.
3. Секреты никогда не попадают в экспорт (тест).
4. Тесты: экспорт→импорт в чистую БД даёт те же числа; без confirm отказ; повторный импорт не дублирует; секрет отсутствует в файле.

## Файлы среза
файлы: scripts/lib/tools/board-io.mjs scripts/lib/tools/board-io.test.mjs tasks/board-export-import.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/board-io.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

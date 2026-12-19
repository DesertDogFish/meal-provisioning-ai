# Задача: board_export в CLI

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5252

## Что сделать
1. `scripts/kanban.mjs`: `export [--json] [--column <id|title>] [--out <file>]` - печатает доску через `store.board` (не свой JSON.stringify): по умолчанию формат доски (serializeBoard), --json - pretty JSON, --column фильтрует карточки, --out пишет файл.
2. Убедиться, что вывод байт-в-байт равно `.dsh-kanban.json` при полной доске (тест: сравнить с serializeBoard).
3. Тесты: полный экспорт равен файлу, --column фильтрует, --json валиден, --out пишет и не ломает доску.

## Файлы среза
файлы: scripts/kanban.mjs scripts/kanban.test.mjs tasks/board-export-cli.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/kanban.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

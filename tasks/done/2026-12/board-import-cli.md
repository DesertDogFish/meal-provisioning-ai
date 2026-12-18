# Задача: board import в CLI

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5280

## Что сделать
1. `scripts/kanban.mjs`: `import --file <json> [--apply]` - читает доску-файл, сверяет с текущей: новые карточки, изменённые (колонка/заголовок), удалённые; печатает план «+N ~M -K» с именами; без --apply ничего не пишет.
2. Валидация: формат доски (serializeBoard-совместимый), неизвестные колонки - ошибка с именем.
3. --apply пишет одной записью через backend.writeBoard и печатает итог.
4. Тесты: план без изменений (0/0/0), новые, изменённые, удалённые, --apply пишет и идемпотентен, битый файл - отказ.

## Файлы среза
файлы: scripts/kanban.mjs scripts/kanban.test.mjs tasks/board-import-cli.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/kanban.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

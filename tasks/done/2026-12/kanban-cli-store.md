# Задача: kanban CLI на store

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4951
Источник: tasks/orchestrator-plugin-epic.md §1.3/P2 (SQLite единственный писатель; CLI - тонкие клиенты store) и §18 срез F.

## Что сделать
1. `scripts/kanban.mjs`: если `.dsh/orchestrator.db` существует и открывается - все операции (list/move/status/comment/summarize) через store (scripts/lib/store), без записи .dsh-kanban.json.
2. Если БД нет (CI-чекаут, новый проект) - прежний путь через файл доски (не ломать существующие workflows и guard).
3. `--json` и человеческий вывод сохраняются; exit-коды те же.
4. Тест на temp-проекте: с БД - операции идут в БД (файл не меняется), без БД - в файл; вывод идентичен на одинаковом состоянии.

## Файлы среза
файлы: scripts/kanban.mjs scripts/kanban.test.mjs tasks/kanban-cli-store.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/kanban.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

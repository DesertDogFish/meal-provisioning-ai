# Задача: CLI релизов

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5260

## Что сделать
1. `scripts/kanban.mjs`: `release list [--json]` (id, версия, статус, карточек, даты) и `release show <id> [--json]` (релиз + карточки с колонками) через store.releases.
2. Нет релизов - пустая таблица с подсказкой; неизвестный id - отказ код 2.
3. Тесты: list, show с карточками, неизвестный id, --json.

## Файлы среза
файлы: scripts/kanban.mjs scripts/kanban.test.mjs tasks/releases-cli.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/kanban.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

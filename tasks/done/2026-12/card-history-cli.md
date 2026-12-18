# Задача: CLI истории карточки

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5284

## Что сделать
1. `scripts/kanban.mjs`: `history <card> [--limit N] [--json]` - события карточки через store.events.tail({ cardId, limit }), по возрастанию id: время, тип, актор, краткий payload.
2. Карточка без событий - «событий нет» (exit 0); неизвестная карточка - отказ код 2.
3. Тесты: лента, --limit, --json, пусто, неизвестная карточка.

## Файлы среза
файлы: scripts/kanban.mjs scripts/kanban.test.mjs tasks/card-history-cli.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/kanban.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

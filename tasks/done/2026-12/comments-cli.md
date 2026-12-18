# Задача: CLI комментариев

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5216

## Что сделать
1. `scripts/kanban.mjs`: `comment list --card <id> [--json]` и `comment delete --card <id> --comment <id> [--confirm]` (без --confirm - отказ код 2 с подсказкой).
2. store: `cards.deleteComment(db, commentId)` + событие `comment_deleted` (если есть в O.2; иначе НЕ вводить новый kind молча - записать в задачу как расхождение и использовать существующий).
3. Удаление требует право (actor оркестратор/владелец) по правилам comments: source human|agent.
4. Тесты: list по карточке, delete с confirm, отказ без confirm, событие записано, чужой комментарий не удаляется без права.

## Файлы среза
файлы: scripts/kanban.mjs scripts/lib/store/cards.mjs scripts/lib/store/cards.test.mjs tasks/comments-cli.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/cards.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

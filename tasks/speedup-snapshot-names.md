# Задача: ускорители D2 (#13, #15)

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4614
Владелец 17.12: делать как C1, с обходами если надо, максимальный приоритет по lite-флоу.

## #13. снимок ревью без требования HEAD
- Проблема: review-checkout create требует HEAD == ревьюируемого коммита и чистое дерево; коммит доски сдвигает HEAD → снимок заново (дедлок, 3 круга за сессию).
- Нужно: снимок по любому коммиту (git worktree add --detach это умеет) без требования HEAD; чистое дерево требовать только если --from указывает на рабочее дерево кодера, а не на главный checkout.
- Критерий: снимок создаётся для коммита, который не HEAD, при грязном главном дереве; verify снимка зелёный.

## #15. имена агентов с суффиксом
- Проблема: TTL-пересоздание даёт имена вида coder-2d-2, а poolSlotForAgent ищет по точному имени → агент «вне пула» в дашборде.
- Нужно: нормализовать имя (убрать числовой суффикс) перед поиском слота.
- Критерий: coder-2d-2 определяется как coder-2d в пуле; тест.

## Файлы среза
файлы: scripts/review-checkout.mjs scripts/lib/coder-pool.mjs scripts/lib/coder-pool.test.mjs scripts/review-checkout.test.mjs tasks/speedup-snapshot-names.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/coder-pool.test.mjs scripts/review-checkout.test.mjs (Git-bash в PATH)
- Проба: снимок по старому коммиту при грязном дереве
- node scripts/guard.mjs --strict

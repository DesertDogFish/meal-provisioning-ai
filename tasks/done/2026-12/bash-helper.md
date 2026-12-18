# Задача: единый bash-хелпер в тестах

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5050
Повод: полный scripts-прогон стабильно даёт ~153 падения «bash -lc», когда в PATH нет Git-bash (WSL-заглушка); это среда, а не код, но отчёт красный и аудит путается.

## Что сделать
1. `scripts/lib/test-bash.mjs` (или расширить существующий `scripts/git-bash-path.mjs`): `bashPath()` возвращает путь к Git-bash или null; `describe.skipIf(!bashPath())` / `it.skipIf` с причиной «нет Git-bash в PATH (нужен для git-тестов)».
2. Заменить прямой вызов `bash -lc` в восьми файлах (card-context, guard-git, idle-session, install-hooks, iteration-close, spawn-guard, typecheck-scope, worktree) на общий хелпер.
3. Не менять поведение при наличии Git-bash: те же команды и ожидания.
4. Проверить: без Git-bash - skip с причиной и НЕ красный; с Git-bash - все проходят.

## Файлы среза
файлы: scripts/lib/test-bash.mjs scripts/card-context.test.mjs scripts/guard-git.test.mjs scripts/idle-session.test.mjs scripts/install-hooks.test.mjs scripts/iteration-close.test.mjs scripts/spawn-guard.test.mjs scripts/typecheck-scope.test.mjs scripts/worktree.test.mjs tasks/bash-helper.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts (Git-bash в PATH)
- без Git-bash: те же файлы skipped, 0 failed
- node scripts/guard.mjs --strict

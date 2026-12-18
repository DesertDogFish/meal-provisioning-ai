# Задача: lease при Review/Done

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5007
Повод: в цикле 10+ раз spawn отказывал «worktree занят писателем <завершённый агент>» - lease остаётся после сдачи среза и снимается вручную.

## Что сделать
1. `scripts/worktree-lease.mjs`: добавить `release-if-idle --worktree <путь>` - снимает lease, если у владельца нет открытого замера и карточка не In Progress (проверка по store/журналу).
2. Хук в `scripts/kanban.mjs move`: при переводе карточки в Review/Done - release-if-idle для её worktree (или подсказка с точной командой, если автоматика рискованна).
3. `spawn-guard.mjs`: если lease держит завершённый агент (нет открытого замера, карточка не In Progress) - не отказывать, а писать «lease устарел, освободи: …» и/или снимать самому.
4. Тесты: lease живого агента не снимается; устаревший снимается; move в Review освобождает; move в In Progress не освобождает.

## Файлы среза
файлы: scripts/worktree-lease.mjs scripts/lib/worktree-lease.mjs scripts/lib/worktree-lease.test.mjs scripts/spawn-guard.mjs scripts/kanban.mjs scripts/kanban.test.mjs tasks/lease-on-review.md
(путь теста исправлен: scripts/worktree-lease.test.mjs не существует, тест живёт в scripts/lib/worktree-lease.test.mjs)

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/worktree-lease.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

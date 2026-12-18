# Задача: ускорители A (#1, #4, #5)

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4579
C1-путь владельца: без плана, быстро.

## 1 (#1). spawn-slice: один запуск потока
- Сейчас: brief → дописать изоляцию → agent-timer start → spawn-guard → dispatch → subagent (6 шагов вручную).
- Нужно: `scripts/spawn-slice.mjs --agent <имя> --card <id> --model <m> [--worktree <wt>] [--role coder|reviewer]`:
  собирает бриф с изоляцией, открывает замер, гоняет spawn-guard, вызывает dispatch и печатает готовый prompt для subagent (или JSON для оркестратора).
- Критерий: один вызов даёт tmp/brief-<agent>.md с изоляцией, открытый замер и tmp/dispatch-<agent>.json; при красном spawn-guard - отказ с тем же текстом.

## 2 (#4). dispatch сам открывает замер
- Сейчас: забыл agent-timer start → guard «In Progress без замера» → простой.
- Нужно: dispatch при отсутствии открытого замера по карточке открывает его сам (данные есть: agent, card, model, brief).
- Критерий: dispatch без предварительного start → замер открыт; повторный dispatch не плодит старты.

## 3 (#5). Git-bash в PATH на Windows
- Сейчас: scripts-тесты падают на bash -lc из WSL, приходится руками класть D:/Program Files/Git/bin в PATH.
- Нужно: npm-скрипт test:scripts (и pre-push) сам добавляет Git-bash в PATH на Windows, если он есть.
- Критерий: npm run test:scripts в чистой консоли не падает на WSL-bash.

## Файлы среза
файлы: scripts/spawn-slice.mjs scripts/dispatch.mjs package.json scripts/spawn-slice.test.mjs tasks/speedup-spawn.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/spawn-slice.test.mjs scripts/dispatch.test.mjs (Git-bash в PATH)
- node scripts/spawn-slice.mjs --agent probe-x --card <тестовая> --model opencode-go/deepseek-v4.1-flash --worktree D:/Study/Code/wt-coder-1 (dry-run)
- node scripts/guard.mjs --strict

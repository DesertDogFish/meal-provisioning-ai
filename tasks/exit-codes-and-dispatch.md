# Задача: exit-код при успехе и dispatch без --manual

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4550
C1-путь владельца: без плана и отдельного ревью.

## 1 (P-12). Успешный эффект, но exit 1
- Сейчас: почти каждая команда (iteration-close, integrate, worktree, merge) печатает успех, но выходит с кодом 1 из-за stderr-предупреждений/шума.
- Нужно: успешный эффект = exit 0; ненулевой код - только при реальном провале проверки (guard-проверки сохраняют свой код).
- Критерий: iteration-close с записанной итерацией → exit 0; integrate после мержа → exit 0; guard при нарушениях → по-прежнему 1.

## 2 (P-13). dispatch требует --manual
- Сейчас: dispatch отказывает «карточка не из machine-очереди и нет --manual» для карточки уже в In Progress.
- Нужно: если карточка уже в In Progress (или её назначил оркестратор), --manual не обязателен; machine-очередь next-card не должна быть единственным входом.
- Критерий: dispatch по карточке в In Progress без --manual проходит; по карточке в Todo - прежнее поведение.

## Файлы среза
файлы: scripts/lib/dispatch.mjs scripts/dispatch.mjs scripts/iteration-close.mjs scripts/integrate.mjs tasks/exit-codes-and-dispatch.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/dispatch.test.mjs scripts/iteration-close.test.mjs (с Git-bash в PATH)
- node scripts/guard.mjs --strict
- Ручная проба: dispatch без --manual по карточке In Progress

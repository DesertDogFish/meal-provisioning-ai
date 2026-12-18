# Задача: exit-код при успехе и dispatch без --manual

Status: REVIEW (генерируется, не править руками)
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
файлы: scripts/lib/dispatch.mjs scripts/dispatch.mjs scripts/iteration-close.mjs scripts/integrate.mjs tasks/exit-codes-and-dispatch.md scripts/dispatch.test.mjs

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/dispatch.test.mjs scripts/iteration-close.test.mjs (с Git-bash в PATH)
- node scripts/guard.mjs --strict
- Ручная проба: dispatch без --manual по карточке In Progress

## Результаты (17.12.2026, coder-1)

- **P-13:** scripts/lib/dispatch.mjs - IN_PROGRESS_COLUMN = 'c2', dispatchEligible({ …, columnId }) при карточке в In Progress возвращает ok без --manual; scripts/dispatch.mjs читает колонку карточки из доски (boardPath). Тесты scripts/dispatch.test.mjs: карточка в c2 → dispatch проходит без --manual; в c1 → прежний exit 3 «нет --manual».
- **P-12:** scripts/integrate.mjs - после успешного мержа хвостовые сбои (подъём практик, коммит практик, ci-local) больше не дают exit 1, а печатают предупреждение; код 1 остаётся у самого мержа. По iteration-close/worktree чинить было нечего: «guard только по долгу → exit 0» уже есть (scripts/iteration-close.test.mjs:241), worktree prune --dry-run и sync выходят 0 (проба).
- **Числа:** scripts/dispatch.test.mjs + scripts/iteration-close.test.mjs - 48 passed / 0 failed (110 с, Git-bash в PATH); npx eslint по изменённым - 0; node scripts/guard.mjs --strict - 0 проблем; node scripts/polygon.mjs --reset - «эталон: ДА».
- **Не проверял:** живой прогон integrate с реальным мержем (нужна закрываемая карточка) - правка убирает exit-код после уже выполненного мержа.

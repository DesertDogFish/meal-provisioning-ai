# Задача: оставшиеся несостыковки процесса (P-18, P-22, A-5)

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4541
Владелец: «только сейчас дело решения проблем конкретных по процессу» - делаем C1-путём, без плана и отдельного ревью.

## 1 (P-18). Done-гейт требует H даже у нулевого среза
- Сейчас: iteration-close требует --new-hypothesis/--observation или --no-hypothesis с owner-ok; нулевые/docs-срезы упираются в цитату владельца каждый раз.
- Нужно: если в ретро есть числа замера (или срез нулевой - нет кода), закрывать без H и без owner-ok; иначе правило прежнее.
- Критерий: iteration-close для docs-среза без H проходит; для кодового среза без H по-прежнему отказ.

## 2 (P-22/P-33). Worktree отстаёт и блокирует коммит среза
- Сейчас: guard в worktree краснеет чужим долгом (Done без итерации и т.п.), кодер коммитит только после ручного git merge dev.
- Нужно: slice commit сам делает merge pool.branch в worktree (или чётко подсказывает и делает fast-forward), не теряя незакоммиченных правок.
- Критерий: в worktree с устаревшими журналами slice commit проходит без ручного merge; при конфликте - понятный отказ.

## 3 (A-5). hypotheses.mjs падает TypeError на H без наблюдений
- Сейчас: fmt обращается к undefined полю (padEnd) - список H не читается.
- Нужно: безопасные значения полей; список печатается для мёртвых/новых H.
- Критерий: node scripts/hypotheses.mjs выводит открытые и мёртвые H без исключения.

## Файлы среза
файлы: scripts/iteration-close.mjs scripts/slice.mjs scripts/hypotheses.mjs scripts/hypotheses.test.mjs tasks/process-leftovers.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/iteration-close.test.mjs scripts/hypotheses.test.mjs
- node scripts/hypotheses.mjs (без падения)
- node scripts/guard.mjs --strict

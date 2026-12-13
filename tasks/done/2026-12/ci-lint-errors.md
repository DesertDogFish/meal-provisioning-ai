# Задача: CI: npm run lint красный - 26 ошибок eslint

Status: DONE
Created: 2026-12-14
Closed: 2026-12-14
Источник: CI #391 на de6bf59b (GitHub Actions, job Frontend Tests, шаг `npm run lint`) - failure.

## Факт (мой локальный прогон 14.12.2026)
`npm run lint` → exit 2, «309 problems (26 errors, 283 warnings)».

Ошибки по классам:
- `no-unused-vars` ROOT в тестах: scripts/agent-timer-mode.test.mjs:9, agent-timer.test.mjs:8, guard-git.test.mjs:11, hypotheses.test.mjs:12, install-hooks.test.mjs:11, metrics-timer.test.mjs:11.
- `no-unused-vars` в коде: scripts/agent-timer.mjs:45 (estimateStats), scripts/guard.mjs:186 (lastCode), :191 (supplement), scripts/lib/flow-state.mjs:62 (cache).
- `no-useless-assignment`: scripts/backend.mjs:114, dep-budget.mjs:42, dispatch.mjs:24, guard.mjs:535.
- `no-empty` guard.mjs:551; `no-undef` guard.mjs:889 (execSync не импортирован - потенциальный runtime-баг).
- `preserve-caught-error` lint-budget.mjs:77.
- `no-restricted-syntax` hex-литералы: src/styles/brand-mark.contrast.test.ts:81,82,83,90,91.
- e2e/offline-banner.spec.ts:76 (`any`), неиспользуемая eslint-disable директива.

## Что сделать
- [ ] 1. Починить все 26 ошибок (не глушить, кроме осознанных случаев с причиной).
- [ ] 2. guard.mjs:889 - проверить, не падает ли ветка без импорта execSync.
- [ ] 3. Не давать копиться: добавить `npm run lint` (или eslint изменённых файлов) в pre-commit рядом с guard (быстрый режим, только staged-файлы).
- [ ] 4. Прогон: `npm run lint` → exit 0 (warnings допустимы), `npm run test`, `npm run typecheck`.
- [ ] 5. Числа в файл, CI зелёный по этому шагу.

## Приёмка
- `npm run lint` exit 0.
- Новые ошибки ловятся локально до пуша.

## Заметки
- Карточка: k2562
- Связано: CI #391, de6bf59b.

## Результаты

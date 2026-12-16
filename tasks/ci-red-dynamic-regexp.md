# Задача: ci-red - semgrep detect-non-literal-regexp в backend-fast-profile.test.mjs

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: CI job Security Scans (прогон 49802732783) - 1 finding.

## Проблема
`scripts/backend-fast-profile.test.mjs` (срез k4107) вызывает `RegExp()` с аргументом-переменной (`id`), semgrep-правило `javascript.lang.security.audit.detect-non-literal-regexp` блокирует job Security Scans.

## Что сделать
- Убрать динамический RegExp: строковые методы (includes/startsWith/indexOf) или хардкод-regexp.
- Если динамика нужна - экранировать вход (`escapeRegExp`) и оставить `nosemgrep` с причиной (как в k4178).
- Тест не ослаблять: те же проверки, те же числа.

## Файлы среза
файлы: scripts/backend-fast-profile.test.mjs tasks/ci-red-dynamic-regexp.md

## Проверки
- `npx vitest run --config vitest.scripts.config.ts scripts/backend-fast-profile.test.mjs` - 7 passed как раньше.
- `PYTHONUTF8=1 semgrep --config auto --error --quiet scripts/backend-fast-profile.test.mjs` - 0 findings.
- `npx eslint scripts/backend-fast-profile.test.mjs`; `node scripts/guard.mjs --strict`.

## Заодно проверить
Frontend Tests упал в том же прогоне (job 153439003701): в логе ошибки сети `GET /api/v1/recipes`, `GET /api/v1/meta`, `Failed to load recipes`, `IndexedDB закрыт`. Нужно найти реально упавший тест и воспроизвести локально `npm run test` - если красный, отдельная карточка.

# Задача: фронтовый lint-долг, раунд 2

Status: READY
Created: 2026-12-08
Closed:
Источник: `tasks/done/2026-12/audit-2026-12-quality-tests.md` (остаток), `tasks/audit-round-2.md`.

## Цель
Довести warning'и до нуля без регрессий и без правок UI во время редизайна.

## Факты (08.12.2026)
- **486 warnings**, 0 errors; ratchet `--max-warnings 489`.
- Разбивка: `any` **400**, a11y **82** (`control-has-associated-label` 24, `label-has-associated-control` 15,
  `click-events-have-key-events` 13, …), `exhaustive-deps` **4**. `import-order`, `unused-vars`,
  `no-console` — 0.
- Пробное `tsc --noUnusedLocals --noUnusedParameters` даёт десятки TS6133 (в основном лишний
  `import React` в тестах и мёртвые переменные).

## Подзадачи
- [ ] 1. `any` 400: `src/api/mock*` → `src/pages` → `src/components`, пачками с прогоном тестов.
- [ ] 2. a11y 82: сфокусироваться на `control-has-associated-label` и `label-has-associated-control`.
- [ ] 3. `exhaustive-deps` 4 (UI-файлы — после редизайна).
- [ ] 4. `noUnusedLocals`: убрать лишние `import React`/мёртвые переменные и включить флаги в `tsconfig.json`.
- [ ] 5. Понижать ratchet после каждого этапа (486 → ниже), не поднимать без причины.

## Заметки
- UI-файлы не трогать до окончания редизайна.
- Не трогать `src/api/mock*` без согласования с владельцем моков.

## Результаты (заполнить при закрытии)

## [BOARD]
- Предлагаемая карточка: **Todo** «Frontend: lint-долг раунд 2 (any/a11y/exhaustive-deps)».
- Была заведена как k1019; доска перезаписывается UI владельца.

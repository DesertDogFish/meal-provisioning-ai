# Задача: фронтовый lint/coverage-долг

Status: READY
Created: 2026-12-08
Closed:
Источник: `tasks/audit-2026-12-quality-tests.md` (открытые пункты 2-8, 12).

## Цель
Снизить lint-warning'и и закрыть 4 UI-файла ниже perFile-порога покрытия, не ломая
параллельный редизайн (UI-файлы трогать только после его завершения).

## Факты (08.12.2026)
- `npm run lint`: **804 warnings, 0 errors**; ratchet `--max-warnings 804` уже включён.
- Разбивка: `any` 400, unused-vars 199, import-x/order 109, a11y 85, exhaustive-deps 5, no-console 6.
- perFile lines < 80: `CatalogImportTab` 73.33, `EmisSettingsTab` 68.75, `NumberField` 74.19, `SyncLogsTab` 78.26.
- Уже починено: `.worktrees` исключён из линта (было 6251), `focusTrap` и `humanizeNetworkError` 100%, flaky `AuthProvider.catalogSync` устранён.

## Подзадачи
- [ ] 1. После редизайна: `npx eslint src --fix` для `import-x/order`, ревью диффа (не смешивать с логикой).
- [ ] 2. a11y (85): по правилам, начать с `control-has-associated-label` (26) и `label-has-associated-control` (15).
- [ ] 3. `exhaustive-deps` (5): `EmisLinkPicker`, `ProductFormModal`, `RecipeEditorModal`; без «голых» disable.
- [ ] 4. `no-console` (6): два `console.info` в UI и четыре в e2e.
- [ ] 5. unused-vars (199): после редизайна включить `noUnusedLocals`/`noUnusedParameters` и чистить пачками.
- [ ] 6. `any` (400): типизировать `src/api/mock*` (зона владельца) → `src/pages` → `src/components`.
- [ ] 7. Coverage 4 UI-файлов: тесты до ≥80% lines (после редизайна).
- [ ] 8. Ratchet: понижать `--max-warnings` по мере закрытия (804 → 700 → …), не поднимать без причины.

## Заметки
- Задача-«долг»: не блокирует фичи, но не даёт долгу расти благодаря ratchet.
- Не трогать моки владельца (`src/api/mock*`) без согласования.

## Результаты (заполнить при закрытии)

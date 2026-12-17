# Задача: тестовые фикстуры - общий helper вместо ручного копирования scripts/

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4694
Владелец 17.12 (по факту): 30 падений `npm run test:scripts` в чужих файлах - фикстуры копируют `scripts/` в temp вручную и ломаются на `ERR_MODULE_NOT_FOUND` (например `scripts/tmp-clean.mjs`, который импортирует guard).

## Что сделать
1. Общий helper (например `scripts/lib/test-fixture.mjs`): `copyScriptsFixture(dir, files?)` - копирует НУЖНЫЕ файлы скриптов вместе с их транзитивными импортами (парсить import из файла), либо копирует весь `scripts/` кроме тяжёлых каталогов (`data`, `dish-library`, `node_modules`).
2. Перевести падающие фикстуры (`guard.test.mjs`, `worktree-journal.test.mjs` и остальные из списка 30 падений) на helper.
3. Если конкретный тест ожидает старое число (например «< пул 2» при pool.size 3) - обновить ожидание под текущее правило, а не откатывать код.
4. Тесты: 0 падений в этих файлах; полный scripts-набор без 30 чужих падений.

## Файлы среза
файлы: scripts/lib/test-fixture.mjs scripts/guard.test.mjs scripts/worktree-journal.test.mjs tasks/test-fixtures.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/guard.test.mjs scripts/worktree-journal.test.mjs (Git-bash в PATH)
- npm run test:scripts (0 failed)
- node scripts/guard.mjs --strict

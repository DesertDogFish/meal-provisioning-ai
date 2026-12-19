# Задача: тестовые фикстуры - общий helper вместо ручного копирования scripts/

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4694
Владелец 17.12 (по факту): 30 падений `npm run test:scripts` в чужих файлах - фикстуры копируют `scripts/` в temp вручную и ломаются на `ERR_MODULE_NOT_FOUND` (например `scripts/tmp-clean.mjs`, который импортирует guard).

## Что сделать
1. Общий helper (например `scripts/lib/test-fixture.mjs`): `copyScriptsFixture(dir, files?)` - копирует НУЖНЫЕ файлы скриптов вместе с их транзитивными импортами (парсить import из файла), либо копирует весь `scripts/` кроме тяжёлых каталогов (`data`, `dish-library`, `node_modules`).
2. Перевести падающие фикстуры (`guard.test.mjs`, `worktree-journal.test.mjs` и остальные из списка 30 падений) на helper.
3. Если конкретный тест ожидает старое число (например «< пул 2» при pool.size 3) - обновить ожидание под текущее правило, а не откатывать код.
4. Тесты: 0 падений в этих файлах; полный scripts-набор без 30 чужих падений.

## Файлы среза
файлы: scripts/lib/test-fixtures.mjs scripts/guard.test.mjs scripts/zero-slice.mjs tasks/test-fixtures.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/guard.test.mjs scripts/worktree-journal.test.mjs (Git-bash в PATH)
- npm run test:scripts (0 failed)
- node scripts/guard.mjs --strict

## Заметки (k4694, coder-3o)

### Вердикт по факту
- Общий helper УЖЕ БЫЛ: `scripts/lib/test-fixtures.mjs` (k2381), его импортируют ~20 тестов. Второй helper
  под именем `test-fixture.mjs` был бы дублем правила (K5), поэтому расширил существующий.
- `worktree-journal.test.mjs` уже был на helper - падал не из-за ручного копирования, а из-за неполного
  графа импортов внутри helper'а.
- `guard.test.mjs` копирует весь `scripts/` намеренно: его 3 падения были не про фикстуру, а про
  устаревший текст «< пул N» - guard печатает «< WIP N». Ожидания обновлены (п.3), фикстура не тронута:
  ей нужны все файлы правил, иначе часть зелёных кейсов станет ложно-зелёной.
- `card-close.test.mjs` (k4582) падал по другой причине: повтор zero-slice после успеха выходил 1 -
  evidence считается по git и меняется после коммита журналов iteration-close. Идемпотентность в
  zero-slice теперь проверяется по результатам, без доказательств (1 строка).

### Что изменено
- `scripts/lib/test-fixtures.mjs`: `copyScriptsFixture` идёт по транзитивным относительным импортам
  (import/export from, import(), require()) и копирует их вместе с запрошенными файлами; подкаталоги
  `scripts/` по-прежнему копируются целиком (`rules/*.md`, `data/*` читаются по пути, не через import).
- `scripts/guard.test.mjs`: «< пул N» → «< WIP N» (9 ожиданий под текущий текст guard).
- `scripts/zero-slice.mjs`: идемпотентность повтора не зависит от evidence.

### Числа
- `npm run test:scripts`: 119/119 файлов, 1567 passed, 0 failed, 2 skipped (298.25 s, после merge
  origin/dev) - было 5 failed файлов / 30 failed тестов.
- `npx vitest ... scripts/guard-git.test.mjs scripts/guard-board.test.mjs scripts/worktree-journal.test.mjs`: 35 passed.
- `npx vitest ... scripts/guard.test.mjs`: 84 passed.
- `npx vitest ... scripts/card-close.test.mjs`: 14 passed.
- `node scripts/guard.mjs --strict`: до коммита - одно ожидаемое замечание «ссылается на незакоммиченный
  файл задачи»; на застейдженном срезе - чисто.

# Задача: board_export / board_import

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4855
Источник: tasks/orchestrator-plugin-epic.md Приложение J (#24), §16.

## Что сделать
1. `scripts/lib/tools/board-io.mjs`:
   - `board_export({ path? })` - read-only дамп store в JSON: columns, cards (все поля), comments+acks, releases+checks, settings (секреты исключены), events за последние N дней (limit с аргументом), measurements.
   - `board_import({ path, confirm })` - восстановление: dry-run по умолчанию, требует confirm: true, идемпотентен через receipts (receipt_key = hash файла), отчёт сверки N→N по каждой таблице, отказ при несовпадении схемы (version).
2. Права: агент не может board_import (только владелец/оркестратор по настройке); board_export доступен всем.
3. Секреты никогда не попадают в экспорт (тест).
4. Тесты: экспорт→импорт в чистую БД даёт те же числа; без confirm отказ; повторный импорт не дублирует; секрет отсутствует в файле.

## Файлы среза
файлы: scripts/lib/tools/board-io.mjs scripts/lib/tools/board-io.test.mjs tasks/board-export-import.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/board-io.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки
- 2026-12-18 (coder-1z, k4855): реализовано в `scripts/lib/tools/board-io.mjs`:
  `createBoardIoTools({ store, actor, now })` → `boardExport` (read-only дамп columns, releases,
  release_check_runs, cards, card_comments, card_comment_acks, settings без секретов, events за окно
  days/limit, measurements; `path` необязателен) и `boardImport` (dry-run по умолчанию, запись только
  `confirm: true`, receipt по sha256 файла, отчёт сверки N→N по каждой таблице, отказ при чужой версии
  схемы и при секретах в дампе).
- Права: `board_export` - всем; `board_import` - владелец всегда, оркестратор по
  `automation.leadCanChangeSettings` (по умолчанию да), агент - никогда.
- Секреты (`isSecretSetting` + `access.tokenHash`) в дамп не попадают; импорт файла с ними - отказ
  `SECRETS_IN_DUMP` (в тексте только имена ключей).
- Проверки: `npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/board-io.test.mjs` -
  18 passed; eslint по двум файлам - чисто; `node scripts/typecheck-scope.mjs` - «свой срез пуст»
  (нет .ts/.tsx); `node scripts/guard.mjs --strict` - 38 проверок, до коммита среза единственное
  замечание «файл задачи не закоммичен».
- Не проверял: полный `npm run test` (изменение только в scripts/, целевая сюита - scripts-конфиг);
  e2e и UI-интерактив не применимы - инструмент без экрана.

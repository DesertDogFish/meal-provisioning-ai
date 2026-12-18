# Задача: бюджет практик по килобайтам

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4997
Повод: k4916 - 58 записей × ~300 Б не помещаются в 18 КБ; кодеры не могут дописать кандидатов, promote-all вытесняет по числу записей, а не по объёму.

## Что сделать
1. `scripts/lib/practices.mjs`: `promote-all` считает байты: при превышении PRACTICES_MAX_KB вытесняет самые старые (или наименее полезные - по порядку файла) до влезания, пишет вытесненное в tasks/archive/practices-evicted.md.
2. Причина бюджета фиксируется в scripts/process-budget.json или константах с комментарием: 60 записей × ~300 Б ≈ 18 КБ.
3. Если после вытеснения кандидат всё равно не влезает - отчёт с числами (кандидат N байт, свободно M), не молчание.
4. Тест: файл на границе - promote-all вытесняет ровно столько, сколько нужно; кандидат влез; архив пополнен; пустой файл - no-op.

## Файлы среза
файлы: scripts/lib/practices.mjs scripts/lib/practices.test.mjs tasks/practices-budget.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/practices.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки

[BOARD] k4997, 18.12.2026: promote-all вытесняет по бюджету в байтах (PRACTICES_MAX_KB), а не только по числу записей.
- `scripts/lib/practices.mjs`: `evictToBudget` - общий шаг вытеснения для `promote` и `promote-all`: снизу вверх,
  пока активных > PRACTICES_MAX_ACTIVE или файл > PRACTICES_MAX_KB (18432 Б); поднятые кандидаты не вытесняются (keep).
- Причина бюджета - в константе с комментарием: 60 записей × ~300 Б ≈ 18 КБ (process-budget.json вне среза этой карточки).
- Если после вытеснения всех старых активных кандидаты не влезают - исключение с числами
  «кандидатов N на X Б, свободно M Б, не хватает Y Б»; CLI печатает его в stderr, файл и архив не трогаются.
- Архив пополняется существующим путём CLI (`tasks/archive/practices-evicted.md`): вытесненные по КБ идут туда же.
- Тесты: `scripts/lib/practices.test.mjs` - граница (вытесняется ровно необходимое, кандидат влез, архив пополнен),
  пустой файл - no-op, нехватка места - отчёт с числами, CLI.
- Отчёт: tmp/report-k4997.md. Числа: targeted 11 passed; полный scripts-набор 141 файл / 2257 passed / 2 skipped.

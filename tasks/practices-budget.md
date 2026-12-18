# Задача: бюджет практик по килобайтам

Status: READY (генерируется, не править руками)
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

# Задача: сверка путей «файлы:» с диском

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4892
Повод: k4844 - в задаче был путь `dsh-orchestrator/`, а канон `skills/dsh-orchestrator/`; кодер нашёл сам. Большое ретро 400 зафиксировало это как повторяющуюся ошибку оркестратора.

## Что сделать
1. В `scripts/lib/task-paths.mjs` (или в spawn-guard): прочитать строку «файлы:» из файла задачи, проверить каждый путь на диске (файл или каталог).
2. Несуществующий путь → предупреждение с подсказкой ближайшего совпадения (git ls-files с нечётким сравнением по basename) и предлагаемым исправлением строки; при `--strict` - отказ запуска.
3. Подключить в spawn-guard (проверка уже идёт для карточки) и в вывод brief.mjs.
4. Тесты: путь есть → тишина; путь с опечаткой → предупреждение с кандидатом; --strict → exit 1.

## Файлы среза
файлы: scripts/lib/task-paths.mjs scripts/lib/task-paths.test.mjs scripts/spawn-guard.mjs scripts/spawn-guard.test.mjs scripts/brief.mjs tasks/paths-check.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/task-paths.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

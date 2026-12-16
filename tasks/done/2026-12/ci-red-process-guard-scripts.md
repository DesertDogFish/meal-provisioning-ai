# Задача: ci-red - Process Guard: 18 scripts-тестов красные на Linux-раннере

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: CI job «Process Guard (board, journals, hypotheses)» на dev d7d98da6 и main 41519c05: npm run test:scripts - 5 файлов / 18 тестов failed.

## Проблема
На Linux-раннере красные:
- scripts/backend-logs.test.mjs - 5 (backend.mjs logs: хвост, путь по умолчанию, нет файла, пустой файл, BACKEND_LOG)
- scripts/board-lib.test.mjs - 5 (kanban verify/repair, канонический формат доски k2620)
- scripts/board-single-writer.test.mjs - 2 (идемпотентность comment/done/move и new --key)
- scripts/ci-local.test.mjs - 4 (бюджет lint: зелёный/красный/--e2e)
- scripts/iteration-close.test.mjs - 2 (k2230: чужой открытый замер; --no-hypothesis с разрешением владельца)

Локально на Windows эти же файлы у меня зелёные (Process Guard в main checkout проходил) - значит тесты чувствительны к окружению Linux.

## Диагноз (что известно)
- board-lib и board-single-writer падают с ERR_MODULE_NOT_FOUND scripts/rules/task-status.mjs: temp-фикстура копирует не весь набор зависимостей (H87 подтверждена: фикстуры должны копировать каталоги scripts/lib + scripts/rules целиком, а не перечень файлов; импорт введён b8bc2518).
- backend-logs/ci-local/iteration-close - похоже на платформенные ожидания (пути, формат вывода, кодировка); точную причину установить прогоном на Linux-подобном окружении или разбором assertion-сообщений из лога.

## Что сделать
1. Воспроизвести: npm run test:scripts (или отдельные файлы) и разобрать assertion-сообщения; для board-* - сначала починить фикстуру (копировать каталоги целиком).
2. Чинить причину, не ослабляя тест: платформенные ожидания нормализовать (path.sep, strip ANSI/префиксов), а не скипать.
3. Прогнать все 5 файлов - 0 failed; затем полный npm run test:scripts.
4. Не менять продуктовый код без нужды; правки тестов/фикстур - отдельным срезом.

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/backend-logs.test.mjs scripts/board-lib.test.mjs scripts/board-single-writer.test.mjs scripts/ci-local.test.mjs scripts/iteration-close.test.mjs - 0 failed.
- npm run test:scripts - 0 failed.
- npx eslint по изменённым; node scripts/guard.mjs --strict - 0 проблем.
- Если проверка Linux-специфична - указать в отчёте, как воспроизводил (WSL/Git Bash/разбор лога), и честно «не проверял», если нет.

## Файлы среза
файлы: scripts/ (тесты и фикстуры по факту диагноза; файл дополняется планом)

## Заметки
- [BOARD] Заведено оркестратором 16.12.2026 по красному CI.
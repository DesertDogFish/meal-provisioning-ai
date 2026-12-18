# Задача: pre-check конфликтов в integrate

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5113
Повод: 6+ раз мерж падал на tasks/<file>.md (add/add) и я вручную checkout --ours; каждый раз это лишний цикл.

## Что сделать
1. `scripts/integrate.mjs`: перед `git merge` - `git merge-tree --write-tree <branch>` (или пробный merge в temp) и печать списка конфликтующих путей.
2. Политика по умолчанию для конфликтов в `tasks/**`: версия главной ветки (владельца) + предупреждение «task-файл: взята версия владельца, файл среза - в отчёте кодера». Для кода (не tasks/) - отказ как сейчас.
3. Флаг `--resolve-tasks-ours` (по умолчанию включён) и `--strict-conflicts` (отключает авторазрешение).
4. Не разрешать молча: печать в отчёт интеграции и в карточку.
5. Тест на временных репозиториях: конфликт только в tasks/ → мерж проходит с версией ours; конфликт в коде → отказ; --strict → отказ.

## Файлы среза
файлы: scripts/integrate.mjs scripts/integrate.test.mjs tasks/integrate-precheck.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/integrate.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

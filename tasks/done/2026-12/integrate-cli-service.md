# Задача: CLI integrate на сервис

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4886
Источник: scripts/lib/services/integrate.mjs (k4757), scripts/integrate.mjs, tasks/orchestrator-plugin-epic.md §13.5.

## Что сделать
1. `scripts/integrate.mjs` перевести на `integrateSlice` из сервиса: та же проверка dirty/files/ci/конфликта и тот же мерж, но события `integrate_attempt`/`integrate_ok`/`integrate_refusal` (причина enum) пишет сервис в store.
2. Поведение CLI не меняет: те же exit-коды, тот же текст для человека, те же проверки до мержа.
3. Убрать дублирующую логику из CLI (остаётся только парсинг аргументов и печать).
4. Тесты: CLI на фикстурном репо (успех, dirty, files, ci, конфликт) → exit-коды и события в store совпадают с ожиданием.

## Файлы среза
файлы: scripts/integrate.mjs scripts/lib/services/integrate.mjs scripts/integrate.test.mjs tasks/integrate-cli-service.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/integrate.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Результат (coder-2aa)

- `scripts/integrate.mjs` - оболочка: аргументы, контекст карточки, lease, решение по свежести CI и печать. Проверки dirty/files/ci/конфликта, мерж и события `integrate_attempt`/`integrate_ok`/`integrate_refusal` пишет `integrateSlice` из `scripts/lib/services/integrate.mjs`.
- `scripts/lib/services/integrate.mjs` - отказ `dirty` в detail отдаёт построчный список дерева: текст CLI для человека не меняется.
- `scripts/integrate.test.mjs` - 8 тестов на фикстурном репо: успех, dirty, files (автосписок), ci (свежий блок / устаревший мерж), конфликт, пустое хранилище.
- Числа: integrate 8/8, services 43/43, practices-promote 5/5 (56 passed / 0 failed), eslint по 3 файлам 0, typecheck-scope - не применимо (нет изменённых .ts), guard --strict - 39 проверок, 1 проблема до коммита (этот файл ещё не закоммичен).
- Store: `integrate.mjs` открывает `.dsh/orchestrator.db`; недостающая карточка досоздаётся по доске (`planBoard`), иначе `events.card_id` падает по внешнему ключу. Если `.dsh/` не в `.gitignore`, CLI дописывает его в локальный `.git/info/exclude`, чтобы собственный рантайм не делал дерево грязным.
- Не проверял: detached HEAD (сервис требует именованную ветку), живой lease (код прежний, тестом не покрыт).

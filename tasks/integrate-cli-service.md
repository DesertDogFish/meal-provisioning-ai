# Задача: CLI integrate на сервис

Status: READY (генерируется, не править руками)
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

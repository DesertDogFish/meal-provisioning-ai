# Задача: остальные хардкоды конфига

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5749
Продолжение k5737: pool.size уже считается из process-config.json, но в process-settings.test.mjs остались литералы других чисел.

## Что сделать
1. Найти в scripts/process-settings.test.mjs (и рядом process-*.test.mjs) хардкоды чисел, которые приходят из scripts/process-config.json: doneLimit, staleMin, blockedMin, reviewWipLimit, gates.unpushedMainMinutes, journalKeepIterations.
2. Заменить на вычисление из конфига через штатные функции-парсеры (как parsePool в k5737), не на новые константы.
3. Проверка: временно измени одно число в конфиге (в temp-копии, не в репо) - тест остаётся зелёным.
4. Повторный прогон: 0 failed; полный scripts без новых падений.

## Файлы среза
файлы: scripts/process-settings.test.mjs tasks/pool-size-test-rest.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/process-settings.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

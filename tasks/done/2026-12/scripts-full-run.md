# Задача: полный scripts-прогон

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5118

## Что сделать
1. Запустить полный набор: `npx vitest run --config vitest.scripts.config.ts` (Git-bash в PATH) - зафиксировать числа: файлов, passed, failed, skipped, длительность.
2. Каждое падение разобрать: реальный баг / flaky / окружение (bash, docker, время). Причину - в отчёт.
3. Реальные баги чинить в пределах среза; flaky - пометить и записать (не глушить skip без причины); окруженческие - skipIf с причиной.
4. Повторный прогон: 0 failed (или ровно N с именами и причинами).
5. Итоговые числа в отчёт и в карточку.

## Файлы среза
файлы: scripts/**/*.test.mjs tasks/scripts-full-run.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts (полный)
- node scripts/guard.mjs --strict

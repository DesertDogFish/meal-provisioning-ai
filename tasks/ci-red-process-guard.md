# Задача: ci-red - Process Guard падает на scripts/mock-digest.test.mjs:115

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: CI прогон 49802732783, job Process Guard (board, journals, hypotheses): `scripts/mock-digest.test.mjs:115:53` - expected true, received false.

## Проблема
В CI тест падает, локально проходит (5/5 на этой машине, 16.12). Значит разница окружения (Linux runner, порядок/кодировка файлов, отсутствие чего-то вроде прав/симлинков или зависимость от cwd).

## Что сделать
1. Воспроизвести: запустить `npx vitest run --config vitest.scripts.config.ts scripts/mock-digest.test.mjs` локально; сравнить окружение CI (ubuntu-latest, Node из workflow) с локальным; найти, что делает test на строке 115 чувствительным к окружению (путь, кодировка, сортировка, mtime, регистр, симлинк).
2. Починить либо тест (детерминизм), либо продукт (mock-digest.mjs), если это реальный дефект на Linux.
3. Не ослаблять: тест должен проверять то же поведение.
4. Если причина в платформе (например, CRLF vs LF) - нормализовать на входе, а не скипать тест.

## Файлы среза
файлы: scripts/mock-digest.mjs scripts/mock-digest.test.mjs tasks/ci-red-process-guard.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/mock-digest.test.mjs - зелёный
- node scripts/guard.mjs --strict; npx eslint по изменённым
- Прогон в изолированном каталоге с LF и CRLF входом (детерминизм)

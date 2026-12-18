# Задача: provisions вне корневого typecheck

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4963
Повод: k4955/k4936 - typecheck-scope красный на чужих файлах панели (46 ошибок из root tsconfig), при этом собственная сборка панели (её tsconfig) зелёная.

## Что сделать
1. Корневой `tsconfig.json` (или tsconfig node/vitest-вариант): исключить `provisions/**` из include (панель проверяется своим `npm run build`).
2. Проверить: `npm run typecheck:all` зелёный, `node scripts/typecheck-scope.mjs` не краснеет на provisions.
3. Убедиться, что корневые `src/**` и `scripts/**` типы не потеряли (прогон typecheck:all до/после с одинаковыми числами по своим файлам).
4. Если исключение ломает какой-то импорт из provisions в корневой код - честно записать (тогда изоляция только для проверки, а не для сборки).

## Файлы среза
файлы: tsconfig.json tsconfig.node.json scripts/typecheck-scope.mjs scripts/typecheck-scope.test.mjs tasks/typecheck-provisions.md

## Проверки
- npm run typecheck:all
- node scripts/typecheck-scope.mjs
- node scripts/guard.mjs --strict

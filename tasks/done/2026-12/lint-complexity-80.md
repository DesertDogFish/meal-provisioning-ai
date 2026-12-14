# Задача: complexity 94 → 80 (lint-budget)

Status: DONE
Created: 2026-12-14
Источник: владелец 14.12.2026: «снизить бюджеты lint: complexity = 80».

## Проблема
scripts/lint-budget.json: complexity = 80, факт 94 (плюс долг +1 под k3028). Нужно снизить на 14 нарушений, долг не наращивать.

## Что сделать
- node scripts/lint-budget.mjs и eslint с -c scripts/eslint.facts.config.mjs по src: найти файлы с ruleId complexity;
- разбить самые тяжёлые функции на осмысленные части (вынести ветки в функции/хелперы, ранние return), не менять поведение;
- бюджет не поднимать, долги под карточки не добавлять сверх существующего.

## Приёмка
- node scripts/lint-budget.mjs exit 0 при complexity 80;
- npm run test и typecheck:all зелёные;
- числа до/после в карточке.

## Файлы среза
файлы: src/components src/utils src/pages tasks/lint-complexity-80.md

# Задача: unused eslint-disable в мок-хендлерах

Status: IN_PROGRESS
Created: 2026-12-14
Источник: красный CI Frontend Tests (lint) после k3243.

## Проблема
В src/api/mockProductImport.ts и mockRecipeImport.ts остались файловые eslint-disable на @typescript-eslint/no-explicit-any, хотя any уже убран (k3243): eslint с --report-unused-disable-directives даёт 2 error.

## Что сделать
- удалить неиспользуемые директивы (сделано);
- прогнать npm run lint.

## Приёмка
- npm run lint: 0 errors.

## Файлы среза
файлы: src/api tasks/ci-unused-disable.md

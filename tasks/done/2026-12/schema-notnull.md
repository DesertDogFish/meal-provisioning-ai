# Задача: NOT NULL по O.1

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5085
Долг из ADR 0001: колонки в схеме nullable там, где O.1 объявляет обязательные.

## Что сделать
1. Сверить фактическую схему (scripts/lib/store/schema.sql) с DDL O.1 спеки: найти колонки, объявленные NOT NULL в O.1, но nullable в базе.
2. Проверить данные на null в каждой (SELECT count(*) WHERE col IS NULL) и записать числа.
3. Миграция v5: пересоздать таблицу с NOT NULL (SQLite: new table + copy + swap, как в существующих миграциях) или добавить CHECK; SCHEMA_VERSION 5, запись в schema_migrations.
4. Откат при данных с null: понятная ошибка с числом строк, без потери данных.
5. Тест: миграция с чистыми данными → NOT NULL; с null → отказ и база не изменена; backup перед миграцией.

## Файлы среза
файлы: scripts/lib/store/schema.sql scripts/lib/store/db.mjs scripts/lib/store/store.test.mjs scripts/lib/tools/board-io.test.mjs tasks/schema-notnull.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/db.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

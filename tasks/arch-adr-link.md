# Задача: ADR в ARCHITECTURE.md

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5151

## Что сделать
1. В `ARCHITECTURE.md` (раздел про архитектурные решения): добавить строку «ADR оркестратора: docs/adr/0001-sqlite-single-writer.md» со ссылкой и одной фразой о решении (SQLite — единственный писатель состояния оркестратора).
2. Если в ARCHITECTURE.md есть нумерованный список ADR продукта - НЕ смешивать с рядом 0001…: явно подписать «ряд оркестратора (docs/adr/) отдельный».
3. Кратко: что такое store (scripts/lib/store), где БД (.dsh/orchestrator.db), что писатель один.
4. guard --strict.

## Файлы среза
файлы: ARCHITECTURE.md tasks/arch-adr-link.md

## Проверки
- node scripts/guard.mjs --strict

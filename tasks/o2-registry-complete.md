# Задача: реестр O.2 полностью

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5245
Повод: EVENT_PAYLOADS валидирует только несколько kind (attachment_added, comment_deleted, card_attach…); остальные пишутся без проверки payload.

## Что сделать
1. Выписать список kind из O.2 (tasks/orchestrator-plugin-epic.md, таблица событий) в `scripts/lib/store/event-registry.mjs`: {kind, cardRequired, fields: {name: {type, required}}}.
2. `EVENT_PAYLOADS` собирается ИЗ реестра (единая таблица), валидатор общий.
3. Тест полноты: каждый kind из O.2 есть в реестре (и наоборот), каждый payload-ключ, который реально пишут источники (grep по emit/addEvent), известен схеме - иначе тест падает с именем kind и ключа.
4. Тест: kind без схемы в реестре - ошибка валидатора.
5. Не ломать существующие записи: сейчас пишутся payload'ы не из O.2 - собрать их в отчёт-исключения (не молча).

## Файлы среза
файлы: scripts/lib/store/event-registry.mjs scripts/lib/store/events.mjs scripts/lib/store/events.test.mjs tasks/o2-registry-complete.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/events.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

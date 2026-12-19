# Задача: afterId в events.list

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4907
Повод: k4875 - у events.list курсор только по ts, realtime добирает страницами; afterId сократит до одного запроса.

## Что сделать
1. `scripts/lib/store/events.mjs`: `list({ afterId, ... })` - WHERE id > afterId ORDER BY id ASC (с limit/until), индекс id первичный.
2. `scripts/lib/realtime.mjs`: `eventsAfter` использует afterId одним запросом, страничность удалить.
3. Тесты: курсор продолжает с места, не дублирует, пустой после последнего, совместно с kinds/cardId-фильтрами.

## Файлы среза
файлы: scripts/lib/store/events.mjs scripts/lib/realtime.mjs scripts/lib/realtime.test.mjs tasks/events-afterid.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/realtime.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

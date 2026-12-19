# Задача: расширение store под метрики

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4678
Владелец 17.12: «метрики для каждого этапа, чтобы видеть чистую картину».

## Что сделать
1. Миграция схемы (`user_version + 1`, идемпотентная):
   - `measurements`: `tokens_in`, `tokens_out`, `tool_calls`, `retries`, `rounds`, `model` (если нет), `complexity` (если нет).
   - `events`: разрешить kind `column_enter` и `column_leave` (payload: from, to, reason).
   - Индексы: events(card_id, ts), events(kind, ts), measurements(card_id).
2. Репозитории: `measurements.add({...поля})`, `events.columnMove({card, from, to, reason})`; чтение с фильтрами.
3. Тесты: миграция с нуля и поверх старой схемы (данные не теряются), запись/чтение новых полей, columnMove.
4. Совместимость: старые строки читаются с null в новых полях; `openStore` не падает на старой БД.

## Файлы среза
файлы: scripts/lib/store/schema.sql scripts/lib/store/db.mjs scripts/lib/store/measurements.mjs scripts/lib/store/events.mjs scripts/lib/store/store.test.mjs tasks/store-metrics.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

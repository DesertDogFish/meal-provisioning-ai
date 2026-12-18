# Задача: log_tail по индексу

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5125

## Что сделать
1. `scripts/lib/store/schema.sql`: индекс `events(type, ts)` (и `events(card_id, ts)`, если ещё нет) в схеме v6 (или добавление индекса без смены версии, если миграция индексов не требует пересборки).
2. `scripts/lib/store/events.mjs`: `tail({ since, limit, type, actor, cardId }) → { events, cursor }` использует индекс; курсор - id последнего события.
3. Проверка плана: на синтетической БД 100 000 событий `EXPLAIN QUERY PLAN` содержит SEARCH events USING INDEX, а не SCAN; время выборки последних 50 - записать числа до/после.
4. Тесты: фильтры, курсор, лимит, порядок по id, пусто.

## Файлы среза
файлы: scripts/lib/store/schema.sql scripts/lib/store/events.mjs scripts/lib/store/events.test.mjs tasks/log-tail-index.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/events.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки
### 2026-12-18 · coder-2ax (ветка coder-2)
- **Вердикт по факту (п.1): уже сделано, схему не менял.** Индексы `events(kind, ts)`
  (`idx_events_kind`) и `events(card_id, ts)` (`idx_events_card`) есть в schema.sql с v1
  (k4636) и унаследованы всеми версиями до v5. Миграция индексов не требует пересборки
  таблицы, а индексы уже на месте - SCHEMA_VERSION остался 5, v6 не заводился.
- `type` в карточке = `kind`: колонка `events.kind`, поле `EventEnvelope.kind`, аргумент
  инструмента `log_tail.kind`. В store API имя одно - `kind` (не завёл второй синоним).
- `since` - курсор по id (id последнего применённого события), как у панели (`applyEvents`,
  realtime.mjs): курсор по ts пропускал бы события с одинаковым временем (columnMove пишет
  два события с одним ts). `cursor` ответа - id последнего события страницы; при пустой
  странице = `since`, чтобы позиция клиента не откатывалась.
- `tail` переиспользует общий `listEvents` (тот же SQL, что `list`): дефолт `limit` 100,
  страница всегда ограничена, `since`/`limit` валидируются (RangeError).
- EXPLAIN QUERY PLAN на 100k событий: все формы tail - SEARCH (по `idx_events_kind`,
  `idx_events_card` или INTEGER PRIMARY KEY), SCAN нет; `list()` без фильтров - SCAN
  + temp B-tree 43.9 мс против 0.072 мс у `tail()`.
- Тесты: `scripts/lib/store/events.test.mjs` - 13 passed (6 новых: пусто, порядок по id,
  курсор, лимит, фильтры, валидация); зависимые сьюты store/realtime/migrate - 133 passed.
- Не проверял: `npm run test` (фронт) - срез только scripts/, ни одного файла src не тронуто;
  `typecheck:all` и eslint .mjs не покрывают (eslint . --ext ts,tsx).

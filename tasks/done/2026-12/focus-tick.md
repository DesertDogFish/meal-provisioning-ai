# Задача: фоновый тик

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4711
Спека: tasks/orchestrator-plugin-epic.md Приложение B

## Что сделать
1. `scripts/lib/tick.mjs`: `tick({ store, now, config })` → список событий (ничего не вызывает у модели):
   - reconcile: In Progress без открытого замера → событие + карточка в Todo; открытый замер без карточки → событие + закрыть;
   - TTL: агент старше `maxSessionMinutes` → событие `agent_ttl` (пересоздание делает spawn-slice, не тик);
   - хвост пуша: dev впереди origin > `gates.unpushedMainMinutes` → `push_overdue`;
   - suspended manual дольше `suspended.remindMin` → `suspended_long`;
   - release-block дольше `release.blockRemindMin` → `release_block_long`.
2. Каждая проверка изолирована: ошибка → `tick_error` с текстом, тик продолжается.
3. Все события пишутся в events (`kind`, payload, rules_version) и возвращаются вызывающему (для панели/уведомлений).
4. Тесты: каждый пункт на temp-БД и фейковом now; ошибка одной проверки не роняет остальные; повторный тик не дублирует события (идемпотентность по окну).

## Файлы среза
файлы: scripts/lib/tick.mjs scripts/lib/tick.test.mjs tasks/focus-tick.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tick.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

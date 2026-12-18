# Задача: schema v4 для agents.status

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4831
Повод: k4796 - CHECK agents.status IN ('running','idle','retired') не принимает stale/dead, пришлось проецировать (dead→retired, stale→running) и давать stale() по времени.

## Что сделать
1. Расширить CHECK до running|idle|stale|dead|retired, SCHEMA_VERSION 4, миграция v3→v4 (пересборка agents с переносом строк).
2. `agents.recordLive` пишет статус как есть (без проекции), `stale()` остаётся точным временным фильтром.
3. Обновить §O.1 в... НЕ обновлять спеку (её правит владелец): расхождение записать в task-файл и в комментарий карточки.
4. Тесты: миграция v3→v4 на фикстуре, запись всех 5 статусов, проекция убрана.
5. Если владелец считает расширение лишним - оставить проекцию, обновив O.1 его решением (карточка закрывается отклонением с причиной).

## Файлы среза
файлы: scripts/lib/store/schema.sql scripts/lib/store/db.mjs scripts/lib/store/agents.mjs scripts/lib/store/store.test.mjs tasks/agents-status-schema.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки
- 2026-12-18, coder-1w: **расхождение с O.1 зафиксировано**. O.1 v4.1 (`tasks/orchestrator-plugin-epic.md`, таблица `agents`) объявляет `CHECK (status IN ('running','idle','retired'))`, а §13.6 и сервис live-status различают running|idle|stale|dead. Спека **НЕ правилась** (её правит владелец, п. 3). Реализована схема v4: CHECK `(running|idle|stale|dead|retired)`, `SCHEMA_VERSION = 4`, миграция v3→v4 пересборкой `agents` с переносом строк, `recordLive` пишет статус как есть (проекция dead→retired убрана), `stale()` остался точным временным фильтром по минутам. Тот же абзац - комментарием в карточке k4831.
- Результат: `store.test.mjs` 76/76; полный scripts-набор 1925 passed / 2 skipped / 10 failed - все 10 в `scripts/lib/tools/releases.test.mjs` (`settings.release.pushBy` enum) и воспроизводятся на чистом origin/dev, к срезу не относятся; frontend 2493/2493; `typecheck:all`, `eslint` изменённых файлов, `guard --strict` (39 проверок) - зелёные.

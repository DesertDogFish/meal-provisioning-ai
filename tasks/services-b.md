# Задача: B - сервисы спавн / integrate / live-status

Status: README
Created: 2026-12-17
Карточка: k4757
Источник: tasks/orchestrator-plugin-epic.md §13.3 (спавн), §13.5 (integrate), §13.6 (live-status), Приложение A v2, O.5.

## Что сделать
1. `scripts/lib/services/spawn.mjs`: `chooseForStage(card, role, { store, pool, settings, now })` по O.5 - глобальные ворота (стоп-кнопка, бюджет ошибок), проверки карточки (status, prev в Pre-release, pendingAck), свободные слоты по моделям с slotSemantics/maxWorkers, выбор модели (картинки), переиспользование агента или новое имя; причина idle пишется событием `spawn_idle`.
2. `scripts/lib/services/integrate.mjs`: мерж среза в sourceBranch, авто-проверка списка файлов по git diff, событие `integrate_ok` / `integrate_refusal` с причиной enum (dirty|files|ci|conflict) и временем до успеха; конфликт отдаётся последнему работавшему.
3. `scripts/lib/services/live-status.mjs`: статус агента из инфраструктуры (lease heartbeat, время последней записи в журнал, runtime-сессии если доступны) → `agents.status/last_seen/last_action`; завис → шаблонный пинг, мёртв → `agent_fail`.
4. Тесты на temp-БД: все ветки chooseForStage (стоп, бюджет, prev, картинки, slotSemantics exclusive), integrate refusal-причины, live-status по фейковому heartbeat.

## Файлы среза
файлы: scripts/lib/services/spawn.mjs scripts/lib/services/integrate.mjs scripts/lib/services/live-status.mjs scripts/lib/services/services.test.mjs tasks/services-b.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/services/services.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

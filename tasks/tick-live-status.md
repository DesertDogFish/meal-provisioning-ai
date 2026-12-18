# Задача: связать тик и live-status

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5030
Связка: live-status (k4757) + agents.recordLive (k4796) + тик (k4808, App B v2 п.2).

## Что сделать
1. `scripts/lib/tick.mjs`: шаг 2 App B - `collectAgentStatus` из инфраструктуры (lease heartbeat, журнал/замер, runtime-сессии если доступны) → `applyLiveStatus` с writer-портом `store.agents.recordLive`.
2. Правила: завис (stale) → шаблонный пинг с проверкой ответа регуляркой (без модели); мёртв (dead) → `agent_fail` + retire; running/idle → запись статуса без события.
3. Изоляция: ошибка этого шага → `tick_error`, остальные проверки продолжаются.
4. Тесты на temp-БД с фейковым now/heartbeat: живой агент → запись; завис → пинг; мёртв → agent_fail + retired; ошибка порта → tick_error и другие проверки живы.

## Файлы среза
файлы: scripts/lib/tick.mjs scripts/lib/tick.test.mjs tasks/tick-live-status.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tick.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

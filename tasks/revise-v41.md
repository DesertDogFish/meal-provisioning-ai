# Задача: ревизия влитых срезов под v4.1

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4749
Повод: спека обновлена до v4.1; проверить, что уже влитые срезы ей не противоречат.

## Чек-лист (по одной проверке = дифф + тест)
1. **k4721 (C0) против §O.1**: O.1 - единственный источник формы таблиц. Привести schema.sql к O.1; отклонения из отчёта (payload_json nullable, measurements.card_id/model nullable, rules_version DEFAULT '', нет UNIQUE(position) у columns) - либо исправить, либо оформить waiver с причиной.
2. **k4709 (A) после C0**: поля карточки теперь в схеме - убрать снимок state из events, сохранив контракт ответов; добавить недостающие инструменты App K (pool_show/pool_change, release_*, setting_show/setting_change, epic_stack, flow_event, metric_show, soul_show/soul_insert).
3. **k4711 (тик) по App B v2 и §13.6**: status из cards (не только журнал), live-status агентов из инфраструктуры (last_seen/last_action), бюджет ошибок спавна, purge/prune хранилища, проверка ПР-CI.
4. **k4703 (Соул) по §17.2**: soul_versions (снапшоты) + restore, история версий; права по слоям (владелец - soul_set, оркестратор - вставки; в свой Соул - только по команде владельца).
5. Прогнать guard --strict и store-тесты после каждого пункта.

## Файлы среза
файлы: scripts/lib/store/schema.sql scripts/lib/tools/cards.mjs scripts/lib/tick.mjs scripts/lib/role-soul.mjs tasks/revise-v41.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts (Git-bash в PATH)
- node scripts/guard.mjs --strict

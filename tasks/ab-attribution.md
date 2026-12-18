# Задача: атрибуция A/B в события

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Повод (аудит владельца): events.mjs колонки пишет, queries.mjs по ним считает, effective-settings руку применяет, но spawn/flow-runner/integrate/live-status вызывают events.append без expId, arm, rulesVersion (grep по scripts/lib вне store/tools пуст) → в живых событиях rules_version='', exp_id/arm NULL; k4899 закрыта, а атрибуции нет.

## Что сделать
1. Найти все вызовы events.append/emit вне store/tools (spawn, flow-runner, integrate, live-status, tick) и передать атрибуцию из effective-settings: {expId, arm, rulesVersion}.
2. Один хелпер `attributionContext(settings)` (в store или services), чтобы не разносить поля по вызовам.
3. Проверка: на живом событии после запуска spawn/интеграции в БД есть rules_version и arm (тест на temp-БД с fake settings).
4. queries по рукам (arm a/b) получают непустые выборки - тест на 3 событиях.
5. Не менять контракт O.2: колонки уже есть.

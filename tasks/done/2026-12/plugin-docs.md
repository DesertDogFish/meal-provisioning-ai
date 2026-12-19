# Задача: документация плагина

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: undefined

## Что сделать
1. `skills/dsh-orchestrator/ARCHITECTURE.md`: слои (store → flow-engine/runner → сервисы → инструменты → клиент), границы ответственности, данные (SQLite, один писатель), PTC-песочница, пресет и режим.
2. `skills/dsh-orchestrator/docs/tools.md`: карта всех инструментов оркестратора (App K) - имя, что делает, когда звать, права; сгруппированная таблица.
3. Обновить README (2.0.0): быстрый старт, установка через plugin_manager, режим, где спека и UI-SPEC (ссылки на notes).
4. Проверить, что ссылки на пути реальные (skills/dsh-orchestrator, а не dsh-orchestrator).

## Файлы среза
файлы: skills/dsh-orchestrator/ARCHITECTURE.md skills/dsh-orchestrator/docs/tools.md skills/dsh-orchestrator/README.md tasks/plugin-docs.md

## Проверки
- node skills/dsh-orchestrator/scripts/check.mjs
- node scripts/guard.mjs --strict

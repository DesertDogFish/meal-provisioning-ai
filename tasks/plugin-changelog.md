# Задача: CHANGELOG плагина

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4939

## Что сделать
1. `skills/dsh-orchestrator/CHANGELOG.md`: формат Keep a Changelog.
   - 2.0.0 (2026-12-18): SQLite-store как единственный писатель, флоу-движок с пресетами и attention, flow-runner с receipt-идемпотентностью, сервисы (тик, спавн, integrate, live-status, backup/prune), GitProvider (github/manual), метрики и экспериментальная петля, панель (доска, карточка, метрики, журнал, настройки, Соул), token-auth, preset orchestrator.
   - Раздел «Миграция с 1.x»: мигратор доски и журналов с dry-run, backup, откат; что изменилось для CLI-пользователей.
2. Ссылки на SPEC и UI-SPEC в notes.
3. Проверить, что README ссылается на CHANGELOG.

## Файлы среза
файлы: skills/dsh-orchestrator/CHANGELOG.md skills/dsh-orchestrator/README.md tasks/plugin-changelog.md

## Проверки
- node skills/dsh-orchestrator/scripts/check.mjs
- node scripts/guard.mjs --strict

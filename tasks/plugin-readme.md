# Задача: README плагина

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5070

## Что сделать
1. `dsh-orchestrator/README.md` (короткий, 60-80 строк):
   - что это: плагин-оркестратор проекта meal-provisioning (доска, пул, цикл среза, guard);
   - установка: ссылка на docs/install-plan.md, одна команда для бандла;
   - инструменты: карточки (get/create/move), flow, guard, spawn, timer, integrate, iteration-close, report, board export/import, auth-статус, эксперименты, журнал, отчёт эксперимента, pipeline/review/release, настроечные ключи - таблица «инструмент → что делает»;
   - пресет orchestrator: режим-строка (preset(orchestrator): lead) и что он значит;
   - режимы: orchestrator vs subq (только run_code);
   - где спека: tasks/orchestrator-plugin-epic.md, приёмка: docs/acceptance.md;
   - как проверять: npm test, guard --strict.
2. Не дублировать спеку целиком - ссылки на разделы.
3. guard --strict.

## Файлы среза
файлы: dsh-orchestrator/README.md tasks/plugin-readme.md

## Проверки
- node scripts/guard.mjs --strict

## Заметки

- 2026-12-18 (coder-1at, k5070): целевой путь среза `dsh-orchestrator/README.md` разрешён в
  канон `skills/dsh-orchestrator/README.md` (машина в брифе дала «исправленную строку»;
  `tasks/paths-check.md` - повторяющаяся ошибка пути). Корневой `dsh-orchestrator/` - это
  host-пакет (k5035), новый MD там вне белого списка MD в CI (`skills/docs-sync.md`).
- README: 78 строк - что это, установка (ссылка на `docs/install-plan.md`, команда
  `plugin_manager install_bundle`), таблица инструментов App K, строка режима
  `preset(orchestrator): lead`, режимы orchestrator/subq, спека/приёмка, проверки.
- Проверки: `node skills/dsh-orchestrator/scripts/check.mjs` - 10 ok, exit 0;
  `npm test` - 315 файлов / 2493 теста passed, exit 0; `node scripts/guard.mjs --strict` -
  38 проверок, exit 0; ссылка README `../../docs/install-plan.md` - цель существует.

# Задача: README плагина

Status: REVIEW (генерируется, не править руками)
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

# Задача: flow-engine и runner внутрь пакета

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5777
Эпик: k4618 · tasks/orchestrator-plugin-epic.md §8, §9, Приложение O.3/O.7 · мандат владельца: довести бандл до работающей доски

## Цель
dsh-orchestrator/lib самодостаточен для флоу: движок этапов и runner живут в пакете, импорт не тянет scripts/.

## Что сделать
1. Перенести (скопировать с адаптацией импортов) из scripts/lib:
   - flow-engine/engine.mjs, flow-engine/presets.mjs, flow-engine/validate.mjs и их тест -> dsh-orchestrator/lib/flow-engine/;
   - flow-runner.mjs и его тест -> dsh-orchestrator/lib/flow-runner.mjs / flow-runner.test.mjs.
2. Импорты внутри пакета - только относительные пути lib/ (store, events, settings). Никаких ../../scripts/.
3. Если модуль зависит от ещё не перенесённого (stages.mjs, task-paths.mjs, board.mjs и т.п.): перенести минимально нужное внутрь lib/ ИЛИ описать блокер в отчёте; тянуть scripts/ запрещено.
4. Тесты: node --test; число кейсов не меньше исходных тестов перенесённых модулей.
5. npm pack --dry-run: файлы в составе; grep по dsh-orchestrator/lib: нет импортов из scripts/.
6. index.js не трогать (регистрация flow_event - отдельный срез).

## Файлы среза
dsh-orchestrator/lib/flow-engine/ dsh-orchestrator/lib/flow-runner.mjs dsh-orchestrator/lib/flow-runner.test.mjs tasks/plugin-flow-engine-port.md

## Проверки
- node --test dsh-orchestrator/lib/flow-engine/*.test.mjs dsh-orchestrator/lib/flow-runner.test.mjs
- npm pack --dry-run (в dsh-orchestrator)
- node scripts/guard.mjs --strict

## Не делать
- Не менять index.js, package.json, профиль DSH.
- Не править scripts/ (только чтение-источник).
- Не коммитить в main: работа в своём worktree.

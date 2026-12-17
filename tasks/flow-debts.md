# Задача: флоу-долги по жалобам агентов (17.12)

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4645
C1-путь владельца: без плана; чинить по одному пункту с тестами.

## Пункты (из PROCESS-NOTES, таблица «Проблемы флоу, найденные 17.12»)
1. **#16 untracked в worktree блокируют sync/снимок.** `worktree.mjs sync` сейчас падает на чужом untracked-файле. Нужно: не терять файл, но не блокироваться - парковать в `tmp/parked/<имя>` с сообщением, затем sync; либо флаг `--keep-untracked`. Чужой tracked-файл не трогать.
2. **#17 карточка после сдачи остаётся в In Progress.** `slice.mjs commit` (или `flow report`) переводит карточку в Review и закрывает замер? Осторожно: замер закрывает оркестратор. Минимум: кодеру одна команда `node scripts/slice.mjs handoff --card <id>` (перевод в Review + напоминание закрыть замер), либо `flow report` делает move.
3. **#18 guard в worktree красный из чужих карточек.** Различать «чужой долг» (карточка/журнал, которых нет в этом worktree или чужая итерация) - печатать предупреждением, не exit 1 при `--worktree`-режиме; своё - по-прежнему блокировать.
4. **#19 stage-секунды на глаз.** agent-timer: этап пишет start/end таймстемп (или agent-timer stage --start), finish считает из них, а не из `--sec` самооценки; старые записи читаются.
5. **#20 автосписок файлов среза.** slice/integrate: список файлов карточки дополняется из `git diff --name-only` относительно ветки пула, чтобы integrate не отказывал по неполному списку (H93).

## Правила
- Один пункт = один дифф + тест; не смешивать.
- guard не ослаблять без пункта 3-обоснования в файле.
- `--no-verify` не использовать.

## Файлы среза
файлы: scripts/worktree.mjs scripts/slice.mjs scripts/guard.mjs scripts/agent-timer.mjs scripts/integrate.mjs tasks/flow-debts.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/worktree.test.mjs scripts/slice.test.mjs scripts/guard.test.mjs scripts/agent-timer.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

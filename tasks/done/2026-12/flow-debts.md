# Задача: флоу-долги по жалобам агентов (17.12)

Status: REVIEW (генерируется, не править руками)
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
файлы: scripts/worktree.mjs scripts/slice.mjs scripts/guard.mjs scripts/agent-timer.mjs scripts/integrate.mjs scripts/worktree.test.mjs scripts/slice.test.mjs scripts/guard.test.mjs scripts/agent-timer.test.mjs scripts/integrate.test.mjs tasks/flow-debts.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/worktree.test.mjs scripts/slice.test.mjs scripts/guard.test.mjs scripts/agent-timer.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Результаты (17.12, coder-2h, ветка coder-2)

Пять пунктов - пять отдельных диффов с тестами; ничего не смешано.

1. **#16 untracked в worktree** - `scripts/worktree.mjs` (sync, строка ~360): untracked из `git status --porcelain -z`
   (имена с пробелами/кириллицей не ломаются) паркуются в `tmp/parked/<ISO>/<путь>` с сообщением и
   подсказкой возврата, затем идёт fetch/merge; `--keep-untracked` оставляет файлы на месте.
   Tracked-правки по-прежнему отказ (code 2) - чужой tracked-файл не трогается.
   Тесты: 2 новых, старый кейс отказа переведён с untracked на tracked (`scripts/worktree.test.mjs`).
2. **#17 карточка после сдачи** - `scripts/slice.mjs handoff --card <id> [--agent <имя>]` (~325):
   требует коммит среза (или `--commit`), переводит карточку в колонку Review по её названию
   (не по номеру c3), идемпотентно; печатает напоминание, что замер закрывает оркестратор.
   Замер НЕ закрывается - это шаг оркестратора. Тесты: 2 (`scripts/slice.test.mjs`).
3. **#19 stage-секунды на глаз** - `scripts/agent-timer.mjs`: `stage --start` пишет маркер
   `kind: stage-start` (~385); завершение этапа считает `sec` из таймстемпов (`start_ts → ts`), а `--sec`
   при открытом старте игнорируется с предупреждением; `finish` считает `stage_min`/`blocked_min`
   через `stageSeconds` (~205; таймстемпы, иначе старый `sec`). Старые записи без `start_ts` читаются как раньше.
   Тесты: 2 (`scripts/agent-timer.test.mjs`).
4. **#18 чужой guard** - `scripts/guard.mjs` (~69, 85, 111): режим `--worktree` (в linked worktree включается сам,
   флаг - принудительно). Своё = карточка lease этого дерева, dispatch владельца, открытый замер с этим
   worktree. Проблема с атрибуцией (k-id, агент, файл задачи) целиком не про свои карточки уходит в
   секцию «Чужой долг» и НЕ влияет на exit code; без атрибуции или с моей карточкой - блокирует как раньше.
   `--json` отдаёт `foreign`.
   **Обоснование (правило «guard не ослаблять»):** понижается только чужой долг, который кодер физически
   не может починить из своего worktree (доска и журналы читаются из главного checkout); собственные
   нарушения, неатрибутированные проверки и все пороги остаются блокирующими, сами правила не менялись.
   Живой пример: до правки `guard --strict` в этом worktree был красным из-за k4612 (чужой незакрытый
   замер), после - exit 0, k4612 в предупреждениях. Тесты: 2 (`scripts/guard.test.mjs`).
5. **#20 автосписок файлов** - `scripts/integrate.mjs` (~56): список «файлы:» дополняется фактическим
   `git diff --name-only` ветки среза, дополнение печатается, `--force-reason` больше не нужен.
   `scripts/slice.mjs commit` подсказывает дописать внесписочные файлы в задачу.
   Тесты: 2 (`scripts/integrate.test.mjs`, новый файл).

### Проверки (числа)
- `npx vitest run --config vitest.scripts.config.ts scripts/worktree.test.mjs scripts/slice.test.mjs scripts/guard.test.mjs scripts/agent-timer.test.mjs scripts/integrate.test.mjs` → 5 файлов, **132 passed / 0 failed**.
- `node scripts/guard.mjs --strict` → **exit 0** (в worktree; k4612 - чужой долг, предупреждение).
- `npm run typecheck:all` → **exit 0**; `npx eslint` по 10 изменённым файлам → **exit 0**.
- Не проверял: `npm run test` (фронтовый набор) - правки только в scripts/, срез покрыт scripts-набором; UI и бэкенд не менялись.

### Теория для проверки
- наблюдал: integrate отказывал по «файлы вне списка» 2 раза за 5 итераций 346-350, guard в worktree давал ложный красный кодеру 3 раза (заметки большого ретро).
- объясняет: список файлов карточки ведётся вручную и отстаёт от фактического среза; worktree читает доску и журналы главного checkout, поэтому чужие незакрытые карточки выглядят его собственным долгом.
- как проверить: H93 - на 10 следующих срезах 0 отказов integrate по «файлы вне списка»; мерить по выводу integrate и счётчику отказов в журнале итераций, порог 0.
- если подтвердится: ручной список остаётся записью для ревью, а не гейтом; guard --strict в worktree зелёный при чужом долге.

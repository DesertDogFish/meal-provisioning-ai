# Задача: мастер-выключатель обходов

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4599
Владелец 17.12: «надо сделать так, чтобы обходы не работали, если настройка говорит обходы выключены».

## Проблема
`scripts/lib/owner-approval.mjs` читает источники с приоритетом `--owner-ok` > карточка в `tmp/owner-approvals.json` > `process-config.ownerApprovals`. Глобальная настройка `enabled` влияет только на третий источник: при `enabled:false` цитата `--owner-ok` всё равно принимается. То есть настройка «выключено» ничего не выключает.

## Что сделать
1. `findOwnerApproval`: если `ownerApprovals.enabled === false` - вернуть `{ ok:false, reason:'обходы выключены настройкой ownerApprovals' }` и НЕ смотреть `--owner-ok`/`tmp`. Если `enabled ===true` - прежний приоритет.
2. Потребители (`iteration-close.mjs`, `spawn-guard.mjs` для lease-force) печатают эту причину и отказывают так же, как без разрешения.
3. Явное исключение не нужно: без enabled обходов нет, ошибка говорит, что включить (`process-config → ownerApprovals.enabled` или `owner-approve add`).
4. Тесты: enabled:false + --owner-ok → отказ; enabled:false + tmp-запись → отказ; enabled:true + --owner-ok → проходит; enabled:true + tmp → проходит; приоритет источников при true сохранён.
5. Не ослаблять: при enabled:true поведение прежнее; прочие гейты не трогать.

## Файлы среза
файлы: scripts/lib/owner-approval.mjs scripts/owner-approve.test.mjs scripts/iteration-close.mjs scripts/spawn-guard.mjs scripts/iteration-close.test.mjs tasks/bypass-master-switch.md
- Кодер: scripts/iteration-close.test.mjs добавлен в срез, потому что фикстуры копируют scripts/process-config.json (enabled:false) и без правки старые тесты с --owner-ok перестали бы проверять своё поведение.

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/owner-approve.test.mjs scripts/iteration-close.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
- Проба: iteration-close --no-hypothesis без H при enabled:false → отказ с причиной

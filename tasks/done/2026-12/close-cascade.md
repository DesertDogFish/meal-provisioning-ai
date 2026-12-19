# Задача: закрытие карточки - один вызов без каскада

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: сессия оркестратора 16.12 - каскад повторялся трижды: лимит Done -> удаление карточки -> устаревшие tmp/dispatch-*.json -> красный guard -> ручная чистка.

## Проблема
1. При лимите Done (doneLimit) закрытие новой карточки требует удалить старую и потом вручную чистить хвосты.
2. guard считает мусором tmp/dispatch-*.json карточек, которых уже нет на доске.
3. guard считает «потерей карточки» удаление из Done: транзакция last-good не обновляется.

## Что сделать (решение владельца, 16.12.2026: делать (а))
- (а) авто-ротация Done в `card.mjs close`: если Done на лимите - удалить старейшую карточку и её хвосты (tmp/dispatch-<agent>.json и т.п.) тем же вызовом, без отдельного шага.
- guard: dispatch-файл карточки, которой нет на доске, - мусор, не проблема (удалять молча или игнорировать).
- guard: карточка, удалённая из Done, не считается потерей (detectLoss сверяет только живые колонки, а не Done).
- Всё внутри одного вызова `card.mjs close`, а не отдельными шагами оркестратора.

## Файлы среза
файлы: scripts/card.mjs scripts/guard.mjs scripts/lib/board.mjs scripts/lib/board-loss.mjs scripts/card.test.mjs scripts/guard-board.test.mjs tasks/close-cascade.md

## Проверки
- `node scripts/card.mjs close --card <id> --dry-run` при полном Done: план «удалить kXXX + dispatch-хвосты».
- Тест: Done 15 -> close -> Done 15, старейшая удалена, её dispatch удалён, guard чист.
- guard не красит удалённую из Done карточку как потерю.
- `npx vitest run --config vitest.scripts.config.ts` по затронутым; guard --strict; eslint.
- Правка guard.mjs - обязательна независимая ревью.

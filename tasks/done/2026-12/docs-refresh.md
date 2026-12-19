# Задача: обновить доки состояния

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5062

## Что сделать
1. `D:/Study/Code/meal-provisioning-notes/STATUS.md`: обновить числа (доска, Review, Done > 15, store, cutover-check) и список «в работе / осталось» по факту; устаревшее убрать.
2. `docs/dashboard.md`: сверить с текущим guard/метриками (если файл содержит устаревшие числа - обновить).
3. Источник только фактическое состояние: доска, metrics-log, git log origin/dev, cutover-check. Что не проверено - «не проверял».
4. Держать коротко: одна страница.

## Файлы среза
файлы: D:/Study/Code/meal-provisioning-notes/STATUS.md docs/dashboard.md tasks/docs-refresh.md

## Проверки
- node scripts/guard.mjs --strict (docs/dashboard.md - маркер и свежесть)
## Результаты (2026-12-18, k5062, coder-3as)
- `D:/Study/Code/meal-provisioning-notes/STATUS.md` переписан по снимку 07:22 MSK: доска 150 карточек (Triage 8 / Todo 14 / In Progress 2 / Review 112 / Done 14, открыто 136), store - 38 карточек в `.dsh/orchestrator.db` против 150 на доске (settings пуст), `cutover-check` - «НЕ ГОТОВО» (3 fail, 1 warn), `guard --strict` - чисто (39 проверок).
- `docs/dashboard.md` не менял: сгенерирован 2026-12-18 07:02, `guard --strict` даёт «маркер, свежесть и содержимое» ✓; файл генерируемый, ручные правки запрещены. Если нужна регенерация - `node scripts/dashboard.mjs --write`.
- Проверки: `node scripts/guard.mjs --strict` - exit 0, 39 проверок, 0 проблем (1 предупреждение: tmp старше 24 ч); `node scripts/cutover-check.mjs` - exit 1, «НЕ ГОТОВО» (нет migration.complete, нет migration.counts, старая панель пишет доску; warn: CI старше суток).
- Не проверял: влитость каждой Review-карточки в origin/dev (только приблизительная сверка по номеру карточки в сообщениях коммитов: 110 из 112), установлен ли плагин в профиль DSH, реальный CI на HEAD.

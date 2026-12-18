# Задача: обновить доки состояния

Status: READY (генерируется, не править руками)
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

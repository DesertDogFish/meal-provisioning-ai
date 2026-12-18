# Задача: практики - promote-all и кандидаты

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4916
Повод: docs/practices.md у бюджета 18 КБ; кодеры не могли дописать кандидатов (k4796, k4859, k4872, k4875, k4889, k4899, k4903...). Бюджет - scripts/process-budget.json.

## Что сделать
1. `node scripts/practices.mjs list` и `promote-all` - посмотреть очередь кандидатов.
2. Собрать строки-кандидаты из отчётов: grep «Кандидат в практики» по tmp/report-*.md за последние срезы.
3. Добавить самые ценные (не дублируя), вытеснив устаревшие/повторяющиеся (promote-all делает вытеснение по лимиту).
4. Если после этого бюджет красный - либо сократить формулировки до одной строки, либо зафиксировать новую цену в process-budget.json С ПРИЧИНОЙ (сколько практик реально используется).
5. guard --strict зелёный; docs/practices.md не превышает бюджет.

## Файлы среза
файлы: docs/practices.md scripts/process-budget.json tasks/practices-promote.md

## Проверки
- node scripts/practices.mjs list
- node scripts/guard.mjs --strict

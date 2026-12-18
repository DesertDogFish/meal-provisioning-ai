# Задача: hypotheses.mjs - TypeError на мёртвой гипотезе

Status: TRIAGE (генерируется, не править руками)
Created: 2026-12-15
Карточка: k4048

## Проблема
15.12.2026: `node scripts/hypotheses.mjs` на реестре с H79 (n=0, без наблюдений) падает:
`TypeError: Cannot read properties of undefined (reading 'padEnd')` в scripts/hypotheses.mjs:192 (`r.lastObs.padEnd`).
Приборная панель гипотез недоступна именно тогда, когда есть мёртвая H - то есть в худшем случае. `--sync`/JSON-кэш тоже не проверить.

## Что сделать
1. Защитить вывод: lastObs/deadline/idle могут быть undefined (новая H без наблюдений) - печатать «-»/«ни разу» вместо падения.
2. Тест на реестр с H без наблюдений.

## Проверки
- `node scripts/hypotheses.mjs` exit 0 на реестре с мёртвой H.

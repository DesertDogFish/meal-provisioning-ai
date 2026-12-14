# Задача: дублирование 4.09% > бюджета 4.01%

Status: IN_PROGRESS
Created: 2026-12-14
Источник: гейт dup-budget при коммите 14.12.2026.

## Проблема
`node scripts/dup-budget.mjs`: факт {"clones":327,"lines":4197,"percentage":4.09}, бюджет {"percentage":4.01,"clones":300,"lines":3898}. Рост пришёл из backend-кода k3059 после мержа, не из process-правок.

## Что сделать
- прогнать jscpd по backend и найти топ-клоны (tmp/jscpd-report/jscpd-report.json);
- вынести общее в хелпер в границах слоёв (ADR 18), бюджет не поднимать;
- если клон оправдан - записать обоснование в задачу и решить с владельцем.

## Приёмка
- `node scripts/dup-budget.mjs` exit 0;
- тесты бэкенда зелёные.

## Файлы среза
файлы: backend/src tasks/dup-budget-over.md

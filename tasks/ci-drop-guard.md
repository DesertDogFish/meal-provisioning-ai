# Задача: убрать шаг guard --strict --ci из CI process-guard

Status: READY
Created: 2026-12-16
Источник: прямое указание владельца 16.12.2026 («убери гварда из CI процесса»)

## Что сделать
- .github/workflows/ci.yml: убрать шаг `guard --strict --ci` из job'а process-guard (остальные шаги job'а: drift, iterations, board schema, tools-map, test:scripts - оставить).
- Локальные гейты не трогать: pre-commit guard, iteration-close guard --strict, spawn-guard остаются.
- Причина убирания: владелец считает CI-шаг guard источником шума; локальные хуки дублируют проверку.

## Проверки
- node scripts/guard.mjs --strict (локально) - без изменений.
- YAML валиден: npx yaml-lint или node -e парсинг .github/workflows/ci.yml.
- Ревьюер обязателен (правка процессного гейта) с approve в tasks/reviews.jsonl.

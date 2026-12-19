# Задача: журнал экспериментов

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5047
Источник: tasks/orchestrator-plugin-epic.md §15.7 (журнал experiments.jsonl + дашборд).

## Что сделать
1. `scripts/lib/experiments/journal.mjs`:
   - `appendResult({ id, ruleId, decision, effectPct, ci, nCards, nEvents, startedAt, stoppedAt, reason })` → строка JSONL в tasks/experiments.jsonl (одна строка на решение, атомарная дозапись);
   - `summary()` → { running, adopted, reverted, extended, setAside, errors } и эффект по правилам.
2. Команда `scripts/experiments-report.mjs`: читает журнал, печатает таблицу решений и средний эффект принятых; --json.
3. Validation схемы строки (обязательные поля, типы), дубликат id - отказ.
4. Тесты: append/summary/report, дубликат, битая строка в журнале - пропуск с предупреждением.

## Файлы среза
файлы: scripts/lib/experiments/journal.mjs scripts/lib/experiments/journal.test.mjs scripts/experiments-report.mjs tasks/experiments-journal.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/experiments/journal.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

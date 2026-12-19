# Задача: Evaluate → журнал

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5055
Связка: evaluate.mjs (k4739) + journal.mjs (k5047).

## Что сделать
1. В `scripts/lib/experiments/evaluate.mjs`: после решения (adopt|revert|extend|set_aside) вызывать `journal.appendResult({...})` с полями из ExperimentEvaluation (id, ruleId, decision, effectPct, ci, nCards, nEvents, startedAt, stoppedAt, reason), кроме extend без stoppedAt.
2. Ошибка журнала не теряет решение: поймать, вернуть решение + warning (не падать посреди apply).
3. `applyDecision` идемпотентен: повтор того же решения не дублирует строку (journal отказывает по id).
4. Тесты: adopt пишет строку, extend без stoppedAt не пишет (или пишет со статусом running), повтор не дублирует, ошибка журнала → решение возвращено с warning, отчёт experiments-report видит запись.

## Файлы среза
файлы: scripts/lib/experiments/evaluate.mjs scripts/lib/experiments/evaluate-journal.test.mjs tasks/evaluate-journal.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/experiments/evaluate-journal.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

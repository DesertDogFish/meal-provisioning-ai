# Задача: B3 - экспериментальная петля

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4739
Источник: tasks/orchestrator-plugin-epic.md §15 (и §14 метрики), Приложение O (контракты). Прочитать самому.

## Что сделать
1. `scripts/lib/metrics/queries.mjs`: метрики из events/measurements по SQL (§14.1): integrate_refusal_rate, rework_rate, guard_hits[rule], ci_red+MTTR, agent_churn, start_lag, queue_time, provider_errors. Каждая функция → { value, n, ci } (bootstrap по карточкам).
2. `scripts/lib/experiments/pain.mjs`: pain = value × weight × (1 + uncertainty); веса из settings.experiments.painWeights.
3. `scripts/lib/experiments/bandit.mjs`: Thompson sampling по рычагам, score = P(эффект>0) × E|эффект| / стоимость; не более 2 одновременно.
4. `scripts/lib/experiments/arm.mjs`: arm = hash(cardId + expId) % 2, стратификация по типу карточки.
5. `scripts/lib/experiments/evaluate.mjs`: кластерный bootstrap по карточкам, 95% CI, решение adopt|revert|extend по зафиксированному правилу и n_stop.
6. `scripts/lib/experiments/effective-settings.mjs`: эффективные настройки с учётом активного эксперимента (флаг рычага).
7. Тесты: событие → рука → bootstrap → adopt/revert на синтетике; провал A/B откатывает флаг; пересечение нуля → extend.

## Файлы среза
файлы: scripts/lib/metrics/queries.mjs scripts/lib/experiments/pain.mjs scripts/lib/experiments/bandit.mjs scripts/lib/experiments/arm.mjs scripts/lib/experiments/evaluate.mjs scripts/lib/experiments/effective-settings.mjs scripts/lib/experiments/experiments.test.mjs tasks/experiment-loop.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/experiments/experiments.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

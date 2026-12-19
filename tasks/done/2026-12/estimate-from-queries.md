# Задача: эстимация из queries.mjs

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4883
Источник: tasks/orchestrator-plugin-epic.md §14.3, §15.1; scripts/lib/metrics/queries.mjs (k4739).

## Что сделать
1. `scripts/lib/estimate/from-queries.mjs`: `estimateFor({ store, complexity, model, type })` → { medianMin, p90Min, n, level } - берёт медиану stage-работы из queries.mjs, группирует по C×модель, деградирует C×модель → C → глобальный; печатает уровень доверия (как k4595).
2. `scripts/agent-timer.mjs start`: прогноз брать из from-queries, если БД доступна и есть n >= порога (5), иначе старый путь (совместимость).
3. Замеры с «разгоном» (bootstrap/other > 50% total) не входят в медиану.
4. Тесты: фикстура БД → прогноз по группе, деградация, отсев разгона, совместимость со старым путём.

## Файлы среза
файлы: scripts/lib/estimate/from-queries.mjs scripts/lib/estimate/from-queries.test.mjs scripts/agent-timer.mjs tasks/estimate-from-queries.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/estimate/from-queries.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

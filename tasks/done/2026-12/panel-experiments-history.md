# Задача: история экспериментов в панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5058
Связка: Experiments.tsx (k4931) + journal/experiments-report (k5047).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. `src/api/experimentsHistory.ts`: чтение журнала экспериментов через инструмент (mock до бэкенда): строки {id, ruleId, decision, effectPct, ci, nCards, stoppedAt}, сводка {adopted, reverted, extended, avgEffect}.
2. В Experiments.tsx: блок «История решений» - таблица (правило, решение-чип, эффект с CI, карточек, дата), фильтр по решению, пустое состояние «Решений пока нет», ошибка с «Повторить».
3. Средний эффект принятых - KPI в шапке блока.
4. Тесты: рендер истории, фильтр, пусто, ошибка, KPI.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/experimentsHistory.ts provisions/orchestrator-panel-app/src/screens/ExperimentsHistory.test.tsx provisions/orchestrator-panel-app/src/screens/Experiments.tsx tasks/panel-experiments-history.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

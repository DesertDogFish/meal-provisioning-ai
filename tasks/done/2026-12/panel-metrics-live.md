# Задача: живой экран «Метрики»

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5213
Связка: metrics-report (scripts) + S3 панели.

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. `src/api/metrics.ts`: типы IterationRow {cardId, date, durationMin, files, lines, gates, model, kind, empty}, MetricsSummary {iterations, medianMin, k, emptyCount, byKind}, контракт metrics_report с мок-транспортом (снимок из реальных чисел последних итераций).
2. Экран Metrics: KPI-ряд, таблица итераций (сортировка, фильтр по типу/модели, пустые помечены), sparkline длительности (inline SVG), «обновить», empty/error/skeleton.
3. Не переписывать сырые экраны владельца.
4. Тесты: KPI, таблица, фильтр, пустые помечены, sparkline рисуется, пусто, ошибка.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/metrics.ts provisions/orchestrator-panel-app/src/screens/Metrics.tsx provisions/orchestrator-panel-app/src/screens/Metrics.test.tsx tasks/panel-metrics-live.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

# Задача: пустые замеры

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4982
Повод: десятки пустых замеров 0.1-0.3 мин (перенос потока: модель/worktree заняты). Они попадают в медианы и k как «мгновенные задачи» и портят калибровку.

## Что сделать
1. `scripts/lib/measure-empty.mjs`: `isEmptyMeasure(m)` - true если длительность < 60 с И нет содержательных этапов (только other/bootstrap без implement/study/tests/report).
2. `metrics-report.mjs`, `estimate-calibration.mjs`, `from-queries.mjs`: исключать пустые замеры (и печатать число исключённых).
3. `agent-timer.mjs finish`: для пустых замеров писать в журнал `empty: true` (или stage other с пометкой), чтобы их было видно.
4. Тесты: пустой замер исключён из медианы/k, содержательный 0.5-мин (с tests) - нет; отчёт печатает счётчик исключённых.

## Файлы среза
файлы: scripts/lib/measure-empty.mjs scripts/lib/measure-empty.test.mjs scripts/metrics-report.mjs scripts/lib/estimate-calibration.mjs scripts/lib/estimate/from-queries.mjs tasks/empty-measures.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/measure-empty.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

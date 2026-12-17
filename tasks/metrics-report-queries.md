# Задача: metrics-report на queries.mjs

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4903
Повод: P11 «одно правило - один владелец»: SQL метрик теперь в scripts/lib/metrics/queries.mjs (k4739), а metrics-report.mjs считает по-своему.

## Что сделать
1. `scripts/metrics-report.mjs`: агрегаты (медианы, перцентили, этапы, калибровка) брать из queries.mjs; собственный SQL удалить.
2. Вывод отчёта не меняется (те же секции и числа на той же фикстуре) - сравнить до/после.
3. Тест: фикстура БД → отчёт содержит те же числа, что queries (не дублировать ожидания вручную).
4. Если queries не умеет нужный агрегат - добавить туда (один владелец), не оставлять копию в отчёте.

## Файлы среза
файлы: scripts/metrics-report.mjs scripts/lib/metrics/queries.mjs scripts/metrics-report.test.mjs tasks/metrics-report-queries.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/metrics-report.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

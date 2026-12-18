# Задача: metrics-report на queries.mjs

Status: REVIEW (генерируется, не править руками)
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

## Заметки

### 2026-12-18 · coder-3ae (C2, режим code)
Вердикт: сделано. metrics-report больше не держит свою статистику: медиана и p90 берутся из
`scripts/lib/metrics/queries.mjs`, недостающий агрегат (перцентиль методом ближайшего ранга)
добавлен туда.

- Премиса «убрать дублирующий SQL» не подтвердилась: `git log -S "SELECT" -- scripts/metrics-report.mjs`
  пуст, SQL в отчёте не было. Реальный дубль - статистика: своя `median` и `p90` против
  `median`/`percentile` в queries.
- `p90` нельзя было молча заменить на `percentile`: на реальном журнале nearest-rank = 43,
  интерполяция = 42.5 (n=196 карточек). Поэтому в queries добавлен `nearestRankPercentile`,
  и вывод отчёта не изменился.
- Этапы и калибровка в queries не переносились: калибровка уже имеет владельца
  (`scripts/lib/estimate-calibration.mjs`), разбор этапов - домен отчёта, а не DB-метрик.
- Вывод до/после на фикстуре реальных журналов: JSON идентичен (30 769 символов), текст
  идентичен (2 400 символов).
- Числа: targeted 12/12; связанные потребители 81/81 (guard-board 3, guard-git 26,
  worktree-journal 6, experiments 46); eslint 0; typecheck-scope - свой срез пуст.
- guard --strict: до коммита красный только на «карточка ссылается на незакоммиченный файл
  задачи» - это сам файл среза, он входит в коммит.

Отчёт: tmp/report-k4903.md
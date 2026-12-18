# Задача: авто-ротация журналов в тике

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5103
Повод: в цикле 4+ раза guard блокировал закрытие из-за бюджета metrics-raw/retro-log/improvement-cycle, и я ротировал вручную.

## Что сделать
1. `scripts/lib/tick.mjs`: шаг `rotateJournals` - для каждого журнала из process-budget (metrics-raw.jsonl, retro-log.md, improvement-cycle.md, metrics-log.md):
   - если размер > бюджета: `rotate-journal --apply` с keep из process-budget.json;
   - запись в журнал событий о ротации (сколько записей перенесено, куда);
   - ошибка ротации → tick_error, остальные журналы продолжаются.
2. Не ротировать, пока идёт итерация (есть открытый замер) - ротация в середине может разрезать запись: пропускать с reason.
3. Тест: журнал сверх бюджета → ротирован, запись целая; в норме → нет; открытый замер → пропуск; ошибка → tick_error.

## Файлы среза
файлы: scripts/lib/tick.mjs scripts/lib/tick.test.mjs tasks/tick-rotate.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tick.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

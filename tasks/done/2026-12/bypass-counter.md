# Задача: счётчик обходов

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4919
Повод: критерий 5 §19 «ускорители живут 5 итераций без ручных обходов» - нужен измеритель, а не ощущение.

## Что сделать
1. `scripts/bypass-count.mjs`:
   - читает tasks/retro-log.md, tasks/metrics-log.md, tasks/improvement-cycle.md за последние N итераций (по умолчанию 20, --since номер);
   - считает вхождения маркеров: «обход», «owner-ok», «stages-na», «force-reason», «no-verify», «ownerApprovals»;
   - выводит таблицу по маркеру с числами и итерациями, где встречалось; `--json`;
   - exit 1 при любом маркере в последних 5 итерациях (критерий не выполнен), иначе 0.
2. Тест на фикстурных журналах: маркеры в окне/вне окна, порог 5, --json.
3. Добавить в guard-api как команду отчёта (не в guard).

## Файлы среза
файлы: scripts/bypass-count.mjs scripts/bypass-count.test.mjs tasks/bypass-counter.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/bypass-count.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

# Задача: счётчик обходов

Status: READY (генерируется, не править руками)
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
файлы: scripts/bypass-count.mjs scripts/bypass-count.test.mjs scripts/guard-api.mjs tasks/bypass-counter.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/bypass-count.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки

[BOARD] coder-1af, 2026-12-18 (ветка coder-1): реализовано.
- scripts/bypass-count.mjs: окно итераций (--window N, по умолчанию 20; --since N перекрывает), маркеры
  обход/owner-ok/stages-na/force-reason/no-verify/ownerApprovals по трём журналам, таблица, --json,
  exit 1 при любом маркере в последних 5 итерациях окна.
- scripts/bypass-count.test.mjs: фикстурные журналы - маркеры в окне/вне окна, порог 5, --since, --window,
  --json, код 1, код 2 без ретро, привязка метрик по карточке и позицией, цикл улучшений по заголовку раздела,
  подкоманда guard-api bypass. Прогон: 13 passed.
- scripts/guard-api.mjs: подкоманда bypass (команда отчёта, не правило guard), код возврата - счётчика.
  Файл добавлен в «файлы:» этого файла задачи: без него slice-коммит молча отрезал бы часть среза (k4614).

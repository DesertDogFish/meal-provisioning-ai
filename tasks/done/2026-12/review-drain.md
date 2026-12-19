# Задача: разгрузить Review

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5024
Повод: STATUS (k4994) - 98 карточек в Review, и все 98 уже влиты в origin/dev, но не закрыты в Done.

## Что сделать
1. `scripts/review-drain.mjs` (read-only отчёт, --json):
   - читает карточки в Review из доски;
   - для каждой: есть ли коммит в `origin/dev` (`git log origin/dev --oneline --grep=<k-id>`), есть ли approve в tasks/reviews.jsonl, закрыта ли итерация (tasks/metrics-log.md), есть ли комментарий-доказательство;
   - классификация: ГОТОВО К ЗАКРЫТИЮ / ЖДЁТ ИТЕРАЦИИ / ЖДЁТ РЕВЬЮ / БЕЗ КОДА;
   - печатает таблицу и итог: сколько можно закрыть, что блокирует.
2. Не закрывать карточки сам: только отчёт + команда для массового закрытия (`--close` с явным списком и confirm).
3. Тест на фикстуре: карточка в dev+review+итерация → готово; без мержа → без кода; без ревью → ждёт ревью.

## Файлы среза
файлы: scripts/review-drain.mjs scripts/review-drain.test.mjs tasks/review-drain.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/review-drain.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

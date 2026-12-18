# Задача: e2e новых маршрутов

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5109

## Что сделать
1. В `provisions/orchestrator-panel-app/e2e/panel.spec.ts` добавить маршруты /agents и /review-queue (или как назван экран k5096):
   - страница открывается, основной элемент виден;
   - активный таб в шапке соответствует маршруту (data-active);
   - 0 console-error и pageerror;
   - фильтр статуса/класса работает (клик по чипу меняет число строк).
2. Если экрана ещё нет в dev (k5096 не влит) - пропустить его через test.skip с причиной, не падать.
3. Прогнать npx playwright test.

## Файлы среза
файлы: provisions/orchestrator-panel-app/e2e/panel.spec.ts tasks/e2e-new-routes.md

## Проверки
- npx playwright test (в provisions/orchestrator-panel-app)

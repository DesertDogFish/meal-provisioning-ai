# Задача: Triage-разбор в панели

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5265
Источник: tasks/orchestrator-plugin-epic.md §18 (поток карточки Triage → Todo: разбор оркестратора).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. api triage: типы {cardId, estimate C1..C5, streams: {id, model, count}[], children: [{title, note, estimate}], rationale}; контракт card_triage_plan (read) и card_triage_apply (write) с мок-транспортом.
2. В Triage-флайауте форма: сложность-селектор C1-C5 с подсказкой прогноза (минуты), распределение потоков (сколько кодеров/ревьюеров, по моделям), декомпозиция - список дочерних карточек (добавить/удалить, заголовок+кратко+оценка), обоснование (textarea), «Применить разбор» (переводит в Todo) и «Оставить в Triage» (с причиной).
3. Валидация: оценка обязательна, дочерние не пустые, сумма потоков ≤ WIP.
4. loading/error/empty по StateView; сырые экраны владельца не переписывать.
5. Тесты: рендер формы, оценка обязательна, добавление/удаление дочерней, применение переводит в Todo, оставить с причиной, ошибка сервера, сумма потоков > WIP отклоняется.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/triage.ts provisions/orchestrator-panel-app/src/components/TriageFlyout.tsx provisions/orchestrator-panel-app/src/components/TriageFlyout.test.tsx tasks/panel-triage.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

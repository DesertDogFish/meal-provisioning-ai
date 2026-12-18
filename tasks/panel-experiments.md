# Задача: секция экспериментов в панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4931
Источник: UI-SPEC S4/S6 (после v1.2), tasks/orchestrator-plugin-epic.md §15.

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. S4 «Эксперименты»: карточки идущих (рычаг, метрика, рука A/B, n на руку, CI эффекта, n_stop, прогресс), принятые (эффект % и решение), откаченные (причина), бюджет ошибок (доля неблагоприятных исходов и порог).
2. Кнопки: «Запустить эксперимент» (выбор рычага из списка §15.3), «Остановить» с причиной, «Посмотреть историю» (журнал экспериментов).
3. S6 «Эксперименты» в настройках: веса боли (painWeights), maxConcurrent, n_stop карточек/событий, kill-критерий - с валидацией.
4. Состояния: loading/empty («Экспериментов нет»)/error; данные через src/api/tools (моки при отсутствии бэкенда).
5. Тесты компонентов: рендер идущего с CI, пусто, запуск/остановка вызывают инструменты, невалидные веса блокируют Save.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/screens/Experiments.tsx provisions/orchestrator-panel-app/src/screens/Experiments.test.tsx provisions/orchestrator-panel-app/src/api/experiments.ts tasks/panel-experiments.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

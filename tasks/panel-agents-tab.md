# Задача: таб /agents и дубли key

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5093
Найдено в k5088: маршрут /agents есть, ссылки в шапке нет; в StateView дублирующиеся React-key.

## Что сделать
1. ShellHeader.tsx: добавить навигационный таб «Агенты» (/agents) рядом с доской; активный таб определяется по location.
2. StateView.tsx: убрать дубли key у скелетона (индекс в key или стабильный id).
3. Тесты: таб ведёт на /agents и активен; StateView рендерится без warning о дублях (проверка через console.error spy).

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/components/ShellHeader.tsx provisions/orchestrator-panel-app/src/api/StateView.tsx provisions/orchestrator-panel-app/src/screens/Agents.test.tsx provisions/orchestrator-panel-app/src/App.test.tsx provisions/orchestrator-panel-app/src/styles/app.css provisions/orchestrator-panel-app/src/styles/components.css tasks/panel-agents-tab.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

## Заметки
- 2026-12-18 coder-1av: StateView.tsx живёт в src/api/, а не в src/components/ (машинный снимок брифа исправил путь) - правка там.
- Сделано: таб «Агенты» (/agents) в ShellHeader рядом с «Доской», activeTab знает /agents; скелетон StateView получает key с индексом строки (ширины повторяются у table-варианта).
- Файлы сверх исходного списка: App.test.tsx (точный список табов в тесте), styles/app.css и styles/components.css (селектор активного таба: без него data-active="agents" не даёт визуального активного состояния). Причина - требование «активный таб» не выполнить иначе.
- Тесты: Agents.test.tsx - таб из /board ведёт на /agents и активен, прямой /agents активен, скелетон без warning о дублях (console.error spy). RED: 3 failed / 11 passed; GREEN: 14 passed. Полный набор панели: 26 файлов / 215 тестов passed, warning о дублях 0.
- Проверки: npx vitest run (панель) 215 passed; npm run build (панель) OK; npm run typecheck:all OK; guard --strict 39 проверок OK; корневой npm run test 315 файлов / 2493 passed.
- Работа в worktree D:/Study/Code/wt-coder-1, ветка coder-1. Перед срезом ветка была на 5 коммитов позади dev (маршрута /agents ещё не было), сделан merge dev в coder-1 коммитом 90ffaa34.
- Файл задачи не коммичу из ветки: untracked-копия в главном checkout заблокировала бы merge (практика k4636/k4863); оркестратор коммитит его в dev сам.

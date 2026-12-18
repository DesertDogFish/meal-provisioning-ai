# Задача: смонтировать Triage-разбор

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5277
Граница из k5265: TriageFlyout готов, но не смонтирован (BoardView/Sidebar не были в срезе).

## Что сделать
1. В BoardView (или боковой панели Triage) открыть TriageFlyout по клику на карточку Triage (или кнопке «Разобрать»).
2. Применить разбор: карточка уходит из Triage в Todo (обновить локально без полной перезагрузки), дочерние добавляются на доску.
3. Сохранить состояние: закрытие по Esc, фокус возвращается на карточку.
4. Тест маршрута/интеракции: открыть флайаут, применить, карточка в Todo, дочерние появились.
5. Сырые экраны владельца не переписывать.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/screens/BoardView.tsx provisions/orchestrator-panel-app/src/screens/BoardTriage.test.tsx tasks/panel-triage-mount.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

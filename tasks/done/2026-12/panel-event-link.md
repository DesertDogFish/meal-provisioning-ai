# Задача: переход из события в карточку

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5239
Связка: k5232 (история карточки) и k5121 (журнал).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. В лентах событий (CardDrawer history + Journal): если у события есть cardId - рендерить кликабельный чип `k####`.
2. Клик открывает drawer карточки (или переход на /card/:id, если drawer недоступен) и ставит фокус.
3. Клавиатура: чип - кнопка (Tab/Enter), Esc возвращает фокус.
4. Тесты: чип есть при cardId, нет без него, клик открывает drawer карточки, Esc возвращает фокус.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/components/CardDrawer.tsx provisions/orchestrator-panel-app/src/screens/Journal.tsx provisions/orchestrator-panel-app/src/components/EventCardLink.test.tsx tasks/panel-event-link.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

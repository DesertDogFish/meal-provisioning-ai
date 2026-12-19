# Задача: экран «Агенты» в панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5088

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. `src/api/agents.ts`: типы {id, status running|idle|stale|dead|retired, cardId, model, lastContactAt, arm}, контракт инструмента agents_list с мок-транспортом (calls/failNext/snapshot).
2. Экран `src/screens/Agents.tsx` (или секция в существующем): таблица «агент · статус-чип · карточка · модель · последний контакт», фильтр по статусу, обновление раз в N секунд (или по realtime-курсору), empty «агентов нет», error с «Повторить», loading-скелет.
3. Маршрут /agents в навигации (рядом с board).
4. Тесты: рендер статусов, фильтр, пусто, ошибка, обновление по курсору.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/agents.ts provisions/orchestrator-panel-app/src/screens/Agents.tsx provisions/orchestrator-panel-app/src/screens/Agents.test.tsx provisions/orchestrator-panel-app/src/App.tsx tasks/panel-agents.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

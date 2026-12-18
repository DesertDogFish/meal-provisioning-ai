# Задача: realtime в экраны

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5143
Связка: useRealtimeChannel (k4959) + Experiments.tsx/k4931 + Agents.tsx/k5088.

## Что сделать (аддитивно)
1. В Experiments.tsx и Agents.tsx подключить `useRealtimeChannel` с mux-транспортом и фолбэком на поллинг:
   - новые события (experiment_started/stopped, agent_started/agent_fail) обновляют данные без полной перезагрузки;
   - при offline/reconnecting - поллинг (существующий интервал) и бейдж состояния канала;
   - дедуп не дублирует строки (по id).
2. Не переписывать сырые экраны владельца: только контейнерная логика и бейдж состояния.
3. Тесты: событие обновляет список, дубликат не дублирует, offline → поллинг, reconnect → курсор продолжает.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/screens/Experiments.tsx provisions/orchestrator-panel-app/src/screens/Agents.tsx provisions/orchestrator-panel-app/src/hooks/useRealtimeChannel.ts provisions/orchestrator-panel-app/src/screens/RealtimeWire.test.tsx tasks/panel-realtime-wire.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

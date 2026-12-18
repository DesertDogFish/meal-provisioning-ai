# Задача: realtime в панели через канал

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4959
Связка: серверный канал k4875 (scripts/lib/realtime.mjs) + клиент D5 (src/api/realtime.ts).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. `src/api/realtimeClient.ts`: подписка на серверный канал через data-интерфейс плагина (WebSocket mux по S0, фолбэк - поллинг); курсор since, дедуп по id, добор после разрыва, отписка.
2. `src/hooks/useRealtimeChannel.ts`: хук - даёт события подписчику, состояние connected/reconnecting/offline, не дублирует события.
3. Подключить в доске и журнале: обновление карточек и ленты по событиям (сейчас поллинг log_tail).
4. Тесты: дедуп, добор, разрыв-переподключение, отписка при размонтировании, офлайн-состояние.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/realtimeClient.ts provisions/orchestrator-panel-app/src/hooks/useRealtimeChannel.ts provisions/orchestrator-panel-app/src/api/realtimeClient.test.ts tasks/panel-realtime.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

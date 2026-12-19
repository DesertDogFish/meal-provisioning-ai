# Задача: тесты новых экранов панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5038

## Что сделать (только новые тестовые файлы)
1. Experiments: идущий эксперимент с CI и прогрессом n_stop, пустое состояние, запуск вызывает инструмент, остановка требует причину, невалидные веса блокируют Save.
2. SettingsAccess: токен показывается один раз и исчезает после закрытия, перевыпуск требует confirm, тумблер dataAuth.
3. realtimeClient/useRealtimeChannel: дедуп, добор после разрыва, отписка при размонтировании, состояния.
4. App-маршруты: /settings/access и /settings/experiments открываются из навигации, таб активен.
5. Не менять экраны и конфиги; если тесту нужен экспорт - минимальная правка export в самом экране допустима только с пометкой в задаче.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/screens/*.test.tsx provisions/orchestrator-panel-app/src/api/*.test.ts tasks/panel-tests-new.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

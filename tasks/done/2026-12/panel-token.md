# Задача: токен доступа в панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4943
Хвост: k4928 (auth-модуль готов: ensureToken/reissueToken/tokenStatus).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. Секция «Доступ» в настройках: строка «Data-интерфейс: токен задан / не задан», поле password с токеном (показывается ОДИН раз после генерации/перевыпуска), кнопки «Показать один раз», «Перевыпустить» (confirm-модалка «старый токен перестанет работать»), «Скопировать».
2. Тумблер `access.dataAuth` (требовать токен и с loopback).
3. Мок-транспорт auth-инструментов; при отсутствии реального бэкенда - демонстрационные ответы.
4. Тесты: токен показывается один раз и исчезает после закрытия, перевыпуск требует confirm, тумблер меняет статус, пустое состояние.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/screens/SettingsAccess.tsx provisions/orchestrator-panel-app/src/screens/SettingsAccess.test.tsx provisions/orchestrator-panel-app/src/api/auth.ts tasks/panel-token.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

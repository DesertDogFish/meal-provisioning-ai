# Задача: тесты панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4889
Источник: tasks/orchestrator-plugin-epic.md Приложение H (UI-строка) и UI-SPEC.

## Что сделать
1. Тесты компонентов (vitest + happy-dom, уже настроен в provisions/orchestrator-panel-app):
   - доска: рендер 8 колонок из мока, DnD-валидация (нельзя из Triage при закрытом приёме, нельзя в Archive не из Done), фильтры и поиск;
   - drawer: табы, Save описания, ack обязательного комментария (счётчик), удаление вложения с confirm;
   - метрики: KPI из мок-итераций, пустое состояние;
   - журнал: фильтры, группировка по дням, пауза live;
   - тосты: дедуп в окне, авто-скрытие, действия.
2. Данные - существующие моки (src/legacy/mock.js или src/api/fake*), без сети.
3. Не менять экраны владельца: только новые тестовые файлы и, при необходимости, экспорт компонентов.
4. Цель: покрыть поведение, а не снимки DOM.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/**/*.test.tsx tasks/panel-tests.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

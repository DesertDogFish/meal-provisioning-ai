# Задача: e2e панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4979

## Что сделать
1. `provisions/orchestrator-panel-app/e2e/panel.spec.ts` (Playwright, chromium):
   - собрать и поднять `vite preview` (или dev) на свободном порту через webServer в playwright.config;
   - пройти все маршруты (`/`, `/board`, `/metrics`, `/journal`, `/settings`, `/settings/access`, `/settings/experiments`, `/sidebar`, `/card`);
   - на каждом: заголовок/основной элемент виден, 0 ошибок консоли и pageerror;
   - переключение темы light→dark сохраняется при переходе между маршрутами;
   - боковая панель: открыть Triage-флайаут, закрыть.
2. Отчёт HTML не обязателен; проверка должна работать в CI-режиме (headless).
3. Если маршрут падает - чини причину (не тест), в пределах файлов среза.

## Файлы среза
файлы: provisions/orchestrator-panel-app/e2e/panel.spec.ts provisions/orchestrator-panel-app/playwright.config.ts tasks/panel-e2e.md

## Проверки
- npx playwright test (в provisions/orchestrator-panel-app)
- npm run build

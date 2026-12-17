# Задача: D4 - метрики, журнал, уведомления

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4841
Источник: UI-SPEC.md S4/S5/S8, tasks/orchestrator-plugin-epic.md §17, App G.

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. S4 Метрики: KPI-ряд (медиана t_code, t_review, ошибка прогноза, k, flow efficiency, throughput), графики (цикл-тайм по итерациям, ошибка по C, спарклайн start_lag), таблица последних 20 итераций, блок калибровки, секция экспериментов (идущие с CI, принятые с эффектом, откаченные). Пустые состояния по блокам.
2. S5 Журнал: лента событий с иконкой категории и временем, фильтры (тип, карточка, агент, период, поиск), группировка по дням, live-режим с паузой, подгрузка older по курсору, клик по карточке открывает drawer.
3. S8 Уведомления: тосты (заголовок, 2 строки, до 2 действий, авто-скрытие 6 с, дедуп 10 мин), центр (колокол с бейджем, список, непрочитанное точкой, «прочитать все»), настройка звука click/uwu/none + громкость (звук только после жеста пользователя).
4. Матрица событие×канал из настроек управляет тем, что показывается.
5. Тесты: компоненты на моках (фильтры журнала, дедуп тостов, пустые состояния), build зелёный.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/screens/Metrics.tsx provisions/orchestrator-panel-app/src/screens/Journal.tsx provisions/orchestrator-panel-app/src/components/Toasts.tsx provisions/orchestrator-panel-app/src/components/NotificationCenter.tsx provisions/orchestrator-panel-app/src/screens/*.test.tsx tasks/panel-d4.md

## Проверки
- npm run build
- npx vitest run
- node scripts/guard.mjs --strict

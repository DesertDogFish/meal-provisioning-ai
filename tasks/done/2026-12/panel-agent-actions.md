# Задача: действия над агентом

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5257
Связка: Agents.tsx (k5088) + live-status (k4757).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. api agents: добавить pingAgent(id) и retireAgent(id, reason) к контракту agents_list (мок-транспорт с задержкой/ошибкой).
2. В Agents.tsx: в строке кнопки «Пинг» (без confirm) и «Ретайр» (confirm-модалка с причиной обязательной); оптимистичный статус (pinging → ответ обновляет lastContactAt; retire → retired), откат при ошибке с сообщением; кнопки недоступны для retired.
3. Ошибка не ломает таблицу; loading на кнопке.
4. Тесты: пинг успех, пинг ошибка-откат, ретайр требует причину, ретайр успех, retired без кнопок.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/agents.ts provisions/orchestrator-panel-app/src/screens/Agents.tsx provisions/orchestrator-panel-app/src/screens/AgentsActions.test.tsx tasks/panel-agent-actions.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

# Задача: dedupe React в тестах панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4913
Повод: k4889 - 18 падений в наборе панели с «Invalid hook call»: @testing-library/react из корневого node_modules тянет второй React.

## Что сделать
1. `provisions/orchestrator-panel-app/vitest.config.ts`: `resolve.dedupe: ['react', 'react-dom']` (и alias на локальные копии, если dedupe мало).
2. Прогнать `npx vitest run` в панели: ожидание - те же 126 тестов, 0 падений вместо 18.
3. Не менять сами тесты и экраны - только конфиг.

## Файлы среза
файлы: provisions/orchestrator-panel-app/vitest.config.ts tasks/panel-dedupe.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app): 126 тестов, 0 failed
- npm run build

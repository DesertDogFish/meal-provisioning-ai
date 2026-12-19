# Задача: замеры в drawer карточки

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5130
Связка: card.get (метрики) + measure-empty (k4982).

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. В `CardDrawer` (или соответствующий drawer карточки): секция «Замеры» - список замеров карточки: агент, модель, итог, этапы (study/implement/tests/gates/report) полосками-барами, пометка «пустой (не в калибровке)», открытый замер - чип «идёт».
2. api: тип Measure {agent, model, totalMin, stages: [{name, min}], empty, open}; контракт card_measures с мок-транспортом.
3. Пустое состояние «замеров нет», ошибка с повтором, скелет.
4. Тесты: рендер этапов, пустой замер помечен, открытый, пусто, ошибка.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/measures.ts provisions/orchestrator-panel-app/src/components/CardDrawer.tsx provisions/orchestrator-panel-app/src/components/CardDrawer.measures.test.tsx tasks/panel-card-measures.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

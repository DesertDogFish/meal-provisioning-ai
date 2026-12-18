# Задача: фильтры боковой панели

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5167

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. В боковой панели (Triage-флайаут/Sidebar): фильтры по колонке, метке, приоритету - чипы со счётчиками, кнопка «Сбросить», активные фильтры в query-параметрах.
2. api: типы FilterState и функция applyFilters(cards, state); контракт не нужен (клиентская фильтрация существующих карточек).
3. Пустой результат «нет карточек по фильтру» со сбросом; счётчики обновляются при смене фильтра.
4. Тесты: фильтр по колонке, по метке, сочетание, сброс, пусто, query-параметры.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/filters.ts provisions/orchestrator-panel-app/src/components/Sidebar.tsx provisions/orchestrator-panel-app/src/components/Sidebar.test.tsx tasks/panel-sidebar-filter.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build

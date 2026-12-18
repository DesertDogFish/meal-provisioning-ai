# Задача: обновить UI-спеку и модель данных

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5727
Файлы владельца (notes, вне этого репо): D:/Study/Code/meal-provisioning-notes/UI-SPEC.md и UI-DATA-MODEL.md - обновляем их (они не в git этого проекта, поэтому правило MD-белого списка не применяется).

## Что добавить/уточнить (по фактическому коду provisions/orchestrator-panel-app/src)
1. Новые экраны и маршруты: /agents (таблица агентов, действия пинг/ретайр), /review-queue (KPI, классификация READY/WAIT_ITER/WAIT_REVIEW/NO_CODE, фильтр, drawer, команда закрытия), /releases (список, drawer релиза, карточки), /sidebar (живой Sidebar с фасетами), /card/:id (drawer: табы, замеры, история событий, замеры этапов), /settings/* (SettingsAll, health-баннер, экспорт/импорт), /journal (фильтры, курсор, drawer payload), /metrics (KPI, sparkline, таблица).
2. Компоненты: GlobalSearch в шапке (debounce, клавиатура), ShellHeader табы (board/agents/releases/settings), EventCardLink (чип k-id с фокусом), StateView (loading/empty/error/success), TriageFlyout.
3. Обновить UI-DATA-MODEL: новые типы Agent, ReviewQueueCard, Release/ReleaseCard, SettingField, Measure, FilterState, JournalEvent, MetricsSummary/IterationRow, ExperimentHistory, SettingsHealth, TriagePlan - с полями и enums (status агента running|idle|stale|dead|retired; klass; kind настроек boolean|number|select|string|secret).
4. Отметить экраны, которые ещё на мок-транспорте (все api в панели - моки до data-интерфейса), и контракты инструментов, которые они ждут.
5. Не удалять старые разделы - помечать «устарело: заменено <экраном>».

## Файлы среза
файлы: D:/Study/Code/meal-provisioning-notes/UI-SPEC.md D:/Study/Code/meal-provisioning-notes/UI-DATA-MODEL.md tasks/ui-spec-refresh.md

## Проверки
- Сверить список экранов с src/App.tsx и src/screens/*.tsx (все маршруты описаны)
- Сверить типы с src/api/*.ts (все экспортируемые типы описаны или явно отнесены к внутренним)

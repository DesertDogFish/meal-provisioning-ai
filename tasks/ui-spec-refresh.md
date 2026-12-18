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

## Заметки

- 18.12.2026, coder-2bs: документы обновлены до версии 1.3.
  - UI-SPEC.md: добавлен §5A (маршруты, экраны, компоненты, состояния, контракты инструментов); у S6 и S7 пометка «устарело: заменено …», у S1, S3, S4, S5, S6.8, S8, S10 - дополнения.
  - UI-DATA-MODEL.md: §1.1 (новые enum), §2.11-2.30 (Agent, ReviewQueueCard, Release/ReleaseCard, SettingField, SettingsHealth, перенос настроек, Measure, Experiment, история решений, FilterState, JournalEvent, IterationRow/MetricsSummary, TriagePlan, StateView, ToolError, Realtime, AccessStatus), §13 (мок-транспорт и инструменты), §14 (коллизии имён), §15 (состояния), Приложение A (классификация остальных типов); §2.4, §2.5, §2.10 помечены устаревшими.
- Сверено с provisions/orchestrator-panel-app/src (App.tsx, screens/*.tsx, components/*.tsx, api/*.ts) главного checkout на 573f3bc3.
- Расхождения (описаны в §5A.17 и §14): маршрута /card/:id нет (есть /card legacy и catch-all на /board); SettingsAll живёт в /sidebar, а не в /settings/*; в шапке 6 табов, а не 4; /review-queue не отдельный таб.
- Проверки: node scripts/guard.mjs --strict - exit 0, 35 проверок, «проблем не найдено». Тестовый прогон не применим: код не менялся.
- Отчёт: tmp/report-k5727.md.


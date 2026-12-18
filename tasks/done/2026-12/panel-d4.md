# Задача: D4 - метрики, журнал, уведомления

Status: REVIEW (генерируется, не править руками)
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
файлы: provisions/orchestrator-panel-app/src/screens/Metrics.tsx provisions/orchestrator-panel-app/src/screens/Journal.tsx provisions/orchestrator-panel-app/src/components/Toasts.tsx provisions/orchestrator-panel-app/src/components/NotificationCenter.tsx provisions/orchestrator-panel-app/src/screens/*.test.tsx provisions/orchestrator-panel-app/src/components/PanelViews.tsx provisions/orchestrator-panel-app/src/components/ShellHeader.tsx provisions/orchestrator-panel-app/src/components/ToastStack.tsx provisions/orchestrator-panel-app/src/components/panelData.ts provisions/orchestrator-panel-app/src/components/panelStore.tsx provisions/orchestrator-panel-app/vitest.config.ts tasks/panel-d4.md

## Проверки
- npm run build
- npx vitest run
- node scripts/guard.mjs --strict
## Заметки

### Результат (D4, итерация k4841)
Сделано всё из «Что сделать»: S4, S5, S8 и матрица каналов; живые экраны заменили сырые
представления в `PanelViews`, колокол в шапке - центр уведомлений.

- **S4 метрики** (`src/screens/Metrics.tsx`): KPI-ряд считается из строк итераций (медианы t_code/t_review,
  MAPE ошибки прогноза, k = минут на C, flow efficiency, throughput), период 7/30/90 общий для блоков,
  графики цикл-тайма (SVG, hover-точка «дата · значение · n») и ошибки по C, таблица последних 20
  с переходом в drawer по id карточки, калибровка k по модели × C с доверием и отдельной ошибкой блока
  («Повторить» лечит только калибровку), эксперименты: идущие с рукой A/B, эффектом и CI, бюджет
  ошибок, строка принятых/откаченных. Пустые блоки пишут своё «нет данных: нужен замер», не нули.
- **S5 журнал** (`src/screens/Journal.tsx`): фильтры тип/карточка/агент/период/поиск, группировка по дням,
  live-режим с паузой и счётчиком «+N новых» (лента не прыгает под курсором), подгрузка старых по
  курсору (кнопка и прокрутка вверх), клик по карточке открывает drawer, пустое состояние со сбросом.
- **S8 тосты** (`src/components/Toasts.tsx`): дедуп повторов в окне 10 минут со счётчиком ×N и общим
  скрытием группы, авто-скрытие 6 с, до 2 действий, «Открыть» ведёт в drawer карточки.
- **S8 центр и матрица** (`src/components/NotificationCenter.tsx`): колокол с бейджем непрочитанных,
  выпадающий центр 360 px, непрочитанное точкой, «Прочитать все», клик по уведомлению открывает карточку;
  матрица «событие × канал» из Приложения G хранится в localStorage и управляет доставкой
  (чат/тост/звук), звук click/uwu/none + громкость играет только после жеста пользователя (WebAudio).
- **Интеграция**: `PanelViews` отдаёт живые экраны, `ShellHeader` - `NotificationCenter`,
  `ToastStack` - тонкий ре-экспорт `Toasts`; в `panelStore` добавлены действия тоста/уведомлений
  (cardId, actions, readNotification, notify), в `panelData` - ссылки на карточки у уведомлений.
- **Тесты**: `src/screens/{Metrics,Journal,Notifications}.test.tsx` (23 теста): фильтры журнала, дедуп
  тостов и окно 10 минут, звук после жеста, матрица, пустые состояния, период метрик, ошибка
  калибровки, live-пауза, подгрузка по курсору. `vitest.config.ts` панели включает happy-dom -
  без него не запускались и существующие hooks-тесты D5.

### Проверки (числа)
- `npx vitest run` (панель): 12 файлов, **102 passed / 0 failed**.
- `npx tsc --noEmit -p tsconfig.json` (панель): exit 0.
- `npx vite build`: зелёный, 104 модуля.
- `node scripts/guard.mjs --strict`: 38 проверок пройдено, 1 проблема - карточка k4841 ссылается
  на незакоммиченный `tasks/panel-d4.md` (лечится коммитом среза, в который файл входит).
- Интерактив в браузере не проверял: у сессии-worktree нет браузерного инструмента; поведение
  закрыто компонентными тестами на happy-dom.
# Задача: ленивая загрузка datepicker (F1)

Status: READY
Created: 2026-12-08
Closed:
Источник: `tasks/audit-2026-12-performance.md`, пункт F1.
Связанные: `tasks/frontend-lint-debt.md`.

## Цель
Не грузить чанк `react-datepicker` + `date-fns` на первый экран: ленивый импорт внутри
`DatePicker` с нативным fallback, чтобы поле работало до загрузки библиотеки.

## Факты
- Чанк datepicker: ~318 КБ raw / 89.7 КБ gzip; `DatePicker` статически импортируется
  в `DateRange`, `ProductFormModal`, `SyncLogsTab`.
- Тесты `DatePicker` и форм сейчас ожидают синхронный рендер календаря.

## Подзадачи
- [ ] 1. Вынести `react-datepicker` (+ его CSS) в отдельный модуль и грузить через `React.lazy`/`Suspense` в `DatePicker`.
- [ ] 2. Fallback — текущий `NativeInput` с тем же контрактом (`value/onChange/min/max/disabled`), чтобы поле было живым сразу.
- [ ] 3. Перевести затронутые тесты на async (`findBy` вместо `getBy`), где открывается календарь.
- [ ] 4. Проверить: чанка datepicker нет в initial load (`dist/index.html` без preload), initial gzip JS снизился, `npm run build` и полный vitest зелёные.
- [ ] 5. Прогнать e2e `main-flow`/`navigation` (календарь в формах).

## Заметки
- Bundle-size gate считает ВСЕ `.js` в `dist`, поэтому общий вес не уменьшится — выигрыш только в initial load.
- Не трогать UI-файлы, пока идёт редизайн, если они пересекаются.

## Результаты (заполнить при закрытии)

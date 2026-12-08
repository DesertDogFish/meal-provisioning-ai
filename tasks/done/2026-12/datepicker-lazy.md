# Задача: ленивая загрузка datepicker (F1)

Status: DONE
Created: 2026-12-08
Closed: 2026-12-08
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
- [x] 1. Вынести `react-datepicker` (+ его CSS) в отдельный модуль и грузить через `React.lazy`/`Suspense` в `DatePicker`. **08.12.2026:** `src/components/datepicker/DatePickerLibrary.tsx` (187.35 КБ / 48.17 КБ gzip), импорт — dynamic import по фокусу/клику.
- [x] 2. Fallback — текущий `NativeInput` с тем же контрактом (`value/onChange/min/max/disabled`), чтобы поле было живым сразу. **08.12.2026:** `NativeInput` вынесен в `src/components/datepicker/NativeInput.tsx` и рендерится до загрузки чанка (остаётся `customInput` библиотеки).
- [x] 3. Перевести затронутые тесты на async (`findBy` вместо `getBy`), где открывается календарь. **08.12.2026:** `DatePicker.test.tsx` — 3 кейса с календарём на `waitFor(..., { timeout: 5000 })` (первая загрузка чанка в vite-трансформе холодная).
- [x] 4. Проверить: чанка datepicker нет в initial load (`dist/index.html` без preload), initial gzip JS снизился, `npm run build` и полный vitest зелёные. **08.12.2026:** в `dist/index.html` нет ни `datepicker`, ни `DatePickerLibrary`; index 386.69 → 221.38 КБ (gzip 121.10 → 71.01); initial JS raw 643237 → 456606 Б; vitest 189/1543.
- [ ] 5. Прогнать e2e `main-flow`/`navigation` (календарь в формах). **08.12.2026:** не запускались (нужен живой стенд; в этой среде e2e не стартует — проверка в CI).

## Заметки
- Bundle-size gate считает ВСЕ `.js` в `dist`, поэтому общий вес не уменьшится — выигрыш только в initial load.
- Не трогать UI-файлы, пока идёт редизайн, если они пересекаются.

## [BOARD] Отчёт девелопера (08.12.2026, k763)

### Что сделано
- `react-datepicker` + `date-fns` вынесены в `src/components/datepicker/DatePickerLibrary.tsx`
  и грузятся dynamic import через `React.lazy`/`Suspense` внутри `DatePicker`.
- До загрузки чанка поле — тот же `NativeInput` (`datepicker/NativeInput.tsx`): text-input
  с иконкой, очисткой, min/max/disabled и вводом ДД.ММ.ГГГГ → ISO. Поле живое сразу.
- Библиотека запрашивается по первому фокусу/клику; на мобилке (≤767px, инлайн-календарь)
  — сразу при монтировании, иначе инлайн не появился бы.
- `vite.config.js`: manual-чанк «datepicker» убран (Rollup сам делает ленивый чанк),
  React/react-dom/scheduler выделены в отдельный initial-чанк — иначе как зависимости
  библиотеки они попадали в её чанк и он статически подтягивался на первом экране.
- CSS `react-datepicker/dist/react-datepicker.css` теперь в ленивом чанке вместе с
  библиотекой; `DatePicker.css` остаётся статическим (стили поля/fallback).

### Размеры (`npm run build`)
| Метрика | До | После |
|---|---:|---:|
| index chunk raw | 386.69 КБ | **221.38 КБ** |
| index chunk gzip | 121.10 КБ | **71.01 КБ** |
| datepicker в `dist/index.html` | preload есть | **нет** |
| initial JS (preload + index), raw | 643237 Б | **456606 Б** (−186631, −29%) |

Ленивый чанк `DatePickerLibrary-*.js`: 187.35 КБ / 48.17 КБ gzip; загружается только
при открытии поля (в `dist/index.html` и статических импортах его нет).

### Проверки
| Проверка | Результат |
|---|---|
| `npm run lint` | **0 errors, 489 warnings** (ratchet 489, роста нет) |
| `npm run typecheck` | **чисто** (exit 0) |
| `npm run test` | **189 файлов / 1543 теста passed** |
| `npm run build` | **успешно** (1.5 s) |

Тесты календаря (`DatePicker.test.tsx`) переведены на async `waitFor(..., { timeout: 5000 })`
— первая загрузка ленивого чанка в vite-трансформе холодная (~1.3 с в прогоне).
`DateRange`, `TripForm`, `ProductFormModal`, `SyncLogsTab` — зелёные без правок
(работают через fallback-поле).

### Изменённые / новые файлы
- Изменены: `src/components/DatePicker.tsx`, `src/components/DatePicker.test.tsx`,
  `vite.config.js`, `tasks/datepicker-lazy.md`.
- Новые: `src/components/datepicker/DatePickerLibrary.tsx`,
  `src/components/datepicker/NativeInput.tsx`, `src/components/datepicker/dateMath.ts`,
  `src/components/datepicker/types.ts`.

### Что не проверено
- e2e `main-flow`/`navigation` не запускались (нужен живой стенд; проверка в CI).
- Реальный браузерный network-профиль (что чанк не грузится до клика) не снимался;
  доказательство — отсутствие preload/статического импорта в `dist/index.html`.
- Bundle-size gate считает все `.js` в `dist`: суммарный вес сборки не уменьшился
  (добавился отдельный react-чанк), выигрыш — в initial load.
## Результаты

- `react-datepicker` и `date-fns` вынесены в ленивый чанк (`DatePickerLibrary-*.js` 187 КБ / 48 КБ gzip),
  грузятся по фокусу/клику; fallback — нативный input сразу.
- Initial JS: index 386.69 → 221.38 КБ raw (121.10 → 71.01 КБ gzip), preload datepicker в `dist/index.html` нет.
- Проверено: lint 0 errors / 489 warnings, typecheck чисто, vitest 189/1543, build успешно.
- Не проверено: e2e (нужен стенд) — проверка в CI; браузерный network-профиль не снимался.

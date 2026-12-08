# Задача: регрессия ленивого datepicker — поле теряет ввод (e2e E2E-04/04b/05/N-5)

Status: IN_PROGRESS
Created: 2026-12-08
Closed:

## Цель
После k763 (ленивый чанк datepicker) на фокусе узел NativeInput подменяется на DatePickerLibrary;
`fill('#start-date')` попадает в отцепленный DOM-узел — значение теряется, `#end-date` остаётся disabled.
Починить без потери ленивости и без регрессии ручного ввода.

## Факты
- e2e 08.12.2026, HEAD 62910b8d: main-flow + navigation → 15 passed / 4 failed (E2E-04, E2E-04b, E2E-05, N-5).
- Воспроизводится `--grep E2E-04`: после `fill('#start-date')` value пустое, `#end-date` disabled.

## Подзадачи
- [ ] 1. Воспроизвести падение e2e локально (Playwright, mock-стенд `npm run dev`).
- [ ] 2. Не подменять/не размонтировать узел, пока поле в фокусе или содержит введённое значение;
  либо переносить value/фокус при подмене. Ленивость сохранить (чанк не в initial).
- [ ] 3. Тест на регрессию: ввод значения сразу после фокуса не теряется.
- [ ] 4. Прогнать e2e main-flow + navigation, lint 0/489, typecheck, vitest, build.

## Заметки
- Зона: `src/components/DatePicker.tsx`, `src/components/datepicker/*`.
- Не ломать k763: datepicker-чанк не должен попасть в initial JS.

## Результаты (заполнить при закрытии)

# Задача: дейтпикер по шаблону .dp-field (k1215)

Status: IN_REVIEW
Created: 2026-12-08

## Сделано
- `src/components/DateField.tsx`: добавлены **Esc** (закрывает поповер вместе с кликом вне) и
  метка «сегодня» — `.cal-day.is-today` + `title="Сегодня"` + точка под числом.
  Ручной ввод `ДД.ММ.ГГГГ` и валидация остались через `parseDateInput/formatDateInput`.
- `src/styles/web-shell.css` приведены к шаблону `trip-web.html`:
  - `.dp-field` — высота **44**, `border-radius: 10px`, фон `--bg-2`, рамка `--line`;
  - `.cal` — **280×257**, `box-sizing: border-box`, padding 12, `border-radius: 12px`,
    `border: --line-strong`, `box-shadow: --shadow-1`, `background: --bg-1`, z-index 30;
  - `.cal-day` — высота **34**; `.cal-nav` — **32×32**; `.cal-head` month/nav как в шаблоне;
  - добавлено `.cal-day.is-today::after` — точка 4px под числом.
- Нативных `input[type="date"]` в prod-коде нет (`grep` по `src/**/*.tsx` — только тесты
  `DatePicker.test.tsx`/фикстура `DateRange.test.tsx`), поэтому удалять нечего.

## Гейты
- `npm run build` — **✓ 1.54s**.

## Замеры
Runtime-замеры не сняты: на `/trips` кнопка «Новый поход» открывает форму без `.dp-field`
(пробник: `NO_DP_FIELD`) — вероятно, форма похода сейчас рендерит другой контрол/другой
триггер. Значения 44 / 280×257 / r12 / 34 / 32 заданы CSS, но computed-числами не подтверждены.

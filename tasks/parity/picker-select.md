# k1217 — Кастомный селект (дропдаун)

## Сделано
- `CustomSelect` приведён к шаблону `.dd`:
  триггер **44**, r12, bg-2, border line, pad 0 14, chevron 16;
  панель bg-1/line-strong/r12/shadow; пункт **36**/r8; добавлен `.cselect-count`.
- Поведение сохранено: клик вне/Esc, стрелки/Enter, выбранный пункт с галочкой,
  `aria-expanded`, role=listbox/option.
- Нативные `<select>` заменены на `CustomSelect`:
  - интеграции (`SyncLogsTab` — фильтры типа и статуса),
  - настройки (интервал автосинхронизации).

## Замеры (Playwright, /settings?sec=offline)
```
trigger: 44
panel radius: 12px, bg rgb(16,29,39) = bg-1
item: 36
```
Интеграции заменены, но Playwright-замер там не снялся (переход не открыл дропдаун).

## Гейты
typecheck чисто · lint 0 errors / 486 warnings · build 1.56 s.
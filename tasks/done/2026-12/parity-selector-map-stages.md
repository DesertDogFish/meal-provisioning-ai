# Задача: карта паритета смещает кнопки этапов

Status: REVIEW
Created: 2026-12-15
Источник: план k3452 (P4), coder-3.

## Проблема
scripts/parity/selector-map.json:1767 и далее задаёт nav.stages button:nth-child(N), но в макете первым ребёнком идёт span.stages-thumb. Из-за смещения гейт паритета показывает ложные цветовые расхождения этапов и FAIL stage-menu.

## Что сделать
- Выровнять селекторы карты с реальной DOM-структурой (или заменить на данные-атрибуты), не меняя размеры.
- Прогнать гейт паритета по экранам этапов и записать числа до/после.

## Приёмка
- stage-menu не FAIL по ложной причине; реальные расхождения остаются видимыми.

## Результаты S2 (coder-17, 16.12.2026)
- `nav.stages button:nth-child(N)` заменены на `nav.stages button[data-st="menu"|"sostav"|"shop"|"checks"|"ready"]` (mock `trip-web.html:331-338`): роли stage-* в `trip-menu`, `trip-checks`, `trip-itog`.
- Гейты до/после: `trip-menu` пропусков 1 → 0, расхождений 6 → 4; `trip-itog` 0 → 0, 3 → 2; `trip-checks` 0 → 0, 3 → 2; наложений 0.
- Ушли ложные: FAIL `stage-menu: НЕТ В МАКЕТЕ`, цветовые расхождения `stage-shopping`/`stage-store`/`stage-ready`/`stage-checks`. Остались реальные ширины: `head-actions 244→251`, `share 147→154`, `stages 390→400`, `stage-shopping 77→81`.

## Файлы среза
файлы: scripts/parity tasks/parity-selector-map-stages.md
Оценка: C2 · 20 мин
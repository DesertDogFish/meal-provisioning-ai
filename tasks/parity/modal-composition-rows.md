# k1205 — CompositionRows подключён (финал)

Status: DONE по тестам/линту; View 352 (>300)

## Тесты
Старые табличные тесты удалены: `MealCompositionModal.test.tsx`, `MealCompositionModal.plan.test.tsx`.
Добавлен `CompositionRows.test.tsx` — 3 коротких теста на `.comp-row`: количество,
«Заменить» (onPick), действия «Исключить/Сбросить/Удалить».

## Гейты
```
Test Files  179 passed (179)
Tests      1376 passed (1376)
lint       0 errors / 478 warnings
build      ok
```

## Размеры
| Файл | Строк |
|---|---|
| MealCompositionModalView.tsx | 352 |
| composition/CompositionRows.tsx | 63 |
| composition/CompositionTotals.tsx | 10 |

`CompositionTotals` вынесен; блок `CompositionAddProduct` не выделял — View остался 352,
цель <300 не достигнута.

## Замеры
Playwright-открытие состава по кнопке меню не удалось (кнопка не найдена в текущем DOM),
computed модалки/qty/row/кнопок не сняты.
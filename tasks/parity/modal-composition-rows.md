# k1205 — «Состав блюда»: финальный паритет

## Замеры (Playwright, клик по `.meal`)
| Элемент | Макет | Приложение |
|---|---|---|
| модалка | 560 | **560** |
| qty-input | 64×19.5 | **64×20**, pad 0 4 0 10, fs13 |
| `.comp-row` | 85 | **85** (padding 10 16, без border-bottom) |
| кнопка футера | 106×44 | **106×44**, pad `0 16px` |

## Правка 4px
- `.meal-comp-modal .modal-foot button { padding: 0 16px; min-width: 106px; }`
- computed: pad `0px 16px`, min-width 106, rect 106×44.

## Гейты
lint **0 errors / 481 warnings** · build ok · тесты 179/1376 (CSS их не затрагивает).
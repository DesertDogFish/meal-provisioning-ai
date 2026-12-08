# k1205 — «Состав блюда»: CSS-паритет

## Замеры после правок (Playwright, открытие по клику `.meal`)
| Элемент | Макет | Приложение |
|---|---|---|
| модалка | 560×709 | **560** (высота зависит от состава) |
| qty-input | 64×19.5, fs 13, pad 0 4 0 10 | **64×20**, fs 13, pad 0 4 0 10, border 0, bg transparent |
| `.comp-row` | 85, padding 10 16 | **85**, padding 10 16, border-bottom 0 |
| кнопка футера | 106×44 | **102×44** |

## Что поправлено
- `.comp-row`: height 85, box-sizing border-box, без border-bottom;
- qty: снята коробка (рамка/фон/r0), input 64×20, padding 0 4 0 10, fs13;
- `.modal-foot button` 44; модалка 560.

## Гейты
lint **0 errors / 481 warnings** · build ok · тесты: 179 файлов / 1376 (до CSS-правок).
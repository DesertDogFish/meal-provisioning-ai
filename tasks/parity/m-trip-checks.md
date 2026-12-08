# k1229 — Мобильные «Чеки» (trip2.html)

Status: DONE

## Сделано
- Старая мобильная разметка чеков отключена: на мобиле больше не рендерится `TripChecksWeb`.
- `components/mobile/TripChecksMobile.tsx` — **75 строк**, `TripCheckRow.tsx` — 21:
  topbar 100, табы 5×44, поиск «Найти позицию чека…» 44, label `ЧЕКИ`,
  группы `.grp-h` 40, строки 57 (название, «вписано N из M», поле суммы 104×44),
  итог «Итого по чекам», пустое состояние «Нет позиций для чека», safe-area.
- Данные: `buildCheckRows`/`groupCheckRows`/`enteredFactsTotal`, commit по blur/Enter.

## Замеры
| Ширина | topbar | табы | поиск | label | .grp | строка | поле | scrollW/clientW |
|---|---|---|---|---|---|---|---|---|
| 390 | 100 | 44×5 | 44 | ЧЕКИ | 40 | 57 | 104×44 | 390/390 |
| 375 | 100 | 44×5 | 44 | ЧЕКИ | 40 | 57 | 104×44 | 375/375 |

## Гейты
typecheck чисто · lint 0 errors / **488** warnings · build ok.
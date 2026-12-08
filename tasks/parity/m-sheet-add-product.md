# k1251 — мобильный шит «Добавить продукт» (trip2.html)

Status: IN_REVIEW
Created: 2026-12-09

## Сделано
- `src/styles/m-sheet.css` (новый): на `max-width: 767px` модалки добавления продукта
  (`trip-add-modal`, `pick-product-modal`, `meal-comp-modal`) становятся нижним листом:
  `position: fixed; bottom: 0`, ширина 100%, `border-radius: 18px 18px 0 0`, `max-height: 90vh`,
  `padding-bottom: env(safe-area-inset-bottom)`, flex-колонка; ручка — `::before` 36×4 r999;
  overlay — `rgba(3,8,12,.55)` + `backdrop-filter: blur(6px)`.
- Внутри: заголовок 17/700, тело со своим скроллом (`overflow-y:auto`), футер с
  `padding-bottom: calc(10px + safe-area)`, кнопки футера 44; поиск/`.inp` 44, `.num` (qty) 44.
- Импорт CSS в `ManualItemsModal.tsx` (шит дня) — стили общие для обоих шитов.

## Замеры (Playwright, шит «Добавить продукт» на /trips/:id?stage=menu)
| Метрика | 390×844 | 375×667 |
|---|---|---|
| ширина листа | **390** | **375** |
| высота листа | 760 (=90vh) | 600 (=90vh) |
| `border-radius` | **18px 18px 0 0** | **18px 18px 0 0** |
| ручка `::before` | **36×4** | **36×4** |
| поиск | 163×**44** | 163×**44** |
| qty `.num` | **44** | — |
| кнопка футера | 193×**44** | 186×**44** |
| гориз. скролл | **0** | **0** |

## Не подтверждено
- «Строка списка 56»: в открытом шите на этом походе список опций пуст (в `.modal-body`
  нет `button`/`.row`), поэтому высоту строки снять не удалось — правило `.pick-row` 56px
  задано в CSS, но числом не проверено.
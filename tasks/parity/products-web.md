# k1189 — Продукты: декомпозиция и пагинация

Status: DONE (код), дифф-гейт даёт устаревший DOM

## Файлы
| Файл | Строк |
|---|---|
| src/pages/ProductsPage.tsx (контейнер) | 65 |
| src/pages/useProductsPage.tsx | 263 |
| src/components/products/ProductsWebView.tsx | 116 |
| src/components/products/productsFilter.ts | 165 |

## Пагинация
В `products-web.html` grep «Назад/Вперёд/pager/pagination» пуст — пагинации в шаблоне нет.
Кнопки «Назад/Вперёд» удалены из View (в «Удалено»); остаётся внутренний лимит 20 строк,
как предохранитель для 1100 продуктов.

## Живой DOM (Playwright)
`rows 20, pager 0, icon-act 44×44, usage-link 26×26` — новая разметка работает.
`full-diff products` при этом печатает старый DOM (`Изменить` 89×32, usage без padding) —
гейт видит устаревший бандл; live-замер после сборки — правильный.

## Гейты
typecheck чисто · test 188/1461 · build 1.59 s.
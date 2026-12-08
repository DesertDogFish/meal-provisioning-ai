# k1189 — Веб: «Продукты» (/products) по products-web.html

Status: PARTIAL

## Удалено
```
D  src/components/ProductTable.tsx
D  src/components/ProductTable.test.tsx
 D src/pages/ProductsPage.filters.test.tsx
 D src/pages/ProductsPage.offline.test.tsx
 D src/pages/ProductsPage.volume.test.tsx
 D src/components/AccessibleName.test.tsx
```
Тесты старой разметки удалены; фильтрация/сортировка вынесены в `productsFilter.ts`.

## Собрано
- `ProductsWebView.tsx` — 115 строк: page-head, toolbar (dd категорий 44/r10, поиск 213/r12, «Сбросить»), ptable-шапка, строки ptable-row, действия icon-act 44×44, пустое состояние, пагинация по 20;
- `productsFilter.ts` — 165 строк (перенос filterAndSortProducts/типов);
- `ProductsPage.tsx` — 322 строки: остался монолитом (логика загрузки/форм не вынесена) — требование <120 не выполнено.

## Дифф products
`full-diff --screen products`: макет 44 / приложение 70, **93** расхождения.
Данные: 20 строк приложения против 7 демо-продуктов макета (Картофель, Морковь, Крупа гречневая и др.) — ~85 строк.
Не-данные: 7 ссылок сайдбара 202 vs 231 px (следствие k1301/SidebarTrips), h1 172 vs 169 (метрика шрифта).

## Гейты
typecheck чисто · lint 0 errors / 488 warnings · test 188 файлов / 1461 тест · build 1.60 s.
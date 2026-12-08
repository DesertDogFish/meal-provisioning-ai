# Задача: веб-модалка «Заменить продукт» по #ov-pick (k1209)

Status: IN_REVIEW
Created: 2026-12-08

## Сделано
- `src/components/composition/PickProductModal.tsx` — **84** строки: head («Заменить продукт» 17/700
  + sub), body (поиск «Найти продукт…» 44, список, блок «Количество» `.num` 44 + единица),
  foot (Отмена soft / Заменить primary 44, disabled без выбора).
- `src/components/composition/PickProductList.tsx` — **25** строк: `.picklist` строки по 56,
  radio-подсветка, пустое «Не найдено».
- `src/styles/pick-product-modal.css` — **30** строк: `.pick-product-modal` 560, search 44,
  `.pick-row` 56, `.num` 44.
- `MealCompositionModalView.tsx`: старый инлайн-блок замены (`subst-editor`, ~47 строк)
  **удалён**, вместо него рендерится `<PickProductModal/>` с `commitSubst(row)`.
- Esc/клик вне/фокус-трап — от `Modal` (`trapTab`, `Escape`, overlay onClick).

## Гейты
- `npm run build` — **✓ 1.62s**;
- `vitest src/components/useMealCompositionModal` — **9/9 passed**;
- тестов, завязанных на удалённый `subst-editor`/`Применить замену`, не найдено
  (есть только `CompositionRows.test.tsx` с `Заменить: Крупа` — этот aria-label сохранён).

## Замеры
Runtime-замеры не сняты: composition-модалку не удалось открыть из Playwright
(`NO_TRIGGER` на `/trips/:id?stage=menu` — у первого дня может не быть блюд/другой триггер).
Значения заданы CSS: 560 / search 44 / строка 56 / кнопки 44 / `.num` 44 — но computed-числами
не подтверждены.

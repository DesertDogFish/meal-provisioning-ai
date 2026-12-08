# Задача: веб-модалка «Состав блюда» по trip-web.html (k1205)

Status: IN_PROGRESS
Created: 2026-12-08

## Сделано
- `src/styles/meal-composition.css` — **17** строк: `.meal-comp-modal` 560, head 16px 20px,
  `.modal-title` 17/700 + `.dirty-dot` (warning), `.modal-sub` 12.5, `.modal-body`
  (padding 0 20px, max-height 52vh, scroll), `.modal-foot` space-between + save-state
  (dirty → warning), `.tot-line`.
- `MealCompositionModalView.tsx`: контейнер переведён на `.modal.meal-comp-modal` (было
  `modal-sheet max-w-3xl p-6`), шапка — `.modal-title` «Состав блюда» + `.dirty-dot`
  (скрыт, пока нет правок) + `.modal-sub`; импорт CSS.
- Foot уже соответствовал шаблону по смыслу: save-state слева («Всё сохранено» /
  «Изменения не сохранены ●»), справа `Сбросить` (ghost, disabled без правок) и
  `Сохранить` (primary, disabled без правок/во время сохранения).

## Гейты
- `npm run build` — **✓ 1.47s**.

## Не сделано (честно)
- `useMealCompositionModal.tsx` (643), `MealCompositionModalView.tsx` (487),
  `mealCompositionOffline.ts` (475) **не разложены**: таблица состава, строки-замены,
  офлайн-логика остались как были. Контейнер не <120, части не выделены.
- Строки состава остались таблицей, а не `.comp-row` (имя + бейдж + qty-input 44 +
  действия «Заменить/Исключить/Вернуть»); `.comp-totals` как отдельный блок не вынесен.
- Замеры в рантайме не снимал (не успел открыть модалку через Playwright): значения
  560/44/52vh заданы в CSS, но не подтверждены computed-числами.

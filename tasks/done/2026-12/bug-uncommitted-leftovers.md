# Задача: незакоммиченные остатки закрытых карточек (k1687 срез 17, k1699 ResolutionPage)

Status: DONE
Created: 2026-12-13
Closed: 2026-12-13

## Цель
В рабочем дереве main лежат правки от已完成-карточек, которых нет в git. Из-за этого HEAD
не соответствует заявленным результатам: `vitest.config.ts` ссылается на несуществующий
`src/components/productFormSave.ts`, а `ProductFormModal.tsx` в HEAD 532 строки (> 500 R8).
Нужно сверить остатки с их карточками, прогнать проверки и либо закоммитить принятое,
либо осознанно откатить.

## Факты
- `git status`: M `src/components/ProductFormModal.tsx`, `src/pages/ResolutionPage.tsx`;
  ?? `src/components/productFormSave.ts`, `src/pages/ResolutionPage.test.tsx`.
- `git show HEAD:src/components/ProductFormModal.tsx` = 532 строки; в дереве = 465.
- `HEAD:vitest.config.ts` содержит `src/components/productFormSave.ts` в `coverage.include`,
  но `git ls-files src/components/productFormSave.ts` пуст.
- `tasks/done/2026-12/oversized-files.md` (срез 17): ProductFormModal 569 → 498, новый
  `productFormSave.ts` 116 строк, «R8 ДОСТИГНУТ».
- `tasks/done/2026-12/screen-states.md`: `ResolutionPage.test.tsx` (2 кейса) + замена
  `PageLoader` на `ScreenStateView`, red 2 failed → green 2 passed.

## Подзадачи
- [ ] 1. Прогнать по остаткам: `npx vitest run src/pages/ResolutionPage.test.tsx`,
      `npx vitest run src/components/ProductFormModal.test.tsx`, `npm run typecheck`,
      `npm run check:coverage-include`, скан R8 по src+backend (0 файлов > 500).
- [ ] 2. Если зелено — закоммитить остатки одним коммитом со ссылками на k1687/k1699
      (после разрешения владельца), затем убедиться, что HEAD R8 снова 0 > 500.
- [ ] 3. Если красно или правки неполные — откатить к HEAD и завести отдельную карточку
      на переделку.
- [ ] 4. Обновить дашборд/guard и закрыть карточку через iteration-close.

## Заметки
- Создано при передаче оркестратора 13.12.2026: дерево было грязным от прошлой сессии.
- Не трогать `.dsh-kanban.json` и `docs/dashboard.md` вручную: это генераторы.

## Результаты

## Результаты (13.12.2026)
- Закоммичено: 2bd7acaa (остатки k1687 срез 17 и k1699).
- Прогоны: ResolutionPage 2/2, ProductFormModal 33/33, typecheck exit 0, скан R8 - 0 файлов > 500 из 1092.

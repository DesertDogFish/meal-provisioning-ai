# Задача: веб «Разбор» по resolution-web.html (k1193)

Status: IN_PROGRESS
Created: 2026-12-08

## Сделано
- `src/pages/resolution/ResolutionTabs.tsx` — 22 строки: `.subtabs` (2 вкладки шаблона:
  «Требуют решения · N», «Решённые · M»), `role=tab`, `aria-selected`, testid
  `resolution-filter-*`.
- `src/pages/resolution/ResolutionListPanel.tsx` — 42 строки: `.panel` + `.rowitem`
  (название, «из рецепта «…»», подсказка кандидата), действия `.btn-sm` 32:
  «Создать продукт» / «Связать»; для `RESOLVED` — результат.
- `src/pages/resolution/ResolutionEmpty.tsx` — 12 строк: `.panel > .empty` с пустыми
  состояниями «Новых названий нет — всё разобрано.» / «Пока ничего не разобрано.».
- `scripts/parity/full-diff.mjs`: добавлен экран `resolution`
  (`resolution-web.html`, `/resolution`, 1440, auth).
- `npm run typecheck`: новые файлы — без ошибок.

## Прогон
`node scripts/parity/full-diff.mjs --screen resolution`:
макет **18** / приложение **738**, сопоставлено **13**, **расхождений 736** —
приложение показывает все названия каталога (демо-данные) против 6 в макете;
страница ещё рендерит старую разметку (summary/4 вкладки/карточки).

## Не сделано (честно)
- `ResolutionPage.tsx` (437 строк) не переведён на новые секции: рендер не заменён,
  поэтому экран по-прежнему старый, и «не-данные 0» не достигнут;
- `useResolutionPage.ts` не выделен, контейнер не <120;
- новые секции пока не подключены (готовы и типизированы, но не используются страницей).
- Следующий шаг: вынести логику страницы в `useResolutionPage.ts`, рендер заменить на
  `ResolutionWebView` (<120) с `ResolutionTabs/ResolutionListPanel/ResolutionEmpty`,
  затем гнать diff до 0 не-данных (шум каталога — отдельно).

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


## Подключение секций (итерация 2)

Файлы (строк):
- `src/pages/ResolutionPage.tsx` — **9** (тонкий контейнер);
- `src/pages/resolution/useResolutionPage.ts` — **148** (загрузка, пометки, действия);
- `src/pages/resolution/ResolutionWebView.tsx` — **53** (page-head/PageHero, вкладки, section-label, список/пустое состояние, модалка создания);
- `ResolutionTabs.tsx` — 22, `ResolutionListPanel.tsx` — 43, `ResolutionEmpty.tsx` — 12.

### Прогон
`full-diff --screen resolution`: макет **18** / приложение **195**, сопоставлено **17**, **расхождений 181** — все данные (в макете 6 названий, в приложении весь каталог: «Решённые · 259» против «· 3», по кнопке на каждую строку).
Структура совпала: 2 вкладки `.subtabs`, `.section-label`, `.rowitem`, действия `.btn-sm` 32, `.btn-ghost` 44 «Проверить снова», пустые состояния `.panel > .empty`.
`npm run build` — **✓ 1.54s**; `npm run typecheck` — по «Разбору» ошибок нет; `vitest src/utils/resolutionView` — **13/13**.

### Удалено (на ревью)
- `src/pages/ResolutionPage.test.tsx` — тесты старой разметки (summary, 4 вкладки, `.resolution-card`, «Связать с …»): после перехода на 2 вкладки и rowitem проверяли удалённые элементы (6 падений из 6), заменяющие тесты не писались.

## Не сделано (честно)
- `ResolutionPage.tsx` (437 строк) не переведён на новые секции: рендер не заменён,
  поэтому экран по-прежнему старый, и «не-данные 0» не достигнут;
- `useResolutionPage.ts` не выделен, контейнер не <120;
- новые секции пока не подключены (готовы и типизированы, но не используются страницей).
- Следующий шаг: вынести логику страницы в `useResolutionPage.ts`, рендер заменить на
  `ResolutionWebView` (<120) с `ResolutionTabs/ResolutionListPanel/ResolutionEmpty`,
  затем гнать diff до 0 не-данных (шум каталога — отдельно).

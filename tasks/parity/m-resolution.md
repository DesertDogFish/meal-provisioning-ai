# k1241 — мобайл «Разбор» (m-resolution.html)

Status: IN_REVIEW
Created: 2026-12-09

## Сделано
- `src/components/mobile/ResolutionMobileView.tsx` — **89** строк: `m-topbar` (h1 17, кнопки `.ico` 44),
  subtabs 2×44 («Требуют решения · N», «Решённые · M»), `card-label`, карточки-строки
  (название + подпись из рецепта, действия 32 «Создать продукт»/«Связать», «разобрано» для
  решённых), пустые состояния, safe-area.
- `src/styles/m-resolution.css` — **30** строк: `.ico` 44/r12, subtabs 44, строки-карточки,
  `.empty`, нижний safe-area.
- `src/pages/ResolutionPage.tsx` — тонкий контейнер (**17** строк): `isMobile` →
  `ResolutionMobileView`, иначе `ResolutionWebView`; логика в `useResolutionPage`.

## Замеры (Playwright)
| Метрика | 390×844 | 375×667 |
|---|---|---|
| `.m-topbar` | 390×**56** | 375×**56** |
| `.ico` | **44×44** | **44×44** |
| subtab | 176×**44** | 169×**44** |
| строка `.row` | 366×107 | 351×107 |
| действие | 136×**32** | 136×**32** |
| гориз. скролл | **0** | **0** |

## Гейты
- `npm run build` — ✓ 1.54s.
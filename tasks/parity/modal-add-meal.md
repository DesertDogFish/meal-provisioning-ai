# Задача: веб-модалка «Добавить блюдо» по trip-web.html (k1203)

Status: IN_REVIEW
Created: 2026-12-08

## Сделано
Старая разметка снесена, модалка собрана заново по `#ov-meal`:
- `src/components/AddMealModal.tsx` — **189** строк (данные/поиск/сабмит, без разметки-монолита);
- `src/components/addMeal/AddMealPickList.tsx` — **30** (радио-строки 56, подсветка, пустое «Блюдо не найдено»);
- `src/components/addMeal/AddMealCategorySelect.tsx` — **40** (дропдаун «Все категории» 44/r12, Esc/клик вне);
- `src/styles/add-meal-modal.css` — **35** (560 wide, head title 17/700, sub 12.5, body gap 14,
  search 44, dd 44, pick-row 56, seg 44, foot).

Esc, клик по оверлею и фокус-трап наследуются от `Modal` (`trapTab`, `Escape`, `onClick={onClose}`).

## Замеры (Playwright, 1440×900, /trips/:id?stage=menu&addMeal=…)
| Метрика | Значение |
|---|---|
| overlay background | `rgba(11,20,27,.72)` — **72%** |
| overlay backdrop-filter | **blur(6px)** |
| overlay z-index | **120** |
| `.add-meal-modal` | **560 × 726** |
| `.pick-row` | 508 × **56** |
| `.seg` | 510 × **44** |
| title | «Добавить блюдо» 17/700 |

`npm run build` — ✓ 1.47s; `npm run typecheck` — по этим файлам ошибок нет.

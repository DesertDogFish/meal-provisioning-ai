# Задача: расхождения из гейта паритета v2 (k1317 → k1551)

Status: DONE
Created: 2026-12-09
Closed: 2026-12-09

## Цель

Гейт `scripts/parity/full-diff.mjs` (карта `selector-map.json`) нашёл реальные расхождения
живого приложения и макета. Чинить вёрстку/данные, а не гейт.

## Подзадачи

- [x] 1. `trips` h1: убраны утечки из `src/styles/m-trips.css` (`.page-head h1{ls:.05em}`,
      `[data-testid="page-head"] h1{ls:.07em;width:309px}` вне медиа-скоупа), в
      `web-shell.css` h1 получил макетный `letter-spacing:-.01em`. Заплатки в `recipes-web.css`
      (2×`!important` + `normal`) удалены как закрытые.
- [x] 2. `trip-menu` head-sub: `Math.round(view.realPeople)` в `TripDetailBody.tsx` → «6 человек»;
      добавлен тест `TripDetailPage.headerGlass.test.tsx`.
- [x] 3. `trip-menu` день (web-shell.css): `.day` pad-top 24, `.day-label` h 18 (макет 17.25,
      допуск 1px), `.day-label-right` вес 600, `.day-panel .meal` h 56 / pad 6-16, `.day-foot` 57.
- [x] 4. `m-trips`: `.phone` — макетная оболочка вместо `margin:-16px`, `.topbar` 388 при 390
      (scrollWidth = clientWidth, горизонтального скролла нет), `.app-dock` 69 (pad 6/6/14).
- [x] 5. `trip-checks`: `.panel` r14, `.panel-head` h45 + `--bg-2`, `.prow` бордер `--line`.
- [x] 6. Макет `provisions/design-lab/m-trips.html`: «4 дней» → склонение по числу (4 дня).

## Результаты

Проверено мной (оркестратор, живые прогоны на :5173 + :8080):
- `full-diff --screen trips` → **0 расхождений, exit 0**
- `full-diff --screen m-trips` → **0 расхождений, exit 0**
- `full-diff --screen trip-menu` → **0 расхождений, exit 0**
- `full-diff --screen trip-checks` → **0 расхождений, exit 0**
- новых `!important` в диффе нет (`git diff` по `src/**` — 0 добавленных).

По отчёту исполнителя (я не перепроверял):
- `npm run typecheck` — exit 0; `npx eslint src` — 0 errors / 487 warnings;
  `npm run test` — 1392 passed / 180 файлов; `npm run build` — ok.
- `npm run lint` по всему проекту — **exit 1**: 4 error в `public/mock-compare/app.js`
  (артефакт параллельного потока, не наши файлы; `src/**` линтуется чисто).

Не проверено / осталось:
- `login`/`m-login` в гейте дают `hint: НЕТ В ПРИЛОЖЕНИИ` — это следствие правки
  `LoginPage.tsx` параллельным потоком (`.auth-hint` рендерится только при регистрации).
  Требует решения владельца: вернуть подсказку в приложении или убрать роль `hint` из карты.
- Мелочи в допуске гейта (не правились): `.topbar h1` ls −0.255px против `normal`,
  `.day-label-right` 12px против 11.5, `.day-label` 18 против 17.25; мёртвый класс `.m-trips-head`.

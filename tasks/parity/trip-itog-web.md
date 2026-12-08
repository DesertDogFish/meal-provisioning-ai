# k1183 — Веб: поход, вкладка «Итог» (повторная сборка)

Status: DONE (не-данные 0)

## Что было криво
- арт ссылался на `/assets/atmosphere/camp-ready.webp` — файла нет (404), background-image отсутствовал;
- классы были BEM (`.stage-ready__art`/`__veil`), в макете — `.stage-ready-art`/`.stage-ready-veil`;
- итог растягивался на всю ширину, h1 — 40px;
- числа не склонялись: «5.714285714285714 человек», «44 блюд»;
- даты через `toLocaleDateString` с коротким месяцем.

## Исправлено
- `.stage-ready-art`: `url('/img/camp-ready.webp') center 40% / cover no-repeat`, opacity .18, saturate(.7);
- `.stage-ready-veil`: градиент `linear-gradient(180deg, color-mix(in srgb, var(--bg-0) 66%, transparent), 88%)`;
- h1 `26px/1.5` (`.page-head h1`), панели и subtabs — 880, label — на всю ширину;
- числа: `pluralize(Math.round(realPeople), ['человек','человека','человек'])`, блюда — `['блюдо','блюда','блюд']`;
- даты: `1 мая — 4 мая` (day numeric + month long);
- контейнер `TripItogWeb.tsx` — 116 строк; порядок секций и `subtabs` по `renderReady`.

## Computed (Playwright, админ, :5173)
```
background-image: url("http://localhost:5173/img/camp-ready.webp")
veil: linear-gradient(color(srgb 0.043 0.078 0.106 / 0.66) …)
h1: 26px
panel: 880px
panel-sub: 14 ноября — 20 ноября · 6 человек
kv: Участники — 6 человек; Дней · блюд — 7 · 44 блюда
```
`GET /img/camp-ready.webp` → **200**.

## Дифф trip-itog
`расхождений: 5` — только демо-данные: 3 кнопки списка походов макета (Ладога/Карелия/Валдай),
h1 «Ладога 2026» против названия реального похода. Не-данные — **0**.

## Не сделано
- список походов в сайдбаре под «Походы» (k1301) — вне этой задачи;
- секции пока в одном файле 116 строк (<300); отдельные файлы под секции не выделял.

## Гейты
typecheck чисто · lint 0 errors / 481 warnings · test 193/1516 · build 1.55 s.
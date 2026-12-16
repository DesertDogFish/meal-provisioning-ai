# Баги: паритет «Блюд» (m-recipes) с макетом — ревью k4008 срез 3

Status: READY
Created: 2026-12-16
Closed:

## B1 (k4146). Мобильный экран «Блюд» не соответствует макету m-recipes.html (разметка/шапка/контролы)

Команда ревью: `node scripts/parity/full-diff.mjs --screen m-recipes --full-tree --shots`
(390 px, mobile, фикстура «MOCK PARITY — Ладога 2026» id 50).

Scorecard 16.12.2026: structure matched 10/71, missing 61, extra 8411; styles compared 791 props,
mismatched 204 (25.79%); controls mock 22 / app 3361, missing 0, extra 3339, text 18, attr 148;
console errors 0; broken images/fonts 0; horizontal scroll нет; pixel diff 27.53% (информационно).

Причина: приложение рисует десктопный Layout (`body` без `has-phone`, `div.app-frame`, `main.app-main`,
`div.page-hero`), а не мобильный `.phone/.topbar/.view`; вместо макетных `.searchbar/#q/.seg#cats/.view#list/.card/.row`
— свои `.rm-*`-контролы (burger, переключатель вида, ссылка, фильтр поиска, строки с сердцем и «В поход»).
Нет обязательных элементов макета: 61 селектор (`div#cats.seg`, `div#list.view`, `button.row`,
`div.row-name/row-meta`, `span.row-val`, `input#q.inp` и др. — см. `tmp/m-recipes-tree.json`).

Скриншоты: `tmp/parity/m-recipes/mock-top.png` / `app-top.png` / `pixel-diff.png`.

## B2 (k4148). Данные каталога «Блюд» не совпадают с макетом (836 против 9)

Макет m-recipes.html — 9 блюд (Овсянка с сухофруктами, Манная каша с джемом, Суп борщ походный,
Суп гороховый с копчёностями, Гречка с тушёнкой, Рис с курицей, Макароны с тушёнкой, Гренки с яйцом
и сыром, Орехи и сухофрукты) и категории «каши/супы/второе/выпечка/перекусы».

Приложение на фикстуре 50 показывает 836 блюд (`Все 836`, `бутерброды 16`, `второе 105`…),
другие категории/названия; отсюда 3361 контрол против 22 макетных и text/attr-расхождения.
Правило §12 design-parity: сравнивать одинаковое состояние данных / явный список шума.

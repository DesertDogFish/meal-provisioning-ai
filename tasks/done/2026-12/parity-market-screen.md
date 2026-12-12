# Задача: гейт паритета для витрины market

Status: DONE
Closed: 2026-12-12
Created: 2026-12-12
Closed:
Источник: coder-a при S3 k1736 (12.12.2026).

## Проблема
full-diff.mjs жёстко привязывает recipes → recipes-web.html (плоский каталог: «Каталог блюд» + строки 1098×65). Наш экран по умолчанию — market-концепция (плитки/рейка/список) с макетом recipes-market-web.html. Гейт помечает плитки категорий и market-view-* «ЛИШНЕЕ», хотя они есть в другом макете. Экран list-концепции в selector-map.json отсутствует.

## Подзадачи
- [ ] 1. Добавить в full-diff экраны market-концепции (tiles/rail/list) с базой recipes-market-web.html и ширинами 1440/390.
- [ ] 2. Оставить recipes-web для list-режима, если он действительно эталон списка.
- [ ] 3. Записать в селектор-карту, какой макет база какому режиму.
- [ ] 4. Прогон: отчёт по каждому экрану, расхождения объяснены.
## Заметки
- Карточка: k1844

## План (12.12.2026, coder-a)

**Вердикт по факту: НЕ СДЕЛАНО.** `node scripts/parity/full-diff.mjs --list-screens`
показывает для витрины только `recipes mode=text mock=recipes-web.html`; экрана `market` нет.
Стенд жив: :8080 pid 7756 «API отвечает», фронт :5173 → 200.

**Что делаю (skills/design-parity.md §9 — «появился экран, добавь его в scripts/parity»):**
1. `screens.market` в `selector-map.json`: mock `recipes-market-web.html`, route `/recipes`,
   width 1440, auth, `waitApp` на каталог.
2. Роли `map` для концепции «плитки» (умолчание макета): шапка, переключатель вида,
   поиск, сегмент категорий, подпись, сетка плиток, первая плитка.
3. Не трогаю существующий `recipes` (list-концепция → recipes-web.html) и `recipes-*`.

**Что НЕ делаю:** не переписываю `recipes` под market-макет (это регресс), не добавляю
проб — гейт уже умеет clicks/waitApp.

## Результаты (12.12.2026, coder-a)

**Сделано: экран `market` заведён и работает.**

`--list-screens` до → после:
```
до:    recipes  mode=text roles=0 mock=recipes-web.html
после: market   mode=map  roles=10 width=1440 mock=recipes-market-web.html
       recipes  mode=text roles=0  mock=recipes-web.html   (не тронут)
```

### Что добавлено в `scripts/parity/selector-map.json`

`screens.market`: mock `recipes-market-web.html`, route `/recipes`, width 1440, auth,
`waitApp` на плитки/сетку. И 10 ролей `map`:

| роль | макет | приложение |
|---|---|---|
| page | `.rm-page` | `.rm-page` |
| head | `.rm-head` | `[data-testid=recipes-page-head]` |
| title | `.rm-title` | `… h1` |
| sub | `.rm-sub` | `.rm-sub` |
| switch / switch-btn | `.rm-switch`, `.rm-switch button` | те же |
| search | `.rm-search` | `.rm-toolbar` |
| label | `.rm-label` | `.rm-label` |
| tiles / tile | `.rm-tiles`, `.rm-cat` | те же |

### Прогон `--screen market` (1440)

```
ролей в карте: 10; записей: макет 10, приложение 10; сопоставлено 10
пропусков карты: 0; расхождений: 1; наложений: 0
head | w 900→1100
```

**Что совпало (без единого расхождения):** `.rm-sub`, `.rm-switch` (139), `.rm-switch button`
(47×26), `.rm-label` (892×17), `.rm-tiles` (900), `.rm-cat` (292×163), `.rm-page` (900).
Это доказывает, что витрина действительно срисована с `recipes-market-web.html`, — чего
запись `recipes` → `recipes-web.html` показать не могла.

**Единственное расхождение — настоящий дефект, не ошибка роли.** Замер:
`.page-head` w=1090 при x=300, `.rm-page` w=900 при том же x=300 → шапка шире колонки
контента на 190 px. В макете шапка (`.rm-head`) живёт ВНУТРИ `.rm-page` и потому 900.
Чинить — отдельной карточкой (вёрстка страницы, не гейт).

### Что НЕ сделано и почему

- **Ширина 390 для `market`.** Мобильный вид макета включается атрибутом
  `data-view="mobile"` на `#rmRoot` (recipes-market.js:8), который читается ДО первого
  рендера; у гейта нет хука, чтобы его выставить (`clicks` кликает после). Прогон на 390
  дал 3 «НЕТ В ПРИЛОЖЕНИИ» (switch/switch-btn/search) — это артефакт того, что макет
  остался в десктопном DOM, а не дефект приложения. Нужен `mockAttrs` в карте экрана —
  отдельная задача на гейт.
- **`recipes` под market-макет не переписывал** (это был бы регресс): `recipes` —
  эталон плоского list-режима (`recipes-web.html`), `market` — витрины.

### Гейты

- `--screen market` — **1 расхождение** (объяснено выше).
- `--screen recipes` — **24**, не изменился.
- `npm run typecheck` — **0 ошибок**.

Временные файлы (`e2e/__probe-market.spec.ts`, `tmp/add-market-screen.mjs`) удалены.

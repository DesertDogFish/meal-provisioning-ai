# Инвентаризация скриптов tmp/ (автоматический скан)

Status: IN_PROGRESS · карточка k1715 · перенос проб в `scripts/review/` (итоги и вердикты — в конце файла)

Снято: 2026-12-10 23:06 · скрипт: `tmp/inventory-scan.mjs` · сырые данные: `tmp/inventory.json`

Всего скриптов: **331** · с синтаксической ошибкой: **0** · общий объём: **1275 КБ**.

## По группам (префикс имени)

| группа | файлов | КБ | сломанных |
|---|---|---|---|
| review | 65 | 256 | 0 |
| probe | 36 | 68 | 0 |
| rv | 23 | 103 | 0 |
| debug | 15 | 29 | 0 |
| res | 14 | 53 | 0 |
| rv2 | 12 | 70 | 0 |
| int | 9 | 43 | 0 |
| rv4 | 8 | 47 | 0 |
| dbg | 7 | 9 | 0 |
| k1681 | 7 | 24 | 0 |
| rv3 | 7 | 49 | 0 |
| interactive | 6 | 59 | 0 |
| rv5 | 5 | 20 | 0 |
| sync | 5 | 23 | 0 |
| restore | 4 | 10 | 0 |
| settings | 4 | 36 | 0 |
| add | 3 | 12 | 0 |
| check | 3 | 2 | 0 |
| fix | 3 | 7 | 0 |
| itog | 3 | 13 | 0 |
| k1651 | 3 | 26 | 0 |
| k1692 | 3 | 2 | 0 |
| pwd | 3 | 11 | 0 |
| shots | 3 | 8 | 0 |
| stage | 3 | 20 | 0 |
| verify | 3 | 7 | 0 |
| api | 2 | 3 | 0 |
| delete | 2 | 3 | 0 |
| excl | 2 | 3 | 0 |
| inspect | 2 | 3 | 0 |
| k1714 | 2 | 10 | 0 |
| parity | 2 | 17 | 0 |
| patch | 2 | 1 | 0 |
| review2 | 2 | 33 | 0 |
| trips | 2 | 1 | 0 |
|  | 2 | 2 | 0 |
| api2 | 1 | 1 | 0 |
| api3 | 1 | 1 | 0 |
| approval | 1 | 3 | 0 |
| approval2 | 1 | 3 | 0 |
| audit | 1 | 6 | 0 |
| box | 1 | 1 | 0 |
| box2 | 1 | 1 | 0 |
| build | 1 | 32 | 0 |
| cat | 1 | 1 | 0 |
| checks | 1 | 15 | 0 |
| clean | 1 | 1 | 0 |
| clean629 | 1 | 1 | 0 |
| cleanup | 1 | 2 | 0 |
| composition | 1 | 10 | 0 |
| console | 1 | 1 | 0 |
| del | 1 | 2 | 0 |
| dev | 1 | 1 | 0 |
| dry | 1 | 1 | 0 |
| excluded | 1 | 8 | 0 |
| final | 1 | 1 | 0 |
| find | 1 | 1 | 0 |
| grand | 1 | 10 | 0 |
| health | 1 | 1 | 0 |
| hyp | 1 | 1 | 0 |
| hypothesis | 1 | 3 | 0 |
| inventory | 1 | 5 | 0 |
| k1690 | 1 | 1 | 0 |
| live | 1 | 2 | 0 |
| live2 | 1 | 2 | 0 |
| live3 | 1 | 2 | 0 |
| live412 | 1 | 1 | 0 |
| login320 | 1 | 1 | 0 |
| m2 | 1 | 1 | 0 |
| manual | 1 | 1 | 0 |
| mobile | 1 | 7 | 0 |
| modelnote | 1 | 1 | 0 |
| offline | 1 | 11 | 0 |
| print | 1 | 1 | 0 |
| probe2 | 1 | 2 | 0 |
| probe3 | 1 | 1 | 0 |
| probe4 | 1 | 1 | 0 |
| prog | 1 | 1 | 0 |
| prog2 | 1 | 2 | 0 |
| progress | 1 | 1 | 0 |
| rebuild | 1 | 6 | 0 |
| repro | 1 | 6 | 0 |
| seed | 1 | 1 | 0 |
| seed2 | 1 | 1 | 0 |
| shopping | 1 | 7 | 0 |
| shot | 1 | 2 | 0 |
| sidebar | 1 | 1 | 0 |
| summary | 1 | 7 | 0 |
| temp | 1 | 8 | 0 |
| widths | 1 | 1 | 0 |

## Самые крупные (кандидаты в переиспользуемые пробы)

| файл | КБ | синтаксис | данные | назначение |
|---|---|---|---|---|
| build-board.mjs | 32 | ok | 390 | import fs from 'node:fs'; |
| review2-interactive.mjs | 29 | ok | 390 1440 | * |
| rv2-interactive.mjs | 26 | ok | 390 trip:2 | * |
| interactive-checks.mjs | 26 | ok | 390 trip:2 | * |
| review-k1651-composition.mjs | 22 | ok | 390 1440 | * |
| settings-review-interactive.mjs | 21 | ok | 390 | * |
| review-int-interactive.mjs | 20 | ok | 390 | * |
| rv-itog2-main.mjs | 20 | ok | 390 | * |
| k1651-offline.mjs | 18 | ok | 390 trip:37 | * |
| rv3-offline.mjs | 18 | ok | 390 trip:37 | * |
| parity-old-parity.mjs | 16 | ok | — | * |
| checks-itog-interactive.mjs | 15 | ok | 390 trip:2 | * |
| review-stage.mjs | 15 | ok | 390 1440 | * |
| rv4-regress.mjs | 14 | ok | 390 trip:37 | * |
| sync-interactive.mjs | 14 | ok | 390 | Интерактивные проверки мобильной «Синхронизации» (skills/port-mock.md §5). Реальные клики, временные записи в IndexedDB (фейковые id — сервер не трога |
| review-persist-probe.mjs | 14 | ok | — | * |
| review-names-interactive.mjs | 13 | ok | 390 | * |
| rv4-offline.mjs | 13 | ok | 390 trip:37 | * |
| rv2-temp-trip.mjs | 13 | ok | 390 trip:2 | * |
| rv-stage.mjs | 13 | ok | 390 1440 trip:1/2/99999 | * |
| k1681-api-matrix.mjs | 12 | ok | trip:37 | * |
| review-verify-checks.mjs | 12 | ok | 390 trip:2 | * |
| res-review2-interactive.mjs | 11 | ok | 390 | * |
| review-k1677-browser.mjs | 11 | ok | 390 1440 trip:1/2/37 | * |
| offline-trip-edits.mjs | 11 | ok | 390 trip:37 | * |

## Как читать

- «данные»: зашитые ширина экрана, id походов или полигон — такие скрипты нельзя переносить как есть, нужна параметризация.
- Кандидат в `scripts/review/`: синтаксис ok, проверяет UI-поведение, не дублирует `e2e/*.spec.ts`, данные вынесены в параметры.
- Отладочные (`debug`, `dbg`) и одноразовые (`res`, `int`) по умолчанию не переносятся.

## Перенос проб в `scripts/review/` (k1715)

Status: IN_PROGRESS · оригиналы в `tmp/` не тронуты (tmp в gitignore), перенесены обобщённые копии.

Что появилось: `scripts/review/lib/temp-trip.mjs` (общие шаги на временном походе),
`scripts/review/checks-states.mjs`, `scripts/review/checks-interactions.mjs`,
`scripts/review/itog-money.mjs`. Все три работают в `real` на своём временном походе
(`AGENT TEST review …`, создаётся и удаляется в `finally`), только мобильная ширина 390.

### Вердикты по кандидатам

| кандидат | объём | вердикт | причина |
|---|---|---|---|
| `tmp/rv2-interactive.mjs` | 26 КБ, 62 проверки | дубль | Почти полностью пересекается с `interactive-checks.mjs`; пишет в поход владельца 2 (цены, отметки) и нормализует его эталон. Обобщённые сценарии (замок, ввод цены, диалоги общей суммы, пустой поиск) перенесены в `checks-states.mjs` и `checks-interactions.mjs` на временный поход. |
| `tmp/interactive-checks.mjs` | 26 КБ, 49 проверок | дубль | Тот же набор, что `rv2-interactive.mjs` (замок, подсказки, grand-диалоги, sticky), но с мутацией похода 2 и ручным восстановлением. Дубли между собой не переносятся. |
| `tmp/rv2-temp-trip.mjs` | 13 КБ, 30 проверок | перенесён | → `scripts/review/checks-states.mjs`: те же состояния (замок и его тексты, 5 подсказок, автоскрытие блока общей суммы, grand 777 ₽ и возврат к позициям), но через `lib/harness.mjs` и `lib/temp-trip.mjs`; 40 проверок, 40/40 PASS. |
| `tmp/review-verify-checks.mjs` | 12 КБ, 16 проверок | перенесён | Обобщённые действия (зазор 12 px, sticky 81 px, «К магазину», цена → PUT → reload, оба диалога, крестик, пустой поиск) → `scripts/review/checks-interactions.mjs`; 30/30 PASS. Проверки эталона похода 2 (49 overrides, отметки 628/629) не переносятся. |
| `tmp/rv-itog2-main.mjs` | 20 КБ, 5 проверок | перенесён | Инвариант денег «Итога» (факт = введённый чек, а не план; на человека; «Без цены»; табы «Закупка»/«Кто сколько»; после снятия чека — «примерно» с «≈») → `scripts/review/itog-money.mjs`; 24/24 PASS. Остальное завязано на данные похода 2 (7 позиций, ≈ 314 ₽, плановые 22/31/232 ₽) и на его ручное восстановление. |
| `tmp/interactive-stage-transition.mjs` | 7 КБ, 7 проверок | дубль | `scripts/review/stage-transition.mjs` уже покрывает ①→②→③→④ без диалогов, флаги на сервере и возврат ④→① без POST. Правка состава через UI не перенесена: она мутирует данные похода и возвращает эталон через API. |

### Прогоны перенесённых проб (390, real, временный поход)

```
node scripts/review/checks-states.mjs         → итог: 40/40 PASS
node scripts/review/checks-interactions.mjs   → итог: 30/30 PASS
node scripts/review/itog-money.mjs            → итог: 24/24 PASS
```

Первый прогон `checks-states` один раз дал флейк на гонке: модалка «Отметить всё»
не успевала отрисоваться за фиксированные 300 мс. Исправлено ожиданием модалки
(`waitFor`), после чего проба зелёная (40/40).

### Что осталось

- `checks-states` / `checks-interactions` / `itog-money` проверяют только мобильную ветку
  (селекторы `m-trip-checks` / `m-trip-itog`); веб-разметка «Чеков» и «Итога» другая.
- Кандидаты, завязанные на данные владельца, в `tmp/` остаются как есть до удаления
  владельцем.

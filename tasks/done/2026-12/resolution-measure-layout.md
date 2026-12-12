# Задача: resolution-measure - вёрстка под 390 и тач-цели

Status: DONE
Closed: 2026-12-12

Цель: на 390 px страница «Разбор названий» не видна (контент уходит за экран), кнопки 32–36 px вместо ≥44.

## Контекст
Карточка k1727. Подробности и история - в пачке `tasks/e2e-red-leftovers.md` (там же соседние e2e-остатки).

## Заметки
[BOARD] Выделено в отдельный файл 12.12.2026: пачка обслуживает 6 карточек, а guard требует одну активную работу на файл.

## Проверка 12.12.2026 (coder-a, карточка k1727) — ВЕРДИКТ: сделано

**Код уже в HEAD.** Коммит `8214d564 k1727: resolution-measure - мобильный testid, тач-цели 44px, e2e 2/2`
(ancestor HEAD = YES), файлы в рабочем дереве чистые. Новых правок не требовалось.

Что именно сделано (доказано):
- `src/styles/resolution.css:12-26` — `.resolution-page { --res-touch: 44px }` + правило
  `.resolution-page .subtabs button, .resolution-page .rowitem .btn { min-height/min-width: var(--res-touch) }`.
- `src/pages/mobile/ResolutionMobile.tsx:51` — корень `.res-m` отдаёт `data-testid="resolution-page"`
  (раньше спека ждала его и не находила).

**Правка не пустая (kill-switch).** Отключение правила в браузере возвращает ровно заявленный дефект:
| ширина | с правилом | без правила |
|---|---|---|
| 1440×900 | 18 кнопок, min 44, <44 = **0** | 18 кнопок, min 32, <44 = **18** (вкладки 36, `.rowitem .btn` 32) |
| 1280×800 | 18 кнопок, min 44, <44 = **0** | 18 кнопок, min 32, <44 = **18** |

**Прогоны (числа):**
- `e2e/resolution-measure.spec.ts` — **2 passed** (390×844 и 1440×900). Замер: 390 — scrollWidth 390/390,
  18 кнопок, min 44×44, overflowing 0, колонок карточек 1; 1440 — scrollWidth 1430/1440, 19 кнопок,
  min 44 (наименьшая «Проверить снова» 138×44), overflowing 0, клиппинга 0.
- Доп. зонд всех интерактивных состояний (вкладки auto/waiting/rejected/linked, лист «Связать»):
  <44 = **0** на обоих размерах. Зонды удалены, в дерево не попали.
- `npm run test` — **253 файла / 2032 теста passed**, 0 failed.
- `npm run typecheck:all` — **0 ошибок**.
- `npx eslint` по `ResolutionMobile.tsx` — **0 errors** (CSS вне конфига eslint: «File ignored», не ошибка).

**Не проверено / требует стенда:**
- Гейт паритета `full-diff.mjs --screen resolution-m | -m-done | -m-link` — **не выполнен**: exit 2
  «Нет доступа к API». Причина: **Docker Desktop не поднят** (служба `com.docker.service` STOPPED),
  PostgreSQL :5432 закрыт, бэкенд :8080 падает на старте
  (`Connection to localhost:5432 refused` → `FlywaySqlUnableToConnectToDbException`).
  Это красный по **стенду**, не по коду.
- `node scripts/polygon.mjs --reset` — **не выполнен** по той же причине (нет БД).

**Замечание к инфраструктуре (не дефект этой карточки):** `scripts/backend.mjs status` показывал
«API: отвечает» для процесса, который фактически висел (health 503, `/api/v1/meta` таймаут 10 с),
потому что проверка считает любой HTTP-ответ (включая 401) признаком жизни.
Кроме того, штатный `backend.mjs down` остановил зависший pid 13380, но `up` подняться не смог — БД нет.


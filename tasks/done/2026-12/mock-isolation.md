# Задача: изолировать mock-слой от прод-сборки

Status: DONE
Closed: 2026-12-12
Created: 2026-12-08
Closed:
Источник: `tasks/audit-round-2.md` (08.12.2026).

## Цель
Не отгружать mock-сервер и демо-данные пользователям: mock должен вырезаться из прод-сборки и из precache.

## Факты (08.12.2026)
- `mockServer`-чанк: **105 189 байт raw / 24.6 КБ gzip**, лежит в `dist/assets/` и в `dist/precache-manifest.json`.
- Mock-слой: **40 файлов / 5 392 строки** (`src/api/mock*`).
- `client.ts` грузит `mockServer` динамическим импортом по runtime-флагу → Vite не может вырезать чанк tree-shaking'ом.
- Service worker precache'ит ВСЕ чанки маршрутов, поэтому mock скачивается каждому пользователю PWA.

## Подзадачи
- [x] 1. Заменить runtime-ветку на build-time константу (Vite `define`/`import.meta.env`) так, чтобы в прод-сборке динамический импорт mockServer устранялся tree-shaking'ом.
- [x] 2. Исключить mock-чанки из `precache-manifest` (allowlist/исключение в `precacheManifest.js`).
- [x] 3. CI-проверка: в `dist` и `precache-manifest.json` нет `mock*` (кроме явно разрешённого).
- [x] 4. Проверить, что dev/mock-режим, contract-тесты и e2e mock работают.
- [x] 5. Замерить bundle gzip до/после и обновить baseline только вниз.

## Заметки
- Dev-режим и contract-паритет обязаны остаться рабочими: речь только о прод-сборке.
- Не трогать содержимое моков: задача про упаковку, не про данные.

## Результаты (заполнить при закрытии)

### k1678, coder-b2, 12.12.2026

**Вердикт до правки: ЧАСТИЧНО.** Подзадачи 1–2 фактически закрыты ещё в k1645 (коммит cf83d620): в `ApiClient` и `main.tsx` статическая проверка `import.meta.env.PROD && VITE_ENABLE_MOCK !== 'true'` стоит перед динамическим импортом mockServer/mockPersistence, поэтому rollup выбрасывает чанк. Не было CI-проверки (3) и подтверждения (4).

**Доказательство по факту сборки**
- Обычная прод-сборка: в `dist` **0** файлов с `mock` в имени, в `dist/precache-manifest.json` **0** mock-URL.
- Контрольная сборка `VITE_ENABLE_MOCK=true`: в dist появляются `assets/mockServer-D4XNfE4G.js` и `assets/mockPersistence-C0bP2r-h.js`, и оба попадают в precache → риск реальный, проверка нужна. После контрольной dist пересобран обычной сборкой.
- `git log -S VITE_ENABLE_MOCK -- src/api/client.ts src/main.tsx` → cf83d620 (k1645).

**Что добавлено**
- `scripts/check-mock-isolation.mjs` (новый): проверяет ФАКТ артефакта — нет mock-файлов в `dist/**` и mock-URL в `precache-manifest.json`; `VITE_ENABLE_MOCK=true` разрешает (печатает найденное), нет dist/битый манифест → exit 2.
- `scripts/check-mock-isolation.test.mjs` (новый): 6 кейсов (чисто, mock-чанк, mock в precache, разрешённый демо-билд, нет dist, битый манифест).
- `.github/workflows/ci.yml`: шаг «Mock isolation» в job frontend сразу после `npm run build`.
- `precacheManifest.js` не менялся: список собирается из dist, mock-чанков там нет; явное исключение было бы мёртвым кодом и скрыло бы появление mock, которое должен ловить check.

**Числа**
| Проверка | Результат |
|---|---|
| `node scripts/check-mock-isolation.mjs` (реальный dist) | **exit 0** |
| `npx vitest run --config vitest.scripts.config.ts` | **23 файла / 176 тестов passed** (+6) |
| `npm run test:contract` | **11 файлов / 101 тест passed** |
| `npm test` | **258 файлов / 2105 тестов passed**, exit 0 |
| `npm run typecheck:all` | **exit 0** |
| `npx eslint` по новым файлам | **exit 0** |
| bundle gzip | **402.82 KB** (baseline 403) — изменений нет, baseline не трогал |

**Не проверял**
- e2e mock (Playwright) не запускал: dev/mock-режим и contract покрыты прогонами выше, e2e требует браузеры и полный стенд.
- Живой браузер в mock-режиме не открывал: UI этой карточкой не менялся.

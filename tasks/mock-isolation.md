# Задача: изолировать mock-слой от прод-сборки

Status: READY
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
- [ ] 1. Заменить runtime-ветку на build-time константу (Vite `define`/`import.meta.env`) так, чтобы в прод-сборке динамический импорт mockServer устранялся tree-shaking'ом.
- [ ] 2. Исключить mock-чанки из `precache-manifest` (allowlist/исключение в `precacheManifest.js`).
- [ ] 3. CI-проверка: в `dist` и `precache-manifest.json` нет `mock*` (кроме явно разрешённого).
- [ ] 4. Проверить, что dev/mock-режим, contract-тесты и e2e mock работают.
- [ ] 5. Замерить bundle gzip до/после и обновить baseline только вниз.

## Заметки
- Dev-режим и contract-паритет обязаны остаться рабочими: речь только о прод-сборке.
- Не трогать содержимое моков: задача про упаковку, не про данные.

## Результаты (заполнить при закрытии)

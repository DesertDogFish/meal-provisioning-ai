# E2E (Playwright) — прогон против прод-сборки

Спеки гоняют приложение в **mock-режиме** (`apiMode=mock`), а mock в прод-сборке
включается ТОЛЬКО build-флагом `VITE_ENABLE_MOCK=true` (решение 31.10.2026,
`src/api/modeResolver.ts → mockModeAllowed`). Без флага сборка real-only:
`/auth/login` уходит в пустой бэкенд и отвечает **403** — тесты падают непонятно.
`e2e/offline-fallback.spec.ts` (k511) проверяет это в `beforeAll` и падает одной
понятной ошибкой с командой ниже.

## Прод-сборка (по умолчанию, PWA/Service Worker)

```bash
VITE_ENABLE_MOCK=true npx vite build            # ВСЕГДА пересобирать: preview отдаёт старый dist
npx vite preview --port 4319 --strictPort        # порт 4319 = E2E_PROD_PORT по умолчанию
npx playwright test e2e/offline-fallback.spec.ts # отдельный терминал
```

Windows PowerShell: `$env:VITE_ENABLE_MOCK='true'; npx vite build`.
Другой порт — `E2E_PROD_PORT=4400` (и preview, и playwright) или `E2E_BASE_URL`.

## Dev-сервер (без SW, режим E2E_OFFLINE_DEV)

```bash
npm run dev                      # 5173
E2E_OFFLINE_DEV=1 npx playwright test e2e/offline-fallback.spec.ts
```

## Прочие спеки

`npx playwright test` сам поднимает `npm run dev` (playwright.config.ts). Спеки,
которые ходят на 4319, требуют отдельного preview, поднятого вручную, — без него
падают на «сборка недоступна».

## Стоп-сигналы

- «POST /auth/login вернул 403» → пересобрали без `VITE_ENABLE_MOCK=true` или не пересобрали.
- «сборка по http://127.0.0.1:4319 недоступна» → не запущен `vite preview`.
- Зелёный прогон на старой сборке ничего не значит: проверять `dist/` по времени изменения.

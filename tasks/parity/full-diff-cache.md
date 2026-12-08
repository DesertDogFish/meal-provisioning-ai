# full-diff: защита от PWA-кэша

В `scripts/parity/full-diff.mjs` добавлено:
- `serviceWorkers: 'block'` в контексте;
- `addInitScript` с `getRegistrations().unregister()`;
- `context.route('**/sw.js', abort)`;
- `Cache-Control/Pragma: no-cache` через `setExtraHTTPHeaders`;
- после логина — unregister + `caches.delete` + reload;
- `goto(...networkidle)` + `reload` перед сбором DOM;
- cache-bust `?v=Date.now()`.

## Что видно
- live Playwright: `.ptable-row` 20, `.pager` 0, `icon-act` 44×44, usage-link 26×26 — новый DOM;
- `dist/assets/ProductsPage-W-Ocf5b2.js` содержит `icon-act` и `aria-label "Изменить …"`;
- `full-diff products` по-прежнему печатает `Изменить` 89×32 (btn-sm) и usage без padding —
  гейт берёт другой бандл, чем live-проверка, несмотря на все меры (числа 83 / 8 не изменились).

## Числа
- trip-itog: 8, все — демо-данные (походы в сайдбаре и названия), не-данные 0;
- products: 83 = 20 строк приложения против 7 демо + старый DOM-слепок в гейте.
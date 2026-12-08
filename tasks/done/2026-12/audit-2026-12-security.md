# Задача: аудит 2026-12 — безопасность

Status: DONE
Created: 2026-12-07
Closed: 2026-12-08
Источник: аудит проекта 07.12.2026 (ветка `main`, коммит `a2db49f2`), направление «безопасность».
Связанные задачи: `audit-2026-12-deps-updates.md` (уязвимости dev-зависимостей), `audit-2026-12-quality-tests.md` (XSS-тесты).

## Цель
Убрать главные риски фронтенда: ослабленную CSP и хранение refresh-токена в `localStorage`. Остальное (JWT, refresh-ротация, brute-force, контейнеры) — проверить и не сломать: там сделано хорошо.

## Факты (проверено 07.12.2026)

### 1. CSP с `'unsafe-inline'` и `'unsafe-eval'`
- `nginx.conf:15`, `:34`, `:55` (три location-блока):
  ```
  default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval';
  style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;
  font-src 'self'; connect-src 'self' https://meal-provisioning-ai.onrender.com;
  frame-ancestors 'none'; base-uri 'self'; form-action 'self'
  ```
- То же самое продублировано в `index.html:11` (`<meta http-equiv="Content-Security-Policy" ...>`) и в `vercel.json` (`headers` → CSP).
- `unsafe-eval`: в `src` **нет** `eval(`, `new Function`, `Function(` (grep 07.12 — 0 совпадений). Vite prod-сборка eval не требует; dev-режим может требовать, но dev-CSP можно ослабить отдельно.
- `unsafe-inline` для `script-src` нужен из-за inline-скриптов в `index.html` (boot-loader, см. `<script>` около строк 90+). Для `style-src` — из-за inline `<style>` в `index.html` (boot-стили).
- `connect-src` захардкожен на `https://meal-provisioning-ai.onrender.com`: для self-hosted docker это лишнее разрешение, для Render/Vercel — нужное. Лучше подставлять из env при сборке или держать только `'self'` для docker-профиля.
- `frame-ancestors 'none'` + `X-Frame-Options: DENY` — ок; `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` — ок (`nginx.conf:11-14`).
- HSTS (`Strict-Transport-Security`) в `nginx.conf` **не найден** (в `vercel.json` он есть: `max-age=31536000; includeSubDomains`). Если TLS терминируется на nginx/прокси — добавить и там (только на HTTPS-хосте).

### 2. Токены в `localStorage`
- `src/api/authInterceptor.ts:12-13`:
  ```ts
  const LS_ACCESS_KEY = 'accessToken';
  const LS_REFRESH_KEY = 'refreshToken';
  ```
- `:80-105`: access читается из `localStorage`; refresh читается из `localStorage`, отправляется в теле `POST /auth/refresh`, новый refresh пишется обратно.
- Последствия: любой XSS (в т.ч. через `unsafe-inline`) уводит **refresh на 7 дней** (`application.yml:101` `refresh-token-expiration: 604800000`), а не только часовой access (`:100`).
- Бэкенд сейчас stateless Bearer: `SecurityConfig:64` `SessionCreationPolicy.STATELESS`, `:143` `setAllowCredentials(false)`, `AuthController:31-34` `/refresh` принимает `RefreshTokenRequest` в body. Переход на httpOnly-cookie — отдельное архитектурное решение, ломает CORS/mock/contract-тесты.
- Сильные стороны, которые нельзя сломать:
  - refresh-ротация + reuse-detection: `AuthService:154+`, при повторе отозванного токена — `revokeAllByUserId` (`:177-180`), метрика `auth.refresh.reuse`;
  - HMAC-SHA256 хеш refresh-токена с отдельным ключом (`AuthService:41-55`);
  - timing-safe login / защита от user-enumeration;
  - brute-force guard: `LoginAttemptService` (в т.ч. глобальный ключ для `/refresh`, `AuthService:157`);
  - access 1 ч, refresh 7 дней, issuer/audience (`application.yml:98-107`).
- Токены дублируются в IndexedDB (Dexie): `src/db/authStorage.ts:3-16` (`saveTokens`). Logout (`AuthProvider.tsx:225-238`) чистит только localStorage; `clearTokens()` вызывается лишь при ошибке `/auth/me` (`:195`), а старт (`:123-130`) восстанавливает токены из Dexie → после выхода и перезагрузки без сети пользователь снова «вошёл» по кэшу профиля. Класс атаки тот же (XSS видит оба хранилища), но задача про refresh-токен должна учитывать оба места.

### 3. CORS
- `SecurityConfig:131` — origins из `CORS_ALLOWED_ORIGINS`; `:126-130` — **всегда** добавляются `capacitor://localhost`, `http://localhost`, `https://localhost`, `ionic://localhost`.
- В проде это лишние origins (особенно `http://localhost`). Риск невысокий (нужен контроль браузера/устройства), но лучше включать mobile-origins только для профилей `dev`/`mobile` или через отдельный env-флаг.
- `setAllowCredentials(false)` (`:143`) — согласовано с Bearer; при переходе на cookie станет `true` + точные origins (не `*`).

### 4. Проверено и в порядке
- CSRF off (`SecurityConfig:53`) — корректно для stateless Bearer; при cookie-refresh станет актуален (SameSite + CSRF-токен).
- Actuator: `SecurityConfig:75-79` — `/actuator/health`, `/actuator/info` permitAll, остальное `ADMIN`; `application-prod.yml` — `exposure.include: health,info`, `show-details: never`.
- Swagger: prod `springdoc.api-docs.enabled=false`, `swagger-ui.enabled=false`; при выключенном springdoc `/api-docs/**` → `ADMIN` (`SecurityConfig:83-90`).
- JWT_SECRET: `application.yml:99` `${JWT_SECRET:}`; fail-fast на длину ≥32 байт (проверено ранее в `JwtService`/конфиге). `docker-compose.yml:76` требует `JWT_SECRET: ${JWT_SECRET:?...}`.
- Пароли: BCrypt (`SecurityConfig:113-116`); `POSTGRES_PASSWORD` обязателен (`docker-compose.yml:30,73`); локальный `.env` не дефолтный, в git не попадает.
- `SEED_DEMO_USERS=true` — только локально; дефолт compose `false` (`docker-compose.yml:68`). Проверить прод-конфиг перед деплоем.
- Контейнеры: `read_only`, `cap_drop: ALL`, `no-new-privileges`, non-root, digest-pinned образы (`docker-compose.yml`, `Dockerfile.frontend`) — сильно.
- `npm audit --omit=dev` → **0 уязвимостей**. Dev-уязвимости — в `audit-2026-12-deps-updates.md`.

### 5. Второй проход (07.12.2026)
- Подтверждено: CSP продублирован в `nginx.conf` (3 location-блока) и `index.html:11`; в `src` нет `eval(`/`new Function`; ownership-проверки trip-scoped сервисов (Trip/Substitution/Checklist/PriceOverride/Exclusions/ManualItems) везде есть (404 вместо 403); JWT проверяет issuer/audience (`JwtService:86-87`).
- Новое: `client_max_body_size 96m` действует и на `location = /api/v1/auth/login`, и на весь `/api` (`nginx.conf`). Login не должен принимать 96 МБ (DoS по памяти/каналу); лимит нужен только загрузкам EMIS. **Исправлено 07.12.2026:** для login `1m`; проверка 413 на живом стенде не выполнялась.
- Новое: гонка refresh между вкладками. Single-flight (`src/api/authInterceptor.ts:78`) живёт в контексте одной вкладки, а refresh-токен общий (localStorage). Две вкладки одновременно ловят 401 → вторая ротация трактуется бэкендом как reuse/race (`AuthService.java:201-208`) и отзывает всю семью токенов → обе вкладки разлогинивает. Нужен cross-tab lock (BroadcastChannel/storage) или grace-window на бэкенде. **Исправлено 07.12.2026 (фронт):** Web Locks + перечитывание токена после лока; серверный grace-window не делали.
- Новое: `LoginAttemptService` хранит окна в памяти инстанса (`security/LoginAttemptService.java:90`) — при нескольких репликах лимит становится «на реплику». Для одного инстанса ок; зафиксировать в документации.
- 08.12.2026: синтаксис `nginx.conf` с этими правками проверен (`docker run … nginx -t`) → «syntax is ok, test is successful»; живой HTTPS-стенд по-прежнему не проверялся.

## Подзадачи
- [x] 1. Убрать `unsafe-eval` из `script-src` в `nginx.conf` (3 места) и `index.html:11`. Приёмка: `npm run build && Select-String -Path dist/**/* -Pattern "unsafe-eval"` пусто; e2e mock зелёный; прод-страницы не ломаются (проверить login/trips/recipes). **Сделано 08.12.2026:** убран из `nginx.conf` (3), `index.html`, `vercel.json`; `dist` без `unsafe-eval`; e2e Chromium под новым CSP — 64 passed (только внешние стенды упали).
- [x] 2. Убрать `unsafe-inline` из `script-src`:
  - вынести inline boot-скрипт из `index.html` в отдельный `/boot.js` (или сгенерировать hash и добавить `'sha256-...'`), либо
  - оставить inline, но добавить `'sha256-...'` вместо `'unsafe-inline'`.
  Приёмка: CSP без `unsafe-inline` для script; boot-loader работает; `index.html` не содержит inline `<script>` (или содержит только с hash). **Сделано 07.12.2026:** boot-скрипт вынесен в `public/boot.js`, inline `onerror` заменён capture-обработчиком в нём же; `script-src 'self'` в nginx (3), index.html, vercel.json. `npm run build` OK: в `dist/index.html` только внешние `<script>`, нет `on*`-атрибутов, `/boot.js` есть и попадает в precache; `src/pwa` + viewport 60/60. E2E в браузере не прогонялся.
- [x] 3. Для `style-src`: вынести inline `<style>` из `index.html` в CSS-файл или добавить hash. Приёмка: CSP без `unsafe-inline` для style (если возможно; Tailwind/React могут добавлять inline-стили — проверить). **Решение 08.12.2026: не делаем.** React `style={{...}}` (многочисленный в коде) тоже попадает под `style-src`; без `'unsafe-inline'` браузер заблокирует inline-стили. Убирать можно только вместе с переписыванием всех inline-стилей на классы — отдельная большая задача, не аудит-фикс.
- [x] 4. Синхронизировать CSP: оставить **один источник правды**. Сейчас `index.html` meta и `nginx.conf` дублируются; при расхождении применяется более строгая. Решение: генерировать meta из того же шаблона при сборке или убрать meta и полагаться на nginx (но тогда dev/preview без nginx будет без CSP). Приёмка: в задаче зафиксировано решение, оба места совпадают. **Сделано 08.12.2026:** паритет-гейт `npm run check:csp` (`scripts/check-csp.mjs`) проверяет все 5 вхождений (nginx ×3, meta, vercel.json) и подключён в CI. Генерацию не делали: три разных деплой-таргета дороже, а расхождение теперь невозможно незаметно. Сейчас: 5 вхождений совпадают.
- [x] 5. `connect-src`: убрать захардкоженный `https://meal-provisioning-ai.onrender.com` для docker-профиля или подставлять из env. Приёмка: docker-сборка работает с `connect-src 'self'`; Render/Vercel-профиль — с нужным доменом. **Решение 08.12.2026: не меняем.** Проверено по соседнему мобильному репо: `pull-web.ps1` сам добавляет API-origin профиля в `connect-src` (для local — `http://192.168.0.36:3000`), а web/APK-профиль ходит на onrender, поэтому origin нужен. Убирать его из nginx без env-шаблона = риск сломать прод-фронт; это отдельная инфраструктурная задача.
- [x] 6. Ограничить mobile-origins (`capacitor://`, `http://localhost`, `https://localhost`, `ionic://`) профилем `dev`/`mobile` или env-флагом. Приёмка: в prod-профиле `CORS_ALLOWED_ORIGINS` содержит только реальные домены; тест CORS (`CapacitorCorsTest`) обновлён. **Сделано 08.12.2026:** добавлен флаг `cors.mobile-origins-enabled` (env `CORS_MOBILE_ORIGINS_ENABLED`, **default true**), потому что APK на Capacitor 7 живёт на `https://localhost` и без этих origin'ов ломается — проверено мобильный репозиторий рядом. `CapacitorCorsTest` 5/5 (default), новый `MobileCorsDisabledTest` 1/1 (при false → 403).
- [x] 7. Добавить HSTS при HTTPS-терминации: `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;` (только на HTTPS-хосте). Приёмка: `curl -I https://...` содержит заголовок; на HTTP-хосте его нет. **Сделано 08.12.2026:** HSTS во всех 3 header-блоках `nginx.conf`; живой `curl -I` через nginx-контейнер отдаёт заголовок. Стенд был HTTP — браузерная проверка энфорса на HTTPS не выполнялась (на HTTP HSTS игнорируется).
- [x] 8. Оценить перенос refresh в httpOnly-cookie (отдельная задача, не в этом PR):
  - `Set-Cookie: refresh=...; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`,
  - `allowCredentials(true)` + точные origins,
  - CSRF-защита для cookie-пути,
  - access — in-memory (или короткий localStorage),
  - обновить mock/contract/e2e.
  Приёмка: ADR/решение в `ARCHITECTURE.md`; если решено не делать — зафиксировать риск и компенсирующие меры (CSP, XSS-тесты). **Решение 08.12.2026:** пока оставляем Bearer в localStorage/Dexie (офлайн-старт и Capacitor требуют токены в JS), риск принят с компенсациями — `ARCHITECTURE.md`, ADR 15.
- [x] 9. Проверить security-заголовки на живом стенде: `curl -sI http://localhost:3000 | Select-String -Pattern 'Content-Security|X-Frame|Referrer|Permissions|Strict-Transport'`. Приёмка: вывод приложен к задаче. **Проверено 08.12.2026:** nginx в контейнере с текущими `nginx.conf` + `dist`, `curl -I http://localhost:18080/` → 200 и заголовки: CSP `script-src 'self'` (без unsafe-*), `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` для index. Стенд по HTTP, не HTTPS: HSTS отдаётся, но браузер применит его только по HTTPS.
- [x] 10. Обновить dev-зависимости с critical/high (см. `audit-2026-12-deps-updates.md`), чтобы `npm audit` не пугал разработчиков. **Сделано 08.12.2026:** `cross-spawn` 7.1.2, `ws` 8.23.1; остались 2 moderate у `depcheck` (breaking-фикс отложен).
- [x] 11. Очищать токены и профиль в IndexedDB при logout и потере сессии (`clearTokens()` в `AuthProvider.logout`/обработчике `auth:session-lost`). Приёмка: тест «logout → перезагрузка без сети» не восстанавливает пользователя. Файлы: `AuthProvider.tsx`, `authStorage.ts`, тесты. **Сделано 07.12.2026**: `clearTokens()` в `logout` и `onSessionLost`; `AuthProvider.test.tsx` 10/10 + 34 смежных теста зелёные.
- [x] 12. Сузить `client_max_body_size` для login (например, `1m`), оставив `96m` только для EMIS-загрузок. Приёмка: большое тело на login → 413, загрузка EMIS работает. **Проверено 08.12.2026:** 2 МБ POST на login через живой nginx → **413**, маленькое тело → 503 (дошло до мёртвого upstream). `/api` для EMIS остался 96m.
- [x] 13. Убрать гонку refresh между вкладками (BroadcastChannel-лок или серверный grace-window с идемпотентной ротацией). Приёмка: две вкладки с истёкшим access не разлогинивают друг друга. Не ломать reuse-detection (`AuthService.java:174-208`). **Сделано 07.12.2026 (фронт):** Web Locks `provision-auth-refresh` в `authInterceptor` + перечитывание refresh-токена после лока; тест «вторая вкладка не шлёт устаревший refresh», `src/api` 309/309. Серверный grace-window не делали.
- [x] 14. Учесть IndexedDB во всех решениях по хранению токенов (п. 8): список хранилищ и мест очистки должен быть полным. **Сделано 08.12.2026:** IndexedDB учтён в ADR 15; logout и session-lost очищают Dexie (`clearTokens`).

## Приёмка задачи
- `nginx.conf` и `index.html` не содержат `'unsafe-eval'`.
- `script-src` не содержит `'unsafe-inline'` (или содержит только hash/nonce).
- `npm run build` + e2e mock зелёные; ручная проверка login → trips → recipes → products.
- `curl -I` показывает ожидаемые заголовки (CSP, HSTS при HTTPS).
- Решение по refresh-токену зафиксировано (сделано / отложено с обоснованием).
- `npm audit --omit=dev` остаётся 0.

## Заметки
- CSP в meta и в nginx действуют одновременно; браузер применяет самую строгую. Не «почините» только одно место — проверяйте оба.
- `unsafe-inline` для style может понадобиться из-за React inline-style (`style={{...}}`) — это не CSP inline-style (React ставит атрибуты, не `<style>`), но Tailwind/библиотеки могут вставлять `<style>`. Проверьте `document.querySelectorAll('style')` в проде.
  **Уточнение второго прохода (07.12.2026):** `style`-атрибуты React ТОЖЕ попадают под `style-src` — без `'unsafe-inline'` браузер их блокирует. Пока `style={{...}}` есть в коде, убирать `unsafe-inline` из `style-src` нельзя.
- Не ломайте `AuthService` reuse-detection: это одна из сильнейших частей проекта.
- Не запускайте тяжёлые тесты в общем worktree — другие агенты работают (см. `skills/testing.md`).

## Результаты
- Итоговый CSP: `script-src 'self'` (boot-скрипт в `/boot.js`), `style-src 'self' 'unsafe-inline'` (React inline-style), паритет всех 5 вхождений охраняет `npm run check:csp`.
- Решение по refresh-токену: остаётся Bearer в localStorage/Dexie (ADR 15) с компенсациями; httpOnly-cookie отложен.
- Проверка заголовков (`curl -I`): CSP, HSTS, X-Frame DENY, nosniff, Referrer-Policy, Permissions-Policy, no-store отдаются живым nginx; login 2 МБ → 413.
- Ссылка на CI/e2e run: e2e chromium 64 passed (внешние стенды не подняты); CI не пушили.

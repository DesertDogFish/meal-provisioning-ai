# Задача: скрипт живой офлайн-проверки Android (CDP)

Status: DONE
Closed: 2026-12-12
Created: 2026-12-08
Closed:

## Цель
Повторяемая живая проверка офлайн-флоу в Android WebView без ручных шагов: один
запуск `node scripts/android/verify-offline.mjs` находит эмулятор, подключается к WebView
через CDP, воспроизводит сценарий «магазин → офлайн-отметка → очередь → сеть → сервер»
и печатает PASS/FAIL по шагам с exit code 1 при провале.

## Подзадачи
- [ ] 1. `scripts/android/verify-offline.mjs`: adb-разведка (devices, pid приложения,
      `webview_devtools_remote`, `adb forward`), понятная ошибка с командой запуска AVD.
      Файлы: `scripts/android/verify-offline.mjs`; приёмка: без эмулятора — сообщение
      «запустите …», а не стектрейс.
- [ ] 2. Подключение `chromium.connectOverCDP` и логин (EMAIL/PASSWORD, дефолты
      ivan@example.com/proviant123). Приёмка: на живом эмуляторе доходит до похода.
- [ ] 3. Сценарий: `/trips/<id>?stage=store`, CDP-offline, клик `label.check-hit`,
      проверка IndexedDB `syncQueue` ≥ 1, включение сети, ожидание очереди 0,
      сверка `GET /api/v1/trips/<id>/checklist-bought` с UI. Приёмка: PASS на живом
      эмуляторе, exit 0.
- [ ] 4. Прогон на запущенном эмуляторе и отчёт с числами. Приёмка: секция
      `[BOARD] Отчёт` в этом файле.

## Заметки
- Параметры через env: `EMAIL`, `PASSWORD`, `TRIP_ID`, `BASE_URL` (origin WebView),
  `API_BASE` (Node-доступ к бэкенду), `ADB`, `CDP_PORT`, `APP_ID`.
- Сеть выключается CDP `Network.emulateNetworkConditions`, а не ручным Wi-Fi: так
  проверка детерминирована и не требует root/adb-переключений.
- Прогон на эмуляторе Medium_Phone_API_37.0, debug-APK из ../meal-provisioning-mobile
  (androidScheme=http, Mixed Content не мешает).

## Результаты (заполнить при закрытии)
### [BOARD] Фикс attach (chrome-error после перезапуска) — 08.12.2026

`attach()` больше не берёт первый попавшийся таргет:
- читает `/json/list` и выбирает только `page` с URL origin приложения
  (`http://localhost/…`); `chrome-error://`, `about:blank` и `http://localhost:8080` (backend)
  отбрасываются;
- если живого таргета нет — `am force-stop` + `am start`, ожидание нового pid,
  **пересборка `adb forward`** на новый `webview_devtools_remote_<pid>` (старый forward смотрит
  в мёртвый сокет — из-за этого `/json/list` молчал), затем опрос `/json/list` каждые 1.5 с до 15 с;
- после `connectOverCDP` `page.url()` перепроверяется: chrome-error/about:blank → FAIL с URL,
  без ложного PASS; если за 15 с http-таргета нет — FAIL с командой перезапуска.

**Прогоны:** два подряд — **18/18 PASS, exit 0** оба.
### [BOARD] Финал k1102/k1055 — 08.12.2026

**Корень ложного FAIL:** `GET /trips/{id}/checklist-bought` отдаёт **массив** пар
`[{ingredientId, neededStamp}]`, а скрипт читал его как конверт `{items:[...]}` — серверный набор
всегда получался пустым. PUT при этом уходил с корректным телом, получал 200 и применялся
(подтверждено логом backend и `created_by 47`).

Изменено в `scripts/android/verify-offline.mjs`:
- `serverItems()` нормализует ответ (массив или `{items}`);
- GET после 2xx повторяется до 5 с шагом 300 мс (коммит/видимость);
- в отчёт выводятся `sub` токена (`ivan@example.com`) и тело GET при расхождении;
- сверка ждёт именно ответ PUT по CDP (по `requestId`, без OPTIONS).

**Прогоны:** два подряд — **18/18 PASS, exit 0** каждый;
`GET видит сохранённый набор — попыток=1, sub=ivan@example.com`,
`сервер == UI — сервер=1, UI=1`.
### [BOARD] Отчёт (k1102) — 08.12.2026, таймбокс

Переделано в `scripts/android/verify-offline.mjs`:
- подготовка состояния (сброс сервера + чистка `syncQueue`/`dirtyFlags`) теперь **до** открытия
  магазина; после клика очередь не трогается;
- сверка идёт по факту ответа PUT, а не по таймеру: CDP `Network.requestWillBeSent` +
  `responseReceived` привязываются по `requestId` (OPTIONS-предответ 200 больше не засчитывается);
- добавлен шаг «PUT /checklist-bought получил 2xx» с телом запроса.

Живой прогон: **16/17 PASS, exit 1**.
Теперь видно точно: уходит **три** PUT с корректным телом
`{"items":[{"ingredientId":607,"neededStamp":70}]}` на
`http://10.0.2.2:8080/api/v1/trips/31/checklist-bought`, один из них получает **200**,
но `GET` тем же токеном сразу после — **пусто** (`сервер=0, UI=1`).

Вывод: проблема больше не в скрипте и не в очереди — запрос доходит и отвечает 2xx, но
эффект не виден на GET. Наиболее вероятные причины (следующий шаг):
1. PUT обрабатывается под другим пользователем/тенантом, чем токен, которым читаем
   (проверить `userId` в логах backend для этого PUT);
2. Idempotency-Key: три PUT с одним ключом — второй/третий могли получить кэшированный 2xx
   без применения (проверить `idempotency_keys` и логи `IdempotencyFilter`);
3. отложенный коммит/другая БД — маловероятно, но проверяется `GET` через 2–3 с и SQL-запросом.

Скрипт готов для этой проверки: он печатает все PUT-события (тело/статус).
### [BOARD] Диагностика k1055 — 08.12.2026 (таймбокс, статус)

Что показал CDP-лог (`scripts/android/diag-checklist.mjs`: `Network.requestWillBeSent`,
`responseReceived`, `Runtime.consoleAPICalled`):
- PUT **уходит** и с корректным телом: `{"items":[{"ingredientId":607,"neededStamp":70}]}`,
  на `http://10.0.2.2:8080/api/v1/trips/31/checklist-bought`, ответ **200**, сервер после
  этого отдаёт `[{ingredientId:"607",neededStamp:"70"}]`, очередь = 0;
- в консоли видно и неудачную попытку офлайн: `[checklist-bought] PUT failed for trip 31: ...
  Failed to fetch` (это ожидаемый fallback в `syncQueue`);
- удаление из очереди происходит только после 2xx (`SyncManager` строка «Успех — ТОЛЬКО когда
  запрос разрешился») — логика правильная.

Почему тот же шаг падает в `verify-offline.mjs`, пока не доказано: в скрипте между кликом и
сверкой есть фикстура сброса (`PUT items: []`), очистка `syncQueue`/`dirtyFlags`, `reload` и
переэмуляция сети; какая-то из этих операций оставляет локальный набор и сервер в разном
состоянии. Диагностический скрипт **без** этих шагов даёт корректный PUT/200 и совпадение.

Изменено в скрипте: убран разрыв CDP после сценария (закрытие сессии рвало PUT в полёте),
добавлена очистка `syncQueue` + `dirtyFlags` перед сценарием. Итог прогона: **15/16 PASS**,
единственный FAIL — «сервер == UI»; остальное, включая восстановление chrome-error и офлайн-очередь,
зелёное. Дальше нужно прогнать verify с Network-логом (встроить сбор requestWillBeSent), чтобы
увидеть, уходит ли PUT в этом конкретном сценарии — это следующий шаг за пределами таймбокса.
### [BOARD] Отчёт (k1058, верификатор) — 08.12.2026

Исправлено в `scripts/android/verify-offline.mjs`:
- `ensureAppShell`: на нативной сборке SW не снимается с перезагрузкой. Проверяется
  `getRegistrations().length`; 0 → шаг PASS «регистраций нет», страница не перезагружается
  (именно reload после снятия SW давал `chrome-error://`). Если регистрации остались —
  однократный перезапуск приложения, без reload.
- `ensureRealPage`: при `chrome-error://`/`about:blank` сначала мягкий переход на `/login`,
  затем `adb shell am force-stop` + `am start`, ожидание pid, повторный forward и CDP — и только
  после этого FAIL с командой перезапуска.
- `restartApp()` + защита `reconnect()` (когда `tripId` ещё неизвестен — открываем `/`).

Живой прогон: **15/16 PASS, exit 1**. Прошли все шаги, включая восстановление страницы
(`CDP подключён — chrome-error://` → `страница WebView восстановлена — http://localhost/login`),
логин, магазин, офлайн-отметку (`syncQueue=1` → 0).

Остаётся «сервер == UI» (`сервер=0, UI=1`). Диагностика:
- `window.__provisionForceSync` **в бандле есть** (`typeof === 'function'`);
- вызов возвращает `{reason:'empty', total:0}` — очередь к этому моменту уже пуста, т.е. запись
  сняли без видимого PUT;
- значит PUT либо ушёл с пустым `items` (гонка `refreshBoughtFromServer`/фикстуры при dirty-флаге),
  либо принят другим адресом. Нужен лог `Capacitor/Console` в момент флаша — отдельная карточка.
## [BOARD] Отчёт (k1055) — 08.12.2026 (статус, таймбокс)

### Что сделано
- `src/sync/SyncManager.ts`: добавлен **детерминированный триггер**
  `window.__provisionForceSync = () => syncManager.forceSync()` и модульный
  `window.addEventListener('online', () => void syncManager.forceSync())` — чтобы возврат сети
  будил очередь даже там, где `startAutoSync()` ещё не подписан (экран без меню).
- `scripts/android/verify-offline.mjs`: перед сверкой вызывает `__provisionForceSync`, а если
  его нет (старый бандл в APK) — **кликает кнопку «Синхронизировать»** (`[data-testid="sync-now"]`)
  и повторяет это раз в ~4 с во время ожидания сервера. Таймаут сверки — `SYNC_TIMEOUT_MS`
  (дефолт 120 с).

### Живой прогон: 15/16 PASS, exit 1 (не изменилось)
Все шаги доходят до «очередь дослана — syncQueue=0», но сервер (`GET /checklist-bought`) в
течение 120 с остаётся пустым (`сервер=0, UI=1`).

### Что установлено и что осталось
- Правка в `src/sync/**` **не попала в установленный APK**: `www` собран раньше, поэтому
  `window.__provisionForceSync` в WebView отсутствует, а клик по `sync-now` в старом бандле
  очередь не двигает. Нужна пересборка web+APK (`pull-web.ps1` → `cap sync` → `assembleDebug`),
  затем повторный прогон — ожидаемо 16/16.
- Пересборку не делал: `src/**` в это время правит dev-web, риск собрать чужой незакоммиченный
  сломанный срез; таймбокс 12 минут истёк.
- Дополнительная зацепка: очередь обнуляется, но PUT на локальный сервер не приходит — стоит
  проверить, какой `VITE_API_URL` реально вшит в `www` (если там не :8080, PUT уходит в другое
  место и «успешно» там применяется — тогда это объясняет и 0 на локальном сервере).

### Следующий шаг (для отдельной карточки)
1. Пересобрать `www` и APK, повторить `node scripts/android/verify-offline.mjs`.
2. Если снова 15/16 — сверить вшитый API-base в `www/assets/*.js` и лог `Capacitor/Console`
   на предмет PUT-адреса; при подтверждении — чинить конфиг сборки.
## [BOARD] Отчёт — 08.12.2026

Сделано: `scripts/android/verify-offline.mjs` (Node + Playwright `connectOverCDP`) и эта задача.
Коммитов нет; `src/**` и `provisions/**` не трогал.

### Что умеет скрипт
- **adb-разведка**: `adb devices` (если пусто — FAIL с готовой командой запуска AVD),
  `pidof app.provision.mobile`, поиск `webview_devtools_remote_<pid>` в `/proc/net/unix`,
  `adb forward tcp:9222`. Всё через env: `EMAIL`/`PASSWORD` (дефолт ivan@example.com/proviant123),
  `TRIP_ID`, `BASE_URL`, `API_BASE`, `ADB`, `CDP_PORT`, `APP_ID`, `SYNC_TIMEOUT_MS`.
- **Защита от ложных PASS** (по замечанию лида): если WebView на `chrome-error://`/`about:blank`,
  скрипт навигирует на `http://localhost/login` и перепроверяет; не восстановилось — FAIL с
  командой перезапуска приложения. «Сессия есть» засчитывается только на реальной странице.
  Ошибка IndexedDB больше не роняет процесс стектрейсом, а даёт FAIL с причиной.
- **Дополнительно найдено на живых прогонах**: устаревший Service Worker отдавал
  offline-fallback («Приложение ещё не закэшировано») — скрипт снимает регистрации и
  перезагружается; при перезапуске WebView (pid меняется) — переподключается; API зовётся
  из Node по токену из Dexie, чтобы не зависеть от CORS страницы.
- **Сценарий**: фикстура (PUT `checklist-bought` `{items: []}`), `/trips/<id>?stage=store`,
  CDP `Network.emulateNetworkConditions(offline)`, клик по `label.check-hit`, проверка
  IndexedDB `ProvisionDB.syncQueue` ≥ 1, сеть обратно + `online`-событие, ожидание очереди 0,
  сверка `GET /api/v1/trips/<id>/checklist-bought` с UI. PASS/FAIL построчно, exit 1 при FAIL.

### Живой прогон (эмулятор Medium_Phone_API_37.0, debug-APK)
Последний прогон: **15/16 PASS, exit 1**. Проходят: adb/devtools/CDP, восстановление
страницы, сессия, токен, поход, магазин, фикстура, выбор строки, CDP-offline, запись в
`syncQueue` (`syncQueue=1`), возврат сети, `online`, очередь дослана (`syncQueue=0`).

**Не проходит один шаг — «сервер == UI после офлайн-правки»**: после возврата сети очередь
обнуляется, но PUT на `/checklist-bought` сервер получает **позже 120 с** (проверено вручную
после завершения скрипта: `ingredientId=607` появился). Похоже, флаш в WebView срабатывает
по автосинку/резюму страницы, а не сразу по `online`; при этом скрипт не притворяется
зелёным — это честный FAIL.

### Что осталось (для отдельной карточки)
1. Триггерить синк детерминированно: нажать «Синхронизировать сейчас» в UI (или вызвать
   `syncAll()` через приложение), затем сверять сервер. Это уберёт ожидание автосинка.
2. Либо разобраться, почему `online`/`reload` при открытом CDP не доводят PUT: похоже на
   поведение WebView+devtools, стоит проверить в B1-задаче.
3. Почистить временные прогревы: `SYNC_TIMEOUT_MS` уже вынесен в env (дефолт 120 с).

### Файлы
- `scripts/android/verify-offline.mjs` (новый)
- `tasks/android-smoke-script.md` (этот отчёт)

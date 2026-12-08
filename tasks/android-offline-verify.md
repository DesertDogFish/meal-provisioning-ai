# Задача: Android WebView — офлайн-проверка (k579) и найденные дефекты

Status: IN_PROGRESS
Created: 2026-12-08
Closed:

## Цель
Живая проверка офлайн-флоу в Android WebView (APK, реальный backend) и устранение найденных дефектов.

## Окружение проверки
- SDK: D:/Android/Sdk, AVD Medium_Phone_API_37.0 (android-37), эмулятор запущен с окном.
- APK: debug-сборка ../meal-provisioning-mobile с web из main (VITE_API_URL=http://10.0.2.2:8080/api/v1).
- Backend: локальный Spring Boot :8080, PostgreSQL в Docker; пользователь ivan@example.com.
- Управление: adb forward → WebView devtools (CDP) → Playwright connectOverCDP.

## Проверено (работает)
- Логин, список походов, страница похода, этапы, магазин, чеки — рендерятся в WebView.
- Офлайн-баннер: «Вы офлайн — изменения сохраняются локально», «Офлайн: доступно 408 блюд»,
  «Офлайн · в очереди 0» — присутствует и меняется при переключении сети.
- Приём пищи, добавленный онлайн, сохраняется на сервере и появляется в раскрытом дне.

## Дефекты (найдены на живом Android)
- [ ] BUG B1: офлайн-переключение «взято» в магазине не сохраняется: UI меняется, но в Dexie
  `checklistBought` 0 записей и `syncQueue` 0; после возврата сети уходит `PUT ... 0 item(s)` →
  изменение теряется (лог: `[checklist-bought] PUT failed ... 0 item(s), Failed to fetch`).
  Файлы: `src/**` (checklist bought offline path). Приёмка: офлайн-тумблер → очередь/бэклог → после сети сервер
  содержит изменение; тест на офлайн-переключение.
- [ ] BUG B2: офлайн-поиск блюда в модалке «Добавить приём» пуст (0 опций), хотя баннер сообщает
  «доступно 408 блюд» — кэш каталога не используется поиском. Файлы: `RecipeSearchSelect`/`AddMealModal`,
  `src/offline/*`. Приёмка: офлайн-поиск находит блюда из кэша; тест.
- [ ] BUG B3: WebView (https://localhost) грузит API по http://10.0.2.2:8080 — Mixed Content warnings;
  часть запросов может блокироваться. Решение: https-прокси/разрешённый origin или настройка Capacitor
  (`allowMixedContent` только для debug) — согласовать с владельцем; приёмка: нет Mixed Content в консоли,
  офлайн/онлайн-запросы проходят.

## Заметки
- Управление эмулятором: `adb shell monkey -p app.provision.mobile -c android.intent.category.LAUNCHER 1`.
- Перезапуск эмулятора без снапшота иногда оставляет SW-кэш пустым: лечится `adb shell pm clear app.provision.mobile`.
- TODO после фиксов: повторить сценарий и закрыть k579.

## Результаты (заполнить при закрытии)
## [BOARD] Отчёт (B3) — 08.12.2026

Поток: `dev-backend` (саб-агент, без доступа к канбану). Коммитов нет; `provisions/**`
только читал; мобильный репозиторий — только конфиг/сборка, без ломки.

### 1. Варианты и почему выбран этот
| Вариант | Плюсы | Минусы | Вердикт |
|---|---|---|---|
| (a) `server.androidScheme: 'http'` только для debug | источник страницы `http://localhost` — Mixed Content исчезает по определению; release не меняется; 2 файла в debug source set | в debug меняется origin (localStorage/сессия: re-login) | **выбран** |
| (b) https-прокси/туннель к backend | «правильно» и для release | нужен TLS-сертификат, прокси и доверие к нему в WebView; для dev это лишняя инфраструктура, необратимо при раздаче коллегам | отклонён |
| (c) `allowMixedContent` только debug | один флаг | отключает защиту от mixed content целиком (а не устраняет причину); предупреждение/небезопасный origin остаются; легко утащить в release | отклонён |
| (d) API по https в dev | честный https | самоподписанный сертификат нужно ставить в trust store эмулятора/WebView; бэкенд локально на http | отклонён для dev |

Выбран **(a)**: минимальный, обратимый, release-профиль не трогает. Реализован **без правки
корневого `capacitor.config.json`** — через Gradle debug source set, который перекрывает
main-ассеты только в debug-сборке.

### 2. Что изменено (только mobile, только debug)
1. `android/app/src/debug/assets/capacitor.config.json` (новый) — копия main-конфига, но
   `server.androidScheme: "http"` + `server.cleartext: true`. Gradle debug source set
   перекрывает main-ассеты только в debug-сборке.
2. `.gitignore` — две негации `!android/app/src/debug/assets/` и
   `!android/app/src/debug/assets/capacitor.config.json`: без них общее правило `assets/`
   (мастера арта) молча исключило бы фикс из коммита.
3. `android/app/src/debug/AndroidManifest.xml` **менять не пришлось**: в нём уже был
   `usesCleartextTraffic="true"` для локального бэкенда (комментарий упоминает :3000) —
   сверил хэш файла с HEAD, он совпадает.

Корневой `capacitor.config.json` и `android/app/src/main/assets/capacitor.config.json` остались
`https`; release-манифест cleartext не получает.

### 3. Проверка на эмуляторе (Medium_Phone_API_37.0, adb)
**До:** страница `https://localhost/`, в консоли WebView:
```
warning: Mixed Content: The page at 'https://localhost/' was loaded over HTTPS, but requested
an insecure resource 'http://10.0.2.2:8080/api/v1/meta'. This content should also be served over HTTPS.
```
**После сборки debug APK:** страница **`http://localhost/login`**, Mixed Content в консоли
**нет ни одного**, API-запросы идут:
```
fetch http://10.0.2.2:8080/api/v1/meta     -> HTTP 200
fetch http://10.0.2.2:8080/api/v1/auth/me  -> HTTP 401   (норма без токена)
```
Приложение стартует: `[native-ui] insets applied`, `StatusBar overlay enabled`, Network-плагин
подписан — т.е. веб-слой и нативные шимы живы.

Метод проверки: `adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>` → CDP по
WebSocket (Node 24, глобальный `WebSocket`): `Log.enable` + `Runtime.evaluate` с `fetch`;
скрипт-зонд лежал в TEMP, в репозиторий не попал.

### 4. Release не сломан (проверено)
| Проверка | Результат |
|---|---|
| `assembleRelease` | **BUILD SUCCESSFUL** (29 с), `app-release-unsigned.apk` собран |
| `assets/capacitor.config.json` в release APK | `androidScheme: https` (только) |
| `assets/capacitor.config.json` в debug APK | `androidScheme: http`, `cleartext: true` |
| `usesCleartextTraffic` в merged manifest | debug: 1, **release: 0** |
| корневой конфиг / main assets | `https` (как было) |

То есть release-профиль остаётся https-only и без cleartext, а послабление живёт ровно
в debug-варианте сборки.

### 5. Последствия и оговорки
- В debug меняется origin (`https://localhost` → `http://localhost`): старая сессия и
  IndexedDB-кэш под https-origin не видны, после установки нужен повторный вход. Это
  ожидаемо и касается только debug; release-origin не меняется.
- Прод/релиз по-прежнему требует https-API (`https://meal-provisioning-ai.onrender.com` уже
  в CSP), никакие послабления туда не просачиваются.
- Реальный девайс/прод-API не проверял: проверка на эмуляторе с локальным backend, как в задаче.
- В канбан не писал; чекбокс «BUG B3» в файле не отмечал — оставляю на закрытие после ревью.

После второй сборки/установки (уже с исправленным .gitignore) проверка повторена:
страница `http://localhost/`, **ни одного Mixed Content**, `meta HTTP 200`, `auth/me HTTP 401`.

### 6. Файлы
- `../meal-provisioning-mobile/android/app/src/debug/assets/capacitor.config.json` (новый)
- `../meal-provisioning-mobile/.gitignore` (+2 негации для debug-ассетов)
- `../meal-provisioning-mobile/android/app/src/debug/AndroidManifest.xml` — без изменений
  (хэш совпадает с HEAD)
- `tasks/android-offline-verify.md` (этот отчёт)

## [BOARD] Отчёт (B1/B2) — 08.12.2026

### B1 (k1007) — офлайн-«взято» терялось
**Корень:** `toggleBought` → `setBought` писал только в синхронный кэш и сразу
запускал PUT; при офлайне PUT падал, **persistent-очереди не было**. Плюс гонка
гидратации: `hydrateChecklist` мог заменить свежий кэш прочитанной (пустой) базой.
**Исправлено:**
- при неуспешном PUT набор сохраняется в `syncQueue` (`checklist/update`,
  `payload.items` — те же server-пары `ingredientId/neededStamp`), предыдущая
  запись по походу заменяется, чтобы не плодить дубли;
- успешный PUT снимает подстраховочную запись;
- `hydrateChecklist` объединяет прочитанное из Dexie с уже переключённым кэшем,
  а не затирает его;
- Dexie-запись остаётся владельцем (`ChecklistRepository.setBought`), очередь —
  страховка на случай сбоя/перезагрузки.

### B2 (k1009) — офлайн-поиск блюда пуст
**Корень:** `AddMealModal` грузил каталог и поиск только через `getRecipes()`;
`catch` молча оставлял пустой массив, кэш `readLocalRecipes()` не использовался.
**Исправлено:**
- при ошибке первичной загрузки каталог берётся из `readLocalRecipes()`;
- при ошибке поискового запроса — поиск по кэшу: имя **и состав** ингредиентов;
- в hint опций добавлены первые ингредиенты, поэтому внутренний фильтр
  `RecipeSearchSelect` не отбрасывает найденное по составу блюдо.

### Тесты
- `tripStaging.boughtOffline.test.ts` (2): сбой PUT → набор в Dexie-кэше +
  `checklist` в очереди с `items`; успешный PUT снимает подстраховку.
- `AddMealModal.test.tsx` (+1): `getRecipes` падает → каталог из кэша, запрос
  «рыба» находит блюдо по составу.

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **208 файлов / 1659 тестов** (+3) |
| build | **успешно** |

### Файлы
`src/utils/tripStaging.ts`, `src/repositories/ChecklistStore.ts`, `src/api/checklist.ts`,
`src/components/AddMealModal.tsx`, тесты `tripStaging.boughtOffline.test.ts`,
`AddMealModal.test.tsx`.

### Ограничения
- B3 (Mixed Content) не трогал — это конфигурация WebView/Capacitor.
- В эмуляторе не проверял (по договорённости: unit-тесты Dexie/очереди; APK
  пересобирает и проверяет лид).

## [BOARD] Отчёт (B1, live) — 08.12.2026

### Воспроизведение через CDP (эмулятор, старый APK)
`connectOverCDP` → `http://localhost/trips/31?stage=store`, `context.setOffline(true)`,
клик `label.check-hit` первого (уже отмеченного) продукта.
| Момент | `checklistBought` | `syncQueue` | `dirtyFlags` | UI |
|---|---|---|---|---|
| до клика | 1 (`607@70`) | 0 | bought=false | — |
| после офлайн-снятия | **0** | **0** | **false** | «Синхронизировано» |
| после online | 0 | 0 | false | сервер не изменился |

### Найденные причины (не одна)
1. `queueBoughtFallback` **пропускал пустой набор**: снятие последней галочки
   (`items: []`) не попадало в очередь вообще.
2. В ветке ошибки PUT dirty снимался, если локальный набор пуст — система
   считала правку доставленной; повтор не запускался.
3. `refreshBoughtFromServer` при dirty **сливал** серверный набор с локальным:
   удалённая галочка возвращалась с сервера (даже если бы очередь сработала).

### Исправление
- пустой набор теперь ставится в очередь как полноценная замена (`items: []`);
- dirty снимается только для набора из **неотправляемых** ключей (битые ключи),
  а не для легитимного пустого набора;
- добавлены tombstone-ключи удалённых отметок (`trip-bought-removed-<trip>`):
  refresh сливает сервер + локальное, но **исключает** явно снятые ключи;
  tombstones очищаются после успешного PUT;
- успешный PUT снимает подстраховочную запись очереди.

### Тесты
`tripStaging.boughtOffline.test.ts` (3): сбой PUT → очередь; снятие последней
галочки → очередь `items: []`; успех → подстраховка снята. Плюс существующие
`tripStaging.server.test.ts` (17) — union с сервером и снятие dirty не сломаны.

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **208 файлов / 1660 тестов** (+1) |
| build | **успешно** |

### Ограничение
В живом APK **не подтверждено**: устройство крутит старый bundle (правки этого
среза в APK ещё нет). После пересборки APK повторить тот же CDP-сценарий:
ожидание — `syncQueue` ≥ 1 сразу после клика (в т.ч. при снятии последней
галочки), после online — `checklistBought` на сервере совпадает с UI.

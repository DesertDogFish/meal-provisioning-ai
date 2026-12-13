# Задача: детерминированный триггер синка в Android CDP-проверке

Status: IN_PROGRESS
Created: 2026-12-12
Closed:
Источник: остаток k1653 (tasks/done/2026-12/android-smoke-script.md), 08.12.2026.

## Цель
В `node scripts/android/verify-offline.mjs` шаг «сервер == UI после офлайн-правки» должен детерминированно дожидаться досылки, а не надеяться на автосинк.

## Подзадачи
- [ ] 1. После возврата сети нажать «Синхронизировать сейчас» в UI (или вызвать syncAll() в приложении) вместо ожидания автосинка.
- [ ] 2. Сверить, почему online/reload при открытом CDP не доводят PUT (поведение WebView+devtools).
- [ ] 3. Прибрать временные прогревы: SYNC_TIMEOUT_MS из env (дефолт 120 с).
- [ ] 4. Живой прогон на эмуляторе: PASS, exit 0; числа в файле.

## Заметки
- Требуется эмулятор Android + debug-APK из ../meal-provisioning-mobile.
- Карточка: k1830

## Результаты (заполнить при закрытии)
## План (research 13.12.2026, без устройства)

Прочитано: `scripts/android/verify-offline.mjs` (536 строк), `scripts/android/diag-checklist.mjs`.

### Что уже сделано в коде (подзадачи 1 и 3)
- **п.1**: после возврата сети скрипт шлёт `kickSync` (`dispatchEvent('online')`) и детерминированно дёргает
  `window.__provisionForceSync()`, а если хука нет — кнопку «Синхронизировать» (строки 442–456).
- **п.3**: `SYNC_TIMEOUT_MS` больше не используется, сверка идёт по факту PUT-ответа (строки 38, 412–425).

### Что осталось (подзадачи 2 и 4)
- **п.2** (разбор, нужен WebView): почему при открытом CDP возврат сети не рождает DOM-`online` и PUT не уходит
  без force-sync. Гипотезы: (а) `Network.emulateNetworkConditions` не диспатчит событие; (б) WebView усыпляет таймеры
  в фоне; (в) очередь ждёт `visibilitychange`. Проверка: прогон с логированием `putResponses` на устройстве.
- **п.4** (живой прогон): `node scripts/android/verify-offline.mjs` → PASS, exit 0. Нужны эмулятор Android
  и debug-APK из `../meal-provisioning-mobile`; сейчас устройства нет.

### Файлы к правке — 2
1. `scripts/android/verify-offline.mjs` — вынести чистые хелперы (ожидание PUT-ответа, разбор putResponses).
2. `scripts/android/verify-offline.test.mjs` (новый) — юнит-тесты этих хелперов.

### Проверки БЕЗ устройства — 3
1. `node --check scripts/android/verify-offline.mjs`.
2. `node --test scripts/android/verify-offline.test.mjs` (хелперы: PUT отправлен → ответ 200 → PASS; таймаут → FAIL).
3. Прогон скрипта без adb: ожидаемый FAIL первого шага с понятной подсказкой (проверить сообщение).

### Числа
- подзадач: **4** → закрыто кодом **2** (1, 3), открыто **2** (2, 4).
- шагов плана: **6** (done-check · п.2-разбор · вынос хелперов · тест · docs · живой прогон).
- файлов к правке: **2** · проверок без устройства: **3**.
### Доступная часть выполнена (13.12.2026, без устройства)
- Хелперы вынесены в `scripts/android/verify-offline-helpers.mjs`: `isChecklistPutRequest`, `isChecklistPutResponse`, `findPutOk`;
  `verify-offline.mjs` их импортирует (2 места).
- Юнит-тесты: `scripts/android/verify-offline.test.mjs` — **8 тестов, exit 0**.
- `node --check scripts/android/verify-offline.mjs` → **exit 0**.
- Прогон без adb (`ADB=/nonexistent/adb.exe`): **exit 1** с понятным сообщением «FAIL эмулятор не найден в adb devices»
  и подсказкой запуска эмулятора.
- Файлов затронуто: **3** (helpers, test, verify-offline.mjs).
- Остаётся: подзадача 2 (разбор WebView+CDP) и подзадача 4 (живой прогон на эмуляторе) — нужен эмулятор/устройство.

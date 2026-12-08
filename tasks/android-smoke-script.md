# Задача: скрипт живой офлайн-проверки Android (CDP)

Status: IN_PROGRESS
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

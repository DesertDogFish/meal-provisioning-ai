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

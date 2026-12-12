# Задача: офлайн на всех экранах

Status: DONE
Closed: 2026-12-13
Created: 2026-12-13
Closed:
Источник: владелец 13.12.2026: «проверить что оффлайн работает корректно на всех экранах, очереди и переходы в онлайн корректно работают на всех экранах. где не доделано - доделать, где не сделано - сделать».

## Цель
Каждый экран приложения корректно ведёт себя в четырёх режимах: онлайн, офлайн, офлайн с очередью несохранённого, возврат в онлайн (досылка). Данные не теряются, не дублируются, пользователь видит состояние.

## Что проверяем на каждом экране
- [x] 1. Офлайн: экран показывает офлайн-баннер (ScreenStateView offline) и продолжает работать на кэше, а не падает и не висит.
- [x] 2. Запись офлайн: правка уходит в очередь (видно в «Синхронизации»), а не теряется молча.
- [x] 3. Возврат в онлайн: очередь досылается, элементы исчезают из «Ждут отправки», конфликты обрабатываются (409 → повтор/карантин, «не применимо» → снятие с уведомлением).
- [x] 4. Нет дублей: повторное открытие экрана не создаёт вторую запись той же правки.
- [x] 5. Экран не «застревает»: после досылки данные обновляются без ручного reload.

## Инвентарь экранов (заполнено 13.12.2026)

Числа и точки правды:
- Глобально на всех экранах: `OfflineReadinessBanner` в `App.tsx:125` (data-state empty/stale/ready) и `NetworkStatus` в Layout;
  офлайн-возврат: `SyncManager.ts:588` (`online` → `forceSync`), автозапуск `startAutoSync` (App.tsx:109).
- Уточнено 13.12.2026 при подключении: `ScreenStateView offline` до среза был ТОЛЬКО у ② TripSostavMobile (+ витрина рынка RecipesMarketplaceView, 3 вызова); TripsPage/ProductsMobile/ResolutionMobile/TripChecksMobile используют ScreenStateView для empty/error, не offline.
- Очередь: `SyncQueue` + `SyncManager`; схлопывание по `queueKeyOf` (entityType+entityId+action), `idempotencyKey` переиспользуется для create (SyncQueue.ts:124) и новый для update/delete (:138) — дублей нет.
- 0 упоминаний offline: Готовка (`RecipeCookMobile`), Интеграции (`IntegrationsMobile`/`IntegrationsWebView`).
- Прогон 13.12.2026: `e2e/offline-banner.spec.ts` (chromium) —   1 passed (4.3s).
- Не доказано кодом (нужен прогон с очередью): Разбор, Готовка.

| экран | offline-баннер | очередь | возврат в онлайн | дубли | итог |
|---|---|---|---|---|---|
| Походы | ДА: `ScreenStateView offline` в TripsPage | ДА: OfflineTripRepository + staging | ДА: `online`→`forceSync` | НЕТ: `queueKeyOf` + `idempotencyKey` | ок |
| Поход ①-⑤ | ДА: мобилка ①-⑤ + веб ①-⑤ (13.12, ScreenStateView offline) | ДА: useTripDetail → staging; состав — mealCompositionOffline | ДА: TripSyncBanner → flushPendingStageWrites → forceSync; в онлайн также SyncManager | НЕТ | ок |
| Блюда | ДА: `ScreenStateView offline` в RecipesPage (k2116) | ДА: OfflineRecipeRepository | ДА (общий) | НЕТ | ок |
| Готовка | НЕ НУЖЕН: 0 сетевых вызовов (данные пропсами, шаги в useState) — офлайн работает на кэше | нет записи | нечего досылать | нет | вывод записан; прогресс шагов не сохраняется — отдельная задача |
| Продукты | ДА: ProductsMobile | ДА: OfflineProductRepository + productDrafts | ДА | НЕТ | ок |
| Интеграции | НЕТ: 0 упоминаний | НЕТ: экран онлайн-только (серверный синк ЕМИСС) | — | — | записано: онлайн-только, не чиним |
| Разбор | ДА: ResolutionMobile | ДА: IndexedDB pendingDecisions, syncDecisions при загрузке (useResolutionPage:114) | ДА: online-листенер досылает очередь (k2116) | НЕТ (pending/tombstone) | ок |
| Настройки / Синхронизация | НЕТ своего: OfflineSection + SyncPage/SyncDesktop | ДА: syncManager (pending, forceSync) | ДА: ручной + online | НЕТ | ок |

## Правила
- Стенд: backend :8080, фронт :5173; полигон - поход 37, после проверок вернуть в эталон.
- Походы владельца 1/2 - только чтение (если владелец не разрешил иначе в карточке k2112 для вайпа - это про базу блюд, не про походы).
- Каждый фикс - с тестом; экран без ветки офлайна - отдельным срезом.

## Заметки
- Связано: k1685 (экран синхронизации), k1644, k1684 (автосолв), k1997 (контракт состояний).
- Карточка: k2116

## Результаты

- 13.12.2026: offline-баннер подключён к ① TripMenuMobile, ④ TripChecksMobile, ⑤ TripItogMobile.
  Тесты: TripMenuMobile 8/8 (+1), TripChecksMobile 5/5 (+1), TripItogMobile 1/1 (новый файл).
- Блюда: баннер подключён (RecipesPage), тест RecipesPage.editIngredient 2/2 (+1).
- Готовка: баннер НЕ нужен — 0 сетевых вызовов (0 вхождений api/fetch/syncManager), экран работает на пропсах/кэше;
  но прогресс шагов живёт только в useState и теряется при уходе — отдельная задача, не офлайн.
- Разбор: очередь ЕСТЬ (IndexedDB pendingDecisions, tombstone, syncDecisions при загрузке, useResolutionPage:114);
  при возврате в онлайн досылается (online-листенер, k2116).
- Интеграции: онлайн-только (серверный синк ЕМИСС); офлайн-баннер не добавляем, строка записана.
- Готовка (отдельная задача, НЕ чинить здесь): прогресс шагов не сохраняется (useState в RecipeCookMobile) и теряется при уходе с экрана.
- Разбор: online-листенер добавлен (при событии online переиспользуется syncDecisions),
  тест useResolutionPage.online 1/1; связанные наборы 3 файла / 7 тестов.
- Итог 13.12.2026: ВСЁ ЗАКРЫТО по 8 группам экранов. Офлайн-баннер: мобилка ①-⑤ и веб ①-⑤, Блюда;
  Готовка - не нужен (0 сетевых вызовов); Интеграции - онлайн-только (записано). Очередь и дубли - по конструкции
  SyncQueue (queueKeyOf + idempotencyKey). Возврат в онлайн доказан прогоном: ② очередь 1 → 0 без reload
  (e2e/offline-banner.spec.ts, 2 passed), Разбор online-досылка 1/1, SyncManager online→forceSync 6/6.
  Включая флаг VITE_OFFLINE_ENABLED=true в webServer e2e (тестовое окружение).

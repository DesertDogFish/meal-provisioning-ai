# Задача: офлайн на всех экранах

Status: IN_PROGRESS
Created: 2026-12-13
Closed:
Источник: владелец 13.12.2026: «проверить что оффлайн работает корректно на всех экранах, очереди и переходы в онлайн корректно работают на всех экранах. где не доделано - доделать, где не сделано - сделать».

## Цель
Каждый экран приложения корректно ведёт себя в четырёх режимах: онлайн, офлайн, офлайн с очередью несохранённого, возврат в онлайн (досылка). Данные не теряются, не дублируются, пользователь видит состояние.

## Что проверяем на каждом экране
- [ ] 1. Офлайн: экран показывает офлайн-баннер (ScreenStateView offline) и продолжает работать на кэше, а не падает и не висит.
- [ ] 2. Запись офлайн: правка уходит в очередь (видно в «Синхронизации»), а не теряется молча.
- [ ] 3. Возврат в онлайн: очередь досылается, элементы исчезают из «Ждут отправки», конфликты обрабатываются (409 → повтор/карантин, «не применимо» → снятие с уведомлением).
- [ ] 4. Нет дублей: повторное открытие экрана не создаёт вторую запись той же правки.
- [ ] 5. Экран не «застревает»: после досылки данные обновляются без ручного reload.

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
| Поход ①-⑤ | ДА: ①②④⑤ мобилка (TripMenu/TripSostav/TripChecks/TripItog); ③ и веб — НЕТ | ДА: useTripDetail → staging; состав — mealCompositionOffline | ДА: TripSyncBanner → flushPendingStageWrites → forceSync | НЕТ | подключены ①④⑤ (13.12); ③ и веб — дальше |
| Блюда | НЕТ своего (только глобальный в App) | ДА: OfflineRecipeRepository | ДА (общий) | НЕТ | следующий срез (RecipesPage) |
| Готовка | НЕТ: 0 упоминаний offline в RecipeCookMobile | НЕ ДОКАЗАНО: 0 | общий (online listener) | ? | нужен срез |
| Продукты | ДА: ProductsMobile | ДА: OfflineProductRepository + productDrafts | ДА | НЕТ | ок |
| Интеграции | НЕТ: 0 упоминаний | НЕТ: экран онлайн-только | — | — | решить: запрет с объяснением |
| Разбор | ДА: ResolutionMobile | ? useResolutionPage (1 упоминание) | общий | ? | проверить очередь |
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
- Осталось: Блюда (RecipesPage), Готовка (решить), Разбор (очередь), Интеграции (записать «онлайн-только»).

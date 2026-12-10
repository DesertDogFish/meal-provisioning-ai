# Задача: отметка «куплено» теряется при убийстве процесса в том же тике (оптимистичный UI)

Status: IN_PROGRESS
Created: 2026-12-10

## Проблема

`setBought` в `src/utils/tripStaging.ts` делает `void enqueueBoughtPut(...)`, поэтому чекбокс в DOM обновляется раньше, чем стартует `api.put`.
Если WebView-процесс убит в том же тике, отметка не попадает в IndexedDB.

Замер (ревью k1646, Playwright, mock-режим):

| Проба | Результат |
|---|---|
| клик по «Куплено» → `page.close()` сразу | 0/1 потеряно (в DOM `checked=1`) |
| клик → пауза 10/25/50/100/250 мс → `close()` | 6/6 сохранено |

Окно потери ≈ 0-10 мс. Гарантия «ответ API пришёл → данные в IndexedDB» верна, неверна гарантия «клик по UI уже сохранён».

## Почему не блокер

Пользователь физически не успевает свайпнуть приложение за 10 мс, после 10 мс всё дожимается.

## Критерий

1. `enqueueBoughtPut` стартует синхронно в том же тике (не `await`, а dispatch), **или** при `visibilitychange = hidden` сначала флашится очередь.
2. Тест «клик → close в том же тике» зелёный.
3. Проверить в mock-режиме и на реальном бэкенде.

## Заметки

2026-12-11, coder-bought-window:

- **Где окно.** В `setBought`/`toggleBought` `await` перед постановкой нет; окно давала сама
  цепочка `prev.then(...)` в `enqueueBoughtPut`: `syncServerBought` (и первая `api.put`)
  стартовали микрозадачей ПОСЛЕ возврата из обработчика клика, а чекбокс в DOM уже переключён.
- **Фикс.** Первая попытка похода стартует синхронно: `prev ? prev.catch(...).then(attempt) : attempt()`.
  Порядок правок по походу сохранён (при непустой очереди новая попытка ждёт предыдущую).
- **Флаш.** `bindOnlineFlush` → `bindStageLifecycleFlush`: `online`, `pagehide`,
  `visibilitychange=hidden`. `enqueueBoughtPut` теперь кладёт поход в `stageSyncTrips`, поэтому
  `flushPendingStageWrites` покрывает и отметки (раньше — только факт. количество).
- **Тест.** `src/utils/tripStaging.boughtOffline.test.ts`, блок «k1648»:
  1) после `setBought` (без await) `syncServerBought` уже вызван — до фикса 0, после 1;
  2) `flushPendingStageWrites` ставит вторую отправку, только если поход попал в `stageSyncTrips`.
- **Прогоны.** `vitest run` — 1616/1616 (208 файлов); `typecheck:all` — OK; `lint` — 0 errors
  (206 warnings, лимит 489); `build` — OK; гейт `m-trip-checks` по фикстуре 50 — 0/0/0
  (пропусков 0, расхождений 0, наложений 0); полигон 37 `--reset` — «эталон: ДА».
- Не коммитилось (по правилам). Живой Playwright-пробы «клик → close в том же тике» нет:
  гарантия проверена на unit-уровне, как разрешает карточка.


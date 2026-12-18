# Задача: realtime канал событий

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4875
Источник: tasks/orchestrator-plugin-epic.md §L.3 (client routes и realtime), App B (тик), UI-DATA-MODEL §8.

## Что сделать
1. `scripts/lib/realtime.mjs`: `createChannel({ store })` → объект с `subscribe({ since, kinds?, cardId? }, onEvent)` и `publish(event)` (вызывается после каждой мутации store).
   - курсор `since` (id последнего события), дедуп по id, добор пропущенных после разрыва через query по events.
   - кольцевой буфер для медленных подписчиков (отдать последние N, а не блокировать).
2. Интеграция: store-мутации публикуют событие в канал (обёртка `withChannel`), без изменения контрактов репозиториев.
3. Транспорт не в этом срезе: канал - чистый JS-объект; DSH-транспорт (WebSocket mux / poll) подключается на стороне плагина [S0: WebSocket mux подтверждён].
4. Тесты: подписка с since, дедуп, добор после разрыва, медленный подписчик не блокирует, фильтры kinds/cardId, отписка.

## Файлы среза
файлы: scripts/lib/realtime.mjs scripts/lib/realtime.test.mjs tasks/realtime-channel.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/realtime.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

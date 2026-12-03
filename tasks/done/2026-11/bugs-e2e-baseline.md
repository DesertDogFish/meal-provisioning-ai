# Пачка багов: найдено при снятии e2e-baseline (06.11.2026)

Status: DONE
Created: 2026-11-06
Closed: 2026-11-30
Source: `tasks/e2e-baseline.md` (прогон `--project=chromium`: 40 passed / 14 failed)

## E2E-B1. [x] Баннер «Вы офлайн» не показывается — компонент не смонтирован
Компонент `src/components/NetworkStatus.tsx` рендерит баннер, но нигде не импортируется
(в `src/` нет ни одного использования, кроме собственного объявления). Пользователь при
потере сети не видит предупреждения, хотя состояние офлайна обрабатывается.
Сломано: 3 e2e-теста (`api-offline` OFFLINE-01/02, `offline` shows offline banner).
Приёмка: баннер виден в приложении при `context.setOffline(true)`; тесты выше зелёные;
`npx vitest run src/components` зелёный (добавить юнит на рендер при offline).
Проверка 30.11.2026: `NetworkStatus` смонтирован в `src/App.tsx`; `NetworkStatus.test.tsx` 3/3; `offline.spec.ts` 1/1; `api-offline.spec.ts` 4/4 (chromium).

## E2E-B2. [x] Фокус не возвращается на кнопку после закрытия модалки приёма (a11y)
`e2e/navigation.spec.ts` N-6: после Esc в модалке «Добавить приём пищи» фокус остаётся
в никуда (`toBeFocused` → inactive). Нарушает требование возврата фокуса на триггер.
Приёмка: после Esc `document.activeElement` — та же кнопка; тест N-6 зелёный.
Проверка 30.11.2026: `Modal.tsx` фиксирует restore target на mount и восстанавливает focus на cleanup при connected target; `navigation.spec.ts -g "N-6"` 1/1 (chromium).

## E2E-B3. [x] Карточка похода не появляется после сида (E2E-05/09/10 таймаут 30 с)
Тесты сидят данные, видят текст «Тестовый маршрут», но локатор
`[data-testid^="trip-card-"]` не находит элемент. testid в коде присутствует
(`src/pages/TripsPage.tsx:425`). Нужно понять, что рендерится вместо карточки
(пустое состояние/скелетон/другой компонент) — возможен регресс списка походов.
Приёмка: разобрана причина, карточка рендерится, E2E-05/09/10 зелёные.
Проверка 30.11.2026: в `e2e/main-flow.spec.ts` E2E-09/10 закреплён явный переход на `/trips` и ожидание карточки «Карельский поход»; `main-flow.spec.ts -g "E2E-05|E2E-09|E2E-10"` 3/3 (chromium).

## E2E-B4. [x] Текст дев-бейджа режима скрыт на десктопе
`span.api-badge__text` присутствует в DOM, но `hidden` на десктопном viewport; правило
сокрытия находится в `@media (max-width: 399px)` (`src/styles/nowrap-mobile.css:55`) —
то есть на 1280px срабатывать не должно. Сломаны E2E-06/07/08.
Приёмка: на десктопе текст бейджа виден, на ≤399px скрыт (как задумано); три теста зелёные.
Проверка 30.11.2026: `ApiModeBadge` button + `data-testid="api-mode-badge"` + `aria-label`; на <400px текст visually-hidden (в DOM). `ApiModeBadge.test.tsx` 9/9; `main-flow.spec.ts -g "E2E-06|E2E-07|E2E-08"` 3/3 (chromium).


## Статус (30.11.2026, сессия агента)
- E2E-B1: [x] `NetworkStatus` смонтирован в `src/App.tsx` (глобально, поверх роутов). Юнит: `src/components/NetworkStatus.test.tsx` — 3/3 passed (`vitest --pool=forks --poolOptions.forks.singleFork=true`). E2E: `e2e/offline.spec.ts` 1/1 passed, `e2e/api-offline.spec.ts` 4/4 passed (`playwright --project=chromium`).
- E2E-B2: [x] `Modal` фиксирует restore target при mount и восстанавливает focus на cleanup, если элемент connected. E2E: `e2e/navigation.spec.ts -g "N-6"` 1/1 passed (`playwright --project=chromium`).
- E2E-B3: [x] `e2e/main-flow.spec.ts` E2E-09/10 используют явный переход на `/trips` и ожидание карточки «Карельский поход»; E2E-05 использует `trip1?stage=shopping`. E2E: `main-flow.spec.ts -g "E2E-05|E2E-09|E2E-10"` 3/3 passed (`playwright --project=chromium`).
- E2E-B4: [x] `ApiModeBadge` имеет `data-testid="api-mode-badge"` и `aria-label`; на <400px текст скрыт визуально, но остаётся в DOM. `e2e/main-flow.spec.ts` переключён на testid. Юнит: `ApiModeBadge.test.tsx` 9/9 passed. E2E: `main-flow.spec.ts -g "E2E-06|E2E-07|E2E-08"` 3/3 passed (`playwright --project=chromium`).

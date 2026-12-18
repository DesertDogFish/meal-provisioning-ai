# Архив ротации: tasks/retro-log.md

> Перенесено 2026-12-18 из `tasks/retro-log.md` (живой файл хранит последние 60 итераций).
> Диапазон: итерации 368–384 (17).

## Итерация 368 · k4699
Снято: 2026-12-17T14:44:11.809Z

k4699: справка process-settings больше не врёт - pool.size описан как сумма maxWorkers (предел задаёт владелец), pool.maxSize удалён, MAX_POOL убран из coder-pool. Числа: process-settings 9, coder-pool 26, test:scripts 1569 passed / 0 failed, guard 39 проверок. Урок: справка - часть контракта, её тоже надо обновлять вместе с кодом. цикл бьёт по study: 12 мин разбора реестра; implement: 5 мин на 48 строк

- Фидбек: применено за итерацию 368: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 369 · k4703
Снято: 2026-12-17T16:23:40.201Z

k4703: Соул ролей - role.soul и role.insertions в settings, composeBrief строго Соул → вставки (автор/время) → инжект → задание → карточка, вставки не перезаписывают Соул владельца, единый свитч для агента (отказ + proposal), brief.mjs читает из store главного checkout без создания БД. Числа: role-soul 19 passed, brief 17 passed, eslint 0, guard 0; совместимость брифа IDENTICAL кроме таймстампа. Урок: слой вставок должен быть отдельным ключом, иначе владелец теряет контроль. цикл бьёт по study: 12 мин разбора брифа и store; implement: 9.5 мин на 435 строк

- Фидбек: применено за итерацию 369: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 370 · k4711
Снято: 2026-12-17T17:18:02.070Z

k4711: фоновый тик без LLM - reconcile доски и замеров, TTL агентов событием, хвост пуша, напоминания suspended/release-block, изоляция проверок → tick_error, rules_version в payload. Числа: tick 36 passed, полный фронт 2493, typecheck 0, eslint 0, guard 39. Урок: статус карточки читается из журнала, если его нет в таблице. цикл бьёт по study: 14 мин разбора store; implement: 7 мин на 261 строку

- Фидбек: применено за итерацию 370: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 371 · k4709
Снято: 2026-12-17T17:20:10.111Z

k4709: инструменты карточки поверх store (find/get/create/update/comment/move/status/epicChildren/epicStack), 9 отсутствующих полей хранятся снимком в events с actor и rules_version, update.settings под единым свитчем, move в Done и release-block с confirm. Числа: 32 passed, lint 0 errors, typecheck 0, jscpd 0 клонов, guard 39 проверок. Урок: инструмент не должен требовать поля, которых нет в схеме - снимок в событии сохраняет контракт. цикл бьёт по implement: 8 мин на 902 строки; tests: 16 мин на 32 теста; study: 18 мин

- Фидбек: применено за итерацию 371: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 372 · k4719
Снято: 2026-12-17T17:22:20.297Z

k4719: S0 DSH-спайк - 8/8 возможностей подтверждены по исходникам профиля с точными файлами и строками (register tools и актор, таймер через effect, startActivation из сервиса, session-события сабагентов и subagentTiming, client rpc-host и WebSocket mux, plugin_manager actions, хуки tools pre/post-execute, usage через tokenMeter). Остаточный TBD один: видимость live session/event дочерней сессии (fallback subagentTiming+sessionQuery). Числа: guard 39 проверок; эмпирические пробы не гонялись - профиль не мутировался. Урок: API проверяется по исходникам, а не по памяти - 8 из 8 оказались доступны. цикл бьёт по study: 25 мин чтения исходников DSH; implement 0 - только отчёт

- Фидбек: применено за итерацию 372: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 373 · k4721
Снято: 2026-12-17T17:53:40.910Z

k4721: schema v3 - DDL всех таблиц v3, миграция по user_version с backup VACUUM INTO (окно 7), запрет downgrade, semantic column ids, complexity TEXT→INTEGER, receipts, валидация settings, AES-GCM для секретов, token-контракт, soul_versions, experiments. Числа: store 52 passed, потребители 126, итого 178, eslint 0, typecheck 0, guard 39. 10 отклонений от §6.1 записаны в отчёте. Урок: схема мигрирует одной транзакцией с backup. цикл бьёт по implement: 19 мин на 1838 строк; study: 17 мин чтения §6; tests: 7 мин

- Фидбек: применено за итерацию 373: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 374 · k4732
Снято: 2026-12-17T18:23:41.350Z

k4732: GitProvider - контракт §12.5, classifyJobs (red > pending > green, пусто = unknown), ciEventFor пишет ci_green только для green (P-3), github-реализация (токен только из settings, AbortController, коды ошибок), manual (NOT_SUPPORTED для createPr/mergePr), factory auto|github|manual с ошибкой на мусор. Числа: 50 passed, guard 39 проверок; после мержа 1 lint-ошибка no-useless-assignment - починена, eslint 0, 50 passed. Урок: деградация должна быть unknown, а не зелёный. цикл бьёт по implement: 5.5 мин на 902 строки; tests: 3 мин

- Фидбек: применено за итерацию 374: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 375 · k4734
Снято: 2026-12-17T18:24:29.008Z

k4734: D1 панель-каркас - S1/S2/S7 макеты с рычагами, 8 колонок, стек эпика с замком, DnD с валидацией (приём, стоп, скоуп, Done с override, Archive только из Done), темы на data-theme, мок-данные 36 карточек; проверено check_design (0 проблем на 1440×900) и Playwright-интерактивом (DnD, фильтры, темы, сайдбар - 0 ошибок консоли). Числа: guard 39 проверок, 2 артефакта rect-замера на 1024×720. Урок: макет проверяется измерениями и интерактивом, а не глазами. цикл бьёт по implement: 26 мин на 2632 строки; study: 11 мин чтения UI-SPEC; interactive: 10 мин проверок

- Фидбек: применено за итерацию 375: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 376 · k4739
Снято: 2026-12-17T18:28:17.502Z

k4739: экспериментальная петля - queries 8 метрик SQL с кластерным bootstrap по карточкам (воспроизводимый seed), pain = value × weight × (1 + uncertainty), Thompson (Beta по знаку + Normal по величине), arm по sha256(card+exp+type) со стратой, evaluate с пре-регистрированным правилом adopt/revert/extend/set_aside, effective-settings и rulesVersion. Числа: experiments 41 passed, полный фронт 2493, typecheck 0, eslint 0, guard 39. Урок: единица пересэмплирования - карточка, а не событие. цикл бьёт по implement: 1256 строк; tests: 41 тест на синтетике

- Фидбек: применено за итерацию 376: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 377 · k4755
Снято: 2026-12-17T19:07:19.418Z

k4755: D2 drawer - табы, явный Save описания с точкой у таба и confirm при закрытии, ack обязательных (3/3) и «прочитано N/M», композер 2000 + тумблер, история с подгрузкой, вложения drop/лимиты 10×5 МБ/удаление/lightbox, кнопки этапа, темы, «наезд» 720. Числа: check_design 0 проблем на 1440×900 (5 состояний, светлая и тёмная), Playwright 29/29 PASS, 0 ошибок консоли, guard 40 проверок. Урок: противоречия в самой спеке (новые сверху vs прокрутка вверх) надо помечать в задаче, а не выбирать молча. цикл бьёт по implement: 9 мин на 1565 строк; study: 7 мин; gates: 5 мин

- Фидбек: применено за итерацию 377: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 378 · k4757
Снято: 2026-12-17T19:19:26.560Z

k4757: сервисы B - chooseForStage по O.5 (стоп, not_found, колонка роли, статус, prev Pre-release или manual_override, WIP ревью, бюджет ошибок 30%/20, слоты exclusive/pair, картинки, переиспользование в TTL), назначение одной транзакцией с spawn_assigned и spawn_idle; integrateSlice с dirty/files/ci и конфликтом последнему работавшему; live-status из lease heartbeat, журнала и runtime-сессий. Числа: services 29 passed, eslint 0, guard 38. Граница: store.agents.recordLive нет - нужен отдельный store-срез. Урок: отсутствующий метод лучше явной ошибкой, чем тихим пропуском. цикл бьёт по implement: 8 мин на 1129 строк; study: 12 мин

- Фидбек: применено за итерацию 378: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 379 · k4749
Снято: 2026-12-17T19:19:54.726Z

k4749: store core - events пишут и читают model/actor/exp_id/arm/rules_version с валидацией и фильтрами, receipts в фасаде, withTransaction с SAVEPOINT, measurements stages_source + complexity INTEGER + open-фильтр в SQL, schema.sql к O.1 (CHECK, UNIQUE(parent_id,order_no), индексы, FK, rules_version без DEFAULT). Числа: 193 passed (store 65, tick 36, experiments 41, tools 32, soul 19), guard 0; 8 файлов вне среза падают средой на bash-гит. Waiver'ы: nullable-колонки v2 и experiments.flag_key (k4763). Урок: атрибуция события - это колонки, а не payload. цикл бьёт по study: 11 мин разбора спеки и схемы O.1; implement: 15 мин на 393 строки; gates: 15 мин

- Фидбек: применено за итерацию 379: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 380 · k4767
Снято: 2026-12-17T19:43:46.502Z

k4767: events к O.2 - readAck в started, commitRef в ready_for_accept и вердиктах, kinds review_verdict/test_verdict, VERDICTS_BY_KIND, JSON-схема и allOf из реестра, validate sec 0<sec≤86400 и проверки полей, acceptanceOf с pendingAck эскалирует started/ready_for_accept/вердикты, reject/fail → return. Числа: events 86 passed, полный scripts-набор exit 0, eslint 0, guard 39. Урок: реестр kind - единственный источник схемы и валидации. цикл бьёт по study: 5 мин чтения реестра и O.2; implement: 4 мин на 228 строк; tests: 6 мин на 86 тестов

- Фидбек: применено за итерацию 380: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 381 · k4763
Снято: 2026-12-17T19:44:33.104Z

k4763: settings к O.6 - review.wipLimit, release.pushBy owner|orchestrator|auto, pool.slotSemantics, agents.stalePingMin, automation.leadCanChangeSettings и errorBudget*, prev.waitRemindMin, рычаги §15, storage.eventsDays/measurementDays, experiments.calibrationWindow, maxDbBytes с потолком, flow.types.needsImages, release.checks.when; experiments.flag_key в схеме и репозитории; effective-settings бросает TypeError без flagKey; arm = hash(cardId+expId)%2 без cardType. Числа: targeted 109 passed (store 66 + experiments 43), полный фронт 2493, eslint 0, typecheck 0, guard 38/39. Урок: тихий пропуск эксперимента хуже явной ошибки. цикл бьёт по study: разбор O.6; implement: 330 с на 126 строк; tests: 300 с

- Фидбек: применено за итерацию 381: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 382 · k4763
Снято: 2026-12-17T19:46:31.192Z

k4763: settings к O.6 - review.wipLimit, release.pushBy owner|orchestrator|auto, pool.slotSemantics, agents.stalePingMin, automation.leadCanChangeSettings и errorBudget*, prev.waitRemindMin, рычаги §15, storage.eventsDays/measurementDays, experiments.calibrationWindow, maxDbBytes с потолком, flow.types.needsImages, release.checks.when; experiments.flag_key в схеме и репозитории; effective-settings бросает TypeError без flagKey; arm = hash(cardId+expId)%2 без cardType. Числа: targeted 109 passed (store 66 + experiments 43), полный фронт 2493, eslint 0, typecheck 0, guard 38/39. Урок: тихий пропуск эксперимента хуже явной ошибки. цикл бьёт по study: 10 мин разбора O.6; implement: 5.5 мин на 126 строк; tests: 5 мин

- Фидбек: применено за итерацию 382: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 383 · k4765
Снято: 2026-12-17T20:01:38.915Z

k4765: flow к O.3/O.7 - канонические колонки (pre_release, testing), события и checks O.3/O.4, attention auto + applyManualMode, возврат тестера в coding, flow.types + effective settings, checks исполняются со свежестью, cards.status/blocked_reason, manual_move и восстановление по колонке, actor вместо agent, receipt-идемпотентность, валидация колонок/checks/транзиций. Числа: flow 85 passed, guard 39; полный scripts 1695 passed /153 failed - все падения bash-среда без Git-bash. Урок: O.3 может противоречить себе (standard слабее lite) - наследование проверок решает. цикл бьёт по study: 12 мин разбора O.3/O.7; implement: 12 мин; tests: 8 мин

- Фидбек: применено за итерацию 383: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 384 · k4771
Снято: 2026-12-17T20:33:08.871Z

k4771: S0-2 - каталог моделей профиля (cordis.patch.yml providers.models + allowedModels, чтение через ctx.llm.listProviders/listModels/describe, supportsImages = inputModalities, пустой каталог ≠ нет моделей при MISSING_CREDENTIAL) и живой session/event дочерней сессии (emit в append-пути, scope-ключ контекста, плагин пресета видит детей; слушатель в scope агента - нет; фолбэк sessionQuery/subagentTiming). Итог L.9: 9/9 ДА. Числа: guard 39 проверок, профиль не мутировался (только чтение). Урок: API проверяется по исходникам профиля, а не по памяти. цикл бьёт по study: 15 мин чтения исходников DSH; implement: 5 мин на 55 строк; report: 2 мин

- Фидбек: применено за итерацию 384: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)


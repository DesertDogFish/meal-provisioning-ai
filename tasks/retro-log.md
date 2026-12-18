# Журнал улучшений по итерациям (видимый список)

Формат: одна запись на итерацию (итерация = одна закрытая карточка или один вердикт ревьюера).
Каждая запись — 2–4 пункта, каждый с доказательством и эффектом. Итерации без улучшения помечаются
явно («улучшений нет, шли по плану») — чтобы не было видимости процесса без процесса.

Где ещё лежит: большие ретро (каждые 5 итераций) — `skills/retro.md`; правила для агентов —
`skills/subagent-brief.md`, `AGENTS.md`.

---

> Ротация 2026-12-14: итерации 1–183 перенесены в `tasks/archive/2026-12/retro-log-rotated-1-183.md` (полная история там).

> Ротация 2026-12-17: итерации 184–313 перенесены в `tasks/archive/2026-12/retro-log-rotated-184-313.md` (полная история там).

> Ротация 2026-12-18: итерации 314–367 перенесены в `tasks/archive/2026-12/retro-log-rotated-314-367.md` (полная история там).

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

## Итерация 385 · k4771
Снято: 2026-12-17T20:34:20.407Z

k4771: S0-2 - каталог моделей профиля (чтение через ctx.llm, supportsImages = inputModalities, пустой каталог ≠ нет моделей) и живой session/event дочерней сессии (emit в append-пути, scope-ключ контекста, фолбэк sessionQuery/subagentTiming). Итог L.9: 9/9 ДА. Числа: guard 39 проверок, профиль не мутировался. Урок: API проверяется по исходникам профиля. цикл бьёт по study: 15 мин чтения исходников DSH; implement: 5 мин на 55 строк; report: 2 мин

- Фидбек: применено за итерацию 385: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 386 · k4796
Снято: 2026-12-17T20:46:11.450Z

k4796: agents.recordLive - объектная сигнатура, валидация имени/статуса/ISO-времени, проекция stale→running и dead→retired из-за CHECK O.1, byStatus, stale(olderThanMin), retire/revive. Числа: store 73 passed (+8), services 29, полный scripts 1839 passed / 2 skipped, eslint 0, guard 39. Урок: если схема не вмещает значение - проецируй и дай точную выборку функцией. цикл бьёт по study: 15 мин разбора схемы агентов; implement: 11 мин; tests: 5 мин

- Фидбек: применено за итерацию 386: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 387 · k4798
Снято: 2026-12-17T20:46:48.877Z

k4798: release-сервис - репозиторий релизов (create/get/list/update, setStatus, block/unblock, addCards с отказом чужому релизу, checks/addCheckRun, scopeLocked, active) и инструменты release_create/scope/checks/push/block/show с правами (агент - всегда отказ, оркестратор-пуш по release.pushBy, владелец - всегда), confirm на push, блокировкой второго активного релиза и событиями release_*/push/pr_*/gate_*/ci_red. Числа: 25/25 своих, 172/172 вместе с cards/store/provider, вся scripts 1874 passed / 2 skipped, eslint 0, guard 39. Урок: репозиторий релизов внедряется снаружи, чтобы SQL остался у одного владельца. цикл бьёт по study: 20 мин разбора §12 и D; implement: 13 мин; tests: 4 мин

- Фидбек: применено за итерацию 387: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 388 · k4810
Снято: 2026-12-17T21:04:59.024Z

k4810: role-soul к §17.2 - канонический свитч automation.agentCannotChangeSettings с дефолтом true (legacy не читается), акторы из EVENT_ACTORS (owner удалён, неизвестный - TypeError), права по слоям одной checkMutation (user всегда; lead - вставки воркеров без инструкции, в Соул оркестратора с ownerInstruction; agent/system по свитчу), soul_versions - снапшот при setSoul, list, restore новой версией. Числа: role-soul 30 passed (+11), brief 17, guard 40 проверок. Урок: права решаются слоем и актором до свитча, иначе один актор смешивает роли. цикл бьёт по study: 10.7 мин разбора §17.2 и store.settings.souls; implement: 5.3 мин; tests: 4 мин

- Фидбек: применено за итерацию 388: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 389 · k4808
Снято: 2026-12-17T21:06:47.174Z

k4808: tick к v4.1 - kinds сведены к O.2 (board_rollback, status_change, agent_ttl, push_overdue, tick_error), rules_version колонкой, TTL от первого start-замера (без замеров - created_at), статус из cards.status/status_reason, время входа из последнего status_change, дефолты 120/60, open-замеры через list({open:true}), ложный комментарий убран. Оговорка: reminder-kind в O.2 нет - напоминание кодируется status_change с from=to и reminder:true (обосновано в отчёте). Числа: tick 42 passed, полный фронт 2493, полный scripts 1907 passed / 2 skipped, typecheck 0, eslint 0, guard 40. Урок: если реестр не имеет нужного kind - не выдумывай свой, расшифруй существующий полем. цикл бьёт по study: 7 мин разбора O.2 и App B; implement: 3 мин; tests: 2 мин

- Фидбек: применено за итерацию 389: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 390 · k4806
Снято: 2026-12-17T21:19:34.103Z

k4806: tools/cards.mjs к v4.1 - колонки store вместо снимка state, ACTORS user|lead|agent|system, kinds из O.2, actor/rules_version в колонки, move пишет manual_move+flow_transition, release_block, settingChange со свитчами, requires_ack в card_comments, card_ack. Числа: 44 passed (+12), полный scripts 1798 passed, фронт 2493, eslint 0, guard 39. Урок: снимок payload - техдолг, колонки - единственный источник. цикл бьёт по study: 12 мин разбора O.2; implement: 5 мин; tests: 4 мин

- Фидбек: применено за итерацию 390: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 391 · k4804
Снято: 2026-12-17T21:42:13.472Z

k4804: D5 слой данных панели - типы по UI-DATA-MODEL §2, контракты 25 инструментов App K с конвертом ответа, тонкая обёртка tools.ts, ошибки и HTTP-транспорт с офлайн-детектом, состояния loading/empty/error/offline с сохранением последнего снимка, realtime с курсором и дедупом, оптимистичные действия с откатом, хуки, фейковый транспорт с инъекцией ошибок. Аддитивно, экраны владельца не тронуты. Числа: build exit 0 (81 модуль), vitest 79 passed (9 файлов), guard 40 проверок. Урок: слой данных отделяется от экранов, тогда перенос владельца и работа плагина не конфликтуют. цикл бьёт по implement: 8 мин на 3614 строк; study: 11 мин; tests: 5 мин

- Фидбек: применено за итерацию 391: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 392 · k4831
Снято: 2026-12-17T21:44:54.195Z

k4831: schema v4 - CHECK agents.status running|idle|stale|dead|retired, SCHEMA_VERSION 4, rebuildAgents с переносом строк и сверкой счётчика, проекция удалена, recordLive пишет как есть, byStatus прямой, тесты миграции и пяти статусов. O.1 не правил (владелец) - расхождение в task-файле, карточке и шапке schema.sql. Числа: store 76/76, полный scripts 1925 passed / 10 failed (все releases.test.mjs по pushBy enum, доказано на чистом origin/dev), фронт 2493, guard 39. Урок: расширение CHECK - миграция данных, а не правка строки. цикл бьёт по study: 12 мин разбора схемы; tests: 4 мин

- Фидбек: применено за итерацию 392: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 393 · k4802
Снято: 2026-12-17T21:45:28.026Z

k4802: D3 панель - единый каркас ShellLayout/ShellHeader с табами, все raw-экраны как рабочие маршруты с переключением состояний, релизные действия (создать релиз, главная кнопка по состоянию Проверить→Залить→Создать ПР→Смержить, блокировка мержей), создание карточки с модалкой и ордером детей, темы light/dark/system. Аддитивно: старые маршруты и legacy сохранены. Числа: build exit 0, Playwright 43 PASS / 0 FAIL, 0 ошибок консоли на 14 маршрутах, check_design 0 реальных пересечений (флаги на /metrics - геометрия вложенных скроллов, проверено прокруткой), guard 40. Урок: экраны внутри каркаса не конфликтуют с legacy, если не переписывать их файлы. цикл бьёт по implement: 15 мин на 2531 строку; study: 10 мин; interactive: 7 мин

- Фидбек: применено за итерацию 393: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 394 · k4844
Снято: 2026-12-17T22:01:01.475Z

k4844: preset E - persona v2 (работа только инструментами плагина, запрет shell для доски/пула/настроек, spawn_request, ownerInstruction, soul_show в начале и по «обнови Соул», shell только для кода/тестов/git вне доски), запись orchestrator-mode в config.plugins, package 2.0.0 с engines.dsh и dsh.compatibility, README с установкой через plugin_manager. Профиль не мутировался (0 правок). Числа: валидатор PASS (+1 запись плагина, 0 изменённых кроме persona, persona 878 < 1209), check.mjs 10 ok, guard 40. Урок: пути среза должны сверяться с диском до старта - dsh-orchestrator/ реально skills/dsh-orchestrator/. цикл бьёт по study: 5 мин; gates: 2 мин валидации

- Фидбек: применено за итерацию 394: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 395 · k4841
Снято: 2026-12-17T22:10:15.219Z

k4841: D4 панель - S4 метрики, S5 журнал, S8 уведомления (дедуп 10 мин, центр, матрица каналов, звук после жеста), аддитивно. Числа: vitest панели 102 passed, tsc 0, vite build 104, guard 39. Урок: конфиг среды теста - часть среза. цикл бьёт по implement: 6 мин на 640 строк; study: 9 мин; tests: 2.5 мин

- Фидбек: применено за итерацию 395: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 396 · k4847
Снято: 2026-12-17T22:20:05.941Z

k4847: миграция F - dry-run по умолчанию/--apply/--json, импорт доски с маппингом колонок, карточек, комментариев (requires_ack по тексту), вложений; бэкфилл metrics-raw в measurements+events, retro-log в iteration_closed, настройки из process-config в незаданные; снапшот VACUUM INTO, идемпотентность через receipts, сверка N→N с откатом и exit 1. Числа: 15/15 тестов (4 прогона), guard 39; реальный dry-run: карточки 103→0, комменты 62→0, замеры 20→0, настройки 4→0, события 250, ретро 81 (БД в главном checkout ещё нет); smoke --apply во временную БД: N→N, повтор created=0. Отклонения: release.* не импортируется, finish без kind O.2, totalMin null у 80/81, id вложения UUID. Урок: миграция обязана сверять N→N и откатываться сама. цикл бьёт по study: 15 мин разбора схемы и источников; implement: 10 мин на 1412 строк

- Фидбек: применено за итерацию 396: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 397 · k4855
Снято: 2026-12-17T22:33:19.165Z

k4855: board_export/import - read-only дамп всех таблиц (секреты исключены, события окном с лимитом), импорт dry-run по умолчанию с отчётом N→N по таблицам, запись одной транзакцией только с confirm, receipt по sha256 (повтор replayed), отказ при чужой версии схемы/секретах/висячих ссылках, права: import только владелец или оркестратор при leadCanChangeSettings. Числа: 18 passed, eslint 0, typecheck 0, guard 40. Замечание: slice commit упал на синке с локальной dev (впереди origin на 3) - решено merge dev в coder-1. Урок: экспорт обязан доказывать отсутствие секретов тестом. цикл бьёт по study: 13 мин разбора формата; implement: 8 мин на 830 строк

- Фидбек: применено за итерацию 397: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 398 · k4851
Снято: 2026-12-17T22:40:31.457Z

k4851: тесты App H - 35 новых тестов по пробелам (flow-runner отказы checks, services переиспользование/TTL/контракты, sandbox потолки логов, experiments кривые входы, provider ошибки/createPr, receipts) плюс починка дрейфа releases.pushBy: было pushBy==='agent' (10 красных из 25), стало owner|orchestrator|auto по O.6 (25/25). Числа: срез 469 passed / 0 failed, полный scripts 1835 passed / 153 failed (все - среда без Git-bash), guard 40. Урок: тест на HEAD красный - сначала выясни, чей это баг. цикл бьёт по study: 6 мин разбора пробелов App H и дрейфа прав; implement: 8 мин на 35 тестов; other: 12 мин синка worktree

- Фидбек: применено за итерацию 398: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 399 · k4859
Снято: 2026-12-17T22:41:57.223Z

k4859: вложения-бэкенд - store-сервис add/list/get/remove с реальными файлами в .dsh/attachments/<cardId>/, mime png|jpeg|webp|gif, лимиты 10×5 МБ, наружу без пути на диске; card_attach с событием attachment_added в одной транзакции (откат при сбое) и card_detach; hard delete строки и файла (soft-delete в O.1 нет); attachment_added отсутствует в реестре O.2 - реестр правит владелец. Числа: 12 passed, смежные 162 passed / 10 failed (предсуществующие releases.pushBy, воспроизводятся без среза), eslint 0, guard 39. Урок: если реестр не имеет kind - не выдумывай, зафиксируй владельцу. цикл бьёт по study: 5.3 мин проверки существующего store; implement: 2.8 мин; report: 3.7 мин

- Фидбек: применено за итерацию 399: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 400 · k4863
Снято: 2026-12-17T22:46:35.186Z

k4863: stash разобран - T-0003 из stash (coder-1n, k4699) отличался от T-0003 в dev (coder-3u, k4798) и перенумерован в T-0004 с сохранением полей, stash пуст, gate 0, guard 40. Числа: theories.jsonl 4 строки T-0001..T-0004, only-id-changed: True. Урок: stash - это чужая незавершённая работа; вернуть данные прежде чем drop. цикл бьёт по study: 1.5 мин сверки; data: 1.5 мин; implement: 1 мин

- Фидбек: применено за итерацию 400: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 401 · k4868
Снято: 2026-12-17T23:05:04.262Z

k4868: инструменты пула и настроек - setting_show/change с правами трёх акторов, валидацией O.6, settings_change и setting_proposed, секреты только {set}; pool_show/pool_change с одной моделью за вызов и registered:false для вне каталога. Числа: 25/25 passed, tools 112/112, eslint 0, guard 38. Теория T-0005: две копии прав на settings_change. Урок: права на ключ должны жить в одном месте. цикл бьёт по study: 9.6 мин разбора O.6 и прав; implement: 2 мин; tests: 1.6 мин

- Фидбек: применено за итерацию 401: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 402 · k4872
Снято: 2026-12-17T23:08:11.261Z

k4872: документация плагина - ARCHITECTURE (слои, границы, данные, PTC двух видов, пресет и режим), карта 49 инструментов App K по 10 группам с правами и паритетом чат=UI, README 2.0.0 с установкой. Числа: check.mjs 10 ok, guard 40 (чужая проблема - пуш-хвост), пути 18/18 существуют, карта 49/49 без пропусков. Урок: документация должна ссылаться на реальные пути, а не на рабочие имена. цикл бьёт по study: 8 мин разбора спеки и пакета; implement: 10 мин на 579 строк; report: 4 мин

- Фидбек: применено за итерацию 402: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 403 · k4875
Снято: 2026-12-17T23:09:59.584Z

k4875: realtime-канал - eventsAfter с добором и дедупом, createChannel (since, kinds, cardId, onError), кольцевой буфер, withChannel публикует после коммита. Числа: 21 passed, eslint 0, guard 38. Урок: публикация после коммита, а не внутри. цикл бьёт по study: 10 мин разбора §L.3; implement: 7 мин; tests: 4 мин

- Фидбек: применено за итерацию 403: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 404 · k4886
Снято: 2026-12-17T23:36:05.492Z

k4886: CLI integrate на integrateSlice - сервис пишет integrate_attempt/ok/refusal в store, CLI оставляет аргументы, контекст карточки, lease, свежесть CI и печать; detail dirty отдаёт построчный список; 8 тестов на фикстурном git-репо. Числа: 56 passed, eslint 0, guard 39. Решение: .dsh в .git/info/exclude; конфликт отменяет мерж и возвращает виновника. Урок: CLI - тонкая оболочка, события пишет сервис. цикл бьёт по study: 8.5 мин разбора сервиса и CLI; tests: 4.5 мин; gates: 4.5 мин

- Фидбек: применено за итерацию 404: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 405 · k4883
Снято: 2026-12-17T23:38:13.717Z

k4883: эстимация из queries - estimateFor по C×модель с деградацией к C и глобальному, отсев замеров с разгоном (bootstrap/other > 50%), n ≥ 5, median/percentile из metrics/queries; agent-timer берёт прогноз из БД, без БД - старый путь, ошибка открытия - предупреждение. Числа: 15 passed, связанные 53 passed, полный scripts 2058 passed / 2 skipped, eslint 0, guard 39. Урок: прогноз должен читать те же метрики, что и отчёт, иначе два источника правды. цикл бьёт по study: 10 мин разбора queries и калибровки; tests: 5 мин; report: 4 мин

- Фидбек: применено за итерацию 405: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 406 · k4892
Снято: 2026-12-17T23:43:13.754Z

k4892: сверка путей «файлы:» с диском - task-paths, closestPath по git ls-files, формат проблем с исправлением; в spawn-guard предупреждение и --strict exit 1, в брифе снимок фактов. Числа: 13 passed, spawn-guard+brief 67 passed, eslint 0, guard 39; самопроверка 6 проверено 0 не найдено. Урок: путь среза - проверяемый факт. цикл бьёт по study: 7 мин разбора staged-scope; tests: 8 мин на 16 тестов; blocked: 1.5 мин

- Фидбек: применено за итерацию 406: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 407 · k4889
Снято: 2026-12-17T23:48:34.084Z

k4889: тесты панели - новые файлы только: доска (8 колонок, счётчики, поиск, фильтры, moveProblem для приёма/стопа/Archive/релиза/Done-confirm, реальные переносы), drawer (табы, Save с dirty-точкой, ack 2/3→3/3, удаление вложения с confirm), тосты (2 действия, cardId открывает drawer, стек 4), KPI метрик (формулы, null на пустом, ряд). Числа: 24 новых passed; весь набор 126 тестов: 108 passed / 18 failed - те же 18 падений, что ДО работы (чужое: два React из корневого node_modules); build 0; guard 39. Теория: resolve.dedupe в vitest.config панели уберёт 18 падений. Урок: тест на чужой поломке - не твой тест: сравни с базлайном. цикл бьёт по study: 5 мин разбора экранов; implement: 2.5 мин; tests: 2.5 мин

- Фидбек: применено за итерацию 407: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 408 · k4899
Снято: 2026-12-18T00:08:23.987Z

k4899: провода effectiveSettings - flow-runner читает эксперименты из store ВСЕГДА (settings - глобальная база), иначе рука молча умирала (3 из 3 падали); spawn читал в одной точке; 9 сквозных A/B-тестов. Числа: 9 passed после фикса, тройка 106 passed, полный scripts 2094 passed, guard 40, eslint 0. Урок: «подключено» - только со сквозным тестом A/B. цикл бьёт по study: 9 мин разбора точек чтения; implement: 5 мин; tests: 13 мин

- Фидбек: применено за итерацию 408: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 409 · k4903
Снято: 2026-12-18T00:08:58.693Z

k4903: metrics-report на queries - median и nearestRankPercentile в queries.mjs, дубль статистики убран, фикстура через copyScriptsFixture, 2 теста. Вывод идентичен (JSON 30769, текст 2400). Дубля SQL не было - дубль в статистике; p90 nearest-rank 43 против 42.5 интерполяции. Числа: 12 passed, связанные 81, eslint 0, guard 40. Урок: дубль ищи по определению функции. цикл бьёт по study: 10 мин разбора; implement: 3 мин; tests: 2 мин

- Фидбек: применено за итерацию 409: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 410 · k4907
Снято: 2026-12-18T00:09:43.552Z

k4907: afterId в events.list - WHERE id > ? и ORDER BY id ASC, until по ts, limit необязателен в режиме курсора; realtime.eventsAfter одним вызовом, цикл и Map-дедуп удалены. Числа: realtime 27 passed, store 77 passed, scripts 2107 passed / 2 skipped, eslint 0, guard 40. Урок: курсор по первичному ключу дешевле страницы по времени. цикл бьёт по study: 3.3 мин разбора; gates: 6.5 мин прогона; tests: 1.2 мин

- Фидбек: применено за итерацию 410: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 411 · k4919
Снято: 2026-12-18T00:31:27.320Z

k4919: счётчик обходов - маркеры по трём журналам за окно итераций, привязка строк, таблица, --json, exit 1 при маркере в последних 5; подкоманда bypass в guard-api. Числа: 13 passed, process-guard-p1 39, eslint 0, guard 0; реальный прогон: окно 388-407, маркеры 0, порог 403-407 чист → exit 0. Урок: критерий без измерителя - это мнение. цикл бьёт по study: 5.5 мин разбора журналов; implement: 4 мин; report: 2 мин

- Фидбек: применено за итерацию 411: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 412 · k4913
Снято: 2026-12-18T00:33:48.151Z

k4913: dedupe React в тестах панели - resolve.dedupe плюс сведение загрузок React к копии панели через патч Module._resolveFilename. Попытки с числами: dedupe 18 failed, alias корень 8, alias панель 18, server.deps.inline и optimizer не сработали, transformGlobPattern ломает CJS. Итог 126/126. Числа: vitest 126 passed / 16 файлов, build 0, guard 39. Урок: хак допустим только с числами попыток в отчёте. цикл бьёт по study: 7 мин разбора резолва; tests: 3 мин

- Фидбек: применено за итерацию 412: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 413 · k4916
Снято: 2026-12-18T00:35:17.141Z

k4916: практики - 52 записи сжаты до одной строки (смысл и доказательства сохранены), 11 кандидатов из отчётов добавлены, promote-all вытеснил 3 нижние, k4892 слит в существующую запись. Итог 58/60 активных, 0 кандидатов, 17674 Б при потолке 18432 (было 18431 при 52). process-budget не менялся: константы в scripts/lib/practices.mjs, вне среза - выбран путь сокращения. Числа: guard 40 проверок. Рекомендация: научить promote-all вытеснять по КБ или поднять PRACTICES_MAX_KB с причиной. Урок: бюджет - это не только строки, но и байты одной строки. цикл бьёт по study: 9 мин разбора кандидатов; implement: 5.5 мин

- Фидбек: применено за итерацию 413: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 414 · k4928
Снято: 2026-12-18T01:01:55.153Z

k4928: token-auth - ensureToken (один показ), checkRequest (loopback без токена пока dataAuth выкл, иначе X-Orchestrator-Token sha256 постоянного времени), reissueToken/tokenStatus, wrapDataRoute/createDataAuth для HTTP/MCP (локальные tool-вызовы не оборачиваются), 22 теста включая «без токена с чужого адреса нельзя» и «токен не в настройках/экспорте/журнале». settings.mjs не менялся: контракт уже был там. Числа: 22 passed, связанные 142 passed, eslint 0, guard 40. Хвост: UI-кнопка перевыпуска и регистрация реальных роутов - в срезе плагина/панели. Урок: композиция поверх готового контракта дешевле дублирования. цикл бьёт по study: 10 мин разбора §6.8 и settings; tests: 5.3 мин

- Фидбек: применено за итерацию 414: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 415 · k4931
Снято: 2026-12-18T01:03:05.740Z

k4931: эксперименты в панели - домен A/B (12 рычагов, прогресс n_stop по слабой руке, настройки с валидацией, клиент через конверт), S4-экран с CI и управлением, S6-форма с блокировкой Save, 15 тестов. Аддитивно, маршрут не подключён. Числа: панель 141 passed, tsc 0, build 0, guard 40. Урок: домен эксперимента живёт в api-слое, а не в компоненте. цикл бьёт по implement: 9 мин на 1443 строки; study: 7 мин

- Фидбек: применено за итерацию 415: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 416 · k4925
Снято: 2026-12-18T01:08:07.654Z

k4925: backup/prune/restore - backup VACUUM INTO окно 7, prune по времени и объёму с архивом и защитой 30 дней, restore с проверкой копии, reconcile, confirm и снимком; storageLimits/Level/dbSize. Числа: 18 passed, полный scripts 2149 passed / 2 skipped, eslint 0, guard 39. Отклонения: maxDbBytes дефолт 1 ГБ по O.6 (реестр отклоняет 2 ГБ - нужно решение владельца), ключи storage.eventsDays/measurementDays, warn/prune 700/900 в O.6 не заведены. Урок: восстановление проверяет копию ДО подмены файла. цикл бьёт по study: 9.7 мин разбора §6.6 и O.6; tests: 6 мин

- Фидбек: применено за итерацию 416: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 417 · k4936
Снято: 2026-12-18T01:16:34.936Z

k4936: маршруты панели - новые экраны внутри каркаса, табы по startsWith, редирект, legacy fallback; 8 тестов навигации MemoryRouter. Числа: панель 149 passed, build 113 модулей, guard 40. Урок: маршрут - контракт навигации, проверяется тестом. цикл бьёт по study: 3.5 мин разбора маршрутов; implement: 2.8 мин; tests: 4.3 мин

- Фидбек: применено за итерацию 417: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 418 · k4939
Снято: 2026-12-18T01:21:19.398Z

k4939: CHANGELOG 2.0.0 - Keep a Changelog + SemVer (Unreleased, 2.0.0 Added/Changed/Removed по областям: store, доска, флоу, панель S1-S10, пул, хостовые сервисы, метрики/петля, token-auth, пресет, PTC), раздел «Миграция с 1.x» (migrate-to-store dry-run/apply/json, сверка N→N с откатом, receipts, backup VACUUM INTO 7 копий, откат до/после cutover, изменения для CLI), ссылки на SPEC/UI-SPEC/UI-DATA-MODEL/ARCHITECTURE/tools/INSTALL; README ссылается на CHANGELOG. Числа: check.mjs 10 ok, guard 38. Урок: changelog - это контракт миграции, а не список коммитов. цикл бьёт по study: разбор спеки и README; report: 2 мин

- Фидбек: применено за итерацию 418: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 419 · k4943
Снято: 2026-12-18T01:30:06.038Z

k4943: секция «Доступ» в панели - контракт auth-инструментов, мок с правилами модуля auth (однократный показ, перевыпуск меняет токен, dataAuth без токена не включается), демо-ответы без бэкенда; экран с показом один раз, confirm-модалкой «старый перестанет работать», копированием и тумблером dataAuth, состояния; 9 тестов. Аддитивно, экран владельца не переписывался, в маршрут не смонтирован. Числа: панель 135 passed, build 0, корневой фронт 2493, typecheck 0, guard 40, полигон эталон ДА. Урок: UI-контракт можно делать и тестировать до реального бэкенда, если мок повторяет правила модуля. цикл бьёт по study: 15 мин разбора auth и экранов; report: 8 мин

- Фидбек: применено за итерацию 419: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 420 · k4947
Снято: 2026-12-18T01:40:18.926Z

k4947: verify-all - прогон scripts-сюиты, фронта, typecheck и guard с таблицей PASS/FAIL и числами, --json, --keep-going, --skip с пометкой, exit 1/2; 13 unit-тестов. Полный прогон: PASS 4 за 338 с (scripts 2184, фронт 2493, typecheck 0, guard 0). Один прогон упал смертью воркера vitest при 137/137 зелёных - помечается как unhandled error воркера. Урок: гейт-раннер различает красный тест и смерть воркера. цикл бьёт по study: 4 мин разбора гейтов; implement: 3 мин на 271 строку; gates: 11 мин полного прогона

- Фидбек: применено за итерацию 420: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 421 · k4955
Снято: 2026-12-18T01:49:23.438Z

k4955: монтирование настроек - SETTINGS_NAV_ROUTES и settingsTransform, SettingsScreen на RawScreen с interceptHref, SettingsAccessScreen со стилями S6; 2 теста навигации. Экраны владельца не менялись. Числа: панель 160 passed, build 115 модулей, guard 40. Урок: маршрут и ссылка из навигации - одна пара. цикл бьёт по study: 2.5 мин; implement: 5 мин; tests: 3 мин

- Фидбек: применено за итерацию 421: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 422 · k4951
Снято: 2026-12-18T01:53:45.653Z

k4951: kanban CLI - источник доски backend; при наличии и полноте БД все команды через store (файл не пишется), иначе файл доски; неполная БД (колонок 0 или карточек в store ≠ на доске) - файл с предупреждением и числами, битая БД - exit 1 (а не тихий откат). Мутации одним кодом: доска в памяти, diff в транзакции store, --key → receipts. Гейт добавлен по замечанию оркестратора: без него CLI переключился бы на неполную БД (18 против 129 карточек) и сломал workflow. Числа: kanban.test 33 passed (20+13), board-связанные 43, npm run test 0, eslint 0, guard 39; живая проверка: 129 из файла + предупреждение «в store 18». Урок: наличие файла БД ≠ полная проекция доски. цикл бьёт по study: 8 мин разбора store и доски; implement: 8 мин; tests: 3 мин

- Фидбек: применено за итерацию 422: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 423 · k4959
Снято: 2026-12-18T01:57:42.462Z

k4959: realtime-клиент панели - курсор since, дедуп через общий applyEvents, добор после разрыва подпиской с тем же курсором, backoff 1→30 с, retry, stop; поллинг-фолбэк log_tail и mux-транспорт (subscribe/unsubscribe/subscribed/event/error); хук useRealtimeChannel с событиями через ref (без пересоздания подписки), состояния connecting/connected/reconnecting/offline, cursor/retry; 13 тестов. Экраны владельца не переписаны: подключение через хук. Числа: панель 171 passed / 20 файлов, build 113 модулей, guard 39. Урок: realtime-клиент проверяется тестом на дедуп и добор, а не только на «соединился». цикл бьёт по study: 10 мин разбора mux/поллинга; implement: 7 мин; tests: 4 мин

- Фидбек: применено за итерацию 423: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 424 · k4963
Снято: 2026-12-18T02:06:00.613Z

k4963: provisions изолирован от корневого typecheck - настоящий источник 46 ошибок был SKIP-регекс provision/ в typecheck-scope, а не tsconfig; правка exclude provisions в двух tsconfig, SKIP provisions?, тест фильтра. Числа: 46 → 0 ошибок, typecheck:all 0 до и после, --all 0, tsc 867 файлов идентичен, 3 passed, eslint 0, guard 39. Урок: фильтр путей проверяется тестом на реальных каталогах. цикл бьёт по study: 5 мин поиска источника; gates: 2.7 мин

- Фидбек: применено за итерацию 424: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 425 · k4967
Снято: 2026-12-18T02:09:32.112Z

k4967: 17 негативных и граничных кейсов в 6 из 7 файлов: auth (токен не кратен 4, пробелы в заголовке, инвариант тайминга 1..100000 символов), backup (prune пустой, объём больше maxBytes, restore битой копии отказывает ДО подмены, BACKUP_INVALID), realtime (async-бросок в onEvent/onError не останавливает других, since больше максимума), estimate (границы n=5/4, EMPTY при разгоне, глобальный при пустой группе), verify-all (неизвестный --skip exit 2, exit 2 проверки = FAIL, таймаут с keep-going), git-provider (cancelled не перекрывает red). Числа: baseline 173 → 190 passed, повтор на origin/dev 190/190, guard 0. Урок: тест, который «ожидал не то», фиксирует границу, а не баг. цикл бьёт по study: 3 мин разбора границ; tests: 1.3 мин на 17 кейсов

- Фидбек: применено за итерацию 425: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 426 · k4975
Снято: 2026-12-18T02:28:37.091Z

k4975: cutover-чеклист - read-only открытие БД (без миграции и WAL), 7 проверок: БД, маркер, счётчики маркер↔БД↔доска, status-drift тем же правилом что guard, свежесть доски/--panel-off, In Progress с замерами, CI (свежий красный fail, иначе warn); таблица ок/warn/fail, итог ГОТОВО/НЕ ГОТОВО с пунктами, exit 1, --json, план переключения и отката. Числа: 17 passed, eslint 0, guard 40; реальный прогон: НЕ ГОТОВО - нет маркера и счётчиков, доска менялась 4 мин назад, CI стар (честное состояние до cutover). Урок: чеклист переключения должен доказывать read-only - тест проверяет байты БД. цикл бьёт по study: 10 мин разбора правил; implement: 5 мин; tests: 3 мин

- Фидбек: применено за итерацию 426: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 427 · k4979
Снято: 2026-12-18T02:37:56.290Z

k4979: e2e панели - Playwright с webServer (build+preview 4173 strictPort), 9 маршрутов (редирект, видимый элемент, 0 console-error/pageerror), тема на SPA-переходах и после перезагрузки, Triage-флайаут. 11 passed три прогона (9.7/6.3/6.2 с), повторов 0; build 115 модулей; guard 39. Урок: e2e проверяет и консоль, и отсутствие повторов. цикл бьёт по study: 4.7 мин; tests: 1.2 мин

- Фидбек: применено за итерацию 427: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 428 · k4982
Снято: 2026-12-18T02:39:54.758Z

k4982: пустые замеры - isEmptyMeasure (положительная длительность < 60 с без содержательных этапов; 0 не пустой), исключение из калибровки/from-queries/отчёта со счётчиком, empty:true в finish. Числа: 13 passed, смежные 80, scripts 2227 passed, фронт 2493, guard 39; реальный журнал: 69 finish, 18 короче минуты, пустых последних фактов 1, k 11.5 → 11.6. Урок: пустой замер - перенос потока, а не мгновенная задача. цикл бьёт по study: 13 мин разбора форматов; tests: 15 мин

- Фидбек: применено за итерацию 428: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 429 · k4989
Снято: 2026-12-18T02:43:07.187Z

k4989: репетиция миграции на копии - 136 карточек, 62 комментария, 74 замера, 4 настройки, события 86→607; dry-run и apply по 0.4 с, сверка N→N сошлась, повтор: к созданию 0, receipts 773, БД 225→655 КБ. cutover-check на копии: НЕ ГОТОВО на маркере и счётчиках (k4971 не в копии), warn CI стар; panel и In Progress ок. Ещё мешает: живая панель, живая БД, не переносятся stage-start, ретро-карточки, итоги минут, release.*. Числа: guard 38. Урок: репетиция на копии даёт честный список блокеров без риска. цикл бьёт по study: чтение отчёта мигратора; gates: прогон на копии

- Фидбек: применено за итерацию 429: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 430 · k4997
Снято: 2026-12-18T03:01:52.810Z

k4997: promote-all вытесняет по КБ - общий evictToBudget (активных > 60 ИЛИ файл > 18 КБ, keep), assertBudgetFits с числами, причина бюджета у константы, архив. Числа: 11 passed, scripts 2257 passed / 2 skipped, guard 34. Важно: practices.md 18477 Б при 18432, а guard зелёный из-за округления КБ - нужна карточка на точные байты. Урок: бюджет, проверяемый округлением, не бюджет. цикл бьёт по study: 7 мин; tests: 6 мин

- Фидбек: применено за итерацию 430: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 431 · k5002
Снято: 2026-12-18T03:12:56.614Z

k5002: мигратор закрыл 4 пробела - stage-start как stage с at, ретро-карточки k4386/k4413 из board-archive и связь с iteration_closed, totalMin из metrics-log (112/113 = 20 мин; 294 из 422, 126 без источника, 73 без timestamp не перенесены), release.* из process-config с fallback, легаси-релиз по done_at. Числа: 25/25, --apply: 143 карточки / 62 комментария / 74 замера / 9 настроек / 1 релиз / 18 привязок / 755 событий, N→N, повтор 0 новых. Урок: без timestamp не выдумывай время - помечай источник. цикл бьёт по study: 25 мин разбора источников; implement: 14 мин

- Фидбек: применено за итерацию 431: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 432 · k5018
Снято: 2026-12-18T03:16:28.759Z

k5018: practices.md 18477 → 18409 Б (≤18432, запас 23), 5 строк сжаты без потери смысла и чисел; promote-all не понадобился. Числа: practices 60/60, guard 37. Находка: guard округляет КБ до 0.1 - реальный порог 18484 Б (проба 18432/18477/18483 OK, 18484/18943 красный); фикс в байтах требует санкции владельца. Урок: бюджет в КБ - не бюджет. цикл бьёт по study: 2.3 мин; gates: 1.5 мин

- Фидбек: применено за итерацию 432: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 433 · k5007
Снято: 2026-12-18T03:17:03.566Z

k5007: lease-if-idle - releaseIfIdle снимает lease только если у владельца нет открытого замера и карточка не In Progress, releaseIdleForCard по всем lease карточки; CLI release-if-idle; spawn-guard снимает устаревший lease с сообщением (живой замер/In Progress защищают); хук после kanban move/done (в In Progress не освобождает). Числа: 42/42 passed (lease 7, kanban 35), живые сценарии: открытый замер не снят, Review+закрыт снят, In Progress не снят, move в Review released=true. Урок: lease должен жить по состоянию карточки, а не по памяти агента. цикл бьёт по study: 4 мин; tests: 1.4 мин

- Фидбек: применено за итерацию 433: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 434 · k5030
Снято: 2026-12-18T03:33:41.136Z

k5030: тик + live-status - шаг checkLiveStatus между reconcile и TTL: collectAgentStatus по инфраструктуре → applyLiveStatus с store.agents.recordLive; пороги stalePingMin (10) и maxSessionMinutes; живой → запись, завис → шаблонный пинг без модели, мёртв → agent_fail + retired; agent_fail пишет сервис, поэтому шаг добирает события из журнала по afterId (инвариант не ломается). Числа: tick 47 passed (+5), tick+backup 69, eslint 0, guard 38. Урок: события, написанные сервисом мимо emit, надо добирать из журнала, иначе инвариант тихо ломается. цикл бьёт по study: 6 мин; tests: 2 мин

- Фидбек: применено за итерацию 434: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 435 · k5027
Снято: 2026-12-18T03:34:22.132Z

k5027: план установки - docs/install-plan.md 253 строки: состояние профиля (DSH 0.2.2-rc.5 = engines.dsh, 49 бандлов, 232 plugin-записи, пресет 34 записи против 35 - нет orchestrator-mode), сборка бандла, установка, проверка, откат, риски. Профиль не менялся. guard 39. Блокер: пакета @local/dsh-orchestrator нет ни в профиле, ни на диске. Урок: план без мутации профиля - безопасный первый шаг. цикл бьёт по study: 7 мин; data: 6 мин

- Фидбек: применено за итерацию 435: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 436 · k5035
Снято: 2026-12-18T03:46:22.546Z

k5035: бандл плагина - dsh-orchestrator/package.json (@local/dsh-orchestrator 2.0.0, type module, main index.js, exports ./client, files, engines.dsh 0.2.2-rc.5, dsh.client.platform web), заглушки index.js (name+apply) и client.js. Числа: node --check оба exit 0, npm pack entryCount 3 (815 B), tar -tzf ок, guard 38. В профиль не ставил (владелец). Урок: бандл проверяется pack'ом, а не только синтаксисом - node --check зелёный и без package.json. цикл бьёт по study: 2.1 мин; report: 3.2 мин

- Фидбек: применено за итерацию 436: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 437 · k5024
Снято: 2026-12-18T03:46:48.485Z

k5024: review-drain - read-only отчёт по Review: коммит в origin/dev по --grep, approve/waiver из reviews.jsonl, строка итерации в metrics-log, комментарий-доказательство; классификация ГОТОВО/ЖДЁТ ИТЕРАЦИИ/ЖДЁТ РЕВЬЮ/БЕЗ КОДА; --json; --close только печатает команды и требует --confirm; карточки не закрываются. Живой прогон: Review 105 - закрыть 1 (k4603), ждёт итерации 1 (k4994), ждёт ревью 99, без кода 4. Числа: 12 passed, eslint 0, guard 37. Урок: очередь Review - это очередь approve, а не кода. цикл бьёт по study: 7.7 мин; tests: 5.2 мин

- Фидбек: применено за итерацию 437: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 438 · k5038
Снято: 2026-12-18T03:48:22.075Z

k5038: тесты новых экранов - 19 тестов в 4 файлах на непокрытые состояния: прогресс n_stop с aria-valuenow и «достигнут», обязательная причина остановки, отмена форм, баннер отказа stop, ошибка сохранения весов; токен задан/выключение dataAuth/отказ перевыпуска/отказ буфера/ошибка статуса; прямые /settings/access и /settings/experiments с активным табом; realtime-хук - enabled, initialCursor, cursor после дедупа, retry с тем же курсором, отписка при размонтировании. Числа: панель 173 → 192 passed (24 файла), 0 failed, build 115 модулей, guard 0. Найдено попутно: SettingsAccess «Повторить» недостижима (loaded=true при отказе, кнопка под !loaded) - нужна отдельная карточка. Урок: тест на состояние находит недостижимую ветку UI. цикл бьёт по implement: 5 мин на 427 строк; tests: 2 мин

- Фидбек: применено за итерацию 438: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 439 · k5038
Снято: 2026-12-18T03:49:07.983Z

k5038: тесты новых экранов - 19 тестов в 4 файлах на непокрытые состояния (n_stop с aria-valuenow, причина остановки, отмена форм, баннер отказа, веса; токен/dataAuth/перевыпуск/буфер/ошибка статуса; прямые маршруты настроек; realtime-хук enabled/cursor/retry/отписка). Числа: панель 173 → 192 passed (24 файла), build 115 модулей, guard 0. Найдено: SettingsAccess «Повторить» недостижима (loaded=true при отказе) - нужна карточка. Урок: тест от состояния находит недостижимую ветку UI. цикл бьёт по implement: 5 мин на 427 строк; study: 3 мин; tests: 2 мин

- Фидбек: применено за итерацию 439: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 440 · k5044
Снято: 2026-12-18T04:04:31.425Z

k5044: RED-тест на недостижимую «Повторить», фикс: отказ не ставит loaded=true, отдельная error-ветвь статуса, кнопка сбрасывает ошибку и перезапускает эффект; GREEN 10 passed, панель 193 passed, build 0, guard 0. Паттерн !loaded только в SettingsAccess. Урок: тест на состояние вскрывает недостижимую ветку. цикл бьёт по implement: 5.5 мин; tests: 1.3 мин

- Фидбек: применено за итерацию 440: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 441 · k5044
Снято: 2026-12-18T04:06:05.474Z

k5044: RED-тест на недостижимую «Повторить», фикс: отказ не ставит loaded=true, отдельная error-ветвь статуса, кнопка сбрасывает ошибку и перезапускает эффект; GREEN 10 passed, панель 193 passed, build 0, guard 0. Паттерн !loaded только в SettingsAccess. Урок: тест на состояние вскрывает недостижимую ветку. цикл бьёт по implement: 5.5 мин; tests: 1.3 мин

- Фидбек: применено за итерацию 441: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 442 · k5047
Снято: 2026-12-18T04:06:44.633Z

k5047: журнал экспериментов - appendResult с валидацией, отказом на дубликат id и атомарной дозаписью (O_APPEND + fsync, перевод строки при необходимости), readJournal пропускает битые строки с номером и причиной, validateResult (поля, типы, ci [low≤high], терминальное решение требует stoppedAt, adopt/revert - effectPct, неизвестные поля отклоняются), summarize/summary со средним эффектом по правилам; experiments-report.mjs с таблицей, --json, --file. Числа: journal 14 passed, experiments 46 passed, guard 40. Урок: журнал решений - это данные с контрактом, а не лог. цикл бьёт по study: 6.1 мин; report: 2.6 мин

- Фидбек: применено за итерацию 442: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 443 · k5050
Снято: 2026-12-18T04:16:44.616Z

k5050: единый bash-хелпер - test-bash.mjs с bashPath() (Windows: только Git-bash; иначе исполняемый bash из PATH; null если нет), BASH_SKIP_REASON, describeBash/itBash через skipIf с причиной в имени; 8 файлов переведены на хелпер, поведение с Git-bash не изменилось. Числа: с Git-bash 8 files / 164 passed, повтор 164; без Git-bash exit 0, 0 failed, 156 skipped с причиной; guard 0; после мержа 6 файлов / 150 passed. Урок: тест, зависящий от внешней программы, должен skipIf-ать с причиной, а не падать. цикл бьёт по study: 6 мин разбора 8 файлов; tests: 3.3 мин

- Фидбек: применено за итерацию 443: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

## Итерация 444 · k5055
Снято: 2026-12-18T04:24:36.085Z

k5055: evaluate → журнал - evaluateExperiment отдаёт поля строки (id, ruleId через leverId/flagKey, effectPct, ciPct, nCards, nEvents, startedAt, stoppedAt), applyDecision вызывает journal.appendResult: успех written, extend без stoppedAt не пишется, повтор already, прочий отказ failed + warning при возвращённом решении; 6 тестов. Числа: 6 passed, регрессия 60 passed, фронт 2493, typecheck 0, eslint 0, guard 38. Урок: решение без записи - не решение; ключ идемпотентности обязателен. цикл бьёт по study: 9 мин разбора журнала; tests: 3 мин

- Фидбек: применено за итерацию 444: 5 (#1 → null, #2 → null, #3 → null, #29 → k3701, #36 → k3701)

# Задача: ревизия влитых срезов под v4.1

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4749
Повод: спека обновлена до v4.1; проверить, что уже влитые срезы ей не противоречат.

## Чек-лист (по одной проверке = дифф + тест)
1. **k4721 (C0) против §O.1**: O.1 - единственный источник формы таблиц. Привести schema.sql к O.1; отклонения из отчёта (payload_json nullable, measurements.card_id/model nullable, rules_version DEFAULT '', нет UNIQUE(position) у columns) - либо исправить, либо оформить waiver с причиной.
2. **k4709 (A) после C0**: поля карточки теперь в схеме - убрать снимок state из events, сохранив контракт ответов; добавить недостающие инструменты App K (pool_show/pool_change, release_*, setting_show/setting_change, epic_stack, flow_event, metric_show, soul_show/soul_insert).
3. **k4711 (тик) по App B v2 и §13.6**: status из cards (не только журнал), live-status агентов из инфраструктуры (last_seen/last_action), бюджет ошибок спавна, purge/prune хранилища, проверка ПР-CI.
4. **k4703 (Соул) по §17.2**: soul_versions (снапшоты) + restore, история версий; права по слоям (владелец - soul_set, оркестратор - вставки; в свой Соул - только по команде владельца).
5. Прогнать guard --strict и store-тесты после каждого пункта.

## Дополнено по аудиту (17.12, не только 4 карточки)
Срез должен покрыть ВСЁ, что разошлось с v4.1, иначе следующие срезы лягут на несоответствующую основу:
- `scripts/lib/store/db.mjs`, `store/cards.mjs`, `store/events.mjs` (actor/arm/rules_version не пишутся!), `store/measurements.mjs` (нет stages_source), `store/settings.mjs` (нет leadCanChangeSettings, errorBudget*, slotSemantics), `store/index.mjs`;
- `scripts/lib/flow-engine/*` и `flow-runner.mjs` (пресеты и attention по O.3);
- `scripts/lib/events/*` (реестр O.2);
- `scripts/lib/experiments/*` (эффективные настройки по O.6);
- `scripts/lib/git-provider/*` (release.gitProvider в реестре, токен `git.token` vs `secret.*`).
Порядок: сначала store (events actor/arm/rules, settings, measurements), потом flow, потом tools/tick/soul. Каждый пункт - дифф + тест.

## Остаточные расхождения (аудит 17.12, по файлам)
**role-soul.mjs (k4703)**
- [ ] `agentSettingsLocked` читает legacy `agentCannotChangeSettings` с дефолтом **false**; спека: `automation.agentCannotChangeSettings`, дефолт **true**.
- [ ] актор `'owner'` заменить на `user|lead|agent|system` (владелец = user).
- [ ] нет `soul_versions`/restore.

**tick.mjs (k4711)**
- [ ] неканонические kinds: `card_reconcile`, `measure_reconcile`, `suspended_long`, `release_block_long`, `card_status` - свести к реестру O.2.
- [ ] `rules_version` - в колонку события, не в payload.
- [ ] статус карточки читать из `cards.status`, а не из последнего `card_status`-события.
- [ ] TTL от `agents.created_at` → от первого start-замера (§13.2) ИЛИ обновить спеку с обоснованием (код сам признаёт отклонение).
- [ ] дефолты напоминаний 30/30 → 60/120 (`release.blockRemindMin`, `suspended.remindMin`).

**tools/cards.mjs (k4709)**
- [ ] `ACTORS` = lead|user, нет `agent`.
- [ ] нет `ownerInstruction`/`leadCanChangeSettings`.
- [ ] настройки меняются через `update({settings})` с дефолт-выключенным legacy-свитчем → канонический `automation.*` и `setting_change`.
- [ ] `release-block` (дефис) → `release_block`.
- [ ] kinds `card_create/card_update/card_comment/card_status` - не из реестра O.2.
- [ ] `move` не пишет `manual_move`/`flow_transition`.
- [ ] `requiresAck` в payload, а не в `card_comments.requires_ack`.
- [ ] нет `card_ack`.

## Аудит 2 (17.12): не покрыто ни одной карточкой
**Статус 17.12 (что уже назначено карточками):**
- store core (events-колонки, receipts, SAVEPOINT, stages_source, schema O.1) → **k4749** (в Review)
- settings к O.6 + experiments flag_key/arm → **k4763** (в Review)
- flow-engine/runner к O.3/O.7 → **k4765** (в Review)
- events schema/validate/acceptance к O.2 → **k4767** (в Review)
- tools/cards.mjs → **k4806**
- tick.mjs → **k4808**
- role-soul.mjs → **k4810**
- agents.recordLive → **k4796** (в работе)
**store/events.mjs**
- [ ] `insertStmt` вставляет только ts,kind,card_id,agent,payload_json; `toEvent/list` не знают и не фильтруют `model, actor, exp_id, arm, rules_version`.
- [ ] Колонки v3 есть в схеме (k4721), но через store-API в них никто не пишет → §7.2/O.2/§15.5 сломаны; `queries.mjs`/`effective-settings` читают exp_id/arm и видят пустоту.

**experiments + effective-settings**
- [ ] Нет `flag_key` в schema.sql и `createExperimentsRepository`; `effective-settings.mjs:58-59` пропускает эксперимент без flagKey → все эксперименты игнорируются.
- [ ] `arm.mjs:27-29` хэширует `cardId+expId+cardType`; спека §15.3/§15.5 - `hash(cardId+expId) % 2`.

**store/index.mjs / db.mjs**
- [ ] `createReceiptsRepository` есть в db.mjs, но не подключён в фасад (`store.receipts` отсутствует) → идемпотентность §6.4/P18 недоступна.
- [ ] `withTransaction` без SAVEPOINT-вложенности (§7.3); flow-runner живёт на обходе.

**flow-engine + flow-runner**
- [ ] Пресеты на c1..c4, release на c3 (коллизия с review), testing на c2 (коллизия с coding).
- [ ] `attention:'owner'` везде (нет auto/manualMode), старые события/checks; возврат тестера через history в review вместо coding.
- [ ] `flowForCard` берёт пресет из card.type (нет `flow.types[]`); нет manualMode/effective settings; checks не исполняются; нет cards.status/blocked_reason; нет manual_move и восстановления по колонке; actor пишется в поле agent; нет receipt-идемпотентности.

**events/schema.mjs + validate.mjs + acceptance.mjs**
- [ ] Нет `readAck` в started, нет `commitRef`, нет kinds `review_verdict`/`test_verdict`.
- [ ] `validate.mjs:60` пропускает `sec: 0` и не ограничивает сверху; acceptance не эскалирует отсутствие readAck.

**schema.sql vs O.1**
- [ ] Нет `experiments.flag_key`; нет CHECK-ограничений (карточка/статусы/комплексии/счётчики); нет UNIQUE(parent_id, order_no); нет индексов events(exp_id,arm), measurements(finish_ts), cards(prev_id).
- [ ] events.card_id без FK; payload_json nullable; rules_version DEFAULT ''; agents.base_name/model nullable; release_check_runs.release_id без ON DELETE CASCADE.
- [ ] db.mjs:79 REQUIRED_COLUMNS measurements.complexity TEXT; миграция пишет `kind='migration'` - его нет в O.2.

**store/settings.mjs vs O.6**
- [ ] `pool.reviewWipLimit` вместо `review.wipLimit`; `release.pushBy` enum owner|agent вместо owner|orchestrator|auto.
- [ ] Нет `pool.slotSemantics`, `agents.stalePingMin`, `automation.leadCanChangeSettings`, `automation.errorBudget*`, `prev.waitRemindMin`, рычагов §15.
- [ ] `retention.*` вместо `storage.eventsDays/measurementDays`; `metrics.calibrationWindow` вместо `experiments.calibrationWindow`; `storage.maxDbBytes` без потолка; `flow.types` без needsImages; `release.checks` без when.

**store/measurements.mjs**
- [ ] `stages_source` не пишется и не читается (add/toMeasurement не знают).
- [ ] Комментарий tick.mjs:53 «открытые всегда в начале» ложный: list сортирует по start_ts DESC и режет limit ДО JS-фильтра finishTs === null.

## Фактический срез k4749 (store core)
файлы: scripts/lib/store/schema.sql scripts/lib/store/db.mjs scripts/lib/store/cards.mjs scripts/lib/store/events.mjs scripts/lib/store/measurements.mjs scripts/lib/store/index.mjs scripts/lib/tick.mjs tasks/revise-v41.md
Примечание: остальные файлы из расширенного списка разнесены по k4806 (tools), k4808 (tick), k4810 (soul), k4763 (settings/experiments), k4765 (flow), k4767 (events schema). scripts/lib/store/store.test.mjs scripts/lib/tick.test.mjs scripts/lib/experiments/experiments.test.mjs

## Проверки
- npx vitest run --config vitest.scripts.config.ts (Git-bash в PATH)
- node scripts/guard.mjs --strict

# Расхождения спеки и кода (spec drift)

- Дата: 2026-12-18
- Спека: tasks/orchestrator-plugin-epic.md (sha256: 959ef9a150c3221e39ff56d47bf94b165e715b5ed5b84a56b3e5a2f54eb2305d)
- Код: scripts/lib/store/schema.sql, scripts/lib/store/event-registry.mjs, scripts/lib/store/settings.mjs, scripts/lib/store/db.mjs, scripts/lib/backup.mjs
- Сгенерировано: node scripts/spec-drift.mjs --write

Сводка: элементов 285, расхождений 37.

## O.1 DDL (7 расхождений из 144)

| элемент | спека | код | статус |
|---|---|---|---|
| PRAGMA user_version | 3 | 5 | расхождение |
| columns.id | TEXT | TEXT | совпадает |
| columns.title | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| columns.position | INTEGER NOT NULL | INTEGER NOT NULL | совпадает |
| columns.wip_limit | INTEGER | INTEGER | совпадает |
| releases.id | TEXT | TEXT | совпадает |
| releases.name | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| releases.source_branch | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| releases.release_branch | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| releases.target_branch | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| releases.status | TEXT NOT NULL DEFAULT 'preparing' CHECK IN (preparing,running,blocked,pushing,done,cancelled) | TEXT NOT NULL DEFAULT 'preparing' CHECK IN (preparing,running,blocked,pushing,done,cancelled) | совпадает |
| releases.blocked | INTEGER NOT NULL DEFAULT 0 CHECK IN (0,1) | INTEGER NOT NULL DEFAULT 0 CHECK IN (0,1) | совпадает |
| releases.block_reason | TEXT | TEXT | совпадает |
| releases.scope_locked_at | TEXT | TEXT | совпадает |
| releases.pr_url | TEXT | TEXT | совпадает |
| releases.created_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| releases.pushed_at | TEXT | TEXT | совпадает |
| cards.id | TEXT | TEXT | совпадает |
| cards.column_id | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| cards.title | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| cards.type | TEXT NOT NULL DEFAULT 'feat' | TEXT NOT NULL DEFAULT 'feat' | совпадает |
| cards.priority | TEXT NOT NULL DEFAULT 'P2' | TEXT NOT NULL DEFAULT 'P2' | совпадает |
| cards.status | TEXT NOT NULL DEFAULT 'waiting' CHECK IN (running,suspended,blocked,waiting,done,failed) | TEXT NOT NULL DEFAULT 'waiting' CHECK IN (running,suspended,blocked,waiting,done,failed) | совпадает |
| cards.status_reason | TEXT CHECK IN (manual,release_block,prev,stop) | TEXT CHECK IN (manual,release_block,prev,stop) | совпадает |
| cards.blocked_reason | TEXT | TEXT | совпадает |
| cards.complexity | INTEGER | INTEGER | совпадает |
| cards.estimate_min | INTEGER | INTEGER | совпадает |
| cards.due_at | TEXT | TEXT | совпадает |
| cards.release_id | TEXT | TEXT | совпадает |
| cards.parent_id | TEXT | TEXT | совпадает |
| cards.prev_id | TEXT | TEXT | совпадает |
| cards.order_no | INTEGER | INTEGER | совпадает |
| cards.needs_images | INTEGER NOT NULL DEFAULT 0 CHECK IN (0,1) | INTEGER NOT NULL DEFAULT 0 CHECK IN (0,1) | совпадает |
| cards.tags_json | TEXT NOT NULL DEFAULT '[]' | TEXT NOT NULL DEFAULT '[]' | совпадает |
| cards.note | TEXT NOT NULL DEFAULT '' | TEXT NOT NULL DEFAULT '' | совпадает |
| cards.current_agent | TEXT | TEXT | совпадает |
| cards.current_model | TEXT | TEXT | совпадает |
| cards.pr_url | TEXT | TEXT | совпадает |
| cards.commit_ref | TEXT | TEXT | совпадает |
| cards.legacy_source | TEXT | TEXT | совпадает |
| cards.created_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| cards.updated_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| cards.done_at | TEXT | TEXT | совпадает |
| card_comments.id | TEXT | TEXT | совпадает |
| card_comments.card_id | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| card_comments.author | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| card_comments.source | TEXT NOT NULL CHECK IN (human,agent) | TEXT NOT NULL CHECK IN (human,agent) | совпадает |
| card_comments.text | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| card_comments.requires_ack | INTEGER NOT NULL DEFAULT 0 CHECK IN (0,1) | INTEGER NOT NULL DEFAULT 0 CHECK IN (0,1) | совпадает |
| card_comments.created_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| card_comment_acks.comment_id | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| card_comment_acks.agent | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| card_comment_acks.acked_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| attachments.id | TEXT | TEXT | совпадает |
| attachments.card_id | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| attachments.name | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| attachments.mime | TEXT NOT NULL CHECK IN (image/png,image/jpeg,image/webp,image/gif) | TEXT NOT NULL CHECK IN (image/png,image/jpeg,image/webp,image/gif) | совпадает |
| attachments.size | INTEGER NOT NULL | INTEGER NOT NULL | совпадает |
| attachments.rel_path | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| attachments.added_by | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| attachments.added_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| events.id | INTEGER | INTEGER | совпадает |
| events.ts | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| events.kind | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| events.card_id | TEXT | TEXT | совпадает |
| events.agent | TEXT | TEXT | совпадает |
| events.model | TEXT | TEXT | совпадает |
| events.actor | TEXT NOT NULL DEFAULT 'system' | TEXT NOT NULL DEFAULT 'system' | совпадает |
| events.exp_id | TEXT | TEXT | совпадает |
| events.arm | INTEGER CHECK IN (0,1) | INTEGER CHECK IN (0,1) | совпадает |
| events.rules_version | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| events.payload_json | TEXT NOT NULL DEFAULT '{}' | TEXT NOT NULL DEFAULT '{}' | совпадает |
| agents.name | TEXT | TEXT | совпадает |
| agents.base_name | TEXT NOT NULL | TEXT | расхождение |
| agents.model | TEXT NOT NULL | TEXT | расхождение |
| agents.status | TEXT NOT NULL DEFAULT 'idle' CHECK IN (running,idle,retired) | TEXT NOT NULL DEFAULT 'idle' CHECK IN (running,idle,stale,dead,retired) | расхождение |
| agents.slot | TEXT | TEXT | совпадает |
| agents.last_seen_at | TEXT | TEXT | совпадает |
| agents.last_action_at | TEXT | TEXT | совпадает |
| agents.last_action_label | TEXT | TEXT | совпадает |
| agents.created_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| agents.retired_at | TEXT | TEXT | совпадает |
| measurements.id | INTEGER | INTEGER | совпадает |
| measurements.card_id | TEXT | TEXT | совпадает |
| measurements.agent | TEXT NOT NULL | TEXT | расхождение |
| measurements.model | TEXT NOT NULL | TEXT | расхождение |
| measurements.start_ts | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| measurements.finish_ts | TEXT | TEXT | совпадает |
| measurements.estimate_min | INTEGER | INTEGER | совпадает |
| measurements.complexity | INTEGER | INTEGER | совпадает |
| measurements.stages_json | TEXT NOT NULL DEFAULT '{}' | TEXT NOT NULL DEFAULT '[]' | расхождение |
| measurements.stages_source | TEXT NOT NULL DEFAULT 'agent' CHECK IN (agent,hooks,mixed) | TEXT NOT NULL DEFAULT 'agent' CHECK IN (agent,hooks,mixed) | совпадает |
| measurements.tokens_in | INTEGER | INTEGER | совпадает |
| measurements.tokens_out | INTEGER | INTEGER | совпадает |
| measurements.tool_calls | INTEGER | INTEGER | совпадает |
| measurements.retries | INTEGER | INTEGER | совпадает |
| measurements.rounds | INTEGER | INTEGER | совпадает |
| release_check_runs.id | INTEGER | INTEGER | совпадает |
| release_check_runs.release_id | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| release_check_runs.name | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| release_check_runs.ok | INTEGER NOT NULL CHECK IN (0,1) | INTEGER NOT NULL CHECK IN (0,1) | совпадает |
| release_check_runs.numbers_json | TEXT NOT NULL DEFAULT '{}' | TEXT NOT NULL DEFAULT '{}' | совпадает |
| release_check_runs.duration_sec | INTEGER | INTEGER | совпадает |
| release_check_runs.ts | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| settings.key | TEXT | TEXT | совпадает |
| settings.value_json | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| settings.updated_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| soul_versions.role | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| soul_versions.version | INTEGER NOT NULL | INTEGER NOT NULL | совпадает |
| soul_versions.soul_text | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| soul_versions.changed_by | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| soul_versions.changed_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| experiments.id | TEXT | TEXT | совпадает |
| experiments.lever_id | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| experiments.title | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| experiments.flag_key | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| experiments.metric | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| experiments.direction | TEXT NOT NULL CHECK IN (up,down) | TEXT NOT NULL CHECK IN (up,down) | совпадает |
| experiments.threshold_pct | REAL NOT NULL | REAL NOT NULL | совпадает |
| experiments.n_stop_cards | INTEGER NOT NULL | INTEGER NOT NULL | совпадает |
| experiments.n_stop_events | INTEGER NOT NULL | INTEGER NOT NULL | совпадает |
| experiments.status | TEXT NOT NULL DEFAULT 'running' CHECK IN (running,adopted,reverted,extended,set_aside) | TEXT NOT NULL DEFAULT 'running' CHECK IN (running,adopted,reverted,extended,set_aside) | совпадает |
| experiments.priors_json | TEXT NOT NULL DEFAULT '{}' | TEXT NOT NULL DEFAULT '{}' | совпадает |
| experiments.decision_rule_json | TEXT NOT NULL DEFAULT '{}' | TEXT NOT NULL DEFAULT '{}' | совпадает |
| experiments.result_json | TEXT | TEXT | совпадает |
| experiments.started_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| experiments.stopped_at | TEXT | TEXT | совпадает |
| command_receipts.receipt_key | TEXT | TEXT | совпадает |
| command_receipts.tool | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| command_receipts.result_json | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| command_receipts.created_at | TEXT NOT NULL | TEXT NOT NULL | совпадает |
| индекс idx_cards_epic_order | UNIQUE INDEX ON cards | UNIQUE INDEX ON cards | совпадает |
| индекс idx_cards_column | INDEX ON cards | INDEX ON cards | совпадает |
| индекс idx_cards_parent | INDEX ON cards | INDEX ON cards | совпадает |
| индекс idx_cards_release | INDEX ON cards | INDEX ON cards | совпадает |
| индекс idx_cards_status | INDEX ON cards | INDEX ON cards | совпадает |
| индекс idx_cards_prev | INDEX ON cards | INDEX ON cards | совпадает |
| индекс idx_comments_card | INDEX ON card_comments | INDEX ON card_comments | совпадает |
| индекс idx_attachments_card | INDEX ON attachments | INDEX ON attachments | совпадает |
| индекс idx_events_card | INDEX ON events | INDEX ON events | совпадает |
| индекс idx_events_kind | INDEX ON events | INDEX ON events | совпадает |
| индекс idx_events_exp | INDEX ON events | INDEX ON events | совпадает |
| индекс idx_measurements_card | INDEX ON measurements | INDEX ON measurements | совпадает |
| индекс idx_measurements_open | INDEX ON measurements | INDEX ON measurements | совпадает |

## O.2 события (6 расхождений из 65)

| элемент | спека | код | статус |
|---|---|---|---|
| started | вид, card_id: да, полей 2 | вид, card_id: true, полей 7 | совпадает |
| stage | вид, card_id: да, полей 3 | вид, card_id: true, полей 4 | совпадает |
| ready_for_accept | вид, card_id: да, полей 4 | вид, card_id: true, полей 4 | совпадает |
| review_verdict | вид, card_id: да, полей 4 | вид, card_id: true, полей 4 | совпадает |
| test_verdict | вид, card_id: да, полей 4 | вид, card_id: true, полей 4 | совпадает |
| blocked | вид, card_id: да, полей 1 | вид, card_id: true, полей 1 | совпадает |
| done | вид, card_id: да, полей 0 | вид, card_id: true, полей 0 | совпадает |
| flow_transition | вид, card_id: да, полей 5 | вид, card_id: true, полей 7 | совпадает |
| column_leave | вид, card_id: да, полей 3 | вид, card_id: true, полей 3 | совпадает |
| column_enter | вид, card_id: да, полей 3 | вид, card_id: true, полей 3 | совпадает |
| manual_move | вид, card_id: да, полей 3 | вид, card_id: true, полей 7 | совпадает |
| manual_override | вид, card_id: да, полей 3 | вид, card_id: true, полей 3 | совпадает |
| status_change | вид, card_id: да, полей 3 | вид, card_id: true, полей 6 | совпадает |
| comment_added | вид, card_id: да, полей 2 | вид, card_id: true, полей 2 | совпадает |
| comment_ack | вид, card_id: да, полей 2 | вид, card_id: true, полей 2 | совпадает |
| card_created | вид, card_id: да, полей 1 | вид, card_id: true, полей 1 | совпадает |
| card_updated | вид, card_id: да, полей 1 | вид, card_id: true, полей 1 | совпадает |
| card_archived | вид, card_id: да, полей 1 | вид, card_id: true, полей 1 | совпадает |
| gate_run | вид, card_id: релиз: null или карта, полей 5 | вид, card_id: false, полей 6 | совпадает |
| gate_failed | вид, card_id: релиз: null или карта, полей 5 | вид, card_id: false, полей 6 | совпадает |
| integrate_attempt | вид, card_id: да, полей 2 | вид, card_id: true, полей 2 | совпадает |
| integrate_ok | вид, card_id: да, полей 2 | вид, card_id: true, полей 5 | совпадает |
| integrate_refusal | вид, card_id: да, полей 3 | вид, card_id: true, полей 3 | совпадает |
| review_return | вид, card_id: да, полей 2 | вид, card_id: true, полей 2 | совпадает |
| guard_hit | вид, card_id: null допустим, полей 2 | вид, card_id: false, полей 9 | совпадает |
| ci_red | вид, card_id: null, полей 5 | вид, card_id: false, полей 5 | совпадает |
| ci_green | вид, card_id: null, полей 3 | вид, card_id: false, полей 3 | совпадает |
| pr_created | вид, card_id: null, полей 3 | вид, card_id: false, полей 3 | совпадает |
| pr_merged | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| pr_ci_red | вид, card_id: null, полей 3 | вид, card_id: false, полей 4 | совпадает |
| pr_ci_timeout | вид, card_id: null, полей 3 | вид, card_id: false, полей 4 | совпадает |
| push | вид, card_id: null, полей 3 | вид, card_id: false, полей 4 | совпадает |
| push_overdue | вид, card_id: null, полей 3 | вид, card_id: false, полей 5 | совпадает |
| provider_error | вид, card_id: да (если поток), полей 4 | вид, card_id: true, полей 4 | совпадает |
| provider_recovered | вид, card_id: да (если поток), полей 4 | вид, card_id: true, полей 4 | совпадает |
| agent_fail | вид, card_id: да, полей 3 | вид, card_id: true, полей 3 | совпадает |
| agent_ttl | вид, card_id: null допустим, полей 3 | вид, card_id: false, полей 5 | совпадает |
| agent_respawn | вид, card_id: да, полей 3 | вид, card_id: true, полей 3 | совпадает |
| spawn_idle | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| spawn_assigned | вид, card_id: да, полей 5 | вид, card_id: true, полей 5 | совпадает |
| board_rollback | вид, card_id: null допустим, полей 2 | вид, card_id: false, полей 9 | совпадает |
| test_run | вид, card_id: да/null, полей 4 | вид, card_id: false, полей 4 | совпадает |
| release_created | вид, card_id: null (release_add — по карточке отдельно не пишется), полей 3 | вид, card_id: false, полей 3 | совпадает |
| release_add | вид, card_id: null (release_add — по карточке отдельно не пишется), полей 3 | вид, card_id: false, полей 3 | совпадает |
| release_block | вид, card_id: null (release_add — по карточке отдельно не пишется), полей 3 | вид, card_id: false, полей 3 | совпадает |
| release_cancelled | вид, card_id: null (release_add — по карточке отдельно не пишется), полей 3 | вид, card_id: false, полей 3 | совпадает |
| settings_change | вид, card_id: null, полей 4 | вид, card_id: false, полей 4 | совпадает |
| setting_proposed | вид, card_id: null, полей 3 | вид, card_id: false, полей 3 | совпадает |
| soul_saved | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| soul_inserted | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| tick_error | вид, card_id: null, полей 2 | вид, card_id: false, полей 3 | совпадает |
| backup_created | вид, card_id: null, полей 4 | вид, card_id: false, полей 4 | совпадает |
| prune_run | вид, card_id: null, полей 4 | вид, card_id: false, полей 6 | совпадает |
| iteration_closed | вид, card_id: да/null (lite), полей 3 | вид, card_id: false, полей 8 | совпадает |
| attachment_added | вид, card_id: да, полей 4 | вид, card_id: true, полей 4 | совпадает |
| children_added | вид, card_id: да (parentId), полей 2 | вид, card_id: true, полей 2 | совпадает |
| order_changed | вид, card_id: да (parentId), полей 2 | вид, card_id: true, полей 2 | совпадает |
| board_stop | вид, card_id: null, полей 1 | вид, card_id: false, полей 1 | совпадает |
| model_registered | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| comment_deleted | — | вид с причиной: заведён k5229: удаление комментария; в таблице O.2 спеки вида нет - дополнение спеки отдельной карточкой | вне O.2 |
| tick | — | вид с причиной: пишут тесты board-io как маркер времени журнала; O.2 такого вида не содержит | вне O.2 |
| release_published | — | вид с причиной: вид в CARD_HISTORY_KINDS ретенции (prune.mjs): история карточек не чистится; писателей нет, тест prune пишет его как защищённый вид | вне O.2 |
| tool_call | — | вид с причиной: пишут тесты services как атрибуцию вызова инструмента; O.2 такого вида не содержит | вне O.2 |
| integrate_files_augmented | — | вид с причиной: пишет services/integrate.mjs: список файлов, не входивших в срез; в O.2 вида нет | вне O.2 |
| integrate_tasks_resolved | — | вид с причиной: пишет scripts/integrate.mjs: как разрешены конфликты файлов задачи; в O.2 вида нет | вне O.2 |

## §6.6 / O.6 настройки (24 расхождений из 76)

| элемент | спека | код | статус |
|---|---|---|---|
| pool.models | массив {model: непустая строка вида provider/id, count: int 0..64, maxWorkers: int 0..64, supportsImages: bool}; непустой состав с суммой maxWorkers=0 → эффективный потолок кодеров 1 + предупреждение; пустой состав → idle(no_slots) | массив | совпадает |
| pool.slotSemantics | enum exclusive\|pair | enum exclusive\|pair | совпадает |
| pool.branch | непустая строка | непустая строка | совпадает |
| agents.maxSessionMinutes | int 5..480 | int 1..1440 | расхождение |
| agents.maxContextTokens | int ≥0 (0=выкл) | int 0..∞ | совпадает |
| agents.maxWorkersWarn | int 1..128 | int 1..64 | расхождение |
| agents.stalePingMin | int 1..120 | int 1..120 | совпадает |
| board.mode | kanban\|release | enum kanban\|release | совпадает |
| board.intakeOpen | bool | bool | совпадает |
| board.stop | bool | — | нет в коде |
| flow.manualMode | bool | bool | совпадает |
| board.doneLimit | int 1..200 | int 0..1000 | расхождение |
| board.archiveAfterDays | int 1..365 | int 0..3650 | расхождение |
| release.gitProvider | auto\|github\|manual | — | нет в коде |
| release.ciTimeoutMin | int 1..120 | int 1..240 | расхождение |
| release.blockRemindMin | int 1..10080 | int 0..1440 | расхождение |
| suspended.remindMin | int 1..10080 | int 0..1440 | расхождение |
| prev.waitRemindMin | int 1..10080 | int 1..10080 | совпадает |
| release.sourceBranch | непустая строка | непустая строка | совпадает |
| release.branchPattern | непустая строка (шаблон имени release-ветки) | непустая строка | совпадает |
| release.targetBranch | непустая строка | непустая строка | совпадает |
| release.autoPush | bool | bool | совпадает |
| release.autoMergePr | bool | bool | совпадает |
| release.pushBy | owner\|orchestrator\|auto | enum owner\|orchestrator\|auto | совпадает |
| board.theme | light\|dark\|system | enum system\|light\|dark | совпадает |
| board.density | comfortable\|compact | enum comfortable\|compact | совпадает |
| flow.presets | структура флоу; валидируется validateFlow §8.5 | массив | совпадает |
| flow.types | {name, color #RRGGBB, preset ∈ flow.presets, testing bool, needsImages bool} | массив | совпадает |
| notifications.events | объект kind→{chat:bool,toast:bool,sound:bool}; дефолты — матрица App G | объект | совпадает |
| notifications.sound | click\|uwu\|none | непустая строка | расхождение |
| notifications.volume | число 0..1 | число 0..1 | совпадает |
| experiments.calibrationWindow | int 7..180 (дней) | int 7..180 | совпадает |
| release.checks | {name непуст, command непуст, required bool, timeoutMin 1..180, when?: pre-push\|post-merge} | массив | совпадает |
| automation.failoverModels | bool | bool | совпадает |
| automation.autoRetry | bool | bool | совпадает |
| automation.sandboxWrite | full\|confirm\|readonly | enum full\|confirm\|readonly | совпадает |
| automation.agentCannotChangeSettings | bool (воркеры) | bool | совпадает |
| automation.leadCanChangeSettings | bool (оркестратор по команде владельца из чата, §16.4) | bool | совпадает |
| automation.errorBudgetWindowCards | int 5..200 | int 5..200 | совпадает |
| automation.errorBudgetMaxRedPct | 1..100 | int 1..100 | совпадает |
| tick.intervalSec | int 10..3600 | int 1..3600 | расхождение |
| experiments.painWeights | объект metric→вес 0..10 | объект | совпадает |
| experiments.maxConcurrent | int 1..10 | int 1..16 | расхождение |
| experiments.nStopCards | 5..200 | int 1..1000 | расхождение |
| experiments.nStopEvents | 10..1000 | int 1..10000 | расхождение |
| experiments.killCriterion | число 0..1 | число 0..1 | совпадает |
| storage.maxDbBytes | int 268435456..1073741824 (256 МБ..1 ГБ — жёсткий лимит владельца) | int 268435456..1073741824 | совпадает |
| storage.eventsDays | int 1..3650 | int 1..3650 | совпадает |
| storage.measurementDays | int 1..3650 | int 1..3650 | совпадает |
| storage.pruneToMb | int 64..1024, < maxDbBytes/МБ | int 0..∞ | расхождение |
| access.dataAuth | bool | bool | совпадает |
| orchestration.singleOrchestrator | bool; false = предупреждение «не поддерживается в v1», не второе поведение | bool | совпадает |
| review.wipLimit | int 1..10 (гейт спавна ревьюера, §O.5 шаг 8; рычаг §15 №3) | int 1..10 | совпадает |
| stages.required | bool (рычаг §15 №1) | bool | совпадает |
| slice.maxFiles | int 1..20 (рычаг №4) | int 1..20 | совпадает |
| retry.backoff | enum '10/30/60' \| '30/60/120' (рычаг №5) | enum 10/30/60\|30/60/120 | совпадает |
| brief.injectLimit | enum 'ids' \| 'full' (рычаг №6: номера H / с текстом) | enum ids\|full | совпадает |
| integrate.preCheck | bool авто-список файлов по git diff (рычаг №7) | bool | совпадает |
| worktree.syncBeforeCommit | bool (рычаг №8) | bool | совпадает |
| agent.reuse | bool переиспользовать агента на той же роли (рычаг №11) | bool | совпадает |
| git.token | — | есть в реестре | вне O.6 |
| secretKeySource | — | есть в реестре | вне O.6 |
| storage.backupKeep | — | есть в реестре | вне O.6 |
| storage.retentionDays | — | есть в реестре | вне O.6 |
| access.tokenHash | — | есть в реестре | вне O.6 |
| migration.complete | — | есть в реестре | вне O.6 |
| migration.at | — | есть в реестре | вне O.6 |
| migration.counts | — | есть в реестре | вне O.6 |
| agentCannotChangeSettings | — | есть в реестре | вне O.6 |
| §6.6 storage.maxDbBytes (жёсткий лимит) | 1073741824 МБ | 1073741824 МБ | совпадает |
| §6.6 warn-порог | 734003200 МБ | 734003200 МБ | совпадает |
| §6.6 prune-триггер | 943718400 МБ | 943718400 МБ | совпадает |
| §6.6 цель prune | 734003200 МБ | 734003200 МБ | совпадает |
| §6.6 storage.eventsDays | 180 дней | 180 дней | совпадает |
| §6.6 storage.measurementDays | 365 дней | 365 дней | совпадает |
| §6.6 окно backup-копий | 7 копий | 7 копий | совпадает |

## Рекомендации

### Чинить кодом (11)

- agents.base_name (O.1 DDL): schema.sql ослабил NOT NULL из O.1 (waiver в шапке schema.sql - без срока: либо починить код, либо оформить waiver)
- agents.model (O.1 DDL): schema.sql ослабил NOT NULL из O.1 (waiver в шапке schema.sql - без срока: либо починить код, либо оформить waiver)
- measurements.agent (O.1 DDL): schema.sql ослабил NOT NULL из O.1 (waiver в шапке schema.sql - без срока: либо починить код, либо оформить waiver)
- measurements.model (O.1 DDL): schema.sql ослабил NOT NULL из O.1 (waiver в шапке schema.sql - без срока: либо починить код, либо оформить waiver)
- measurements.stages_json (O.1 DDL): O.1 - единственный источник формы таблиц (§6.1), расхождение = баг кода
- agents.maxWorkersWarn (§6.6 / O.6 настройки): диапазон 1..128 -> 1..64
- board.stop (§6.6 / O.6 настройки): ключ O.6 не принимается реестром settings
- release.gitProvider (§6.6 / O.6 настройки): ключ O.6 не принимается реестром settings
- release.blockRemindMin (§6.6 / O.6 настройки): диапазон 1..10080 -> 0..1440
- suspended.remindMin (§6.6 / O.6 настройки): диапазон 1..10080 -> 0..1440
- notifications.sound (§6.6 / O.6 настройки): тип enum -> string

### Чинить спекой (26)

- PRAGMA user_version (O.1 DDL): O.1 описывает одну версию, код уже мигрировал дальше: O.1 обновляет владелец
- agents.status (O.1 DDL): код различает больше состояний, чем O.1: CHECK шире - спеку дополняет владелец
- comment_deleted (O.2 события): вид уже живёт в коде с причиной: дописать в O.2 или убрать писателя
- tick (O.2 события): вид уже живёт в коде с причиной: дописать в O.2 или убрать писателя
- release_published (O.2 события): вид уже живёт в коде с причиной: дописать в O.2 или убрать писателя
- tool_call (O.2 события): вид уже живёт в коде с причиной: дописать в O.2 или убрать писателя
- integrate_files_augmented (O.2 события): вид уже живёт в коде с причиной: дописать в O.2 или убрать писателя
- integrate_tasks_resolved (O.2 события): вид уже живёт в коде с причиной: дописать в O.2 или убрать писателя
- agents.maxSessionMinutes (§6.6 / O.6 настройки): диапазон 5..480 -> 1..1440
- board.doneLimit (§6.6 / O.6 настройки): диапазон 1..200 -> 0..1000
- board.archiveAfterDays (§6.6 / O.6 настройки): диапазон 1..365 -> 0..3650
- release.ciTimeoutMin (§6.6 / O.6 настройки): диапазон 1..120 -> 1..240
- tick.intervalSec (§6.6 / O.6 настройки): диапазон 10..3600 -> 1..3600
- experiments.maxConcurrent (§6.6 / O.6 настройки): диапазон 1..10 -> 1..16
- experiments.nStopCards (§6.6 / O.6 настройки): диапазон 5..200 -> 1..1000
- experiments.nStopEvents (§6.6 / O.6 настройки): диапазон 10..1000 -> 1..10000
- storage.pruneToMb (§6.6 / O.6 настройки): диапазон 64..1024 -> 0..9007199254740991
- git.token (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- secretKeySource (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- storage.backupKeep (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- storage.retentionDays (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- access.tokenHash (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- migration.complete (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- migration.at (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- migration.counts (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- agentCannotChangeSettings (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку

### Решение владельца (0)

- нет

Рекомендация - эвристика: окончательное решение по каждому элементу за владельцем спеки.

---

## Повторный прогон после переезда ядра в пакет (2026-12-18)

Ядро оркестратора переехало в пакет: источники кода теперь `dsh-orchestrator/lib/store/schema.sql`, `event-registry.mjs`, `settings.mjs`, `db.mjs`; в `scripts/lib/store/` остались тонкие реэкспорты (schema.sql там нет вовсе). `scripts/spec-drift.mjs` резолвит путь так: сначала `dsh-orchestrator/lib/store`, затем `scripts/lib/store`, иначе падает с понятной ошибкой, где перечислены проверенные пути. Таблицы выше сняты до переезда и оставлены без изменений.

- Сводка: элементов 285, расхождений 37.
- По секциям: O.1 DDL - 7 из 144; O.2 события - 6 из 65; §6.6 / O.6 настройки - 24 из 76.
- По статусам: совпадает 248, расхождение 20, вне O.2 6, нет в коде 2, вне O.6 9.
- ENOENT при прогоне `node scripts/spec-drift.mjs` больше нет.

---

## Прогон 18.12.2026 после дополнения спеки разделом «Состояние реализации»

- Команда: `node scripts/spec-drift.mjs` (без `--write`: прежние отчёты не перезаписываются).
- Спека на момент прогона: tasks/orchestrator-plugin-epic.md (sha256: 369572990ecdd31ea2908868339ac0b5784973d66160f0c39a3181e7e94fc14c).
- Сводка: элементов 285, расхождений 37.
- По секциям: O.1 DDL - 7 из 144; O.2 события - 6 из 65; §6.6 / O.6 настройки - 24 из 76.
- По статусам: совпадает 248, расхождение 20, вне O.2 6, нет в коде 2, вне O.6 9.

---

## Синхронизация O.1/O.2/O.6 с кодом (18.12.2026)

Спека синхронизирована с кодом: O.1 DDL приведён к `dsh-orchestrator/lib/store/schema.sql` (SCHEMA_VERSION=5), O.2 дополнен видами `NON_O2_EVENT_KINDS` с пометкой «в коде вне O.2», O.6 - диапазоны по `dsh-orchestrator/lib/store/settings.mjs` и недостающие ключи. Код не менялся.

- Команда: `node scripts/spec-drift.mjs` (без `--write`: прежние отчёты не перезаписываются).
- Спека после правок: tasks/orchestrator-plugin-epic.md (sha256: 255f79b5b8f09ee33415ce7cf95aeff3c3f2f7d0fe94e23530755e7a79d43b03).
- До правок: элементов 285, расхождений 37.
  - По секциям: O.1 DDL - 7 из 144; O.2 события - 6 из 65; §6.6 / O.6 настройки - 24 из 76.
  - По статусам: совпадает 248, расхождение 20, вне O.2 6, нет в коде 2, вне O.6 9.
- После правок: элементов 285, расхождений 8.
  - По секциям: O.1 DDL - 0 из 144; O.2 события - 6 из 65; §6.6 / O.6 настройки - 2 из 76.
  - По статусам: совпадает 277, вне O.2 6, нет в коде 2.
- Остаток: 6 видов O.2 живут в коде вне закрытого реестра O.2 (причины - в O.2 «Виды вне O.2», `event-registry.mjs:380-420`); `board.stop` и `release.gitProvider` читаются кодом (`spawn.mjs:348`, `git-provider/factory.mjs:10`), но не зарегистрированы в `SETTING_SCHEMAS` (`settings.mjs:38-112`) - это правка кода, не спеки.


---

## Прогон 19.12.2026 после перевода O.1 на ссылку на schema.sql (k5886)

- Команда: `node scripts/spec-drift.mjs` (без `--write`: прежние отчёты не перезаписываются).
- Спека: tasks/orchestrator-plugin-epic.md (sha256: 1f8b9d22689fba21fc54dab515497275e247b98cb222a0f8d4f162ce272b9f55).
- До правок: элементов 307, расхождений 14.
  - По секциям: O.1 DDL - 13 из 165; O.2 события - 1 из 66; §6.6 / O.6 настройки - 0 из 76.
  - O.1: `PRAGMA user_version` 6 → 10, 8 таблиц (`ci_status`, `hypotheses`, `hypothesis_observations`, `iterations`, `retros`, `theories`, `experiment_journal`, `briefs`) и 4 индекса не описаны в спеке; O.2: `soul_remove` вне O.2 (k5824).
- После правок: элементов 144, расхождений 1.
  - По секциям: O.1 DDL - 0 из 2 (ссылка на `dsh-orchestrator/lib/store/schema.sql` и версия 10); O.2 события - 1 из 66 (`soul_remove`, известное расхождение k5824); §6.6 / O.6 настройки - 0 из 76.
  - По статусам: совпадает 143, вне O.2 1.
- O.1 больше не дублирует DDL: `scripts/spec-drift.mjs` в режиме ссылки (`extractO1` без sql-блока) сверяет путь `schema.sql` и версию, построчная сверка DDL не ведётся; тесты `scripts/spec-drift.test.mjs` - 14 passed.

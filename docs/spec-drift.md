# Расхождения спеки и кода (spec drift)

- Дата: 2026-12-21
- Спека: tasks/orchestrator-plugin-epic.md (sha256: 8715d8326dcad04d5c57251288afc65ffff08cdf3d8da23aa1ecff8e45ea467e)
- Код: dsh-orchestrator/lib/store/schema.sql, dsh-orchestrator/lib/store/event-registry.mjs, dsh-orchestrator/lib/store/settings.mjs, dsh-orchestrator/lib/store/db.mjs, scripts/lib/backup.mjs
- Сгенерировано: node scripts/spec-drift.mjs --write

Сводка: элементов 217, расхождений 21.

## O.1 DDL (1 расхождений из 2)

| элемент | спека | код | статус |
|---|---|---|---|
| источник DDL | dsh-orchestrator/lib/store/schema.sql | dsh-orchestrator/lib/store/schema.sql | совпадает |
| PRAGMA user_version | 19 | 20 | расхождение |

## O.2 события (0 расхождений из 76)

| элемент | спека | код | статус |
|---|---|---|---|
| started | вид, card_id: да, полей 2 | вид, card_id: true, полей 7 | совпадает |
| stage | вид, card_id: да, полей 3 | вид, card_id: true, полей 4 | совпадает |
| ready_for_accept | вид, card_id: да, полей 4 | вид, card_id: true, полей 4 | совпадает |
| review_verdict | вид, card_id: да, полей 4 | вид, card_id: true, полей 5 | совпадает |
| test_verdict | вид, card_id: да, полей 4 | вид, card_id: true, полей 4 | совпадает |
| blocked | вид, card_id: да, полей 1 | вид, card_id: true, полей 1 | совпадает |
| done | вид, card_id: да, полей 0 | вид, card_id: true, полей 0 | совпадает |
| flow_transition | вид, card_id: да, полей 5 | вид, card_id: true, полей 8 | совпадает |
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
| worktree_cleanup_failed | вид, card_id: да, полей 4 | вид, card_id: true, полей 4 | совпадает |
| review_return | вид, card_id: да, полей 2 | вид, card_id: true, полей 2 | совпадает |
| guard_hit | вид, card_id: null допустим, полей 2 | вид, card_id: false, полей 9 | совпадает |
| ci_red | вид, card_id: null, полей 5 | вид, card_id: false, полей 6 | совпадает |
| ci_green | вид, card_id: null, полей 3 | вид, card_id: false, полей 4 | совпадает |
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
| agent_handover | вид, card_id: да, полей 12 | вид, card_id: true, полей 12 | совпадает |
| agent_stall | вид, card_id: null допустим, полей 9 | вид, card_id: false, полей 9 | совпадает |
| agent_stop | вид, card_id: null, полей 5 | вид, card_id: false, полей 5 | совпадает |
| agent_resume | вид, card_id: да, полей 9 | вид, card_id: true, полей 9 | совпадает |
| spawn_idle | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| spawn_assigned | вид, card_id: да, полей 5 | вид, card_id: true, полей 5 | совпадает |
| board_rollback | вид, card_id: null допустим, полей 2 | вид, card_id: false, полей 9 | совпадает |
| test_run | вид, card_id: да/null, полей 4 | вид, card_id: false, полей 4 | совпадает |
| release_created | вид, card_id: null (release_add — по карточке отдельно не пишется; release_cancelled.reason — снятая причина блока), полей 3 | вид, card_id: false, полей 3 | совпадает |
| release_add | вид, card_id: null (release_add — по карточке отдельно не пишется; release_cancelled.reason — снятая причина блока), полей 3 | вид, card_id: false, полей 3 | совпадает |
| release_block | вид, card_id: null (release_add — по карточке отдельно не пишется; release_cancelled.reason — снятая причина блока), полей 3 | вид, card_id: false, полей 3 | совпадает |
| release_unblock | вид, card_id: null (release_add — по карточке отдельно не пишется; release_cancelled.reason — снятая причина блока), полей 3 | вид, card_id: false, полей 3 | совпадает |
| release_cancelled | вид, card_id: null (release_add — по карточке отдельно не пишется; release_cancelled.reason — снятая причина блока), полей 3 | вид, card_id: false, полей 3 | совпадает |
| settings_change | вид, card_id: null, полей 4 | вид, card_id: false, полей 4 | совпадает |
| setting_proposed | вид, card_id: null, полей 3 | вид, card_id: false, полей 3 | совпадает |
| inject_over_budget | вид, card_id: null, полей 7 | вид, card_id: false, полей 7 | совпадает |
| inject_swapped | вид, card_id: null, полей 9 | вид, card_id: false, полей 9 | совпадает |
| soul_saved | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| soul_inserted | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| soul_remove | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| tick_error | вид, card_id: null, полей 2 | вид, card_id: false, полей 3 | совпадает |
| backup_created | вид, card_id: null, полей 4 | вид, card_id: false, полей 4 | совпадает |
| prune_run | вид, card_id: null, полей 4 | вид, card_id: false, полей 6 | совпадает |
| iteration_closed | вид, card_id: да/null (lite), полей 3 | вид, card_id: false, полей 8 | совпадает |
| journal_row_changed | вид, card_id: null, полей 6 | вид, card_id: false, полей 6 | совпадает |
| review_row_changed | вид, card_id: null, полей 5 | вид, card_id: false, полей 5 | совпадает |
| attachment_added | вид, card_id: да, полей 4 | вид, card_id: true, полей 4 | совпадает |
| children_added | вид, card_id: да (parentId), полей 2 | вид, card_id: true, полей 2 | совпадает |
| order_changed | вид, card_id: да (parentId), полей 2 | вид, card_id: true, полей 2 | совпадает |
| board_stop | вид, card_id: null, полей 1 | вид, card_id: false, полей 1 | совпадает |
| model_registered | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| comment_deleted | вид, card_id: да, полей 2 | вид, card_id: true, полей 2 | совпадает |
| integrate_files_augmented | вид, card_id: null, полей 2 | вид, card_id: false, полей 2 | совпадает |
| integrate_tasks_resolved | вид, card_id: да, полей 3 | вид, card_id: true, полей 3 | совпадает |
| tick | вид, card_id: null, полей 0 | вид, card_id: false, полей 0 | совпадает |
| release_published | вид, card_id: null, полей 0 | вид, card_id: false, полей 0 | совпадает |
| tool_call | вид, card_id: да, полей 1 | вид, card_id: true, полей 1 | совпадает |

## §6.6 / O.6 настройки (20 расхождений из 139)

| элемент | спека | код | статус |
|---|---|---|---|
| pool.models | массив {model: непустая строка вида provider/id, count: int 0..64, maxWorkers: int 0..64, supportsImages: bool}; непустой состав с суммой maxWorkers=0 → эффективный потолок кодеров 1 + предупреждение; пустой состав → idle(no_slots) | массив | совпадает |
| pool.slotSemantics | enum exclusive\|pair | enum exclusive\|pair | совпадает |
| pool.branch | непустая строка | непустая строка | совпадает |
| pool.approvedBy | строка | строка | совпадает |
| pool.date | строка | строка | совпадает |
| pool.worktreePolicy | строка | строка | совпадает |
| pool.deliverySince | строка\|null | nullable | совпадает |
| pool.reviewSince | строка\|null | nullable | совпадает |
| pool.reviewRequiredForUi | bool | bool | совпадает |
| pool.uiCardsOnlyForImageModels | bool | bool | совпадает |
| pool.reviewMinPriority | low\|medium\|high\|critical | enum low\|medium\|high\|critical | совпадает |
| pool.reviewMinLines | int ≥0 | int 0..∞ | совпадает |
| pool.midSessionChange | объект | объект | совпадает |
| pool.ciReserve | объект | объект | совпадает |
| workers.processWipLimit | int 1..64 | int 1..64 | совпадает |
| workers.reviewWipLimit | int 0..64 | int 0..64 | совпадает |
| workers.reviewFirst | bool | bool | совпадает |
| gates.unpushedMainMinutes | int ≥0 | int 0..∞ | совпадает |
| gates.forbidBypass | bool | bool | совпадает |
| liteWork.enabled | bool | bool | совпадает |
| liteWork.skipPlan | bool | bool | совпадает |
| liteWork.skipReview | bool | bool | совпадает |
| liteWork.nonUiOnly | bool | bool | совпадает |
| liteWork.brief | minimal | enum minimal | совпадает |
| liteWork.maxFiles | int 1..1000 | int 1..1000 | совпадает |
| liteWork.maxLines | int 1..100000 | int 1..100000 | совпадает |
| ownerApprovals.enabled | bool | bool | совпадает |
| ownerApprovals.by | строка | строка | совпадает |
| ownerApprovals.quote | строка | строка | совпадает |
| ownerApprovals.since | строка\|null | nullable | совпадает |
| ownerApprovals.maxAgeHours | int 1..8760 | int 1..8760 | совпадает |
| journals.metrics | непустая строка | непустая строка | совпадает |
| journals.retro | непустая строка | непустая строка | совпадает |
| journals.cycle | непустая строка | непустая строка | совпадает |
| journals.raw | непустая строка | непустая строка | совпадает |
| journals.reviews | непустая строка | непустая строка | совпадает |
| journals.archive | непустая строка | непустая строка | совпадает |
| agents.maxSessionMinutes | int 1..1440 (было 5..480) | int 1..1440 | совпадает |
| agents.maxContextTokens | int ≥0 (0=выкл) | int 0..∞ | совпадает |
| agents.maxWorkersWarn | int 1..64 (было 1..128) | int 1..64 | совпадает |
| agents.stalePingMin | int 1..120 | int 1..120 | совпадает |
| agents.stallMin | int 1..1440 | int 1..1440 | совпадает |
| board.mode | kanban\|release | enum kanban\|release | совпадает |
| board.intakeOpen | bool | bool | совпадает |
| board.stop | bool (читается spawn.mjs:348; в реестре settings нет) | bool | совпадает |
| flow.manualMode | bool | bool | совпадает |
| board.doneLimit | int 0..1000 (было 1..200) | int 0..1000 | совпадает |
| board.archiveAfterDays | int 0..3650 (было 1..365) | int 0..3650 | совпадает |
| release.gitProvider | auto\|github\|manual (читается git-provider/factory.mjs:10; в реестре settings нет) | enum auto\|github\|manual | совпадает |
| release.ciTimeoutMin | int 1..240 (было 1..120) | int 1..240 | совпадает |
| release.blockRemindMin | int 0..1440 (было 1..10080) | int 0..1440 | совпадает |
| suspended.remindMin | int 0..1440 (было 1..10080) | int 0..1440 | совпадает |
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
| notifications.sound | непустая строка (в коде str(); прежние значения click\|uwu\|none) | непустая строка | совпадает |
| notifications.volume | число 0..1 | число 0..1 | совпадает |
| experiments.calibrationWindow | int 0..180 (дней; 0 = вся история пар «оценка→факт») | int 0..180 | совпадает |
| release.checks | {name непуст, command непуст, required bool, timeoutMin 1..180, when?: pre-push\|post-merge} | массив | совпадает |
| automation.failoverModels | bool | bool | совпадает |
| automation.autoRetry | bool | bool | совпадает |
| automation.sandboxWrite | full\|confirm\|readonly | enum full\|confirm\|readonly | совпадает |
| automation.agentCannotChangeSettings | bool (воркеры) | bool | совпадает |
| automation.leadCanChangeSettings | bool (оркестратор по команде владельца из чата, §16.4) | bool | совпадает |
| automation.errorBudgetWindowCards | int 5..200 | int 5..200 | совпадает |
| automation.errorBudgetMaxRedPct | 1..100 | int 1..100 | совпадает |
| tick.intervalSec | int 1..3600 (было 10..3600) | int 1..3600 | совпадает |
| experiments.painWeights | объект metric→вес 0..10 | объект | совпадает |
| experiments.maxConcurrent | int 1..16 (было 1..10) | int 1..16 | совпадает |
| experiments.nStopCards | int 1..1000 (было 5..200) | int 1..1000 | совпадает |
| experiments.nStopEvents | int 1..10000 (было 10..1000) | int 1..10000 | совпадает |
| experiments.killCriterion | число 0..1 | число 0..1 | совпадает |
| improvements.injectLimit | int 1..50 | int 1..50 | совпадает |
| improvements.openWindowHours | int 1..720 | int 1..720 | совпадает |
| improvements.effectWindowDays | int 1..90 | int 1..90 | совпадает |
| improvements.minSamples | int 2..100 | int 2..100 | совпадает |
| storage.maxDbBytes | int 268435456..1073741824 (256 МБ..1 ГБ — жёсткий лимит владельца) | int 268435456..1073741824 | совпадает |
| storage.eventsDays | int 1..3650 | int 1..3650 | совпадает |
| storage.measurementDays | int 1..3650 | int 1..3650 | совпадает |
| storage.pruneToMb | int ≥0 (в коде int(0); прежняя форма - 64..1024 и проверка < maxDbBytes/МБ, правило ниже) | int 0..∞ | совпадает |
| access.dataAuth | bool | bool | совпадает |
| orchestration.singleOrchestrator | bool; false = предупреждение «не поддерживается в v1», не второе поведение | bool | совпадает |
| review.wipLimit | int 1..10 (гейт спавна ревьюера, §O.5 шаг 8; рычаг §15 №3) | int 1..10 | совпадает |
| stages.required | bool (рычаг §15 №1) | bool | совпадает |
| slice.maxFiles | int 1..20 (рычаг №4) | int 1..20 | совпадает |
| retry.backoff | enum '10/30/60' \| '30/60/120' (рычаг №5) | enum 10/30/60\|30/60/120 | совпадает |
| brief.injectLimit | enum 'ids' \| 'full' (рычаг №6: номера H / с текстом) | enum ids\|full | совпадает |
| brief.injectKb | число 0..1024 | число 0..1024 | совпадает |
| brief.injectBlocks | int 0..10000 | int 0..10000 | совпадает |
| injectKb | число 0..1024 | число 0..1024 | совпадает |
| injectBlocks | int 0..10000 | int 0..10000 | совпадает |
| integrate.preCheck | bool авто-список файлов по git diff (рычаг №7) | bool | совпадает |
| worktree.syncBeforeCommit | bool (рычаг №8) | bool | совпадает |
| agent.reuse | bool переиспользовать агента на той же роли (рычаг №11) | bool | совпадает |
| git.token | непустая строка (секрет, §6.8) | непустая строка | совпадает |
| secretKeySource | env\|.dsh/.secret | enum env\|.dsh/.secret | совпадает |
| storage.backupKeep | int 1..100 | int 1..100 | совпадает |
| storage.retentionDays | int ≥0 (0 = хранить всё) | int 0..∞ | совпадает |
| access.tokenHash | sha256-хэш токена data-интерфейса (§6.8) | sha256-хэш | совпадает |
| migration.complete | bool | bool | совпадает |
| migration.at | ISO-дата | ISO-дата | совпадает |
| migration.counts | объект {cards:int≥0, comments:int≥0, measurements:int≥0} | объект | совпадает |
| agentCannotChangeSettings | bool (легаси-алиас automation.agentCannotChangeSettings) | bool | совпадает |
| product.scriptsDir | — | есть в реестре | вне O.6 |
| product.skillsDir | — | есть в реестре | вне O.6 |
| product.prePush | — | есть в реестре | вне O.6 |
| product.projectName | — | есть в реестре | вне O.6 |
| product.sourcePrefixes | — | есть в реестре | вне O.6 |
| product.moneyPaths | — | есть в реестре | вне O.6 |
| product.rulePaths | — | есть в реестре | вне O.6 |
| product.migrationPath | — | есть в реестре | вне O.6 |
| product.testCommands | — | есть в реестре | вне O.6 |
| product.typecheckInclude | — | есть в реестре | вне O.6 |
| product.coverageInclude | — | есть в реестре | вне O.6 |
| autoIteration.enabled | — | есть в реестре | вне O.6 |
| autoIteration.limit | — | есть в реестре | вне O.6 |
| autoIteration.timeoutSec | — | есть в реестре | вне O.6 |
| autoIteration.maxAttempts | — | есть в реестре | вне O.6 |
| autoIteration.backoffSec | — | есть в реестре | вне O.6 |
| boardPing.enabled | — | есть в реестре | вне O.6 |
| boardPing.everyTicks | — | есть в реестре | вне O.6 |
| boardPing.quietWhenUnchanged | — | есть в реестре | вне O.6 |
| boardPing.heartbeatMin | — | есть в реестре | вне O.6 |
| §6.6 storage.maxDbBytes (жёсткий лимит) | 1073741824 МБ | 1073741824 МБ | совпадает |
| §6.6 warn-порог | 734003200 МБ | 734003200 МБ | совпадает |
| §6.6 prune-триггер | 943718400 МБ | 943718400 МБ | совпадает |
| §6.6 цель prune | 734003200 МБ | 734003200 МБ | совпадает |
| §6.6 storage.eventsDays | 180 дней | 180 дней | совпадает |
| §6.6 storage.measurementDays | 365 дней | 365 дней | совпадает |
| §6.6 окно backup-копий | 7 копий | 7 копий | совпадает |

## Рекомендации

### Чинить кодом (0)

- нет

### Чинить спекой (21)

- PRAGMA user_version (O.1 DDL): O.1 описывает одну версию, код уже мигрировал дальше: O.1 обновляет владелец
- product.scriptsDir (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.skillsDir (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.prePush (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.projectName (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.sourcePrefixes (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.moneyPaths (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.rulePaths (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.migrationPath (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.testCommands (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.typecheckInclude (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- product.coverageInclude (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- autoIteration.enabled (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- autoIteration.limit (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- autoIteration.timeoutSec (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- autoIteration.maxAttempts (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- autoIteration.backoffSec (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- boardPing.enabled (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- boardPing.everyTicks (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- boardPing.quietWhenUnchanged (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку
- boardPing.heartbeatMin (§6.6 / O.6 настройки): O.6 назван фрагментом: ключ информативен, но пользовательский ключ стоит дописать в спеку

### Решение владельца (0)

- нет

Рекомендация - эвристика: окончательное решение по каждому элементу за владельцем спеки.

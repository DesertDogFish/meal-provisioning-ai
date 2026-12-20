/**
 * k5954: аудит настроек - вердикт и потребитель для каждого ключа реестра §6.6.
 *
 * Модуль чистый (без node-зависимостей): его читают и сервер (settings.mjs, tools/settings.mjs),
 * и панель (settings.jsx), поэтому вердикт один для обоих слоёв.
 *
 * Вердикты:
 *   used       - ключ читается и влияет на поведение; в consumer - кто именно читает;
 *   alias      - читается как запасной/легаси-алиас канонического ключа;
 *   panel      - читается только панелью (отображение), серверной логики нет;
 *   deprecated - не читается никем; значение принимается только ради старых БД,
 *                в note - причина и что использовать вместо ключа.
 */
export const SETTING_AUDIT_VERDICTS = Object.freeze(['used', 'alias', 'panel', 'deprecated']);

/** Точные ключи реестра §6.6: ключ -> { verdict, consumer, note? }. */
export const SETTING_AUDIT = Object.freeze({
  'pool.models': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs; lib/guard/lib/coder-pool.mjs; lib/tools/pool.mjs' }),
  'pool.branch': Object.freeze({ verdict: 'used', consumer: 'lib/session-settings.mjs; lib/services/worktree.mjs; lib/tools/git.mjs' }),
  'pool.approvedBy': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/coder-pool.mjs (обязательное согласование пула в parsePool)' }),
  'pool.date': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/coder-pool.mjs (дата согласования пула в parsePool)' }),
  'pool.deliverySince': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-policy.mjs' }),
  'pool.reviewSince': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-policy.mjs' }),
  'pool.worktreePolicy': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn-guard.mjs (all-coders); lib/guard/lib/coder-pool.mjs' }),
  'pool.reviewRequiredForUi': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-policy.mjs' }),
  'pool.uiCardsOnlyForImageModels': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn-guard.mjs' }),
  'pool.reviewMinPriority': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-policy.mjs' }),
  'pool.reviewMinLines': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-policy.mjs' }),
  'pool.midSessionChange': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/coder-pool.mjs (allowed/requiresApproval)' }),
  'pool.ciReserve': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/ci-reserve.mjs; lib/guard/run.mjs; lib/services/spawn-guard.mjs' }),
  'pool.slotSemantics': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs (poolSlots)' }),
  'gates.forbidBypass': Object.freeze({ verdict: 'used', consumer: 'lib/process/bypass.mjs; lib/guard/run.mjs; lib/services/reviews.mjs' }),
  'workers.processWipLimit': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/process-card.mjs; lib/services/spawn-guard.mjs' }),
  'workers.reviewWipLimit': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-first.mjs; lib/services/spawn-guard.mjs' }),
  'workers.reviewFirst': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-first.mjs; lib/services/spawn-guard.mjs' }),
  'gates.unpushedMainMinutes': Object.freeze({ verdict: 'used', consumer: 'lib/push-gate.mjs; lib/guard/run.mjs; lib/services/tick.mjs' }),
  'liteWork.enabled': Object.freeze({ verdict: 'used', consumer: 'lib/services/brief.mjs; lib/services/spawn-guard.mjs; lib/cli/slice.mjs' }),
  'liteWork.skipPlan': Object.freeze({ verdict: 'deprecated', note: 'lite-поток всегда идёт без плана и апрува; ключ не читается ни одним решающим правилом' }),
  'liteWork.skipReview': Object.freeze({ verdict: 'deprecated', note: 'lite-поток всегда без отдельного ревью; ключ не читается ни одним решающим правилом' }),
  'liteWork.brief': Object.freeze({ verdict: 'deprecated', note: 'единственное допустимое значение minimal; состав брифа задан кодом brief.mjs' }),
  'liteWork.nonUiOnly': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn-guard.mjs; lib/process/staged-scope.mjs' }),
  'liteWork.maxFiles': Object.freeze({ verdict: 'used', consumer: 'lib/process/staged-scope.mjs; lib/services/spawn-guard.mjs' }),
  'liteWork.maxLines': Object.freeze({ verdict: 'used', consumer: 'lib/process/staged-scope.mjs; lib/services/spawn-guard.mjs' }),
  'ownerApprovals.enabled': Object.freeze({ verdict: 'used', consumer: 'lib/process/owner-approval.mjs; lib/cli/iteration-close.mjs' }),
  'ownerApprovals.by': Object.freeze({ verdict: 'used', consumer: 'lib/process/owner-approval.mjs; describeOwnerApproval' }),
  'ownerApprovals.since': Object.freeze({ verdict: 'used', consumer: 'lib/process/owner-approval.mjs (at глобального разрешения)' }),
  'ownerApprovals.quote': Object.freeze({ verdict: 'used', consumer: 'lib/process/owner-approval.mjs' }),
  'ownerApprovals.maxAgeHours': Object.freeze({ verdict: 'used', consumer: 'lib/process/owner-approval.mjs' }),
  'journals.metrics': Object.freeze({ verdict: 'used', consumer: 'lib/services/iteration.mjs (journalPaths); lib/services/iterations.mjs' }),
  'journals.retro': Object.freeze({ verdict: 'used', consumer: 'lib/services/iteration.mjs (journalPaths); lib/services/iterations.mjs' }),
  'journals.cycle': Object.freeze({ verdict: 'used', consumer: 'lib/services/iteration.mjs (journalFiles)' }),
  'journals.raw': Object.freeze({ verdict: 'used', consumer: 'lib/services/iteration.mjs (journalFiles)' }),
  'journals.reviews': Object.freeze({ verdict: 'deprecated', note: 'вердикты ревью хранятся в store; путь reviews.jsonl не читается рантаймом' }),
  'journals.archive': Object.freeze({ verdict: 'used', consumer: 'lib/services/journal-rotation.mjs' }),
  'product.scriptsDir': Object.freeze({ verdict: 'used', consumer: 'lib/runtime-paths.mjs (productScript/productCommand); bin/cli.mjs (pre-push)' }),
  'product.skillsDir': Object.freeze({ verdict: 'used', consumer: 'lib/runtime-paths.mjs (productSkillsDir); lib/process/bundle-skills.mjs (listProductSkills)' }),
  'product.prePush': Object.freeze({ verdict: 'used', consumer: 'lib/runtime-paths.mjs (productPrePush); bin/cli.mjs (pre-push)' }),
  // k5980: раскладка и команды продукта - потребители в guard/scope/тестах.
  'product.projectName': Object.freeze({ verdict: 'used', consumer: 'lib/git-provider/github.mjs (User-Agent); client-src/shell.jsx (подпись проекта)' }),
  'product.sourcePrefixes': Object.freeze({ verdict: 'used', consumer: 'lib/process/staged-scope.mjs (isProductPath); lib/guard/run.mjs (каталоги кода); lib/cli/typecheck-scope.mjs' }),
  'product.moneyPaths': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-policy.mjs (riskyPaths)' }),
  'product.rulePaths': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-policy.mjs (riskyPaths)' }),
  'product.migrationPath': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/review-policy.mjs (riskyPaths)' }),
  'product.testCommands': Object.freeze({ verdict: 'used', consumer: 'lib/process/review-tests.mjs (sidesForPaths); lib/cli/review-tests.mjs (runSuite)' }),
  'product.typecheckInclude': Object.freeze({ verdict: 'used', consumer: 'lib/cli/typecheck-scope.mjs (tsconfig include)' }),
  'product.coverageInclude': Object.freeze({ verdict: 'used', consumer: 'lib/guard/run.mjs (проверка coverage-include)' }),
  'review.wipLimit': Object.freeze({ verdict: 'alias', consumer: 'lib/services/spawn.mjs; lib/config/index.mjs; канон - workers.reviewWipLimit' }),
  'agents.maxSessionMinutes': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs; lib/agent-lifecycle.mjs; lib/services/tick.mjs' }),
  'agents.maxContextTokens': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs' }),
  'agents.maxWorkersWarn': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/coder-pool.mjs' }),
  'agents.stalePingMin': Object.freeze({ verdict: 'used', consumer: 'lib/services/tick.mjs' }),
  'agents.stallMin': Object.freeze({ verdict: 'used', consumer: 'lib/services/tick.mjs; lib/services/handover.mjs' }),
  'git.token': Object.freeze({ verdict: 'used', consumer: 'lib/git-provider/github.mjs; lib/git-provider/factory.mjs' }),
  'secretKeySource': Object.freeze({ verdict: 'deprecated', note: 'источник ключа шифрования определяется resolveSecretKey (env -> .dsh/.secret); ключ не читается' }),
  'board.mode': Object.freeze({ verdict: 'panel', consumer: 'client-src/screens/board.jsx; client-src/screens/sidebar.jsx (режим отображения панели; серверного потребителя нет)' }),
  'board.intakeOpen': Object.freeze({ verdict: 'used', consumer: 'lib/tools/cards.mjs (create: закрытый приём запрещает новые карточки в первой колонке)' }),
  'board.stop': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs; lib/services/handover.mjs' }),
  'board.doneLimit': Object.freeze({ verdict: 'deprecated', note: 'лимит Done guard читает из scripts/process-budget.json (doneLimit); значение в store не читается' }),
  'board.archiveAfterDays': Object.freeze({ verdict: 'deprecated', note: 'архивация Done по возрасту не реализована; archive-done работает по лимиту doneLimit' }),
  'board.theme': Object.freeze({ verdict: 'deprecated', note: 'тема панели хранится в localStorage (panel.theme); ключ не читается' }),
  'board.density': Object.freeze({ verdict: 'deprecated', note: 'плотность интерфейса не реализована; ключ не читается' }),
  'flow.presets': Object.freeze({ verdict: 'used', consumer: 'lib/flow-engine/flow-defaults.mjs (дефолты, withFlowDefaults, seedFlowSettings); lib/flow-runner.mjs (эффективные настройки и rulesVersion); lib/tools/registry.mjs (seed при открытии store); client-src/screens/settings.jsx (зеркало пресетов в панели; этапы рантайма - код presets.mjs)' }),
  'flow.types': Object.freeze({ verdict: 'used', consumer: 'lib/flow-runner.mjs (typeEntry/flowForCard)' }),
  'flow.manualMode': Object.freeze({ verdict: 'used', consumer: 'lib/flow-runner.mjs' }),
  'release.sourceBranch': Object.freeze({ verdict: 'used', consumer: 'lib/tools/releases.mjs; lib/flow-runner.mjs' }),
  'release.branchPattern': Object.freeze({ verdict: 'used', consumer: 'lib/tools/releases.mjs' }),
  'release.targetBranch': Object.freeze({ verdict: 'used', consumer: 'lib/tools/releases.mjs' }),
  'release.checks': Object.freeze({ verdict: 'used', consumer: 'lib/tools/releases.mjs; lib/flow-runner.mjs' }),
  'release.ciTimeoutMin': Object.freeze({ verdict: 'used', consumer: 'lib/git-provider/factory.mjs; lib/git-provider/manual.mjs; lib/git-provider/provider.mjs' }),
  'release.pushBy': Object.freeze({ verdict: 'used', consumer: 'lib/tools/releases.mjs' }),
  'release.gitProvider': Object.freeze({ verdict: 'used', consumer: 'lib/git-provider/factory.mjs' }),
  'release.autoPush': Object.freeze({ verdict: 'deprecated', note: 'авто-пуш не реализован; пуш делает release_push по release.pushBy' }),
  'release.autoMergePr': Object.freeze({ verdict: 'used', consumer: 'lib/tools/releases.mjs' }),
  'release.blockRemindMin': Object.freeze({ verdict: 'used', consumer: 'lib/services/tick.mjs' }),
  'automation.autoRetry': Object.freeze({ verdict: 'deprecated', note: 'авто-ретраи проверок не реализованы; повторы провайдера - retry.backoff' }),
  'automation.failoverModels': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs (providerModels)' }),
  'automation.sandboxWrite': Object.freeze({ verdict: 'deprecated', note: 'режим песочницы не связан с настройкой; песочницей управляет DSH' }),
  'automation.agentCannotChangeSettings': Object.freeze({ verdict: 'used', consumer: 'lib/tools/settings.mjs; lib/tools/cards.mjs; lib/role-soul.mjs' }),
  'automation.leadCanChangeSettings': Object.freeze({ verdict: 'used', consumer: 'lib/tools/settings.mjs; lib/tools/cards.mjs; lib/tools/config.mjs; lib/tools/board-io.mjs' }),
  'automation.errorBudgetWindowCards': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs' }),
  'automation.errorBudgetMaxRedPct': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs' }),
  'notifications.events': Object.freeze({ verdict: 'deprecated', note: 'каналы доставки настраиваются на экране уведомлений панели (localStorage panel.notifications); серверный ключ не читается' }),
  'notifications.sound': Object.freeze({ verdict: 'deprecated', note: 'звук настраивается на экране уведомлений панели (localStorage panel.notifications); серверный ключ не читается' }),
  'notifications.volume': Object.freeze({ verdict: 'deprecated', note: 'громкость настраивается на экране уведомлений панели (localStorage panel.notifications); серверный ключ не читается' }),
  'experiments.painWeights': Object.freeze({ verdict: 'used', consumer: 'lib/experiments/pain.mjs' }),
  'experiments.maxConcurrent': Object.freeze({ verdict: 'deprecated', note: 'bandit.choose принимает maxConcurrent аргументом, но сервис не читает настройку' }),
  'experiments.nStopCards': Object.freeze({ verdict: 'used', consumer: 'lib/tools/experiments.mjs' }),
  'experiments.nStopEvents': Object.freeze({ verdict: 'used', consumer: 'lib/tools/experiments.mjs' }),
  'experiments.killCriterion': Object.freeze({ verdict: 'deprecated', note: 'evaluateExperiment принимает killCriterion аргументом, но сервис не читает настройку' }),
  'experiments.calibrationWindow': Object.freeze({ verdict: 'used', consumer: 'lib/guard/lib/estimate-calibration.mjs; lib/process/estimate/from-queries.mjs; lib/services/brief.mjs' }),
  'improvements.injectLimit': Object.freeze({ verdict: 'used', consumer: 'lib/services/improvements.mjs; lib/guard/run.mjs' }),
  'improvements.openWindowHours': Object.freeze({ verdict: 'used', consumer: 'lib/services/improvements.mjs; lib/process/improvements.mjs' }),
  'improvements.effectWindowDays': Object.freeze({ verdict: 'used', consumer: 'lib/services/improvements.mjs' }),
  'improvements.minSamples': Object.freeze({ verdict: 'used', consumer: 'lib/services/improvements.mjs' }),
  'stages.required': Object.freeze({ verdict: 'deprecated', note: 'обязательность stage-замеров не реализована; ключ не читается' }),
  'slice.maxFiles': Object.freeze({ verdict: 'deprecated', note: 'лимит файлов среза задаёт liteWork.maxFiles; slice.maxFiles не читается' }),
  'retry.backoff': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs (providerRetryDelays)' }),
  'brief.injectLimit': Object.freeze({ verdict: 'deprecated', note: 'бюджет инжекта задают brief.injectKb/brief.injectBlocks; ключ не читается' }),
  'brief.injectKb': Object.freeze({ verdict: 'used', consumer: 'lib/inject-rules.mjs; lib/services/inject-source.mjs' }),
  'brief.injectBlocks': Object.freeze({ verdict: 'used', consumer: 'lib/inject-rules.mjs; lib/services/inject-source.mjs' }),
  'injectKb': Object.freeze({ verdict: 'alias', consumer: 'lib/services/inject-source.mjs (fallback после brief.injectKb); канон - brief.injectKb' }),
  'injectBlocks': Object.freeze({ verdict: 'alias', consumer: 'lib/services/inject-source.mjs (fallback после brief.injectBlocks); канон - brief.injectBlocks' }),
  'integrate.preCheck': Object.freeze({ verdict: 'used', consumer: 'lib/services/finalize-slice.mjs' }),
  'worktree.syncBeforeCommit': Object.freeze({ verdict: 'deprecated', note: 'синхронизация worktree перед коммитом не реализована; ключ не читается' }),
  'agent.reuse': Object.freeze({ verdict: 'used', consumer: 'lib/services/spawn.mjs (resolveAgent/resumableCardAgent)' }),
  'storage.maxDbBytes': Object.freeze({ verdict: 'deprecated', note: 'жёсткий лимит размера БД в бандле не проверяется; ключ не читается рантаймом' }),
  'storage.backupKeep': Object.freeze({ verdict: 'used', consumer: 'lib/tools/maintenance.mjs (backup_create); lib/store/db.mjs (backupDatabase)' }),
  'storage.eventsDays': Object.freeze({ verdict: 'deprecated', note: 'события чистит prune_run по storage.retentionDays; eventsDays не читается' }),
  'storage.measurementDays': Object.freeze({ verdict: 'deprecated', note: 'замеры чистит pruneEvents по retentionDays; measurementDays не читается' }),
  'storage.retentionDays': Object.freeze({ verdict: 'used', consumer: 'lib/tools/maintenance.mjs (prune_run)' }),
  'storage.pruneToMb': Object.freeze({ verdict: 'deprecated', note: 'prune по размеру до цели не реализован в бандле; ключ не читается' }),
  'tick.intervalSec': Object.freeze({ verdict: 'used', consumer: 'dsh-orchestrator/index.js (фоновый тик)' }),
  'autoIteration.enabled': Object.freeze({ verdict: 'used', consumer: 'lib/services/auto-iteration-supervisor.mjs (выключатель шага)' }),
  'autoIteration.limit': Object.freeze({ verdict: 'used', consumer: 'lib/services/auto-iteration-supervisor.mjs; lib/services/auto-iteration.mjs (постановка в очередь)' }),
  'autoIteration.timeoutSec': Object.freeze({ verdict: 'used', consumer: 'lib/services/auto-iteration-supervisor.mjs (таймаут и lease)' }),
  'autoIteration.maxAttempts': Object.freeze({ verdict: 'used', consumer: 'lib/services/auto-iteration-supervisor.mjs; lib/services/auto-iteration-worker.mjs' }),
  'autoIteration.backoffSec': Object.freeze({ verdict: 'used', consumer: 'lib/services/auto-iteration-supervisor.mjs; lib/services/auto-iteration-worker.mjs' }),
  'boardPing.enabled': Object.freeze({ verdict: 'used', consumer: 'lib/services/board-ping.mjs; lib/services/tick.mjs (выключатель пинга)' }),
  'boardPing.everyTicks': Object.freeze({ verdict: 'used', consumer: 'lib/services/board-ping.mjs (ритм пинга в тиках)' }),
  'boardPing.quietWhenUnchanged': Object.freeze({ verdict: 'used', consumer: 'lib/services/board-ping.mjs (дедуп неизменных чисел)' }),
  'boardPing.heartbeatMin': Object.freeze({ verdict: 'used', consumer: 'lib/services/board-ping.mjs (напоминание при простое)' }),
  'suspended.remindMin': Object.freeze({ verdict: 'used', consumer: 'lib/services/tick.mjs' }),
  'prev.waitRemindMin': Object.freeze({ verdict: 'deprecated', note: 'напоминание об ожидании prev не реализовано; tick ключ не читает' }),
  'orchestration.singleOrchestrator': Object.freeze({ verdict: 'deprecated', note: 'v1 не поддерживает false (settingWarnings); значение не читается кодом' }),
  'access.dataAuth': Object.freeze({ verdict: 'used', consumer: 'lib/auth.mjs; lib/store/settings.mjs' }),
  'access.tokenHash': Object.freeze({ verdict: 'used', consumer: 'lib/auth.mjs; lib/store/settings.mjs' }),
  'migration.complete': Object.freeze({ verdict: 'used', consumer: 'lib/store/settings.mjs (readMigrationMarker); lib/guard/lib/board-source.mjs' }),
  'migration.at': Object.freeze({ verdict: 'used', consumer: 'lib/store/settings.mjs (readMigrationMarker)' }),
  'migration.counts': Object.freeze({ verdict: 'used', consumer: 'lib/store/settings.mjs (readMigrationMarker)' }),
  'agentCannotChangeSettings': Object.freeze({ verdict: 'deprecated', note: 'легаси-алиас automation.agentCannotChangeSettings; читается только для старых БД' }),
});

/** Ключи с пространством имён: у каждого свой потребитель. */
export const SETTING_PATTERN_AUDIT = Object.freeze([
  Object.freeze({ pattern: /^role\.soul\.[a-z][a-z0-9_-]*$/, verdict: 'used', consumer: 'lib/role-soul.mjs; lib/store/settings.mjs' }),
  Object.freeze({ pattern: /^role\.insertions\.[a-z][a-z0-9_-]*$/, verdict: 'used', consumer: 'lib/role-soul.mjs; lib/store/settings.mjs' }),
  Object.freeze({ pattern: /^secret\.[a-z0-9_.-]+$/i, verdict: 'used', consumer: 'lib/store/settings.mjs (шифрование секретов §6.8)' }),
]);

/** Устаревшие ключи: ключ -> причина (для health-check и панели). */
export const DEPRECATED_SETTINGS = Object.freeze(Object.fromEntries(
  Object.entries(SETTING_AUDIT)
    .filter(([, entry]) => entry.verdict === 'deprecated')
    .map(([key, entry]) => [key, entry.note]),
));

/** Аудит ключа: точное совпадение или пространство имён; null - ключа нет в реестре. */
export function settingAudit(key) {
  if (typeof key !== 'string' || !key.trim()) return null;
  const exact = SETTING_AUDIT[key];
  if (exact) return exact;
  const rule = SETTING_PATTERN_AUDIT.find((item) => item.pattern.test(key));
  return rule ? { verdict: rule.verdict, consumer: rule.consumer } : null;
}

/** Причина устаревания ключа или null, если ключ действующий. */
export function deprecatedSettingReason(key) {
  return Object.hasOwn(DEPRECATED_SETTINGS, key) ? DEPRECATED_SETTINGS[key] : null;
}

/** Устарел ли ключ (значение принимается ради старых БД, но не читается). */
export function isDeprecatedSetting(key) {
  return deprecatedSettingReason(key) !== null;
}

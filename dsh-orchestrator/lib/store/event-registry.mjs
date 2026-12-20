/**
 * Реестр payload-контрактов журнала событий store (O.2).
 *
 * Источник истины по видам и обязательным полям - O.2 в tasks/orchestrator-plugin-epic.md
 * (приложение O.2). Здесь та же таблица в коде плюс поля, которые реальные писатели
 * передают сверх O.2: они помечены «вне O.2» и собраны в отчёте tmp/report-k5245.md.
 * Тест полноты (events.test.mjs) сверяет реестр с таблицей O.2 и с payload'ами,
 * которые реально пишут источники, поэтому расхождение не проходит молча.
 *
 * Формат записи: kind -> { cardRequired, fields: { <имя>: { type, required } } }.
 * cardRequired и required - истина O.2. card_id и обязательные поля O.2 проверяет
 * только для видов из ENFORCED_KINDS (см. ниже); остальное - следующим шагом.
 *
 * Типы полей: text, string, textOrNull, stringOrNull, stringArray, nonEmptyStringArray,
 * positiveInteger, positiveIntegerOrNull, nonNegativeInteger, integer, integerOrNull,
 * number, numberOrNull, boolean, booleanOrNull, object, array, isoDateTime, any.
 */

/** Поле, обязательное по O.2. */
const req = (type) => Object.freeze({ type, required: true });
/** Поле, необязательное по O.2 (или дописанное реальным писателем). */
const opt = (type) => Object.freeze({ type, required: false });
const contract = (cardRequired, fields) => Object.freeze({ cardRequired, fields: Object.freeze(fields) });

/**
 * Виды O.2: 66 видов из таблицы приложения O.2 (tasks/orchestrator-plugin-epic.md).
 * cardRequired - колонка card_id: «да» -> true, «null»/«null допустим» -> false.
 */
export const O2_EVENT_REGISTRY = Object.freeze({
  started: contract(true, {
    agent: req('text'),
    readAck: opt('stringArray'),
    // вне O.2: migrate-to-store переносит хвост стартового замера metrics-raw.
    role: opt('textOrNull'),
    brief: opt('textOrNull'),
    estimateMin: opt('positiveIntegerOrNull'),
    complexity: opt('any'),
    modes: opt('stringArray'),
  }),
  stage: contract(true, {
    stage: req('text'),
    sec: opt('positiveInteger'),
    at: opt('isoDateTime'),
    // вне O.2: migrate-to-store пишет режим этапа, если он был в metrics-raw.
    mode: opt('any'),
  }),
  ready_for_accept: contract(true, {
    commitRef: req('text'),
    numbers: req('object'),
    // O.2: непустой; тесты пишут пустой artifacts, чтобы проверить провал report-numbers.
    artifacts: req('stringArray'),
    summary: opt('text'),
  }),
  review_verdict: contract(true, {
    verdict: req('text'),
    commitRef: req('text'),
    remarksCount: opt('nonNegativeInteger'),
    notes: opt('text'),
    // k5887: числа проверки ревьюера (passed/failed/remarksCount) - часть вердикта,
    // по ним строится строка tasks/reviews.jsonl и t-review в метриках.
    numbers: opt('object'),
  }),
  test_verdict: contract(true, {
    verdict: req('text'),
    commitRef: req('text'),
    checksRef: opt('text'),
    numbers: opt('object'),
  }),
  blocked: contract(true, { reason: req('text') }),
  done: contract(true, {}),
  flow_transition: contract(true, {
    from: req('text'),
    to: req('text'),
    // O.2: event - строка, decision - boolean; flow-runner пишет event=null и строку решения.
    event: req('textOrNull'),
    decision: opt('any'),
    actor: req('text'),
    // вне O.2: cards.mjs move пишет причину переноса, flow-runner - целевой этап.
    reason: opt('textOrNull'),
    stage: opt('text'),
    // k6000: режим карточки на момент перехода (flow.id): lite | quick | standard | full.
    preset: opt('text'),
  }),
  column_leave: contract(true, {
    from: req('text'),
    to: req('text'),
    reason: opt('textOrNull'),
  }),
  column_enter: contract(true, {
    from: req('text'),
    to: req('text'),
    reason: opt('textOrNull'),
  }),
  manual_move: contract(true, {
    from: req('text'),
    to: req('text'),
    reason: opt('textOrNull'),
    // вне O.2: cards.mjs пишет actor; flow-runner - stage/event/decision/actor.
    actor: opt('text'),
    stage: opt('text'),
    event: opt('text'),
    decision: opt('booleanOrNull'),
  }),
  manual_override: contract(true, {
    from: req('text'),
    to: req('text'),
    what: req('text'),
  }),
  status_change: contract(true, {
    from: req('text'),
    to: req('text'),
    reason: opt('textOrNull'),
    // вне O.2: напоминание тика о зависшей карточке.
    reminder: opt('boolean'),
    suspendedMin: opt('number'),
    remindMin: opt('number'),
  }),
  comment_added: contract(true, {
    commentId: req('text'),
    requiresAck: req('boolean'),
  }),
  comment_ack: contract(true, {
    commentId: req('text'),
    agent: req('text'),
  }),
  card_created: contract(true, { changes: opt('object') }),
  card_updated: contract(true, { changes: opt('object') }),
  card_archived: contract(true, { changes: opt('object') }),
  gate_run: contract(false, {
    name: req('text'),
    ok: req('boolean'),
    numbers: req('object'),
    // O.2: int; releases.mjs пишет null, когда проверка не замерила время.
    durationSec: opt('integerOrNull'),
    commitRef: opt('text'),
    // вне O.2: releases.mjs связывает проверку с релизом.
    releaseId: opt('text'),
  }),
  gate_failed: contract(false, {
    name: req('text'),
    ok: req('boolean'),
    numbers: req('object'),
    durationSec: opt('integerOrNull'),
    commitRef: opt('text'),
    // вне O.2: releases.mjs связывает проверку с релизом.
    releaseId: opt('text'),
  }),
  integrate_attempt: contract(true, {
    branch: req('text'),
    commitRef: req('text'),
  }),
  integrate_ok: contract(true, {
    branch: req('text'),
    commitRef: req('text'),
    // вне O.2: services/integrate.mjs пишет итог слияния.
    sourceBranch: opt('text'),
    durationSec: opt('number'),
    files: opt('integer'),
  }),
  integrate_refusal: contract(true, {
    reason: req('text'),
    detail: opt('text'),
    retryAfterSec: opt('integer'),
  }),
  review_return: contract(true, {
    verdict: req('text'),
    remarksCount: req('integer'),
  }),
  guard_hit: contract(false, {
    rule: req('text'),
    fixedMin: opt('number'),
    // вне O.2: tick пишет контекст срабатывания (бюджет журналов, хвост пуша).
    branch: opt('text'),
    maxMinutes: opt('number'),
    problems: opt('array'),
    reason: opt('text'),
    measurementId: opt('integer'),
    files: opt('stringArray'),
    detail: opt('text'),
  }),
  ci_red: contract(false, {
    branch: req('text'),
    // вне O.2: releases.mjs пишет null, когда провайдер не дал sha.
    sha: req('textOrNull'),
    failedJobs: opt('stringArray'),
    runUrl: opt('textOrNull'),
    releaseId: opt('text'),
    // вне O.2: ci_status/releases различают красный ПР тем же событием.
    prUrl: opt('text'),
  }),
  ci_green: contract(false, {
    branch: req('text'),
    sha: req('text'),
    mttrSec: opt('integer'),
    // вне O.2: зелёный ПР - тем же событием с адресом ПР (flow-runner ci-green-pr).
    prUrl: opt('text'),
  }),
  pr_created: contract(false, {
    prUrl: req('text'),
    fromBranch: req('text'),
    toBranch: req('text'),
  }),
  pr_merged: contract(false, {
    prUrl: req('text'),
    mergedBy: req('text'),
  }),
  pr_ci_red: contract(false, {
    prUrl: req('text'),
    sha: req('textOrNull'),
    timeoutMin: req('number'),
    // вне O.2: releases.mjs пишет ссылку на прогон.
    runUrl: opt('textOrNull'),
  }),
  pr_ci_timeout: contract(false, {
    prUrl: req('text'),
    sha: req('textOrNull'),
    timeoutMin: req('number'),
    runUrl: opt('textOrNull'),
  }),
  push: contract(false, {
    branch: req('text'),
    aheadCommits: opt('integer'),
    overdueMin: opt('integer'),
    // вне O.2: releases.mjs пишет отправленный sha (может быть null).
    sha: opt('textOrNull'),
  }),
  push_overdue: contract(false, {
    branch: req('text'),
    aheadCommits: opt('integer'),
    overdueMin: opt('integer'),
    // вне O.2: tick пишет порог и список проблем хвоста пуша.
    maxMinutes: opt('number'),
    problems: opt('array'),
  }),
  provider_error: contract(true, {
    cls: req('text'),
    model: req('text'),
    durationSec: opt('integer'),
    retries: opt('integer'),
  }),
  provider_recovered: contract(true, {
    cls: req('text'),
    model: req('text'),
    durationSec: opt('integer'),
    retries: opt('integer'),
  }),
  agent_fail: contract(true, {
    reason: req('text'),
    agent: req('text'),
    worktree: opt('stringOrNull'),
  }),
  agent_ttl: contract(false, {
    agent: req('text'),
    ageMin: req('number'),
    reason: req('text'),
    // вне O.2: tick пишет модель и порог сессии (модели у агента может не быть).
    model: opt('textOrNull'),
    maxMinutes: opt('number'),
  }),
  agent_respawn: contract(true, {
    oldAgent: req('text'),
    newAgent: req('text'),
    worktree: req('text'),
  }),
  spawn_idle: contract(false, {
    reason: req('text'),
    detail: opt('text'),
  }),
  spawn_assigned: contract(true, {
    agent: req('text'),
    model: req('text'),
    role: req('text'),
    // строка или null: тесты спавна передают пустой worktree, O.2 тип не уточняет
    worktree: req('stringOrNull'),
    slot: req('text'),
  }),
  board_rollback: contract(false, {
    source: req('text'),
    detail: req('text'),
    // вне O.2: tick пишет контекст отката (переход колонок, закрытый замер).
    from: opt('text'),
    to: opt('text'),
    measurementId: opt('integer'),
    action: opt('text'),
    startTs: opt('isoDateTime'),
    finishTs: opt('isoDateTime'),
    reason: opt('text'),
  }),
  test_run: contract(false, {
    passed: req('integer'),
    failed: req('integer'),
    durationSec: req('integer'),
    cmd: opt('text'),
  }),
  release_created: contract(false, {
    releaseId: req('text'),
    cards: opt('stringArray'),
    reason: opt('textOrNull'),
  }),
  release_add: contract(false, {
    releaseId: req('text'),
    cards: opt('stringArray'),
    reason: opt('textOrNull'),
  }),
  release_block: contract(false, {
    releaseId: req('text'),
    cards: opt('stringArray'),
    reason: opt('textOrNull'),
  }),
  release_unblock: contract(false, {
    releaseId: req('text'),
    cards: opt('stringArray'),
    reason: opt('textOrNull'),
  }),
  release_cancelled: contract(false, {
    releaseId: req('text'),
    cards: opt('stringArray'),
    reason: opt('textOrNull'),
  }),
  settings_change: contract(false, {
    key: req('text'),
    old: req('any'),
    new: req('any'),
    ownerInstruction: opt('textOrNull'),
  }),
  setting_proposed: contract(false, {
    key: req('text'),
    value: opt('any'),
    // строка или null: предложение может идти без имени агента
    byAgent: req('stringOrNull'),
  }),
  soul_saved: contract(false, {
    role: req('text'),
    version: opt('integer'),
  }),
  soul_inserted: contract(false, {
    role: req('text'),
    version: opt('integer'),
  }),
  // k5908: удаление вставки Соула - вид перенесён из NON_O2_EVENT_KINDS в O.2 (инструмент ввёл k5824).
  soul_remove: contract(false, {
    role: req('text'),
    index: req('nonNegativeInteger'),
  }),
  tick_error: contract(false, {
    step: req('text'),
    message: req('text'),
    // вне O.2: tick пишет файл журнала, на котором упал шаг.
    file: opt('text'),
  }),
  backup_created: contract(false, {
    sizeBytesBefore: req('nonNegativeInteger'),
    sizeBytesAfter: req('integerOrNull'),
    removedRows: opt('integer'),
    path: opt('textOrNull'),
  }),
  prune_run: contract(false, {
    sizeBytesBefore: req('nonNegativeInteger'),
    sizeBytesAfter: req('integerOrNull'),
    removedRows: opt('integer'),
    path: opt('textOrNull'),
    // вне O.2: tick пишет журнал и окно ротации.
    file: opt('text'),
    keep: opt('integer'),
  }),
  iteration_closed: contract(false, {
    // вне O.2: migrate-to-store пишет null, когда итог итерации неизвестен (O.2: число).
    totalMin: req('numberOrNull'),
    estimateMin: opt('number'),
    errorPct: opt('number'),
    // вне O.2: migrate-to-store переносит старую ретро-запись целиком.
    iteration: opt('integer'),
    card: opt('text'),
    minutesSource: opt('text'),
    tsSource: opt('text'),
    cardMissing: opt('boolean'),
  }),
  // k5906: штатная правка/удаление ошибочной строки журнала итераций (метрика/ретро).
  journal_row_changed: contract(false, {
    journal: req('text'),
    action: req('text'),
    rowId: req('positiveInteger'),
    iteration: opt('textOrNull'),
    card: opt('textOrNull'),
    changes: opt('object'),
  }),
  // k6009: штатная правка/удаление ошибочного вердикта ревью по id события.
  // before/after - строка вердикта в форме reviews.jsonl (after=null при удалении).
  review_row_changed: contract(false, {
    reviewEventId: req('positiveInteger'),
    card: req('textOrNull'),
    action: req('text'),
    before: req('object'),
    after: req('any'),
  }),
  attachment_added: contract(true, {
    attachmentId: req('text'),
    name: req('text'),
    mime: req('text'),
    size: req('positiveInteger'),
  }),
  children_added: contract(true, {
    parentId: req('text'),
    childIds: req('stringArray'),
  }),
  order_changed: contract(true, {
    parentId: req('text'),
    order: req('array'),
  }),
  board_stop: contract(false, { stop: req('boolean') }),
  model_registered: contract(false, {
    model: req('text'),
    provider: req('text'),
  }),
  // Перенесены из NON_O2_EVENT_KINDS: контракты уже жили в коде, O.2 дополнен ими.
  comment_deleted: contract(true, {
    commentId: req('text'),
    author: opt('text'),
  }),
  integrate_files_augmented: contract(false, {
    files: req('stringArray'),
    source: req('text'),
  }),
  integrate_tasks_resolved: contract(true, {
    files: req('stringArray'),
    takenFrom: req('text'),
    branch: req('text'),
  }),
  tick: contract(false, {}),
  release_published: contract(false, {}),
  tool_call: contract(true, { tool: req('text') }),
  // k5937: инструментальные виды механизмов бюджета инжекта (k5895), перехвата зависшего
  // потока (k5931) и сноса worktree (k5904) - перенесены из NON_O2_EVENT_KINDS в O.2.
  inject_over_budget: contract(false, {
    excluded: req('array'),
    excludedIds: opt('stringArray'),
    bytes: req('integer'),
    blocks: req('integer'),
    limitBytes: req('integer'),
    limitBlocks: req('integer'),
    limitKb: opt('number'),
  }),
  inject_swapped: contract(false, {
    entered: req('text'),
    exited: req('text'),
    enteredId: opt('text'),
    exitedId: opt('text'),
    bytesBefore: req('integer'),
    bytesAfter: req('integer'),
    score: req('number'),
    exitedScore: opt('number'),
    reason: opt('text'),
  }),
  agent_handover: contract(true, {
    fromAgent: req('text'),
    toAgent: req('text'),
    reason: opt('textOrNull'),
    worktree: req('stringOrNull'),
    branch: opt('textOrNull'),
    files: opt('stringArray'),
    closedMeasurementIds: opt('array'),
    measurementId: opt('integerOrNull'),
    handoverFile: opt('textOrNull'),
    wipCommit: opt('textOrNull'),
    stopSession: opt('boolean'),
    model: opt('textOrNull'),
  }),
  agent_stall: contract(false, {
    agent: req('text'),
    cardId: opt('textOrNull'),
    stallMin: req('number'),
    minutes: req('number'),
    lastActivityAt: opt('textOrNull'),
    lastFileChangeAt: opt('textOrNull'),
    worktree: opt('textOrNull'),
    files: opt('stringArray'),
    reason: opt('text'),
  }),
  agent_stop: contract(false, {
    agent: req('text'),
    accepted: req('boolean'),
    sessionId: opt('textOrNull'),
    reason: opt('textOrNull'),
    error: opt('textOrNull'),
  }),
  // k5950: восстановление агента после рестарта DSH - возобновлена та же сессия
  // (resumed) или fallback handover в тот же worktree (handover/failed).
  agent_resume: contract(true, {
    agent: req('text'),
    outcome: req('text'),
    sessionId: opt('stringOrNull'),
    worktree: opt('stringOrNull'),
    messageId: opt('stringOrNull'),
    measurementId: opt('integerOrNull'),
    toAgent: opt('textOrNull'),
    error: opt('textOrNull'),
    messageChars: opt('nonNegativeInteger'),
  }),
  worktree_cleanup_failed: contract(true, {
    worktree: req('text'),
    owner: opt('textOrNull'),
    code: opt('text'),
    message: opt('text'),
  }),
});

/**
 * Виды вне таблицы O.2. Новый вид сюда добавляется только вместе с причиной, почему его нет в O.2.
 * k5937: реестр пуст - все прежние виды внесены в O.2; механизм остаётся для будущих видов.
 */
export const NON_O2_EVENT_KINDS = Object.freeze({});

/**
 * Единая таблица для валидатора: O.2-виды и (если появятся) виды вне O.2 с причинами.
 * Тест полноты проверяет её против таблицы O.2.
 */
export const EVENT_PAYLOADS = Object.freeze(Object.fromEntries([
  ...Object.entries(O2_EVENT_REGISTRY),
  ...Object.entries(NON_O2_EVENT_KINDS).map(([kind, entry]) => [kind, entry.contract]),
]));

/**
 * Виды, для которых store применяет жёсткую проверку O.2: card_id обязателен,
 * payload - объект, обязательные поля на месте. Остальные виды пока валидируются
 * мягко: вид обязан быть в реестре, типы присутствующих полей проверяются.
 * Причина: существующие писатели не передают card_id/обязательные поля O.2
 * (список - tmp/report-k5245.md); вид попадает сюда, когда его писатели починены.
 */
export const ENFORCED_KINDS = Object.freeze(['attachment_added', 'comment_deleted', 'journal_row_changed', 'review_row_changed']);
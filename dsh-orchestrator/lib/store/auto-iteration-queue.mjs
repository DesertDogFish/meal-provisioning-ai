// k6002: durable-очередь автозакрытия Done-итераций.
//
// Тик только ставит задание в очередь (дешёвая запись в store); тяжёлую работу
// (git-скан, guard, запись метрики/ретро) делает отдельный worker-процесс. Очередь -
// единственный источник правды о том, что ещё не закрыто и кто это делает прямо сейчас:
//   pending - ждёт (next_attempt_at - не раньше какого времени),
//   running - захвачено воркером под lease (worker_id + lease_until),
//   done    - итерация записана (или закрывать нечего),
//   failed  - попытка сорвалась, будет повтор с backoff,
//   blocked - детерминированная причина (красный guard/лимит попыток): только ручной requeue.
//
// Идемпотентность: (card_id, done_at) уникальны - повторная постановка того же Done
// ничего не создаёт. Lease атомарен (BEGIN IMMEDIATE): двух одновременных захватов нет,
// просроченный running после падения воркера возвращается в pending следующим захватом.
import { nowIso, withTransaction } from './db.mjs';

export const QUEUE_STATUSES = Object.freeze(['pending', 'running', 'done', 'blocked', 'failed']);
/** Статусы, из которых задание ещё будет выполнено (running - после истечения lease). */
export const OPEN_STATUSES = Object.freeze(['pending', 'running', 'failed']);
/** Рост паузы между попытками, секунды: 1 мин → 5 → 30 → 60, дальше потолок 60 мин. */
export const DEFAULT_BACKOFF_SEC = Object.freeze([60, 300, 1800, 3600]);
export const DEFAULT_MAX_ATTEMPTS = 5;
/** Срок захвата задания по умолчанию, мс: worker продлевает его перед записью (fencing k6016). */
export const DEFAULT_LEASE_MS = 120000;

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/** Время очереди - ISO-8601 UTC строкой: сравнение идёт лексикографически в SQL. */
export function isoTime(value, name = 'time') {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new TypeError(name + ': некорректная дата');
    return value.toISOString();
  }
  const ms = Date.parse(String(value ?? ''));
  if (!Number.isFinite(ms)) throw new TypeError(name + ': время ISO-8601 обязательно, получено «' + String(value) + '»');
  return new Date(ms).toISOString();
}

const positiveInt = (value, fallback, name) => {
  if (value === undefined || value === null) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) throw new TypeError(name + ': положительное целое обязательно');
  return number;
};

/**
 * Пауза до следующей попытки: номер УЖЕ ЗАВЕРШЁННОЙ попытки (attempts >= 1) выбирает
 * ступень расписания, дальше - последняя. Пустое расписание - 0 секунд (тест/явный конфиг).
 */
export function backoffSeconds(attempts, schedule = DEFAULT_BACKOFF_SEC) {
  const list = (Array.isArray(schedule) ? schedule : DEFAULT_BACKOFF_SEC)
    .map((value) => Number(value)).filter((value) => Number.isFinite(value) && value >= 0);
  if (!list.length) return 0;
  const index = Math.min(Math.max(1, Number(attempts) || 1) - 1, list.length - 1);
  return list[index];
}

/** Момент следующей попытки ISO: now + ступень backoff по числу попыток. */
export function nextAttemptAt({ now = new Date(), attempts = 1, backoffSec = DEFAULT_BACKOFF_SEC } = {}) {
  return new Date(Date.parse(isoTime(now)) + backoffSeconds(attempts, backoffSec) * 1000).toISOString();
}

const toJob = (row) => (row ? {
  id: Number(row.id),
  cardId: row.card_id,
  doneAt: row.done_at,
  status: row.status,
  attempts: Number(row.attempts),
  nextAttemptAt: row.next_attempt_at,
  leaseUntil: row.lease_until,
  workerId: row.worker_id,
  lastError: row.last_error,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null);

/**
 * Репозиторий очереди: атомарные переходы живут в SQL этого модуля, а не у вызывающих.
 * Все методы времени принимают Date или ISO-строку и возвращают доменную строку (toJob).
 */
export function createAutoIterationQueueRepository(db) {
  const getStmt = db.prepare('SELECT * FROM auto_iteration_queue WHERE id = ?');
  const byCardStmt = db.prepare('SELECT * FROM auto_iteration_queue WHERE card_id = ? ORDER BY id DESC');
  const insertStmt = db.prepare(
    'INSERT INTO auto_iteration_queue (card_id, done_at, status, created_at, updated_at) '
    + 'VALUES (?, ?, \'pending\', ?, ?) ON CONFLICT(card_id, done_at) DO NOTHING',
  );
  const byKeyStmt = db.prepare('SELECT * FROM auto_iteration_queue WHERE card_id = ? AND done_at = ?');
  const recoverStmt = db.prepare(
    'UPDATE auto_iteration_queue SET status = \'pending\', worker_id = NULL, lease_until = NULL, updated_at = ? '
    + 'WHERE status = \'running\' AND lease_until IS NOT NULL AND lease_until <= ?',
  );
  const activeLeaseStmt = db.prepare(
    'SELECT id FROM auto_iteration_queue WHERE status = \'running\' AND lease_until > ? LIMIT 1',
  );
  const dueStmt = db.prepare(
    'SELECT id FROM auto_iteration_queue '
    + 'WHERE status IN (\'pending\',\'failed\') AND (next_attempt_at IS NULL OR next_attempt_at <= ?) '
    + 'ORDER BY created_at, id LIMIT 1',
  );
  const claimStmt = db.prepare(
    'UPDATE auto_iteration_queue SET status = \'running\', worker_id = ?, lease_until = ?, '
    + 'attempts = attempts + 1, updated_at = ? WHERE id = ? AND status IN (\'pending\',\'failed\')',
  );
  // k6016: fencing - продление lease только владельцем с живым сроком; MAX не сокращает срок.
  const renewStmt = db.prepare(
    'UPDATE auto_iteration_queue SET lease_until = MAX(lease_until, ?), updated_at = ? '
    + 'WHERE id = ? AND status = \'running\' AND worker_id = ? AND lease_until > ?',
  );
  const completeStmt = db.prepare(
    'UPDATE auto_iteration_queue SET status = \'done\', worker_id = NULL, lease_until = NULL, '
    + 'last_error = ?, updated_at = ? WHERE id = ? AND status = \'running\' AND worker_id = ?',
  );
  const failStmt = db.prepare(
    'UPDATE auto_iteration_queue SET status = \'failed\', next_attempt_at = ?, last_error = ?, '
    + 'worker_id = NULL, lease_until = NULL, updated_at = ? WHERE id = ? AND status = \'running\' AND worker_id = ?',
  );
  // k6022: блокировка - исход владельца lease, как complete/fail: чужой воркер строку не меняет.
  const blockStmt = db.prepare(
    'UPDATE auto_iteration_queue SET status = \'blocked\', last_error = ?, '
    + 'worker_id = NULL, lease_until = NULL, updated_at = ? WHERE id = ? AND status = \'running\' AND worker_id = ?',
  );
  const releaseStmt = db.prepare(
    'UPDATE auto_iteration_queue SET status = \'pending\', attempts = MAX(attempts - 1, 0), next_attempt_at = ?, '
    + 'last_error = ?, worker_id = NULL, lease_until = NULL, updated_at = ? '
    + 'WHERE id = ? AND status = \'running\' AND worker_id = ?',
  );
  const requeueStmt = db.prepare(
    'UPDATE auto_iteration_queue SET status = \'pending\', attempts = 0, next_attempt_at = ?, last_error = \'\', '
    + 'worker_id = NULL, lease_until = NULL, updated_at = ? WHERE id = ? AND status IN (\'blocked\',\'failed\')',
  );

  const listJobs = ({ status, cardId, limit = 100 } = {}) => {
    const where = [];
    const values = [];
    if (status !== undefined) {
      if (!QUEUE_STATUSES.includes(status)) throw new TypeError('auto_iteration_queue.status: одно из ' + QUEUE_STATUSES.join('|'));
      where.push('status = ?');
      values.push(status);
    }
    if (cardId !== undefined) {
      where.push('card_id = ?');
      values.push(requireText(cardId, 'auto_iteration_queue.cardId'));
    }
    const limitValue = Math.max(1, Math.min(1000, Number(limit) || 100));
    const sql = 'SELECT * FROM auto_iteration_queue'
      + (where.length ? ' WHERE ' + where.join(' AND ') : '')
      + ' ORDER BY id LIMIT ' + limitValue;
    return db.prepare(sql).all(...values).map(toJob);
  };

  return {
    /**
     * Постановка задания: ключ (card_id, done_at) делает повтор идемпотентным.
     * @returns {{created: boolean, job: object}} created=false - задание уже было.
     */
    enqueue({ cardId, doneAt, now = nowIso() } = {}) {
      const card = requireText(cardId, 'auto_iteration_queue.cardId');
      const done = isoTime(doneAt, 'auto_iteration_queue.doneAt');
      const at = isoTime(now, 'auto_iteration_queue.now');
      const result = insertStmt.run(card, done, at, at);
      return { created: Number(result.changes) > 0, job: toJob(byKeyStmt.get(card, done)) };
    },
    get: (id) => toJob(getStmt.get(Number(id))),
    byCard: (cardId) => byCardStmt.all(requireText(cardId, 'auto_iteration_queue.cardId')).map(toJob),
    list: listJobs,
    /** Просроченные running → pending: lease истёк, воркер считается упавшим. */
    recoverExpired({ now = new Date() } = {}) {
      const at = isoTime(now, 'auto_iteration_queue.now');
      return Number(recoverStmt.run(at, at).changes);
    },
    /**
     * Атомарный захват одного задания под lease.
     * Один активный воркер: пока чужой (или свой прежний) lease не истёк, захвата нет.
     * attempts увеличивается здесь же - каждая выдача задания считается попыткой.
     * @returns {object|null} захваченное задание или null.
     */
    claim({ workerId, leaseMs = DEFAULT_LEASE_MS, now = new Date() } = {}) {
      const worker = requireText(workerId, 'auto_iteration_queue.workerId');
      const lease = positiveInt(leaseMs, DEFAULT_LEASE_MS, 'auto_iteration_queue.leaseMs');
      const at = isoTime(now, 'auto_iteration_queue.now');
      return withTransaction(db, () => {
        recoverStmt.run(at, at);
        if (activeLeaseStmt.get(at)) return null;
        const due = dueStmt.get(at);
        if (!due) return null;
        const until = new Date(Date.parse(at) + lease).toISOString();
        const result = claimStmt.run(worker, until, at, due.id);
        return Number(result.changes) ? toJob(getStmt.get(due.id)) : null;
      });
    },
    /**
     * k6016: fencing перед побочной записью - атомарно продлить lease, только если задание
     * всё ещё running под этим workerId и срок не истёк. Выданный ранее срок не сокращается.
     * @returns {object|null} обновлённое задание или null - lease уже чужой/просрочен.
     */
    renew(id, { workerId, leaseMs = DEFAULT_LEASE_MS, now = new Date() } = {}) {
      const worker = requireText(workerId, 'auto_iteration_queue.workerId');
      const lease = positiveInt(leaseMs, DEFAULT_LEASE_MS, 'auto_iteration_queue.leaseMs');
      const at = isoTime(now, 'auto_iteration_queue.now');
      const until = new Date(Date.parse(at) + lease).toISOString();
      const result = renewStmt.run(until, at, Number(id), worker, at);
      return Number(result.changes) ? toJob(getStmt.get(Number(id))) : null;
    },
    /** Успех: задание закрыто (итерация записана или закрывать нечего). */
    complete(id, { workerId, note = '', now = new Date() } = {}) {
      const at = isoTime(now, 'auto_iteration_queue.now');
      completeStmt.run(String(note ?? '').slice(0, 4000), at, Number(id), requireText(workerId, 'auto_iteration_queue.workerId'));
      return toJob(getStmt.get(Number(id)));
    },
    /** Сбой: повтор с backoff (next_attempt_at), attempts уже учтён захватом. */
    fail(id, { workerId, error = '', nextAttemptAt: next = null, now = new Date() } = {}) {
      const at = isoTime(now, 'auto_iteration_queue.now');
      failStmt.run(next === null ? null : isoTime(next, 'auto_iteration_queue.nextAttemptAt'),
        String(error ?? '').slice(0, 4000), at, Number(id), requireText(workerId, 'auto_iteration_queue.workerId'));
      return toJob(getStmt.get(Number(id)));
    },
    /** Детерминированная блокировка владельцем lease: повторов нет до ручного requeue. */
    block(id, { workerId, error = '', now = new Date() } = {}) {
      const at = isoTime(now, 'auto_iteration_queue.now');
      blockStmt.run(String(error ?? '').slice(0, 4000), at, Number(id), requireText(workerId, 'auto_iteration_queue.workerId'));
      return toJob(getStmt.get(Number(id)));
    },
    /** Захват не дошёл до воркера (spawn упал): попытка не считается, задание ждёт сразу. */
    release(id, { workerId, error = '', now = new Date() } = {}) {
      const at = isoTime(now, 'auto_iteration_queue.now');
      releaseStmt.run(at, String(error ?? '').slice(0, 4000), at, Number(id), requireText(workerId, 'auto_iteration_queue.workerId'));
      return toJob(getStmt.get(Number(id)));
    },
    /** Ручной перезапуск blocked/failed: свежий бюджет попыток и немедленная готовность. */
    requeue({ id, cardId, now = new Date() } = {}) {
      const at = isoTime(now, 'auto_iteration_queue.now');
      const job = id !== undefined && id !== null
        ? toJob(getStmt.get(Number(id)))
        : byCardStmt.all(requireText(cardId, 'auto_iteration_queue.cardId'))
          .map(toJob).find((row) => row.status === 'blocked' || row.status === 'failed') ?? null;
      if (!job || (job.status !== 'blocked' && job.status !== 'failed')) return null;
      requeueStmt.run(at, at, job.id);
      return toJob(getStmt.get(job.id));
    },
  };
}
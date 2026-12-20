// Релизы оркестратора (k4798, §6.1, §7.2, §12): доменный репозиторий поверх открытого store.
// SQL по releases/release_check_runs остаётся у базового репозитория (cards.mjs): модуль
// собирается от store и не открывает второе соединение с БД. openStore отдаёт его как store.releases.
import { nowIso } from './db.mjs';

export const RELEASE_STATUSES = Object.freeze(['preparing', 'running', 'blocked', 'pushing', 'done', 'cancelled']);
/** Активный релиз владеет пушем/ПР (§12.3): второй релиз в это состояние не входит. */
export const ACTIVE_RELEASE_STATUSES = Object.freeze(['pushing']);
export const RELEASE_TERMINAL_STATUSES = Object.freeze(['done', 'cancelled']);
/** Колонка, в которой должны стоять все карточки релиза для фиксации скоупа (§12.3). */
export const RELEASE_LOCK_COLUMN = 'pre_release';
/** Колонки, карточка релиза в которых запрещает фиксацию скоупа (§12.3). */
export const RELEASE_UNLOCKED_COLUMNS = Object.freeze(['todo', 'in_progress', 'review', 'testing']);

export class ReleaseStoreError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReleaseStoreError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new ReleaseStoreError(code, message);
};

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/** Репозиторий релизов живёт поверх базовых репозиториев store - проверяем их форму на входе. */
function assertStore(store) {
  const releases = store?.cards?.releases;
  const methods = ['create', 'get', 'list', 'update', 'addCheckRun', 'listCheckRuns'];
  const missing = methods.filter((method) => typeof releases?.[method] !== 'function');
  if (missing.length) throw new TypeError('createReleasesRepository.store: нет store.cards.releases.' + missing.join(', '));
  if (typeof store.cards.get !== 'function' || typeof store.cards.update !== 'function'
    || typeof store.cards.list !== 'function' || typeof store.transaction !== 'function') {
    throw new TypeError('createReleasesRepository.store: нужен открытый store (openStore)');
  }
  return releases;
}

/**
 * Релизный репозиторий: правила §12 поверх базовых CRUD релизов и проверок.
 * Ошибки предметной области - ReleaseStoreError с машинным кодом.
 */
export function createReleasesRepository(store) {
  const base = assertStore(store);

  const get = (id) => base.get(requireText(id, 'releases.id'));
  const list = () => base.list();

  const requireRelease = (id) => {
    const release = get(id);
    if (!release) fail('RELEASE_NOT_FOUND', 'релиз «' + id + '» не найден');
    return release;
  };

  /** Карточки релиза в порядке создания: единственный источник - cards.release_id. */
  const cards = (releaseId) => {
    const id = requireText(releaseId, 'releases.id');
    return store.cards.list().filter((card) => card.releaseId === id);
  };

  return {
    create: (params = {}) => base.create(params),
    get,
    list,
    update: (id, patch) => base.update(requireText(id, 'releases.id'), patch),

    /** Смена статуса; reason - причина блокировки, если статус её объясняет. */
    setStatus(id, status, { reason } = {}) {
      requireText(id, 'releases.id');
      if (!RELEASE_STATUSES.includes(status)) {
        throw new TypeError('releases.status: одно из ' + RELEASE_STATUSES.join('|') + ', получено «' + status + '»');
      }
      const patch = { status };
      if (reason !== undefined) patch.blockReason = reason;
      const release = base.update(id, patch);
      if (!release) fail('RELEASE_NOT_FOUND', 'релиз «' + id + '» не найден');
      return release;
    },

    /** Заблокировать мержи релиза (§12.3): флаг blocked + причина, статус не подменяется. */
    block(id, reason = null) {
      const release = base.update(requireText(id, 'releases.id'), { blocked: true, blockReason: reason });
      if (!release) fail('RELEASE_NOT_FOUND', 'релиз «' + id + '» не найден');
      return release;
    },
    unblock(id) {
      const release = base.update(requireText(id, 'releases.id'), { blocked: false, blockReason: null });
      if (!release) fail('RELEASE_NOT_FOUND', 'релиз «' + id + '» не найден');
      return release;
    },
    /** Отмена терминальна: статус cancelled и снятая блокировка одной записью - причина блока не переживает релиз. */
    cancel(id) {
      const release = base.update(requireText(id, 'releases.id'), {
        status: 'cancelled', blocked: false, blockReason: null,
      });
      if (!release) fail('RELEASE_NOT_FOUND', 'релиз «' + id + '» не найден');
      return release;
    },

    /**
     * Набрать карточки в релиз (§12.2): карточка существует и не занята другим релизом.
     * Повтор уже набранной карточки - не ошибка, а пропуск (идемпотентность набора).
     */
    addCards(releaseId, cardIds) {
      const id = requireText(releaseId, 'releases.id');
      const release = requireRelease(id);
      if (RELEASE_TERMINAL_STATUSES.includes(release.status)) {
        fail('RELEASE_NOT_ACTIVE', 'релиз «' + id + '» в статусе ' + release.status + ': карточки не набираются');
      }
      if (!Array.isArray(cardIds) || !cardIds.length) throw new TypeError('releases.cardIds: непустой массив id обязателен');
      return store.transaction(() => {
        const added = [];
        const skipped = [];
        for (const cardId of [...new Set(cardIds)]) {
          requireText(cardId, 'releases.cardIds[]');
          const card = store.cards.get(cardId);
          if (!card) fail('CARD_NOT_FOUND', 'карточка «' + cardId + '» не найдена');
          if (card.releaseId && card.releaseId !== id) {
            fail('CARD_IN_OTHER_RELEASE', 'карточка «' + cardId + '» уже в релизе «' + card.releaseId + '»');
          }
          if (card.releaseId === id) {
            skipped.push(card);
            continue;
          }
          store.cards.update(cardId, { releaseId: id });
          added.push(store.cards.get(cardId));
        }
        return { release: requireRelease(id), added, skipped };
      });
    },

    cards,

    /** Прогоны проверок релиза, от старых к новым. */
    checks: (releaseId) => base.listCheckRuns(requireText(releaseId, 'releases.id')),
    addCheckRun: (params = {}) => base.addCheckRun(params),

    /**
     * Закреплён ли скоуп (§12.3): все карточки релиза в Pre-release и ни одной в
     * todo/in_progress/review/testing. Пустой релиз не закреплён: проверять нечего.
     */
    scopeLocked(releaseId) {
      const release = requireRelease(releaseId);
      const list = cards(release.id);
      if (!list.length) return { locked: false, reason: 'в релизе нет карточек', cards: [] };
      const blocking = list.filter((card) => RELEASE_UNLOCKED_COLUMNS.includes(card.columnId));
      if (blocking.length) {
        return { locked: false, reason: 'карточки ещё в работе: ' + blocking.map((card) => card.id + ' (' + card.columnId + ')').join(', '), cards: list };
      }
      const outside = list.filter((card) => card.columnId !== RELEASE_LOCK_COLUMN);
      if (outside.length) {
        return { locked: false, reason: 'не все карточки в ' + RELEASE_LOCK_COLUMN + ': ' + outside.map((card) => card.id + ' (' + card.columnId + ')').join(', '), cards: list };
      }
      return { locked: true, reason: null, cards: list };
    },

    /**
     * Активный релиз (§12.3): один на пуш/ПР, самый свежий из pushing.
     * exceptId исключает проверяемый релиз, чтобы вызывающий искал именно чужой.
     */
    active(exceptId = null) {
      const rows = list().filter((release) => ACTIVE_RELEASE_STATUSES.includes(release.status)
        && !release.blocked && release.id !== exceptId);
      return rows.length ? rows[rows.length - 1] : null;
    },

    /** Момент фиксации скоупа: пишется один раз, повтор не перетирает историю. */
    lockScope(releaseId, ts = nowIso()) {
      const release = requireRelease(releaseId);
      if (release.scopeLockedAt) return release;
      return base.update(release.id, { scopeLockedAt: ts });
    },
  };
}

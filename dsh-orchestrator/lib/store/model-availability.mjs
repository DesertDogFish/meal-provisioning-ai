// k5935: временная недоступность моделей/провайдеров пула по лимитам провайдера.
//
// Строка model_availability - текущее состояние субъекта: provider + model
// (model = NULL означает весь провайдер: аккаунтный/провайдерский лимит).
// История сбоев и проб append-only в model_availability_history, хранится 60 дней.
// Репозиторий только хранит состояние и историю; окно/лестницу считает детектор
// (lib/process/model-availability.mjs), а пробу водит services/availability-probe.mjs.
import { nowIso, withTransaction } from './db.mjs';

/** Состояния субъекта: недоступна, идёт проба, доступна. */
export const AVAILABILITY_STATES = Object.freeze(['unavailable', 'probing', 'ok']);

/** Виды окна лимита: минута ... месяц и произвольное (custom). */
export const AVAILABILITY_WINDOW_KINDS = Object.freeze([
  'minute', '5min', 'hour', '5hour', 'day', 'week', 'month', 'custom',
]);

/** Источники решения о недоступности: авто-детектор, проба, владелец, оркестратор. */
export const AVAILABILITY_SOURCES = Object.freeze(['auto', 'probe', 'owner', 'orchestrator']);

/** События истории: сбой, неудачная проба, удачная проба, восстановление. */
export const AVAILABILITY_HISTORY_EVENTS = Object.freeze(['failure', 'probe_fail', 'probe_ok', 'recovered']);

/** Сколько дней хранить историю сбоев и проб (решение владельца 19.12). */
export const AVAILABILITY_HISTORY_DAYS = 60;

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value.trim();
};

const toIso = (value, name) => {
  const text = String(value ?? '');
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) throw new TypeError(name + ': ISO-время обязательно');
  return new Date(ms).toISOString();
};

const normalizeModel = (value) => {
  if (value === null || value === undefined) return null;
  return requireText(value, 'model_availability.model');
};

const normalizeWindowKind = (value) => {
  if (!AVAILABILITY_WINDOW_KINDS.includes(value)) {
    throw new TypeError('model_availability.windowKind: одно из ' + AVAILABILITY_WINDOW_KINDS.join('|'));
  }
  return value;
};

const normalizeSource = (value) => {
  if (!AVAILABILITY_SOURCES.includes(value)) {
    throw new TypeError('model_availability.source: одно из ' + AVAILABILITY_SOURCES.join('|'));
  }
  return value;
};

const normalizeStreak = (value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new TypeError('model_availability.streak: целое >= 0');
  return n;
};

const normalizeLimit = (value, fallback = 100) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new TypeError('model_availability.limit: целое >= 1');
  return n || fallback;
};

const detailText = (value) => String(value ?? '').slice(0, 500);

const toRow = (row) => (row ? {
  provider: row.provider,
  model: row.model ?? null,
  state: row.state,
  windowKind: row.window_kind ?? null,
  until: row.until ?? null,
  reason: row.reason ?? '',
  detail: row.detail ?? '',
  source: row.source ?? 'auto',
  evidence: (() => {
    try {
      return JSON.parse(row.evidence_json ?? '{}') ?? {};
    } catch {
      return {};
    }
  })(),
  streak: Number(row.streak ?? 0),
  lastProbeAt: row.last_probe_at ?? null,
  lastProbeResult: row.last_probe_result ?? null,
  lastProbeDetail: row.last_probe_detail ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null);

const toHistoryRow = (row) => (row ? {
  id: Number(row.id),
  provider: row.provider,
  model: row.model ?? null,
  ts: row.ts,
  event: row.event,
  windowKind: row.window_kind ?? null,
  until: row.until ?? null,
  reason: row.reason ?? '',
  detail: row.detail ?? '',
  source: row.source ?? 'auto',
  result: row.result ?? null,
  evidence: (() => {
    try {
      return JSON.parse(row.evidence_json ?? '{}') ?? {};
    } catch {
      return {};
    }
  })(),
} : null);

/** Активное окно: состояние не ok и until в будущем (или не задан - защита от битых данных). */
function windowActive(row, nowMs) {
  if (!row || row.state === 'ok') return false;
  if (!row.until) return true;
  const untilMs = Date.parse(row.until);
  return Number.isFinite(untilMs) && untilMs > nowMs;
}

function remainingSecOf(row, nowMs) {
  if (!row?.until) return null;
  const untilMs = Date.parse(row.until);
  return Number.isFinite(untilMs) ? Math.max(0, Math.ceil((untilMs - nowMs) / 1000)) : null;
}

export function createModelAvailabilityRepository(db) {
  const wideStmt = db.prepare('SELECT * FROM model_availability WHERE provider = ? AND model IS NULL');
  const modelStmt = db.prepare('SELECT * FROM model_availability WHERE provider = ? AND model = ?');
  const allStmt = db.prepare('SELECT * FROM model_availability ORDER BY provider, model');
  const countStmt = db.prepare('SELECT COUNT(*) AS n FROM model_availability');
  const insertStmt = db.prepare(
    'INSERT INTO model_availability (provider, model, state, window_kind, until, reason, detail, source, '
    + 'evidence_json, streak, last_probe_at, last_probe_result, last_probe_detail, created_at, updated_at) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const updateWideStmt = db.prepare(
    'UPDATE model_availability SET state = ?, window_kind = ?, until = ?, reason = ?, detail = ?, source = ?, '
    + 'evidence_json = ?, streak = ?, last_probe_at = ?, last_probe_result = ?, last_probe_detail = ?, updated_at = ? '
    + 'WHERE provider = ? AND model IS NULL',
  );
  const updateModelStmt = db.prepare(
    'UPDATE model_availability SET state = ?, window_kind = ?, until = ?, reason = ?, detail = ?, source = ?, '
    + 'evidence_json = ?, streak = ?, last_probe_at = ?, last_probe_result = ?, last_probe_detail = ?, updated_at = ? '
    + 'WHERE provider = ? AND model = ?',
  );
  const historyInsertStmt = db.prepare(
    'INSERT INTO model_availability_history (provider, model, ts, event, window_kind, until, reason, detail, source, result, evidence_json) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const historyAllStmt = db.prepare(
    'SELECT * FROM model_availability_history ORDER BY ts DESC, id DESC LIMIT ?',
  );
  const historyProviderStmt = db.prepare(
    'SELECT * FROM model_availability_history WHERE provider = ? ORDER BY ts DESC, id DESC LIMIT ?',
  );
  const historyModelStmt = db.prepare(
    'SELECT * FROM model_availability_history WHERE provider = ? AND model IS ? ORDER BY ts DESC, id DESC LIMIT ?',
  );
  const historyPruneStmt = db.prepare('DELETE FROM model_availability_history WHERE ts < ?');

  const getRow = (provider, model = null) => (model === null ? wideStmt.get(provider) : modelStmt.get(provider, model));

  const writeRow = (current, next, { provider, model }) => {
    if (current) {
      const args = [
        next.state, next.windowKind, next.until, next.reason, next.detail, next.source,
        JSON.stringify(next.evidence ?? {}), next.streak,
        next.lastProbeAt, next.lastProbeResult, next.lastProbeDetail, next.updatedAt,
        provider,
      ];
      if (model === null) updateWideStmt.run(...args);
      else updateModelStmt.run(...args, model);
    } else {
      insertStmt.run(
        provider, model, next.state, next.windowKind, next.until, next.reason, next.detail, next.source,
        JSON.stringify(next.evidence ?? {}), next.streak,
        next.lastProbeAt, next.lastProbeResult, next.lastProbeDetail,
        next.createdAt ?? next.updatedAt, next.updatedAt,
      );
    }
  };

  const appendHistory = ({
    provider, model = null, ts, event, windowKind = null, until = null,
    reason = '', detail = '', source = 'auto', result = null, evidence = {},
  }) => {
    historyInsertStmt.run(
      provider, model, ts, event, windowKind, until, reason, detailText(detail), source, result, JSON.stringify(evidence ?? {}),
    );
  };

  return {
    /** Текущая строка субъекта (точная модель или provider-wide при model=null) либо null. */
    get(provider, model = null) {
      const prov = requireText(provider, 'model_availability.provider');
      return toRow(getRow(prov, normalizeModel(model)));
    },

    /**
     * Эффективная доступность модели: активная строка модели важнее provider-wide;
     * истёкшее окно доступно (scheduler не ждёт пробу), но последняя проба видна.
     */
    effective(provider, model, { now = new Date() } = {}) {
      const prov = requireText(provider, 'model_availability.provider');
      const mod = normalizeModel(model);
      if (mod === null) throw new TypeError('model_availability.effective.model: модель обязательна');
      const nowMs = Date.parse(toIso(now, 'model_availability.now'));
      const exact = getRow(prov, mod);
      const wide = getRow(prov, null);
      const activeExact = windowActive(exact, nowMs) ? exact : null;
      const activeWide = windowActive(wide, nowMs) ? wide : null;
      const activeRow = activeExact ?? activeWide ?? null;
      if (activeRow) {
        return {
          available: false,
          state: 'cooldown',
          scope: activeRow.model === null ? 'provider' : 'model',
          until: activeRow.until ?? null,
          remainingSec: remainingSecOf(activeRow, nowMs),
          windowKind: activeRow.window_kind ?? null,
          reason: activeRow.reason ?? '',
          detail: activeRow.detail ?? '',
          source: activeRow.source ?? 'auto',
          streak: Number(activeRow.streak ?? 0),
          lastProbeAt: activeRow.last_probe_at ?? null,
          lastProbeResult: activeRow.last_probe_result ?? null,
          lastProbeDetail: activeRow.last_probe_detail ?? null,
        };
      }
      const visible = (exact && exact.state !== 'ok') ? exact : (wide && wide.state !== 'ok' ? wide : (exact ?? wide));
      return {
        available: true,
        state: 'active',
        scope: null,
        until: null,
        remainingSec: null,
        windowKind: null,
        reason: '',
        detail: '',
        source: null,
        streak: Math.max(Number(exact?.streak ?? 0), Number(wide?.streak ?? 0)),
        lastProbeAt: visible?.last_probe_at ?? exact?.last_probe_at ?? wide?.last_probe_at ?? null,
        lastProbeResult: visible?.last_probe_result ?? exact?.last_probe_result ?? wide?.last_probe_result ?? null,
        lastProbeDetail: visible?.last_probe_detail ?? exact?.last_probe_detail ?? wide?.last_probe_detail ?? null,
      };
    },

    /** Все строки (включая ok) с вычисленными active/available/remainingSec. */
    list({ now = new Date(), activeOnly = false } = {}) {
      const nowMs = Date.parse(toIso(now, 'model_availability.now'));
      return allStmt.all().map(toRow).map((row) => {
        const active = windowActive(row, nowMs);
        return {
          ...row,
          active,
          available: !active,
          remainingSec: active ? remainingSecOf(row, nowMs) : null,
        };
      }).filter((row) => (activeOnly ? row.active : true));
    },

    /**
     * Отметить недоступность (upsert): обновляет окно, причину, ступень лестницы и пишет
     * историю failure (или probe_fail, если это неудачная проба). last_probe_* меняет
     * только проба.
     */
    markUnavailable({
      provider, model = null, windowKind, until, reason = '', detail = '',
      source = 'auto', evidence = {}, streak = 0, now = nowIso(), probe = false,
    } = {}) {
      const prov = requireText(provider, 'model_availability.provider');
      const mod = normalizeModel(model);
      const kind = normalizeWindowKind(windowKind);
      const untilIso = toIso(until, 'model_availability.until');
      const at = toIso(now, 'model_availability.now');
      const src = normalizeSource(source);
      const level = normalizeStreak(streak);
      const code = String(reason ?? '').trim();
      const text = detailText(detail);
      return withTransaction(db, () => {
        const current = getRow(prov, mod);
        const next = {
          state: 'unavailable',
          windowKind: kind,
          until: untilIso,
          reason: code,
          detail: text,
          source: src,
          evidence,
          streak: level,
          lastProbeAt: probe ? at : (current?.last_probe_at ?? null),
          lastProbeResult: probe ? 'fail' : (current?.last_probe_result ?? null),
          lastProbeDetail: probe ? text : (current?.last_probe_detail ?? null),
          updatedAt: at,
        };
        writeRow(current, next, { provider: prov, model: mod });
        appendHistory({
          provider: prov, model: mod, ts: at, event: probe ? 'probe_fail' : 'failure',
          windowKind: kind, until: untilIso, reason: code, detail: text, source: src, result: 'fail', evidence,
        });
        return toRow(getRow(prov, mod));
      });
    },

    /** Пометить, что проба в полёте (state=probing, окно не меняется). */
    markProbing({ provider, model = null, now = nowIso() } = {}) {
      const prov = requireText(provider, 'model_availability.provider');
      const mod = normalizeModel(model);
      const at = toIso(now, 'model_availability.now');
      return withTransaction(db, () => {
        const current = getRow(prov, mod);
        if (!current || current.state === 'ok') return toRow(current);
        const next = {
          state: 'probing',
          windowKind: current.window_kind ?? null,
          until: current.until ?? null,
          reason: current.reason ?? '',
          detail: current.detail ?? '',
          source: current.source ?? 'auto',
          evidence: (() => { try { return JSON.parse(current.evidence_json ?? '{}') ?? {}; } catch { return {}; } })(),
          streak: Number(current.streak ?? 0),
          lastProbeAt: current.last_probe_at ?? null,
          lastProbeResult: current.last_probe_result ?? null,
          lastProbeDetail: current.last_probe_detail ?? null,
          updatedAt: at,
        };
        writeRow(current, next, { provider: prov, model: mod });
        return toRow(getRow(prov, mod));
      });
    },

    /**
     * Успех реального запроса/пробы: снимает недоступность и сбрасывает лестницу.
     * Для модели снимает и модель, и provider-wide (успешный запрос доказывает, что
     * аккаунтный лимит снят). Проба всегда пишет last_probe_* и history probe_ok.
     */
    markOk({
      provider, model = null, now = nowIso(), source = 'probe', evidence = {},
      probe = false, clearProviderWide = true,
    } = {}) {
      const prov = requireText(provider, 'model_availability.provider');
      const mod = normalizeModel(model);
      const at = toIso(now, 'model_availability.now');
      const src = normalizeSource(source);
      return withTransaction(db, () => {
        const targets = [];
        const exact = mod === null ? null : getRow(prov, mod);
        const wide = getRow(prov, null);
        if (mod !== null) {
          const shouldWrite = probe || (exact && (exact.state !== 'ok' || Number(exact.streak ?? 0) > 0 || exact.until));
          if (shouldWrite) targets.push({ kind: 'model', current: exact });
        }
        if (clearProviderWide && wide && (wide.state !== 'ok' || Number(wide.streak ?? 0) > 0 || wide.until)) {
          targets.push({ kind: 'wide', current: wide });
        }
        // Проба provider-wide без модели (напрямую) тоже должна оставить след.
        if (mod === null && probe && !targets.some((target) => target.kind === 'wide')) {
          targets.push({ kind: 'wide', current: wide });
        }
        const cleared = [];
        for (const target of targets) {
          const current = target.current;
          const next = {
            state: 'ok',
            windowKind: null,
            until: null,
            reason: '',
            detail: '',
            source: src,
            evidence,
            streak: 0,
            lastProbeAt: probe ? at : (current?.last_probe_at ?? null),
            lastProbeResult: probe ? 'ok' : (current?.last_probe_result ?? null),
            lastProbeDetail: probe ? null : (current?.last_probe_detail ?? null),
            updatedAt: at,
          };
          writeRow(current, next, { provider: prov, model: target.kind === 'wide' ? null : mod });
          const row = toRow(getRow(prov, target.kind === 'wide' ? null : mod));
          cleared.push(row);
          const isProbedExact = probe && target.kind === 'model';
          appendHistory({
            provider: prov,
            model: target.kind === 'wide' ? null : mod,
            ts: at,
            event: isProbedExact ? 'probe_ok' : 'recovered',
            windowKind: current?.window_kind ?? null,
            until: current?.until ?? null,
            reason: current?.reason ?? '',
            detail: current?.detail ?? '',
            source: src,
            result: 'ok',
            evidence,
          });
        }
        return { cleared, changed: cleared.length };
      });
    },

    /**
     * Неудачная проба, не доказывающая лимит провайдера (нет адаптера/кредов/конфиг):
     * пишет last_probe_* и историю probe_fail, но окно/состояние не меняет.
     */
    recordProbeError({ provider, model = null, detail = '', now = nowIso(), source = 'probe', evidence = {} } = {}) {
      const prov = requireText(provider, 'model_availability.provider');
      const mod = normalizeModel(model);
      const at = toIso(now, 'model_availability.now');
      const src = normalizeSource(source);
      const text = detailText(detail) || 'проба не выполнена';
      return withTransaction(db, () => {
        const current = getRow(prov, mod);
        const next = current ? {
          state: current.state === 'ok' ? 'ok' : current.state,
          windowKind: current.window_kind ?? null,
          until: current.until ?? null,
          reason: current.reason ?? '',
          detail: current.detail ?? '',
          source: current.source ?? 'auto',
          evidence: (() => { try { return JSON.parse(current.evidence_json ?? '{}') ?? {}; } catch { return {}; } })(),
          streak: Number(current.streak ?? 0),
          lastProbeAt: at,
          lastProbeResult: 'error',
          lastProbeDetail: text,
          updatedAt: at,
        } : {
          state: 'ok', windowKind: null, until: null, reason: '', detail: '', source: src,
          evidence, streak: 0, lastProbeAt: at, lastProbeResult: 'error', lastProbeDetail: text, updatedAt: at,
        };
        writeRow(current, next, { provider: prov, model: mod });
        appendHistory({
          provider: prov, model: mod, ts: at, event: 'probe_fail',
          windowKind: current?.window_kind ?? null, until: current?.until ?? null,
          reason: 'probe_error', detail: text, source: src, result: 'error', evidence,
        });
        return toRow(getRow(prov, mod));
      });
    },

    /** История сбоев/проб (новые первыми). model undefined - все строки провайдера. */
    history({ provider = null, model, limit = 100 } = {}) {
      const size = normalizeLimit(limit);
      let rows;
      if (provider === null || provider === undefined) {
        rows = historyAllStmt.all(size);
      } else {
        const prov = requireText(provider, 'model_availability.provider');
        rows = model === undefined
          ? historyProviderStmt.all(prov, size)
          : historyModelStmt.all(prov, normalizeModel(model), size);
      }
      return rows.map(toHistoryRow);
    },

    /** Удалить историю старше days дней (по умолчанию 60). Возвращает число удалённых. */
    prune({ now = nowIso(), days = AVAILABILITY_HISTORY_DAYS } = {}) {
      const at = Date.parse(toIso(now, 'model_availability.now'));
      const keep = Number(days);
      if (!Number.isFinite(keep) || keep <= 0) throw new TypeError('model_availability.prune.days: положительное число');
      const cutoff = new Date(at - keep * 86400000).toISOString();
      return historyPruneStmt.run(cutoff).changes;
    },

    /** Число текущих строк (для диагностики/тестов). */
    count() {
      return Number(countStmt.get().n);
    },
  };
}

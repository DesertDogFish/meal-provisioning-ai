// Инжект-правила брифа (k5902, интерфейс под k5895): store - источник рантайма брифа.
// Запись: { id, text, condition, status, evidence, score, createdAt, updatedAt }.
// status: active (в брифе), paused (вытеснена/исключена), archived (мертва).
// Условие - объект { role?, type?, tags?, files?, error? }; разбор и отбор - lib/inject-rules.mjs.
import { nowIso } from './db.mjs';
import { INJECT_STATUSES, normalizeInjectCondition } from '../inject-rules.mjs';

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const requireId = (id) => {
  const value = String(id ?? '').trim();
  if (!/^[a-zа-яё0-9][a-zа-яё0-9_-]*$/i.test(value)) {
    throw new TypeError('inject_rules.id: непустой id из букв/цифр/_/- (маркер [id])');
  }
  return value;
};

const requireStatus = (value) => {
  if (!INJECT_STATUSES.includes(value)) {
    throw new TypeError('inject_rules.status: одно из ' + INJECT_STATUSES.join('|') + ', получено «' + value + '»');
  }
  return value;
};

const requireScore = (value) => {
  const score = value === undefined ? 0 : value;
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    throw new TypeError('inject_rules.score: конечное число обязательно');
  }
  return score;
};

const toRule = (row) => (row ? {
  id: row.id,
  text: row.text,
  condition: JSON.parse(row.condition_json),
  status: row.status,
  evidence: row.evidence,
  score: Number(row.score),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null);

export function createInjectsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM inject_rules WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM inject_rules ORDER BY created_at, id');
  const activeStmt = db.prepare("SELECT * FROM inject_rules WHERE status = 'active' ORDER BY created_at, id");
  const insertStmt = db.prepare(
    'INSERT INTO inject_rules (id, text, condition_json, status, evidence, score, created_at, updated_at) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const updateStmt = db.prepare(
    'UPDATE inject_rules SET text = ?, condition_json = ?, status = ?, evidence = ?, score = ?, updated_at = ? WHERE id = ?',
  );

  const normalizeEntry = (entry, current = null) => {
    const id = requireId(entry.id ?? current?.id);
    const text = requireText(entry.text ?? current?.text, 'inject_rules.text').trim();
    const condition = normalizeInjectCondition(entry.condition ?? current?.condition ?? {});
    const status = requireStatus(entry.status ?? current?.status ?? 'active');
    const evidenceValue = entry.evidence ?? current?.evidence ?? '';
    if (typeof evidenceValue !== 'string') throw new TypeError('inject_rules.evidence: строка обязательна');
    const score = requireScore(entry.score ?? current?.score ?? 0);
    return { id, text, condition, status, evidence: evidenceValue, score };
  };

  const get = (id) => toRule(getStmt.get(String(id ?? '').trim()));

  return {
    get,
    list: () => listStmt.all().map(toRule),
    active: () => activeStmt.all().map(toRule),
    add(entry = {}) {
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new TypeError('inject_rules.add: запись - объект');
      }
      const rule = normalizeEntry(entry);
      if (getStmt.get(rule.id)) throw new TypeError('inject_rules.id: «' + rule.id + '» уже есть в store');
      const createdAt = requireText(entry.createdAt ?? nowIso(), 'inject_rules.createdAt');
      const updatedAt = requireText(entry.updatedAt ?? createdAt, 'inject_rules.updatedAt');
      insertStmt.run(
        rule.id, rule.text, JSON.stringify(rule.condition), rule.status, rule.evidence,
        rule.score, createdAt, updatedAt,
      );
      return get(rule.id);
    },
    /** Частичное обновление записи: статус/доказательство/score/текст/условие. */
    update(id, patch = {}) {
      const key = String(id ?? '').trim();
      const current = get(key);
      if (!current) throw new Error('inject-правило «' + key + '» не найдено в store');
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new TypeError('inject_rules.update: patch - объект');
      }
      for (const field of Object.keys(patch)) {
        if (!['text', 'condition', 'status', 'evidence', 'score'].includes(field)) {
          throw new TypeError('inject_rules.update: неизвестное поле «' + field + '»');
        }
      }
      const next = normalizeEntry({ ...current, ...patch, id: key }, current);
      const updatedAt = nowIso();
      updateStmt.run(
        next.text, JSON.stringify(next.condition), next.status, next.evidence,
        next.score, updatedAt, key,
      );
      return get(key);
    },
  };
}

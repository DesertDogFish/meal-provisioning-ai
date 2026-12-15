/**
 * Состояние гипотез - один источник для guard, hypotheses.mjs и iteration-close (k3872).
 *
 * Почему модуль: реестр уже один (scripts/lib/hypothesis-registry.mjs, k2573), но
 * СТАТУС каждой H считался трижды - в hypotheses.mjs, в guard.mjs (своими регэкспами
 * и через подпроцесс) и в iteration-close.mjs. Расхождения правил (наблюдение,
 * дедлайн, буксует/мёртвая) закрывали одну и ту же итерацию по-разному.
 *
 * closingIteration: номер итерации, которую закрывают ПРЯМО СЕЙЧАС. Она ещё не
 * завершена, поэтому тренды (буксует, дедлайн, мёртвая) считаются на её начале:
 * иначе само закрытие переводит H через порог и гейт становится невыполнимым
 * (guard до записей чист, а guard после записи ретро - красный).
 */
import { DEADLINE_ROUNDS, HYPOTHESIS_STALE_AFTER } from './hypothesis-machine.mjs';
import { isClosed, isOpen, isVerdict } from './hypothesis-registry.mjs';

/** Сегодняшняя дата в формате реестра (дд.мм), локальная. */
export function localToday() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(5, 10).split('-').reverse().join('.');
}

/** Последняя записанная итерация в ретро-журнале (0, если журнала нет). */
export function lastRetroIteration(retroText) {
  return Math.max(0, ...[...String(retroText ?? '').matchAll(/^## Итерация (\d+)/gm)].map((m) => Number(m[1])));
}

/** Наблюдения по H: id -> множество итераций (повтор в одной итерации не считается дважды). */
export function observationsOf(cycleText) {
  const obs = new Map();
  for (const m of String(cycleText ?? '').matchAll(/Наблюдение по (H\d+)\s*\(итерация\s+(\d+)\)/g)) {
    if (!obs.has(m[1])) obs.set(m[1], new Set());
    obs.get(m[1]).add(Number(m[2]));
  }
  return obs;
}

const retroSections = (retroText) =>
  String(retroText ?? '')
    .split(/^## Итерация /m)
    .slice(1)
    .map((p) => ({ iter: Number((p.match(/^(\d+)/) || [])[1] || 0), text: p }));

const firstMentionOf = (id, sections) => {
  const iters = sections
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- id гипотезы из реестра
    .filter((s) => new RegExp('\\b' + id + '\\b').test(s.text))
    .map((s) => s.iter)
    .filter(Boolean)
    .sort((a, b) => a - b);
  return iters.length ? iters[0] : null;
};

const explicitDeadlineOf = (r) => {
  const m = [r.deadlineCell, r.status, r.evidence].filter(Boolean).join(' ').match(/дедлайн[^|\d]*(\d+)/i);
  return m ? Number(m[1]) : null;
};

const extensionOf = (r) => {
  const m = [r.status, r.evidence].filter(Boolean).join(' ').match(/нужен ещё замер[^|]*?n\s*=\s*(\d+)/i);
  return m ? Number(m[1]) : null;
};

/**
 * Полный статус реестра на момент iter.
 * Возвращает строки (одна H - один объект) и сводки, которые печатают guard/hypotheses.
 */
export function hypothesisStatus({
  registry = [],
  cycleText = '',
  retroText = '',
  staleAfter = HYPOTHESIS_STALE_AFTER,
  today = localToday(),
  closingIteration = null,
} = {}) {
  const lastIter = lastRetroIteration(retroText);
  // Закрываемая итерация ещё не завершена: тренды судим по состоянию до неё.
  // Если ретро ещё не дописано (lastIter < closingIteration), берём фактическое lastIter.
  const iter = closingIteration === null || closingIteration === undefined
    ? lastIter
    : Math.min(lastIter, Math.max(0, Number(closingIteration) - 1));
  const observations = observationsOf(cycleText);
  const sections = retroSections(retroText);

  const deadlineOf = (r) => {
    const explicit = explicitDeadlineOf(r);
    if (explicit) return explicit;
    const iters = [...(observations.get(r.id) || [])].sort((a, b) => a - b);
    const anchor = iters.length ? iters[iters.length - 1] : firstMentionOf(r.id, sections) ?? iter;
    return anchor + DEADLINE_ROUNDS;
  };

  const rows = registry.map((r) => {
    const iters = [...(observations.get(r.id) || [])].sort((a, b) => a - b);
    const n = iters.length;
    const lastObs = n ? iters[n - 1] : null;
    const idle = lastObs === null || !iter ? null : Math.max(0, iter - lastObs);
    const state = /^ожидает-ci/i.test(String(r.status ?? '').trim())
      ? 'ожидает-ci'
      : !isOpen(r.status)
        ? isVerdict(r.status)
          ? 'вердикт'
          : isClosed(r.status)
            ? 'закрыта'
            : 'прочее'
        : n === 0
          ? r.date === today ? 'новая' : 'мёртвая'
          : idle === null
            ? 'нет данных'
            : idle > staleAfter
              ? 'буксует'
              : 'движется';
    const deadline = r.deadline ?? deadlineOf(r);
    const extension = r.extension ?? extensionOf(r);
    const overdue = isOpen(r.status) && state !== 'ожидает-ci' && iter > deadline && extension === null;
    return { id: r.id, date: r.date, text: r.text, status: r.status, n, lastObs, idle, state, deadline, extension, overdue };
  });

  const byState = (...states) => rows.filter((r) => states.includes(r.state));
  const open = byState('мёртвая', 'буксует', 'движется', 'нет данных', 'новая');
  const byIteration = new Map();
  for (const [id, iters] of observations) {
    for (const it of iters) {
      if (!byIteration.has(it)) byIteration.set(it, new Set());
      byIteration.get(it).add(id);
    }
  }
  return {
    lastIter,
    iter,
    staleAfter,
    today,
    retroText,
    rows,
    open,
    openIds: open.map((r) => r.id),
    moving: byState('движется').map((r) => r.id),
    stuck: byState('буксует').map((r) => r.id),
    dead: byState('мёртвая').map((r) => r.id),
    fresh: byState('новая').map((r) => r.id),
    noData: byState('нет данных').map((r) => r.id),
    waitingCi: byState('ожидает-ci').map((r) => r.id),
    overdue: rows.filter((r) => r.overdue).map((r) => ({ id: r.id, deadline: r.deadline, n: r.n })),
    extended: rows.filter((r) => isOpen(r.status) && r.extension !== null).map((r) => ({ id: r.id, n: r.n, declared: r.extension })),
    verdicts: byState('вердикт').length,
    createdToday: rows.filter((r) => r.date === today).map((r) => r.id),
    observations,
    observationsByIteration: byIteration,
  };
}

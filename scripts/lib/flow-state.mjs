/**
 * k2429: durable-состояние флоу карточки.
 *
 * tmp/flow/<card>.json не коммитится и после перезапуска сессии исчезал - фаза становилась
 * неизвестной, и новая сессия начинала карточку заново. Здесь фаза выводится из долговечных
 * артефактов: колонка карточки на доске + tasks/reviews.jsonl + файл задачи. tmp/flow - кэш:
 * он может уточнить фазу, но не откатить durable-веху (Review/Done не отменяются старым кэшем).
 */

export const PHASES = ['start', 'plan_requested', 'plan_submitted', 'plan_approved', 'implemented', 'review', 'done'];
const RANK = Object.fromEntries(PHASES.map((p, i) => [p, i]));

export function phaseRank(phase) {
  return Number.isInteger(RANK[phase]) ? RANK[phase] : 0;
}

/** Строки reviews.jsonl: битая строка не ломает чтение лога. */
export function parseReviews(text = '') {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try {
      const r = JSON.parse(t);
      if (r && typeof r === 'object') out.push(r);
    } catch {
      continue;
    }
  }
  return out;
}

/** Тело markdown-раздела «## <имя>» до следующего заголовка 1-2 уровня. */
export function sectionBody(text = '', names = []) {
  const lines = String(text).split(/\r?\n/);
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- names - имена секций из констант
  const re = new RegExp('^##\\s*(?:' + names.join('|') + ')(?:\\s|$)', 'i');
  const idx = lines.findIndex((l) => re.test(l));
  if (idx < 0) return '';
  const body = [];
  for (let i = idx + 1; i < lines.length; i++) {
    if (/^#{1,2}\s/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join('\n').trim();
}

/** Что файл задачи говорит о прогрессе: план, отчёт реализации, отмеченные подзадачи. */
export function taskEvidence(text = '') {
  return {
    plan: Boolean(sectionBody(text, ['План', 'План работ'])),
    report: Boolean(sectionBody(text, ['Отчёт', 'Отчет', 'Реализация', 'Результаты'])),
    checked: (String(text).match(/^\s*[-*]\s*\[x\]/gim) || []).length,
  };
}

/**
 * Реконструкция фазы из долговечных артефактов.
 * card - id; boardCard - карточка доски (columnId); reviews - записи reviews.jsonl;
 * taskText - содержимое файла задачи.
 */
export function reconstructFlowState({ card, boardCard = null, reviews = [], taskText = '' } = {}) {
  const column = boardCard?.columnId || '';
  const evidence = [];
  const missing = [];
  const cardReviews = (reviews || []).filter((r) => r && r.card === card);
  const lastApprove = cardReviews.filter((r) => r.verdict === 'approve').pop();
  const lastBlock = cardReviews.filter((r) => r.verdict === 'block').pop();
  const task = taskEvidence(taskText);

  if (column) evidence.push('колонка ' + column);
  if (lastApprove) evidence.push('approve ' + (lastApprove.reviewer || 'ревьюер') + (lastApprove.commit ? ' @' + String(lastApprove.commit).slice(0, 7) : ''));
  if (lastBlock) evidence.push('block ' + (lastBlock.reviewer || 'ревьюер'));
  if (task.plan) evidence.push('план в файле задачи');
  if (task.report) evidence.push('отчёт в файле задачи');
  if (task.checked) evidence.push('отмечено подзадач: ' + task.checked);

  let phase;
  if (column === 'c4' || lastApprove) {
    phase = 'done';
    if (column !== 'c4') missing.push('перевести карточку в Done (node scripts/kanban.mjs done ' + card + ')');
  } else if (column === 'c3' || lastBlock) {
    phase = 'review';
    if (!lastApprove) {
      missing.push('approve-запись в tasks/reviews.jsonl (node scripts/review-record.mjs --card ' + card + ' --reviewer <кто> --verdict approve --commit <sha> --review-dir <снимок>)');
    }
    if (lastBlock) missing.push('переделать замечания block-ревью');
  } else if (column === 'c2') {
    if (task.report) {
      phase = 'implemented';
      missing.push('тесты (node scripts/flow.mjs tests --card ' + card + ' --file <отчёт>)');
    } else {
      phase = 'plan_approved';
      missing.push('отчёт реализации (node scripts/flow.mjs report --card ' + card + ' --file <отчёт>)');
    }
  } else {
    phase = 'start';
    missing.push('план (node scripts/flow.mjs start --card ' + card + ')');
  }

  return {
    card,
    phase,
    source: 'reconstructed',
    column: column || null,
    evidence,
    missing,
    ...(phase === 'start' ? { next: 'флоу не начат: node scripts/flow.mjs start --card ' + card } : {}),
  };
}

/**
 * Кэш уточняет фазу, но не откатывает и не перепрыгивает durable-веху: если кэш старше
 * артефактов - он остаётся в отчёте (cachePhase/note/cacheStale), а фаза берётся из артефактов.
 * cacheStale - кэш противоречит артефактам: вызывающий обязан сказать об этом явно, а не менять
 * фазу молча.
 * Единственная неоднозначная durable-фаза - plan_approved (карточка In Progress): из артефактов
 * не видно, план ещё пишется, сдан или уже тесты; здесь кэш может уточнить подфазу.
 */
export function mergeFlowState(durable, cache = null) {
  if (!cache || !cache.phase) return durable;
  const cacheRank = phaseRank(cache.phase);
  const durableRank = phaseRank(durable.phase);
  if (cacheRank === durableRank) return { ...durable, source: 'cache', cachePhase: cache.phase };
  if (durable.phase === 'plan_approved' && cacheRank >= phaseRank('plan_requested') && cacheRank <= phaseRank('implemented')) {
    return { ...durable, phase: cache.phase, source: 'cache', cachePhase: cache.phase };
  }
  return { ...durable, cacheStale: true, cachePhase: cache.phase, note: 'кэш отстал или противоречит артефактам (' + cache.phase + ') - фаза взята из артефактов' };
}

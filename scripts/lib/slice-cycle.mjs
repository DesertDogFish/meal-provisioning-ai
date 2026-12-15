/**
 * k3946: правила цикла среза - чистые решения без fs и процессов.
 *
 * Зачем отдельный модуль: шаги цикла (коммит среза, финиш замера, снимок, ревью,
 * мерж, Done) принимают решения, которые надо проверять тестами без git и без
 * живого стенда. Здесь только эти решения; исполнение - scripts/slice.mjs.
 *
 * Три правила, которые нельзя держать «в памяти оркестратора»:
 *  - срез коммитится в СВОЮ ветку кодера, никогда в ветку пула;
 *  - мерж идёт только в главном checkout и только в ветку пула;
 *  - approve принимается только из целого снимка ревью и не от автора кода.
 */
export const SLICE_STEPS = ['commit', 'finish', 'snapshot', 'review', 'merge', 'done'];

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
export const shortSha = (sha) => (sha ? String(sha).slice(0, 10) : '?');

/** Один и тот же коммит: полный sha или короткий префикс (как review-readonly). */
export function sameCommit(a, b) {
  const x = String(a ?? '').toLowerCase();
  const y = String(b ?? '').toLowerCase();
  if (!x || !y) return false;
  return x === y || (x.length >= 7 && y.startsWith(x)) || (y.length >= 7 && x.startsWith(y));
}

/** Ветка цикла - pool.branch; разбор пула остаётся у coder-pool.parsePool (вызывающий). */
export function cycleBranch(poolBranch) {
  return clean(poolBranch) || 'main';
}

/** Коммит среза: только в свою ветку, никогда в ветку пула. */
export function commitBranchProblems({ branch = '', poolBranch = 'main' } = {}) {
  const current = clean(branch);
  const target = cycleBranch(poolBranch);
  if (!current) return ['не определена текущая ветка (git branch --show-current): коммит невозможен'];
  if (current === target) {
    return [`в ${target} не коммитим: срез коммитится в СВОЮ ветку кодера (сейчас ${current}) - запусти из worktree кодера`];
  }
  return [];
}

/** Мерж: только в главном checkout и только в ветку пула. */
export function mergeBranchProblems({ branch = '', poolBranch = 'main', inMainCheckout = false } = {}) {
  const current = clean(branch);
  const target = cycleBranch(poolBranch);
  const problems = [];
  if (!inMainCheckout) problems.push('мерж идёт только из главного checkout оркестратора, не из worktree кодера');
  if (!current) problems.push('не определена текущая ветка');
  else if (current !== target) problems.push(`мерж идёт в ${target}, а текущая ветка ${current}: переключись на ${target}`);
  return problems;
}

/** Заголовок коммита среза: Conventional Commits, scope - k-id карточки. */
export function commitMessage({ card = '', type = 'feat', summary = '' } = {}) {
  const types = ['feat', 'fix', 'refactor', 'test', 'docs', 'chore', 'ci', 'perf'];
  const t = types.includes(type) ? type : 'feat';
  const id = clean(card);
  const text = clean(summary) || 'срез';
  return `${t}(${id || 'slice'}): ${text}`;
}

/**
 * Состояние цикла по фактам. Факты добывает slice.mjs из git/доски/журнала ревью;
 * здесь только порядок шагов и что считается сделанным.
 */
export function sliceState(facts = {}) {
  const blocked = facts.blocked ?? {};
  const defs = [
    ['commit', facts.commit, 'коммит среза в ветке кодера'],
    ['finish', facts.finished, 'замер агента закрыт'],
    ['snapshot', facts.snapshotOk, 'снимок ревью цел'],
    ['review', facts.approved, 'approve записан по коммиту среза'],
    ['merge', facts.merged, 'срез в ветке пула'],
    ['done', facts.done, 'карточка в Done и итерация закрыта'],
  ];
  const steps = defs.map(([name, done, reason]) => ({
    name,
    status: done ? 'done' : blocked[name] ? 'blocked' : 'pending',
    reason: done ? reason : blocked[name] || 'нет: ' + reason,
  }));
  return { steps, next: steps.find((s) => s.status !== 'done')?.name ?? null };
}

/** CI: зелёный только по нужному коммиту. isAncestor(a,b) - a предок b (true/false/null). */
export function ciProblems({ head = '', ciStatus = null, isAncestor = () => null } = {}) {
  if (!clean(head)) return ['не определён коммит для сверки CI'];
  if (!ciStatus) return ['CI не проверен: нет tmp/ci-status.json (node scripts/ci-status.mjs)'];
  if (!ciStatus.sha) return ['в статусе CI нет sha: зелёный не доказан'];
  if (ciStatus.red || !/^success$/i.test(String(ciStatus.conclusion ?? ''))) {
    return [`CI не зелёный: ${ciStatus.conclusion ?? 'red'}`];
  }
  if (!sameCommit(ciStatus.sha, head)) {
    const covers = isAncestor(head, ciStatus.sha);
    if (covers !== true) return [`CI зелёный, но по другому коммиту (${shortSha(ciStatus.sha)}), а не по ${shortSha(head)}`];
  }
  return [];
}

/** Approve: только из целого снимка, только по коммиту среза и не от автора кода. */
export function approveProblems({ card = '', commit = '', reviewer = '', snapshot = null, coderStarts = [] } = {}) {
  const problems = [];
  if (!clean(card)) problems.push('нужен --card <id>');
  if (!clean(commit)) problems.push('нужен --commit <sha среза>');
  if (!clean(reviewer)) problems.push('нужен --reviewer <имя>');
  if (!snapshot) {
    problems.push('approve только из снимка ревью: сначала node scripts/slice.mjs snapshot');
  } else if (!snapshot.ok) {
    problems.push(...((snapshot.problems ?? ['снимок ревью не прошёл verify'])).map((p) => 'снимок: ' + p));
  } else if (commit && snapshot.manifest?.commit && !sameCommit(snapshot.manifest.commit, commit)) {
    problems.push(`снимок от коммита ${shortSha(snapshot.manifest.commit)}, а approve по ${shortSha(commit)}`);
  }
  if (coderStarts.some((s) => s && s.card === card && s.agent === reviewer)) {
    problems.push(`${reviewer} кодил ${card}: approve даёт другой поток`);
  }
  return problems;
}

/**
 * Поля метрики из журналов: что есть - берём, чего нет - в missing (slice.mjs оформит --na
 * с причиной, а gates без stage не подменяет).
 */
export function metricFields({ finish = null, stages = [], review = null, start = null } = {}) {
  const gates = (stages ?? []).filter((s) => s && s.name === 'gates').length;
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '' : String(Math.round(Number(v) * 10) / 10));
  const values = {
    't-code': finish ? num(finish.total_min) : '',
    't-review': review?.tReview ? String(review.tReview) : '',
    files: finish && finish.files != null ? String(finish.files) : '',
    lines: finish && finish.lines != null ? String(finish.lines) : '',
    rounds: review?.rounds ? String(review.rounds) : '',
    gates: gates ? String(gates) : '',
    model: start?.model ? String(start.model) : '',
    kind: finish?.task_kind ? String(finish.task_kind) : '',
  };
  const missing = Object.entries(values).filter(([, v]) => !v).map(([k]) => k);
  return { values, missing };
}

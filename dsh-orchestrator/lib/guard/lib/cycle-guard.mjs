/**
 * Правила нового цикла: кодинг → ревью → мерж.
 *
 * Две вещи, которые нельзя держать «в памяти оркестратора»:
 *  - ревью идёт по коммиту кодера из его worktree, а не по незакоммиченному диффу;
 *  - ревьюер не кодит: approve от того, кто сам кодил карточку, не считается.
 *
 * Модуль чистый: проверку «коммит есть» передаёт вызывающий,
 * поэтому правила тестируются без реального репозитория и сети.
 */
import { isLeaseLive } from '../../worktree-lease.mjs';

const problem = (rule, text, fix, card = null) => ({ rule, text, fix, ...(card ? { cards: [card] } : {}) });

/** Ревью: approve только по существующему коммиту и только от того, кто не кодил эту карточку. */
export function reviewProblems({ reviews = [], coderStarts = [], commitExists = () => true, since = null } = {}) {
  const problems = [];
  const seen = new Set();
  for (const r of reviews) {
    if (!r || r.verdict !== 'approve') continue;
    if (since && !(r.at && String(r.at) >= since)) continue; // старые записи не судим задним числом
    const key = String(r.card) + '@' + String(r.commit);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!r.card) {
      problems.push(problem('ревью', 'approve без карточки', 'перезапиши ревью: node scripts/review-record.mjs --card <id> --reviewer <кто> --verdict approve --commit <sha>'));
      continue;
    }
    if (!r.commit) {
      problems.push(problem('ревью', `${r.card}: approve без коммита кодера`, `штатно исправь вердикт: dsh-orchestrator reviews fix --card ${r.card} --event <id> --commit <sha> (id из dsh-orchestrator reviews list --card ${r.card} --json) или удали его: --remove`, r.card));
    } else if (!commitExists(r.commit)) {
      problems.push(problem('ревью', `${r.card}: approve на коммит ${String(r.commit).slice(0, 10)}, которого нет в репозитории`, `кодер должен закоммитить в своём worktree до сдачи в Review; проверь sha и исправь вердикт: dsh-orchestrator reviews fix --card ${r.card} --event <id> --commit <верный sha>`, r.card));
    }
    if (r.reviewer && coderStarts.some((s) => s && s.card === r.card && s.agent === r.reviewer)) {
      problems.push(problem('ревью', `${r.card}: ${r.reviewer} сам кодил карточку и дал approve`, 'approve даёт другой поток: свободный ревьюер или оркестратор (автор кода себя не ревьюит)', r.card));
    }
  }
  return problems;
}

/** Worktree после мержа: карточка в Done, а lease всё ещё живой - worktree не снесён. */
export function worktreeProblems({ leases = [], cards = [], completedColumnId = 'c4', now = new Date() } = {}) {
  const done = new Set((cards ?? []).filter((c) => c && c.columnId === completedColumnId).map((c) => c.id));
  const problems = [];
  for (const l of leases ?? []) {
    if (!l || !l.card || !done.has(l.card) || !isLeaseLive(l, now)) continue;
    problems.push(problem('worktree', `карточка ${l.card} в Done, а worktree ${l.worktree} ещё занят (${l.owner})`, `после мержа сноси worktree: node scripts/worktree.mjs remove ${l.worktree}; node scripts/worktree-lease.mjs release ${l.worktree} --owner ${l.owner}`, l.card));
  }
  return problems;
}

/**
 * Правила нового цикла: кодинг → ревью → мерж → пуш → CI.
 *
 * Три вещи, которые нельзя держать «в памяти оркестратора»:
 *  - ревью идёт по коммиту кодера из его worktree, а не по незакоммиченному диффу;
 *  - ревьюер не кодит: approve от того, кто сам кодил карточку, не считается;
 *  - карточка не закрыта, пока коммит не отправлен в ремоут-ветку и CI по нему не зелёный.
 *
 * Модуль чистый: git-проверки (коммит есть, коммит в ветке) и статус CI передаёт вызывающий,
 * поэтому правила тестируются без реального репозитория и сети.
 */
import { isLeaseLive } from './worktree-lease.mjs';
import { priorityRank } from './process-card.mjs';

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
      problems.push(problem('ревью', `${r.card}: approve без коммита кодера`, `ревью только по коммиту: node scripts/review-record.mjs --card ${r.card} --reviewer <кто> --verdict approve --commit <sha>`, r.card));
    } else if (!commitExists(r.commit)) {
      problems.push(problem('ревью', `${r.card}: approve на коммит ${String(r.commit).slice(0, 10)}, которого нет в репозитории`, 'кодер должен закоммитить в своём worktree до сдачи в Review; проверь sha и перезапиши ревью', r.card));
    }
    if (r.reviewer && coderStarts.some((s) => s && s.card === r.card && s.agent === r.reviewer)) {
      problems.push(problem('ревью', `${r.card}: ${r.reviewer} сам кодил карточку и дал approve`, 'approve даёт другой поток: свободный ревьюер или оркестратор (автор кода себя не ревьюит)', r.card));
    }
  }
  return problems;
}

/**
 * Доставка: Done только после пуша и зелёного CI.
 * deliverySince обязателен: без него правило выключено (карточки до введения правила не судим).
 * isAncestor(a, b) - true/false, a предок b; remoteRefExists(ref) - есть ли ссылка origin/<branch>.
 */
export function deliveryProblems({
  card = null, reviews = [], ciStatus = null, branch = 'main', deliverySince = null,
  commitExists = () => true, isAncestor = () => null, remoteRefExists = () => true,
} = {}) {
  if (!card) return { problems: [], skipped: 'нет карточки' };
  if (!deliverySince) return { problems: [], skipped: 'правило доставки не включено (нет deliverySince)' };
  const completed = String(card.completedAt ?? '');
  if (completed && completed < deliverySince) return { problems: [], skipped: `${card.id} закрыта до ${deliverySince}` };

  const problems = [];
  const approve = reviews.filter((r) => r && r.card === card.id && r.verdict === 'approve').at(-1);
  if (!approve) {
    problems.push(problem('доставка', `${card.id} в Done без approve-ревью с коммитом`, 'сначала ревью и approve: node scripts/review-record.mjs --card ' + card.id + ' --reviewer <кто> --verdict approve --commit <sha>', card.id));
    return { problems, skipped: null };
  }
  if (!approve.commit) {
    problems.push(problem('доставка', `${card.id}: approve без коммита`, 'перезапиши ревью с --commit <sha>', card.id));
  } else if (!commitExists(approve.commit)) {
    problems.push(problem('доставка', `${card.id}: коммит ${String(approve.commit).slice(0, 10)} не найден в репозитории`, 'проверь sha ревью', card.id));
  } else {
    const ref = 'origin/' + branch;
    if (!remoteRefExists(ref)) {
      problems.push(problem('доставка', `${card.id}: пуш не доказан - ветки ${ref} нет`, `сначала пуш: git push origin <ветка> (настрой pool.branch, если ветка другая)`, card.id));
    } else {
      const pushed = isAncestor(approve.commit, ref);
      if (pushed === false) problems.push(problem('доставка', `${card.id}: коммит ${String(approve.commit).slice(0, 10)} не отправлен в ${ref}`, 'запушь принятый коммит (или дождись мержа в ветку) прежде чем закрывать карточку', card.id));
      else if (pushed == null) problems.push(problem('доставка', `${card.id}: пуш не проверен - git не ответил про ${ref}`, 'проверь git: git merge-base --is-ancestor <sha> ' + ref, card.id));
    }
  }
  if (!ciStatus) {
    problems.push(problem('доставка', `${card.id}: CI не доказан - нет tmp/ci-status.json`, 'собери статус: node scripts/ci-status.mjs (нужен GH_TOKEN) или дождись CI', card.id));
  } else if (!ciStatus.sha) {
    problems.push(problem('доставка', `${card.id}: в статусе CI нет sha - зелёный не доказан`, 'пересобери: node scripts/ci-status.mjs', card.id));
  } else if (ciStatus.red || !/^success$/i.test(String(ciStatus.conclusion ?? ''))) {
    problems.push(problem('доставка', `${card.id}: CI не зелёный (${ciStatus.conclusion ?? (ciStatus.red ? 'red' : '?')})`, 'дождись зелёного CI или почини его до закрытия карточки', card.id));
  } else {
    const same = String(ciStatus.sha).toLowerCase() === String(approve.commit).toLowerCase();
    const covers = same ? true : isAncestor(approve.commit, ciStatus.sha);
    if (covers !== true) {
      problems.push(problem('доставка', `${card.id}: CI зелёный, но по другому коммиту (${String(ciStatus.sha).slice(0, 10)})`, 'дождись CI по отправленному коммиту: node scripts/ci-status.mjs', card.id));
    }
  }
  return { problems, skipped: null };
}

/**
 * Обязательное ревью: UI/вёрстка (reviewRequiredForUi) и карточки от reviewMinPriority и выше
 * не закрываются без approve-ревьюера. Правило смотрит только Done и только карточки после since.
 */
export function requiredReviewProblems({
  cards = [], reviews = [], reviewRequiredForUi = true, reviewMinPriority = 'high',
  isUiCard = () => false, since = null, completedColumnId = 'c4',
} = {}) {
  const problems = [];
  const minRank = priorityRank(reviewMinPriority);
  for (const c of cards) {
    if (!c || c.columnId !== completedColumnId) continue;
    if (since && (!c.completedAt || String(c.completedAt) < since)) continue; // без даты закрытия не судим задним числом
    const ui = reviewRequiredForUi && isUiCard(c);
    const prio = minRank >= 0 && priorityRank(c.priority) >= minRank;
    if (!ui && !prio) continue;
    if (reviews.some((r) => r && r.card === c.id && r.verdict === 'approve')) continue;
    const why = ui ? 'UI/вёрстка' : 'критичность ' + (c.priority ?? '?');
    problems.push(problem('ревью', `${c.id}: ${why} - обязателен ревьюер, а approve нет`, `проведи ревью и запиши: node scripts/review-record.mjs --card ${c.id} --reviewer <кто> --verdict approve --commit <sha>`, c.id));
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

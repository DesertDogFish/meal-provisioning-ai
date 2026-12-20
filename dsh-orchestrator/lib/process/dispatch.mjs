/** k2300: единая точка старта задания - spawn-guard ДО отправки сообщения агенту. */
import { liveTimers } from '../guard/rules/timer-journal.mjs';
import { bundleArgs } from '../runtime-paths.mjs';

/** Колонка In Progress: карточка уже в работе - --manual не нужен (k4550). */
export const IN_PROGRESS_COLUMN = 'c2';

/**
 * Решение о старте: отправлять сообщение можно только после зелёного spawn-guard.
 * guardCode 0 - можно; иначе - нельзя, с причиной и подсказкой.
 */
export function dispatchDecision({ guardCode = 1, guardOut = '', card = '', agent = '' } = {}) {
  if (guardCode === 0) return { allowed: true, reason: '' };
  const tail = String(guardOut).split('\n').filter((l) => /✗|запрет|нельзя|нет|НЕ/.test(l)).slice(0, 3).join(' ').slice(0, 300);
  const target = card ? ` на ${card}` : '';
  return { allowed: false, reason: `spawn-guard не пропустил ${agent}${target}${tail ? ': ' + tail : ''} - задание не отправлено` };
}

/**
 * k4553 (P-24): аргументы захвата lease - dispatch берёт его сам, в т.ч. для lite.
 * Карточка передаётся, когда известна: иначе заранее взятый lease той же карточки
 * выглядит чужим. Пустой worktree - захватывать нечего (null).
 */
export function leaseArgs({ worktree = '', agent = '', card = '', forceReason = '' } = {}) {
  if (!worktree) return null;
  const args = bundleArgs('cli/worktree-lease', ['acquire', '--worktree', worktree, '--owner', agent]);
  if (card) args.push('--card', card);
  if (String(forceReason ?? '').trim()) args.push('--force-reason', String(forceReason).trim());
  return args;
}

/**
 * k4579: нужен ли авто-старт замера перед dispatch - открытого замера ЭТОГО агента
 * на ЭТУ карточку нет. Повторный dispatch по той же карточке старт не плодит.
 */
export function timerStartNeeded({ records = [], agent = '', card = '' } = {}) {
  if (!agent || !card) return false;
  const mine = liveTimers(records).started.get(agent);
  return !mine || mine.card !== card;
}

/** k4579: аргументы agent-timer start - одни для dispatch и spawn-slice. */
export function timerStartArgs({ agent = '', card = '', model = '', brief = '', role = 'coder', worktree = '', branch = '' } = {}) {
  const args = bundleArgs('services/agent-timer', ['start', '--agent', agent, '--card', card, '--role', role]);
  if (model) args.push('--model', model);
  if (brief) args.push('--brief', brief);
  if (worktree) args.push('--worktree', worktree);
  if (branch) args.push('--branch', branch);
  return args;
}

/** Сообщение агенту: бриф с инжектом (гипотеза цикла + маркеры правил) + задание одной строкой. */
export function composeMessage({ inject = '', task = '' } = {}) {
  const head = String(inject).trim();
  const body = String(task).trim();
  return [head, body].filter(Boolean).join('\n\n');
}

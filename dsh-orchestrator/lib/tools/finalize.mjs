/**
 * k5968: инструмент finalize_slice - точка запуска авто-финализации среза.
 *
 * Точка триггера выбрана явным инструментом, а не хуком subagent/end: хук не знает
 * ни карточки, ни списка файлов, ни команды тестов, а ошибиться там дороже (мерж в
 * ветку цикла). Один вызов finalize_slice(card) после отчёта кодера заменяет ручную
 * цепочку commit -> tests -> merge -> события -> карточка; хост может позвать его
 * из обработчика завершения сабагента, когда карточка и замер уже известны.
 *
 * Права: user/lead. Агент не финализирует свой срез - это была бы самоприёмка
 * (контракт «кодер только код», k5966).
 */
import { finalizeSlice } from '../services/finalize-slice.mjs';
import { shortSha } from '../process/slice-cycle.mjs';

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;

/** Отказ инструмента: та же форма, что у сервиса (ok:false + код + сообщение). */
const refusal = (code, message, details = {}) => ({ ok: false, code, message, ...details });

/** Карточка в колонке Review или Done: двигать не нужно. */
function columnTitle(store, card) {
  try {
    return String(store.columns?.get?.(card?.columnId)?.title ?? '').trim();
  } catch {
    return '';
  }
}

/** Отчёт о финализации строкой - он уходит в ответ инструмента и комментарий карточки. */
export function finalizeReport(result) {
  if (!result?.ok) {
    return '✗ авто-финализация ' + (result?.card ?? '') + ': ' + (result?.code ?? 'ERROR') + ' - ' + (result?.message ?? '');
  }
  if (result.noop) return '= авто-финализация ' + result.card + ': ' + (result.message ?? 'уже сделано');
  const tests = result.tests ? ' · тесты ' + result.tests.passed + '/' + result.tests.failed : '';
  const merge = result.merge?.commitRef ? ' · merge ' + shortSha(result.merge.commitRef) : '';
  return '✓ авто-финализация ' + result.card + ': commit ' + shortSha(result.commit?.sha) + tests + merge
    + ' · карточка → ' + result.cardOutcome;
}

/**
 * Инструменты финализации над одним store.
 *
 * @param {{store: object, root: string, cwd?: string|null, actor?: 'user'|'lead'|'agent',
 *   agent?: string|null, flow?: object|null, cards?: object|null, now?: Function,
 *   git?: Function, run?: Function}} params
 *   flow - инструменты флоу (flowEvent двигает карточку), cards - инструменты карточки (комментарий-отчёт).
 */
export function createFinalizeTools({
  store, root, cwd = null, actor = 'lead', agent = null,
  flow = null, cards = null, now = () => new Date(), git, run,
} = {}) {
  if (!store || typeof store.cards?.get !== 'function') throw new TypeError('createFinalizeTools.store: нужен открытый store');
  if (typeof root !== 'string' || !root.trim()) throw new TypeError('createFinalizeTools.root: путь проекта обязателен');

  /** Комментарий-отчёт: сбой комментария не отменяет состоявшуюся финализацию. */
  const comment = (card, text) => {
    if (!cards || typeof cards.comment !== 'function') return null;
    try {
      return cards.comment(card, text);
    } catch {
      return null;
    }
  };

  /**
   * Движение карточки по правилам: успех - в Review (Done только штатным закрытием
   * итерации), отказ - карточка остаётся в работе. Идемпотентно: Review/Done не трогаем.
   */
  const moveCard = (card, result) => {
    if (!result.ok || result.cardOutcome !== 'review') return null;
    const row = store.cards.get(card);
    const title = columnTitle(store, row).toLowerCase();
    if (title === 'review' || title === 'done') return { ok: true, moved: false, to: title };
    if (!flow || typeof flow.flowEvent !== 'function') return { ok: false, reason: 'флоу не смонтирован: карточка не передвинута' };
    const event = flow.flowEvent({ card, event: 'accept' });
    return event?.ok
      ? { ok: true, moved: true, from: event.from, to: event.to }
      : { ok: false, reason: event?.reason ?? 'flow_event отказал' };
  };

  const finalize = (args = {}) => {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new TypeError('finalize_slice: аргументы - объект');
    if (!isFilled(args.card)) return refusal('INVALID_ARGUMENT', 'card: непустая строка обязательна');
    if (actor === 'agent') {
      return refusal('FORBIDDEN', 'кодер не финализирует свой срез (самоприёмка): пришли отчёт оркестратору');
    }
    const result = finalizeSlice({
      store, root, card: args.card.trim(), agent: args.agent ?? agent,
      worktree: args.worktree ?? null, cwd,
      files: args.files ?? [], tests: args.tests ?? [],
      message: args.message ?? null,
      merge: args.merge !== false,
      skipTests: args.skipTests === true,
      dryRun: args.dryRun === true,
      verifyCommit: args.verifyCommit === true,
      testTimeoutMin: args.testTimeoutMin,
      actor, now, ...(git ? { git } : {}), ...(run ? { run } : {}),
    });
    const cardMove = moveCard(args.card.trim(), result);
    const report = finalizeReport(result);
    const withReport = {
      ...result,
      report,
      ...(cardMove ? { cardMove } : {}),
    };
    comment(args.card.trim(), report + (cardMove && !cardMove.ok ? ' · карточка не передвинута: ' + cardMove.reason : ''));
    return withReport;
  };

  return Object.freeze({ finalizeSlice: finalize });
}

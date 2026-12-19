/**
 * Брифы карточек (k5868): запись версии брифа в store и чтение.
 *
 * brief_set - новая версия брифа карточки (agent - для кого он написан, по умолчанию
 * вызывающий агент), brief_show - текущая версия, brief_list - вся история. Права как у
 * карточек: писать и читать может любой актор доски, отдельного гейта у брифа нет.
 */

export const ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  BRIEF_NOT_FOUND: 'BRIEF_NOT_FOUND',
});

export class BriefToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BriefToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new BriefToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireArgs = (args, name) => {
  if (!isPlainObject(args)) throw new TypeError(name + ': аргументы - объект');
  return args;
};

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/** Строка store в контракте панели: поля брифа без служебных имён колонок. */
const toRow = (brief) => ({
  id: brief.id,
  card: brief.cardId,
  agent: brief.agent,
  version: brief.version,
  text: brief.text,
  hash: brief.hash,
  createdAt: brief.createdAt,
});

/**
 * Инструменты брифа над одним store.
 *
 * @param {{store: object, agent?: string|null}} params
 *   store - результат openStore (нужны store.briefs и store.cards);
 *   agent - имя вызывающего агента: адресат брифа по умолчанию.
 */
export function createBriefTools({ store, agent = null } = {}) {
  if (!store || typeof store.briefs?.add !== 'function' || typeof store.briefs?.current !== 'function'
    || typeof store.briefs?.list !== 'function' || typeof store.cards?.get !== 'function') {
    throw new TypeError('createBriefTools.store: нужен открытый store с репозиториями briefs и cards (openStore)');
  }
  if (agent !== null) requireText(agent, 'createBriefTools.agent');

  const requireCard = (id) => {
    requireText(id, 'card');
    if (!store.cards.get(id)) fail(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + id + '» не найдена');
    return id;
  };

  /** brief_set: новая версия брифа; version и hash назначает store, а не вызывающий. */
  const briefSet = (args = {}) => {
    const { card, text, agent: target } = requireArgs(args, 'brief_set');
    requireCard(card);
    requireText(text, 'brief_set.text');
    const saved = store.briefs.add({ cardId: card, agent: target === undefined ? agent : target, text });
    return toRow(saved);
  };

  /** brief_show: текущая (последняя) версия брифа карточки. */
  const briefShow = (args = {}) => {
    const { card } = requireArgs(args, 'brief_show');
    const row = store.briefs.current(requireCard(card));
    if (!row) fail(ERROR_CODES.BRIEF_NOT_FOUND, 'у карточки «' + card + '» брифа ещё нет');
    return toRow(row);
  };

  /** brief_list: все версии брифа, новые первыми. */
  const briefList = (args = {}) => {
    const { card } = requireArgs(args, 'brief_list');
    const briefs = store.briefs.list(requireCard(card)).map(toRow);
    return { card, briefs };
  };

  return Object.freeze({ briefSet, briefShow, briefList });
}

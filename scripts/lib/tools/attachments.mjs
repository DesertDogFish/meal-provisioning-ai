// k4859: инструменты вложений (§6.5) - card_attach и card_detach.
// Тонкий слой: файлы и метаданные - в store/attachments.mjs, здесь проверка карточки,
// событие attachment_added и контракт инструмента. Путь на диске наружу не отдаётся.
import {
  AttachmentError, ERROR_CODES, createAttachmentsRepository,
} from '../store/attachments.mjs';
import { ACTORS, RULES_VERSION } from './cards.mjs';

export { AttachmentError, ERROR_CODES };

/** Вид события вложений: attachment_added с id, именем, mime и размером (задача k4859). */
export const EVENT_KIND = Object.freeze({ attachmentAdded: 'attachment_added' });

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/**
 * Инструменты вложений над одним хранилищем.
 *
 * @param {{store: object, root?: string, attachments?: object, actor?: 'user'|'lead'|'agent'|'system',
 *   rulesVersion?: string, agent?: string|null}} params
 *   store - результат openStore; root - корень проекта для .dsh/attachments (по умолчанию главный
 *   checkout); attachments - готовый репозиторий вложений (подмена в тестах); actor - кто вызывает;
 *   rulesVersion - версия правил для событий; agent - имя агента-исполнителя при actor='agent'.
 */
export function createAttachmentTools({
  store, root, attachments = null, actor = 'lead', rulesVersion = RULES_VERSION, agent = null,
} = {}) {
  if (!store || typeof store.cards?.get !== 'function' || typeof store.events?.append !== 'function'
    || typeof store.transaction !== 'function') {
    throw new TypeError('createAttachmentTools.store: нужен открытый store (cards.get, events.append, transaction)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError('createAttachmentTools.actor: один из ' + ACTORS.join(', '));
  requireText(rulesVersion, 'createAttachmentTools.rulesVersion');
  if (agent !== null) requireText(agent, 'createAttachmentTools.agent');
  if (actor === 'agent' && agent === null) {
    throw new TypeError('createAttachmentTools.agent: для actor=agent имя агента обязательно');
  }
  if (attachments !== null && (typeof attachments.add !== 'function' || typeof attachments.get !== 'function'
    || typeof attachments.remove !== 'function')) {
    throw new TypeError('createAttachmentTools.attachments: репозиторий вложений (add, get, remove) или null');
  }
  const repository = attachments ?? createAttachmentsRepository({ store, root });

  const requireCard = (id) => {
    requireText(id, 'id');
    if (!store.cards.get(id)) throw new AttachmentError(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + id + '» не найдена');
    return id;
  };

  const append = (kind, cardId, payload) => store.events.append({
    kind, cardId, agent, actor, rulesVersion, payload,
  });

  /** card_attach({ id, path }): копирует файл и пишет attachment_added одной транзакцией. */
  const attach = (params = {}) => {
    if (!isPlainObject(params)) throw new TypeError('attach: объект { id, path } обязателен');
    const cardId = requireCard(params.id);
    return store.transaction(() => {
      const added = repository.add(cardId, { path: params.path, addedBy: agent ?? actor });
      try {
        append(EVENT_KIND.attachmentAdded, cardId, {
          attachmentId: added.id, name: added.name, mime: added.mime, size: added.size,
        });
      } catch (error) {
        // Событие не записалось - вложение тоже откатываем: файл не должен остаться сиротой.
        repository.remove(added.id);
        throw error;
      }
      return added;
    });
  };

  /** card_detach({ id, attachmentId }): файл и строка удаляются; чужое вложение - отказ. */
  const detach = (params = {}) => {
    if (!isPlainObject(params)) throw new TypeError('detach: объект { id, attachmentId } обязателен');
    const cardId = requireCard(params.id);
    const attachmentId = requireText(params.attachmentId, 'detach.attachmentId');
    const found = repository.get(attachmentId);
    if (!found || found.cardId !== cardId) {
      throw new AttachmentError(ERROR_CODES.ATTACHMENT_NOT_FOUND, 'вложение «' + attachmentId + '» у карточки «' + cardId + '» не найдено');
    }
    return store.transaction(() => {
      const removed = repository.remove(attachmentId);
      if (!removed) {
        throw new AttachmentError(ERROR_CODES.ATTACHMENT_NOT_FOUND, 'вложение «' + attachmentId + '» уже удалено');
      }
      return { id: removed.id, cardId, removed: true };
    });
  };

  return Object.freeze({ attach, detach });
}

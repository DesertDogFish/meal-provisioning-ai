// k4859: вложения оркестратора (§6.5) - метаданные в БД, файлы вне БД.
// Единственный модуль store-слоя, который трогает файловую систему: по §6.5 файлы вложений
// лежат в .dsh/attachments/<cardId>/ рядом с БД, а в SQLite - только метаданные. Наружу
// отдаётся id и непрозрачный URL инструмента: путь на диске не покидает этот модуль.
import fs from 'node:fs';
import path from 'node:path';

import { mainCheckoutRoot } from '../session-files.mjs';
import {
  ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_PER_CARD, ATTACHMENT_MIME_TYPES,
} from './cards.mjs';

export const ATTACHMENTS_DIR_NAME = 'attachments';

/** Расширение -> mime: тот же набор, что принимает схема (§6.5). */
export const MIME_BY_EXTENSION = Object.freeze({
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
});

export const ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  ATTACHMENT_NOT_FOUND: 'ATTACHMENT_NOT_FOUND',
  ATTACHMENT_LIMIT: 'ATTACHMENT_LIMIT',
  ATTACHMENT_TOO_LARGE: 'ATTACHMENT_TOO_LARGE',
  ATTACHMENT_MIME: 'ATTACHMENT_MIME',
  ATTACHMENT_SOURCE: 'ATTACHMENT_SOURCE',
});

export class AttachmentError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AttachmentError';
    this.code = code;
  }
}

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/** Mime по расширению имени: null - расширение неизвестно (решает вызывающий). */
export const mimeOfName = (name) => MIME_BY_EXTENSION[path.extname(String(name ?? '')).toLowerCase()] ?? null;

/** Непрозрачный URL вложения: id вместо пути, резолвит его панель/data-интерфейс плагина. */
export const attachmentUrl = (id) => 'attachment://' + id;

const toView = (row) => (row
  ? {
    id: row.id,
    cardId: row.cardId,
    name: row.name,
    mime: row.mime,
    size: row.size,
    addedBy: row.addedBy,
    addedAt: row.addedAt,
    url: attachmentUrl(row.id),
  }
  : null);

/**
 * Вложения поверх store: файл кладётся в .dsh/attachments/<cardId>/, метаданные - в таблицу.
 *
 * @param {{store: object, root?: string}} params store - результат openStore; root - корень проекта
 *   (по умолчанию главный checkout, как у пути БД): файлы всегда в <root>/.dsh/attachments.
 */
export function createAttachmentsRepository({ store, root } = {}) {
  if (!store || typeof store.cards?.get !== 'function' || typeof store.cards?.addAttachment !== 'function'
    || typeof store.cards?.listAttachments !== 'function' || typeof store.cards?.getAttachment !== 'function'
    || typeof store.cards?.removeAttachment !== 'function') {
    throw new TypeError('createAttachmentsRepository.store: нужен открытый store с репозиторием вложений');
  }
  const projectRoot = path.resolve(root ?? mainCheckoutRoot(process.cwd()));
  const baseDir = path.join(projectRoot, '.dsh', ATTACHMENTS_DIR_NAME);

  /** Файл вложения по relPath из БД: путь обязан остаться внутри каталога вложений. */
  const fileOf = (relPath) => {
    requireText(relPath, 'attachments.relPath');
    const target = path.resolve(projectRoot, relPath);
    const inside = path.relative(baseDir, target);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
      throw new AttachmentError(ERROR_CODES.ATTACHMENT_SOURCE, 'путь вложения вне .dsh/' + ATTACHMENTS_DIR_NAME + ': ' + relPath);
    }
    return target;
  };

  const requireCard = (cardId) => {
    requireText(cardId, 'attachments.cardId');
    if (!store.cards.get(cardId)) throw new AttachmentError(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + cardId + '» не найдена');
    return cardId;
  };

  return Object.freeze({
    /**
     * Скопировать файл в каталог вложений карточки и записать метаданные.
     * Лимиты §6.5 проверяются здесь с понятной ошибкой; схема БД остаётся последней линией.
     */
    add(cardId, { name = null, mime = null, size = null, path: sourcePath, addedBy = 'agent' } = {}) {
      requireCard(cardId);
      requireText(sourcePath, 'attachments.path');
      requireText(addedBy, 'attachments.addedBy');
      const source = path.resolve(sourcePath);
      let stat;
      try {
        stat = fs.statSync(source);
      } catch {
        throw new AttachmentError(ERROR_CODES.ATTACHMENT_SOURCE, 'файл «' + sourcePath + '» не найден');
      }
      if (!stat.isFile()) throw new AttachmentError(ERROR_CODES.ATTACHMENT_SOURCE, '«' + sourcePath + '» - не файл');
      const fileName = name === null || name === undefined ? path.basename(source) : requireText(name, 'attachments.name');
      const mimeType = mime === null || mime === undefined ? mimeOfName(fileName) : mime;
      if (!ATTACHMENT_MIME_TYPES.includes(mimeType)) {
        throw new AttachmentError(ERROR_CODES.ATTACHMENT_MIME, 'mime «' + mimeType + '» не поддерживается: только '
          + ATTACHMENT_MIME_TYPES.map((type) => type.replace('image/', '')).join(', '));
      }
      if (!stat.size) throw new AttachmentError(ERROR_CODES.ATTACHMENT_SOURCE, 'файл «' + sourcePath + '» пуст');
      if (size !== null && size !== undefined && size !== stat.size) {
        throw new AttachmentError(ERROR_CODES.ATTACHMENT_SOURCE, 'size ' + size + ' не совпадает с файлом (' + stat.size + ' байт)');
      }
      if (stat.size > ATTACHMENT_MAX_BYTES) {
        throw new AttachmentError(ERROR_CODES.ATTACHMENT_TOO_LARGE, 'вложение «' + fileName + '» больше лимита '
          + ATTACHMENT_MAX_BYTES + ' байт (' + stat.size + ')');
      }
      if (store.cards.listAttachments(cardId).length >= ATTACHMENT_MAX_PER_CARD) {
        throw new AttachmentError(ERROR_CODES.ATTACHMENT_LIMIT, 'у карточки «' + cardId + '» уже '
          + ATTACHMENT_MAX_PER_CARD + ' вложений - больше нельзя');
      }
      const row = store.cards.addAttachment({ cardId, name: fileName, mime: mimeType, size: stat.size, addedBy });
      const target = fileOf(row.relPath);
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target);
      } catch (error) {
        store.cards.removeAttachment(row.id);
        try { fs.rmSync(target, { force: true }); } catch { /* хвост копии не важнее исходной ошибки */ }
        throw new AttachmentError(ERROR_CODES.ATTACHMENT_SOURCE, 'не удалось сохранить файл вложения: ' + error.message);
      }
      return toView(row);
    },
    list: (cardId) => store.cards.listAttachments(requireText(cardId, 'attachments.cardId')).map(toView),
    get: (id) => toView(store.cards.getAttachment(requireText(id, 'attachments.id'))),
    /**
     * Удаление: строка удаляется, а не помечается (в схеме O.1 нет soft-delete), файл убирается.
     * Возвращает удалённое вложение или null, если его уже нет.
     */
    remove(id) {
      const row = store.cards.getAttachment(requireText(id, 'attachments.id'));
      if (!row) return null;
      const target = fileOf(row.relPath);
      try {
        fs.rmSync(target, { force: true });
      } catch (error) {
        throw new AttachmentError(ERROR_CODES.ATTACHMENT_SOURCE, 'не удалось удалить файл вложения: ' + error.message);
      }
      store.cards.removeAttachment(id);
      return toView(row);
    },
  });
}

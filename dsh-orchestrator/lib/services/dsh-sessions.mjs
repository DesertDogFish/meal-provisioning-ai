// k6010: чтение сохранённых сессий DSH из runtime-хранилища ($DSH_HOME/sessions и архивы).
//
// Сессия DSH - каталог <root>/<workspace-key>/<session-id>/session.v4.jsonl.zstd:
// JSONL-журнал событий, при сжатии хранилища - zstd. CLI плагина работает без хоста DSH,
// поэтому источник тот же, что у хостового session-persistence, - файлы сессии.
//
// Читаем построчно: файл сессии бывает в десятки мегабайт, а нужны заголовок,
// каталог субагентов и события этапов - в память попадает только нужное.
// zstd-файл DSH дописывается кадрами: node zstdDecode читает только первый кадр,
// поэтому кадры разбираются по формату и распаковываются по одному (zstdFrameChunks).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';

/** Имя файла сессии: session[.vN].jsonl[.zstd] - версию формата не разбираем, читаем построчно. */
const SESSION_FILE_RE = /^session(?:\.[\w-]+)*\.jsonl(?:\.zstd)?$/;

/** id сессии без префикса `session-`: каталоги и ссылки в событиях пишут его по-разному. */
export function normalizeSessionId(id) {
  return String(id ?? '').trim().replace(/^session-/, '');
}

/** Корни поиска: штатный $DSH_HOME/sessions плюс явные (архив сессий, другой профиль). */
export function sessionRoots({ dshHome = process.env.DSH_HOME, extra = [] } = {}) {
  const roots = [];
  if (dshHome) roots.push(path.join(dshHome, 'sessions'));
  for (const item of extra ?? []) {
    if (String(item ?? '').trim()) roots.push(path.resolve(String(item)));
  }
  return [...new Set(roots)];
}

/**
 * Все файлы сессий под корнями: [{ sessionId, file }], уникальные по sessionId.
 * Первый корень важнее следующего (живое хранилище раньше архива), порядок стабилен.
 */
export function listSessionFiles({ roots = sessionRoots(), maxDepth = 8 } = {}) {
  const found = new Map();
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < maxDepth) walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile() || !SESSION_FILE_RE.test(entry.name)) continue;
      const sessionId = normalizeSessionId(path.basename(dir));
      if (!sessionId || found.has(sessionId)) continue;
      found.set(sessionId, full);
    }
  };
  for (const root of roots) walk(root, 0);
  return [...found].sort(([a], [b]) => a.localeCompare(b)).map(([sessionId, file]) => ({ sessionId, file }));
}

const ZSTD_MAGIC = 0xfd2fb528;
const readU24 = (buffer, offset) => buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16);
const readU32 = (buffer, offset) => (buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16) | (buffer[offset + 3] << 24)) >>> 0;

/**
 * Конец zstd-кадра, начинающегося с offset, или null, если кадр не помещается в буфер.
 * Заголовок и блоки разбираются по спецификации формата: payload сырого/сжатого блока
 * пропускается целиком, RLE занимает один байт, последний блок помечен в заголовке.
 */
export function zstdFrameEnd(buffer, offset = 0) {
  if (buffer.length - offset < 5 || readU32(buffer, offset) !== ZSTD_MAGIC) return null;
  let at = offset + 4;
  const descriptor = buffer[at];
  at += 1;
  const singleSegment = (descriptor >> 5) & 1;
  const hasChecksum = (descriptor >> 2) & 1;
  const dictFlag = descriptor & 3;
  const contentSizeFlag = descriptor >> 6;
  if (!singleSegment) at += 1;
  at += [0, 1, 2, 4][dictFlag];
  at += contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : [0, 2, 4, 8][contentSizeFlag];
  for (;;) {
    if (at + 3 > buffer.length) return null;
    const header = readU24(buffer, at);
    at += 3;
    const last = header & 1;
    const type = (header >> 1) & 3;
    const size = header >>> 3;
    if (type === 3) return null;
    at += type === 1 ? 1 : size;
    if (at > buffer.length) return null;
    if (last) break;
  }
  if (hasChecksum) at += 4;
  return at <= buffer.length ? at : null;
}

/**
 * Кадры zstd из буфера по одному: DSH дописывает журнал сессии кадрами, а node-декодер
 * читает только первый. Незавершённый хвост (файл пишется прямо сейчас) отбрасывается.
 */
export async function* zstdFrameChunks(buffer) {
  let offset = 0;
  while (offset < buffer.length) {
    const end = zstdFrameEnd(buffer, offset);
    if (end === null) {
      if (offset === 0) yield zlib.zstdDecompressSync(buffer);
      return;
    }
    yield zlib.zstdDecompressSync(buffer.subarray(offset, end));
    offset = end;
  }
}

/**
 * Построчное чтение сессии: onLine может вернуть false, чтобы остановиться раньше.
 * Непустые строки отдаются как есть; ошибка чтения файла пробрасывается вызывающему.
 */
export async function streamSessionLines(file, onLine, { maxBytes = Infinity } = {}) {
  const isZstd = String(file).endsWith('.zstd');
  if (isZstd && typeof zlib.zstdDecompressSync !== 'function') {
    throw new Error('чтение ' + file + ': node без zstd (нужен node >= 22.15)');
  }
  const input = isZstd
    ? Readable.from(zstdFrameChunks(fs.readFileSync(file)))
    : fs.createReadStream(file);
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  let bytes = 0;
  try {
    for await (const line of lines) {
      bytes += Buffer.byteLength(line, 'utf8');
      if (line.trim() && onLine(line) === false) return;
      if (bytes >= maxBytes) return;
    }
  } finally {
    lines.close();
    input.destroy();
  }
}

/** Заголовок сессии (первая строка `type: session`) или null. */
export async function readSessionHeader(file) {
  let header = null;
  await streamSessionLines(file, (line) => {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (event?.type !== 'session') return;
    header = event;
    return false;
  });
  return header;
}

/**
 * Каталог субагентов сессии: subagent/catalog -> Map(childId -> {name, childCreatedAt, label}).
 * Считаются только настоящие события каталога: тот же текст внутри вывода инструмента - не каталог.
 */
export async function readSessionCatalog(file) {
  const catalog = new Map();
  await streamSessionLines(file, (line) => {
    if (!line.includes('"subagent/catalog"')) return;
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (event?.type !== 'subagent/catalog') return;
    const data = event.data ?? {};
    const childId = normalizeSessionId(data.childId);
    if (!childId || typeof data.name !== 'string' || !data.name.trim()) return;
    catalog.set(childId, {
      name: data.name.trim(),
      childCreatedAt: Number.isFinite(data.childCreatedAt) ? data.childCreatedAt : null,
      label: typeof data.label === 'string' ? data.label : null,
    });
  });
  return catalog;
}
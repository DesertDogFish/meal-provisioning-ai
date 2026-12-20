// k6010: чтение сохранённых сессий DSH - заголовок, каталог субагентов, поток строк.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, it } from 'node:test';

import { tempDir } from '../../testlib/temp.mjs';
import {
  listSessionFiles, normalizeSessionId, readSessionCatalog, readSessionHeader, sessionRoots, streamSessionLines, zstdFrameEnd,
} from './dsh-sessions.mjs';

const header = (id, extra = {}) => JSON.stringify({ type: 'session', version: 4, id, createdAt: 1000, cwd: 'D:\\Study\\Code\\meal-provisioning-ai', ...extra });
const catalog = (childId, name) => JSON.stringify({ type: 'subagent/catalog', seq: 3, time: 1100, data: { version: 3, childId, childCreatedAt: 1000, mode: 'continuable', label: 'задача', name } });

/** Файл сессии <root>/<workspace>/<id>/session.v4.jsonl с заданными строками. */
function sessionFile(root, id, lines, { file = 'session.v4.jsonl', workspace = '--workspace--' } = {}) {
  const dir = path.join(root, workspace, id);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, file);
  fs.writeFileSync(target, lines.join('\n') + '\n', 'utf8');
  return target;
}

describe('dsh-sessions', () => {
  it('normalizeSessionId убирает префикс session-', () => {
    assert.equal(normalizeSessionId('session-4c68d778'), '4c68d778');
    assert.equal(normalizeSessionId(' 4c68d778 '), '4c68d778');
    assert.equal(normalizeSessionId(null), '');
  });

  it('sessionRoots: $DSH_HOME/sessions плюс явные корни, без дублей', () => {
    const roots = sessionRoots({ dshHome: 'C:/dsh', extra: ['C:/archive', 'C:/archive', ''] });
    assert.deepEqual(roots, [path.join('C:/dsh', 'sessions'), path.resolve('C:/archive')]);
    assert.deepEqual(sessionRoots({ dshHome: '' }), []);
  });

  it('listSessionFiles находит файлы по корням, уникален по id, первый корень важнее', () => {
    const base = tempDir('sessions-list-');
    const live = path.join(base, 'live');
    const archive = path.join(base, 'archive');
    const liveFile = sessionFile(live, 'session-aaaa', [header('aaaa')]);
    sessionFile(archive, 'aaaa', [header('aaaa', { archived: true })]);
    const zstdFile = sessionFile(live, 'bbbb', [header('bbbb')], { file: 'session.v4.jsonl.zstd' });
    fs.writeFileSync(zstdFile, zlib.zstdCompressSync(Buffer.from([header('bbbb'), ''].join('\n'))));
    sessionFile(live, 'cccc', [header('cccc')], { file: 'not-a-session.jsonl' });

    const found = listSessionFiles({ roots: [live, archive] });
    assert.deepEqual(found.map((item) => item.sessionId), ['aaaa', 'bbbb']);
    assert.equal(found[0].file, liveFile, 'живое хранилище важнее архива');
    assert.equal(found[1].file, zstdFile);
  });

  it('readSessionHeader отдаёт заголовок и останавливается на нём', async () => {
    const root = tempDir('sessions-header-');
    const file = sessionFile(root, 'aaaa', [header('aaaa', { origin: 'subagent' }), catalog('bbbb', 'coder-1')]);
    const read = await readSessionHeader(file);
    assert.equal(read.id, 'aaaa');
    assert.equal(read.origin, 'subagent');
  });

  it('readSessionCatalog собирает subagent/catalog и не путает его с выводом инструмента', async () => {
    const root = tempDir('sessions-catalog-');
    const toolEcho = JSON.stringify({ type: 'tool/ptc-dispatch', seq: 9, time: 1200, data: { name: 'read', content: [{ type: 'text', text: '{"type":"subagent/catalog","data":{"childId":"fake","name":"fake"}}' }] } });
    const file = sessionFile(root, 'parent', [header('parent'), catalog('child-a', 'coder-1'), toolEcho, catalog('child-b', 'review-1')]);
    const read = await readSessionCatalog(file);
    assert.deepEqual([...read.keys()], ['child-a', 'child-b']);
    assert.equal(read.get('child-a').name, 'coder-1');
  });

  it('streamSessionLines: onLine возвращает false - чтение прекращается', async () => {
    const root = tempDir('sessions-stream-');
    const file = sessionFile(root, 'aaaa', [header('aaaa'), catalog('b', 'coder-1'), catalog('c', 'coder-2')]);
    const seen = [];
    await streamSessionLines(file, (line) => { seen.push(line); return seen.length < 2; });
    assert.equal(seen.length, 2);
  });

  it('сжатый zstd файл читается потоком', async (t) => {
    if (typeof zlib.zstdCompressSync !== 'function') { t.skip('node без zstd'); return; }
    const root = tempDir('sessions-zstd-');
    const dir = path.join(root, '--workspace--', 'dddd');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'session.v4.jsonl.zstd');
    fs.writeFileSync(file, zlib.zstdCompressSync(Buffer.from(header('dddd') + '\n' + catalog('eeee', 'coder-z') + '\n')));
    assert.equal((await readSessionHeader(file)).id, 'dddd');
    assert.equal((await readSessionCatalog(file)).get('eeee').name, 'coder-z');
  });

  it('многокадровый zstd читается целиком: DSH дописывает журнал кадрами', async (t) => {
    if (typeof zlib.zstdCompressSync !== 'function') { t.skip('node без zstd'); return; }
    const root = tempDir('sessions-zstd-multi-');
    const dir = path.join(root, '--workspace--', 'ffff');
    fs.mkdirSync(dir, { recursive: true });
    // Кадры: заголовок, каталог и большой ответ инструмента (несколько zstd-блоков).
    const frames = [
      header('ffff') + '\n',
      catalog('gggg', 'coder-multi') + '\n',
      JSON.stringify({ type: 'tool/ptc-dispatch', seq: 9, time: 1300, data: { name: 'read', content: [{ type: 'text', text: 'x'.repeat(300000) }] } }) + '\n',
    ].map((part) => zlib.zstdCompressSync(Buffer.from(part)));
    const file = path.join(dir, 'session.v4.jsonl.zstd');
    fs.writeFileSync(file, Buffer.concat(frames));

    // Границы кадров разбираются по формату, а не по магии внутри сжатых данных.
    const lengths = [];
    let offset = 0;
    while (offset < Buffer.concat(frames).length) {
      const end = zstdFrameEnd(Buffer.concat(frames), offset);
      assert.ok(end > offset);
      lengths.push(end - offset);
      offset = end;
    }
    assert.deepEqual(lengths, frames.map((frame) => frame.length));
    assert.equal((await readSessionHeader(file)).id, 'ffff');
    assert.equal((await readSessionCatalog(file)).get('gggg').name, 'coder-multi');
    let last = null;
    await streamSessionLines(file, (line) => { last = line; });
    assert.match(last, /tool\/ptc-dispatch/);
  });
});
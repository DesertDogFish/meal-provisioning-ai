// k5922: переиспользуемый каталог фикстуры вместо mkdtemp + полной копии на каждый тест.
//
// Один стабильный каталог на тест-файл/процесс в <root>/tmp/test-fixtures/<имя>-<хэш>.
// Первый reset(key, build) строит в нём базу и снимает её в RAM (содержимое + mtime + mode +
// каталоги). Следующие reset того же key возвращают каталог к базе точечно: лишние файлы и
// каталоги удаляются, изменённые/удалённые файлы восстанавливаются, неизменённые не пишутся.
// На выходе процесса каталог удаляется (уборка k5921 стыкуется по месту).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const slots = new Map();
const MTIME_TOLERANCE_MS = 1;

function normalizeRel(rel) {
  return rel.split(path.sep).join('/');
}

function snapshotDir(dir) {
  const files = new Map();
  const dirs = new Set();
  let bytes = 0;

  const walk = (abs, rel) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = rel ? path.join(rel, entry.name) : entry.name;
      const childAbs = path.join(abs, entry.name);
      if (entry.isDirectory()) {
        dirs.add(normalizeRel(childRel));
        walk(childAbs, childRel);
      } else if (entry.isFile()) {
        const st = fs.lstatSync(childAbs);
        const content = fs.readFileSync(childAbs);
        files.set(normalizeRel(childRel), { content, mode: st.mode & 0o777, mtimeMs: st.mtimeMs });
        bytes += content.length;
      }
    }
  };
  walk(dir, '');
  return { files, dirs, bytes };
}

function restoreSnapshot(dir, snap) {
  const stats = { writtenFiles: 0, writtenBytes: 0, removedEntries: 0, unchangedFiles: 0, mtimeRestored: 0 };

  // 1. Собрать текущее дерево: файлы и каталоги (symlink/прочее считаем лишним файлом).
  const diskFiles = new Map();
  const diskDirs = new Set();
  const walkDisk = (abs, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const childRel = rel ? path.join(rel, entry.name) : entry.name;
      const childAbs = path.join(abs, entry.name);
      if (entry.isDirectory()) {
        diskDirs.add(normalizeRel(childRel));
        walkDisk(childAbs, childRel);
      } else {
        diskFiles.set(normalizeRel(childRel), childAbs);
      }
    }
  };
  walkDisk(dir, '');

  // 2. Удалить лишние файлы (включая файлы на месте будущих каталогов) и каталоги.
  for (const [rel, abs] of diskFiles) {
    if (!snap.files.has(rel)) {
      fs.rmSync(abs, { recursive: true, force: true });
      stats.removedEntries += 1;
    }
  }
  const extraDirs = [...diskDirs].filter((rel) => !snap.dirs.has(rel))
    .sort((a, b) => b.split('/').length - a.split('/').length);
  for (const rel of extraDirs) {
    const abs = path.join(dir, rel);
    try {
      fs.rmSync(abs, { recursive: true, force: true });
      stats.removedEntries += 1;
    } catch { /* уже удалён родителем */ }
  }

  // 3. Создать недостающие каталоги базы.
  const dirs = [...snap.dirs].sort((a, b) => a.split('/').length - b.split('/').length);
  fs.mkdirSync(dir, { recursive: true });
  for (const rel of dirs) fs.mkdirSync(path.join(dir, rel), { recursive: true });

  // 4. Восстановить только изменённые/удалённые файлы.
  for (const [rel, entry] of snap.files) {
    const abs = path.join(dir, rel);
    let st = null;
    try {
      st = fs.lstatSync(abs);
    } catch { /* нет файла */ }
    let sameContent = false;
    if (st && st.isFile() && st.size === entry.content.length) {
      const current = fs.readFileSync(abs);
      sameContent = current.length === entry.content.length && current.equals(entry.content);
    }
    if (!st || !st.isFile() || !sameContent) {
      try {
        if (st && st.isDirectory()) fs.rmSync(abs, { recursive: true, force: true });
        else if (st) fs.rmSync(abs, { force: true });
      } catch { /* нечего удалять */ }
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, entry.content, { mode: entry.mode });
      try { fs.chmodSync(abs, entry.mode); } catch { /* Windows */ }
      try { fs.utimesSync(abs, new Date(entry.mtimeMs), new Date(entry.mtimeMs)); } catch { /* ок */ }
      stats.writtenFiles += 1;
      stats.writtenBytes += entry.content.length;
      continue;
    }
    if (Math.abs(st.mtimeMs - entry.mtimeMs) > MTIME_TOLERANCE_MS) {
      try { fs.utimesSync(abs, new Date(entry.mtimeMs), new Date(entry.mtimeMs)); } catch { /* ок */ }
      stats.mtimeRestored += 1;
    }
    stats.unchangedFiles += 1;
  }
  return stats;
}

function slotDir(root, id) {
  const absId = id.startsWith('file:') ? fileURLToPath(id) : id;
  const relId = normalizeRel(path.isAbsolute(absId) ? path.relative(root, absId) : absId);
  const base = path.basename(relId)
    .replace(/\.test\.m?js$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .slice(0, 48) || 'fixture';
  const hash = crypto.createHash('sha1').update(relId).digest('hex').slice(0, 8);
  return { dir: path.join(path.resolve(root), 'tmp', 'test-fixtures', base + '-' + hash), relId };
}

/** Открыть (однократно на root+id) переиспользуемый каталог фикстуры. */
export function openFixtureSlot({ root, id }) {
  const rootAbs = path.resolve(root);
  const key = rootAbs + '::' + id;
  const existing = slots.get(key);
  if (existing) return existing;

  const { dir } = slotDir(rootAbs, id);
  // Фикстура лежит в <root>/tmp/test-fixtures: без потолка git-обнаружение поднимется к
  // родительскому worktree и mainCheckoutRoot вернёт чужой главный checkout вместо фикстуры.
  // Потолок изолирует фикстуру так же, как прежний каталог в %TEMP%; свои .git внутри
  // фикстуры (git init в тестах) продолжают работать.
  const ceiling = path.join(rootAbs, 'tmp', 'test-fixtures');
  const existingCeiling = process.env.GIT_CEILING_DIRECTORIES || '';
  if (!existingCeiling.includes(ceiling)) {
    process.env.GIT_CEILING_DIRECTORIES = existingCeiling ? existingCeiling + path.delimiter + ceiling : ceiling;
  }
  const snapshots = new Map();
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ок */ }
    try { fs.rmdirSync(path.dirname(dir)); } catch { /* не пусто или уже нет */ }
  };
  process.once('exit', cleanup);

  const slot = {
    root: rootAbs,
    dir,
    /**
     * Вернуть каталог к базе key. При первом вызове строит базу через build(dir)
     * и снимает её в RAM; при следующих - diff-reset без перезаписи неизменённых файлов.
     */
    reset(keyName, build) {
      let snap = snapshots.get(keyName);
      if (!snap) {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.mkdirSync(dir, { recursive: true });
        build(dir);
        snap = snapshotDir(dir);
        snapshots.set(keyName, snap);
        return {
          dir, built: true, templateKey: keyName,
          writtenFiles: snap.files.size, writtenBytes: snap.bytes,
          unchangedFiles: 0, removedEntries: 0, mtimeRestored: 0,
        };
      }
      const stats = restoreSnapshot(dir, snap);
      return { dir, built: false, templateKey: keyName, ...stats };
    },
    cleanup,
    get snapshotBytes() {
      return [...snapshots.values()].reduce((sum, s) => sum + s.bytes, 0);
    },
  };
  slots.set(key, slot);
  return slot;
}

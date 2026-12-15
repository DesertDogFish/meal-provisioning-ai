// Тесты одного писателя доски (k3602): блокировка в общем git-каталоге, ретрай EIO,
// транзакционные снимки, доска из главного checkout в worktree, идемпотентность и отсутствие
// ложных «потеряны карточки».
import { execFile, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;
let board = null;
const extraDirs = [];

const GOOD = () => ({
  schemaVersion: 6,
  completedColumnId: 'c4',
  columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }],
  labels: [{ name: 'bug' }],
  cards: [{ id: 'k1', columnId: 'c1', title: 'один', note: 'Задача: tasks/t.md', comments: [], images: [] }],
  activities: [],
});

function copyScripts(target, withKanban = true) {
  fs.mkdirSync(path.join(target, 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'board.mjs'), path.join(target, 'scripts', 'lib', 'board.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'session-files.mjs'), path.join(target, 'scripts', 'lib', 'session-files.mjs'));
  if (withKanban) fs.copyFileSync(path.join(ROOT, 'scripts', 'kanban.mjs'), path.join(target, 'scripts', 'kanban.mjs'));
}

function setup(initial = GOOD()) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bsw-'));
  copyScripts(dir);
  board = path.join(dir, '.dsh-kanban.json');
  fs.writeFileSync(board, JSON.stringify(initial, null, 2) + '\n', 'utf8');
  return board;
}

const read = (p = board) => JSON.parse(fs.readFileSync(p, 'utf8'));

function snippet(target, code, env = board, name = 'snippet') {
  const file = path.join(target, name + '-' + Math.random().toString(36).slice(2) + '.mjs');
  fs.writeFileSync(file, code, 'utf8');
  return execFileSync('node', [file], {
    cwd: target,
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, KANBAN_BOARD_FILE: env ?? '' },
  });
}

function snippetAsync(target, code, env = board, name = 'snippet') {
  const file = path.join(target, name + '-' + Math.random().toString(36).slice(2) + '.mjs');
  fs.writeFileSync(file, code, 'utf8');
  return new Promise((resolve, reject) => {
    execFile('node', [file], { cwd: target, encoding: 'utf8', timeout: 60000, env: { ...process.env, KANBAN_BOARD_FILE: env ?? '' } }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(err) + stdout + stderr));
      else resolve(stdout);
    });
  });
}

function kanban(args, env = board) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/kanban.mjs', ...args], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60000,
      env: { ...process.env, KANBAN_BOARD_FILE: env },
    });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function setupWorktree() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'bsw-wt-'));
  extraDirs.push(base);
  const main = path.join(base, 'main');
  const wt = path.join(base, 'wt');
  fs.mkdirSync(main, { recursive: true });
  copyScripts(main);
  const mainBoard = path.join(main, '.dsh-kanban.json');
  fs.writeFileSync(mainBoard, JSON.stringify(GOOD()), 'utf8');
  git(main, ['init', '-q']);
  git(main, ['config', 'user.email', 't@t']);
  git(main, ['config', 'user.name', 't']);
  git(main, ['add', '-A']);
  git(main, ['commit', '-q', '-m', 'init']);
  git(main, ['worktree', 'add', '-q', wt, '-b', 'wt-test']);
  return { base, main, wt, mainBoard };
}

afterEach(() => {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
  board = null;
  for (const d of extraDirs.splice(0)) {
    try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* git worktree уже мог удалить */ }
  }
});

describe('один писатель: блокировка, ретрай EIO, транзакция', () => {
  it('снимки .bak/.last-good/.txn.json обновляются в той же транзакции', () => {
    setup();
    const original = fs.readFileSync(board, 'utf8');
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
    `);
    expect(read().cards.map((c) => c.id)).toEqual(['k1', 'k2']);
    expect(read(board + '.bak').cards.map((c) => c.id)).toEqual(['k1']);
    expect(fs.readFileSync(board + '.bak', 'utf8')).toBe(original);
    const lastGood = read(board + '.last-good');
    expect(lastGood.revision).toBe(1);
    expect(lastGood.cards.map((c) => c.id)).toEqual(['k1', 'k2']);
    const raw = fs.readFileSync(board, 'utf8');
    const txn = JSON.parse(fs.readFileSync(board + '.txn.json', 'utf8'));
    expect(txn.revision).toBe(1);
    expect(txn.cards).toEqual(['k1', 'k2']);
    expect(txn.hash).toBe(crypto.createHash('sha256').update(raw).digest('hex'));
  });

  it('ошибка мутатора не меняет ни доску, ни снимки', () => {
    setup();
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard(() => {});
    `);
    const before = { b: fs.readFileSync(board, 'utf8'), lg: fs.readFileSync(board + '.last-good', 'utf8'), bak: fs.readFileSync(board + '.bak', 'utf8') };
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      try { withBoard((b) => { b.cards.push({ id: 'k1', columnId: 'c1', title: 'дубль', comments: [] }); }); } catch { /* ожидаемо */ }
    `);
    expect(fs.readFileSync(board, 'utf8')).toBe(before.b);
    expect(fs.readFileSync(board + '.last-good', 'utf8')).toBe(before.lg);
    expect(fs.readFileSync(board + '.bak', 'utf8')).toBe(before.bak);
  });

  it('повтор записи на EIO при rename проходит, временных файлов не остаётся', () => {
    setup();
    const out = snippet(dir, `
      import fs from 'node:fs';
      const real = fs.renameSync;
      let fails = 2;
      fs.renameSync = (from, to) => {
        if (fails-- > 0) { const e = new Error('EIO'); e.code = 'EIO'; throw e; }
        return real(from, to);
      };
      const { withBoard } = await import('./scripts/lib/board.mjs');
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
      console.log('ok');
    `);
    expect(out).toMatch(/ok/);
    expect(read().cards.map((c) => c.id)).toEqual(['k1', 'k2']);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('сбой rename снимка откатывает доску к прежней версии', () => {
    setup();
    const before = fs.readFileSync(board, 'utf8');
    const out = snippet(dir, `
      import fs from 'node:fs';
      const real = fs.renameSync;
      fs.renameSync = (from, to) => {
        if (String(to).endsWith('.last-good')) { const e = new Error('EIO'); e.code = 'EIO'; throw e; }
        return real(from, to);
      };
      const { withBoard } = await import('./scripts/lib/board.mjs');
      try { withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); }); console.log('ЗАПИСАНО'); }
      catch (e) { console.log('ОТКАЗ ' + e.code); }
    `);
    expect(out).toMatch(/ОТКАЗ EIO/);
    expect(fs.readFileSync(board, 'utf8')).toBe(before);
  });
});

describe('worktree: доска из главного checkout, общий замок', () => {
  it('boardPath в linked worktree указывает на доску главного checkout', () => {
    const { main, wt, mainBoard } = setupWorktree();
    const out = snippet(wt, `
      import { boardPath, boardLockPath } from './scripts/lib/board.mjs';
      console.log(JSON.stringify({ board: boardPath(), lock: boardLockPath() }));
    `, null);
    const r = JSON.parse(out);
    expect(path.resolve(r.board)).toBe(path.resolve(mainBoard));
    expect(r.lock).toBe(path.join(main, '.git', 'dsh-kanban.lock'));
  });

  it('запись из worktree обновляет главную доску, локальная копия не блокирует и не теряет карточки', () => {
    const { main, wt, mainBoard } = setupWorktree();
    const localBoard = path.join(wt, '.dsh-kanban.json');
    const localBefore = fs.readFileSync(localBoard, 'utf8');
    snippet(wt, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'из worktree', comments: [] }); });
    `, null);
    expect(read(mainBoard).cards.map((c) => c.id)).toEqual(['k1', 'k2']);
    expect(fs.readFileSync(localBoard, 'utf8')).toBe(localBefore);
    expect(fs.existsSync(path.join(main, '.git', 'dsh-kanban.lock'))).toBe(false);
    expect(fs.existsSync(path.join(main, '.git', 'dsh-kanban.txn.json'))).toBe(true);
  });

  it('параллельные писатели из главного checkout и worktree не теряют карточки', async () => {
    const { main, wt, mainBoard } = setupWorktree();
    const writer = (id) => `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: '${id}', columnId: 'c1', title: '${id}', comments: [] }); });
    `;
    await Promise.all([
      snippetAsync(main, writer('kA'), null, 'wa'),
      snippetAsync(wt, writer('kB'), null, 'wb'),
      snippetAsync(wt, writer('kC'), null, 'wc'),
    ]);
    const ids = read(mainBoard).cards.map((c) => c.id).sort();
    expect(ids).toEqual(['k1', 'kA', 'kB', 'kC']);
    expect(fs.existsSync(path.join(main, '.git', 'dsh-kanban.lock'))).toBe(false);
    expect(read(mainBoard).cards.length).toBe(4);
  });
});

describe('идемпотентность: повтор не создаёт дублей и не двигает ревизию', () => {
  it('kanban comment/done/move повторяются без дублей и лишних ревизий', () => {
    setup();
    expect(kanban(['comment', 'k1', '--text', 'проверено', '--author', 'coder']).code).toBe(0);
    const rev1 = read().revision;
    expect(kanban(['comment', 'k1', '--text', 'проверено', '--author', 'coder']).code).toBe(0);
    expect(read().cards[0].comments.length).toBe(1);
    expect(read().revision).toBe(rev1);

    expect(kanban(['move', 'k1', 'c2']).code).toBe(0);
    const rev2 = read().revision;
    expect(kanban(['move', 'k1', 'c2']).code).toBe(0);
    expect(read().revision).toBe(rev2);

    expect(kanban(['done', 'k1', '--text', 'готово']).code).toBe(0);
    const rev3 = read().revision;
    expect(kanban(['done', 'k1', '--text', 'готово']).code).toBe(0);
    expect(read().cards[0].comments.filter((c) => c.content === 'готово').length).toBe(1);
    expect(read().revision).toBe(rev3);
  });

  it('kanban new с --key повторяется без второй карточки', () => {
    setup();
    const first = kanban(['new', '--title', 'задача', '--key', 'op-1']);
    expect(first.code).toBe(0);
    const id = JSON.parse(first.out).id;
    const rev = read().revision;
    const second = kanban(['new', '--title', 'задача', '--key', 'op-1']);
    expect(second.code).toBe(0);
    expect(JSON.parse(second.out).id).toBe(id);
    expect(read().cards.filter((c) => c.title === 'задача').length).toBe(1);
    expect(read().revision).toBe(rev);
  });

  it('withBoard с одним opKey возвращает сохранённый результат', () => {
    setup();
    const code = `
      import { withBoard } from './scripts/lib/board.mjs';
      const r = withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); return { id: 'k2' }; }, { opKey: 'op-x' });
      console.log(JSON.stringify(r));
    `;
    expect(JSON.parse(snippet(dir, code))).toEqual({ id: 'k2' });
    expect(read().revision).toBe(1);
    expect(JSON.parse(snippet(dir, code))).toEqual({ id: 'k2' });
    expect(read().cards.filter((c) => c.id === 'k2').length).toBe(1);
    expect(read().revision).toBe(1);
  });
});

describe('detectLoss: сверка с транзакцией, без ложных потерь', () => {
  it('старый снимок .last-good не даёт ложной потери, когда в доске есть новые карточки', () => {
    setup();
    const current = GOOD();
    current.revision = 1;
    current.cards.push({ id: 'k9', columnId: 'c1', title: 'новая', comments: [] });
    fs.writeFileSync(board, JSON.stringify(current), 'utf8');
    const stale = GOOD();
    stale.revision = 5;
    stale.cards = [
      { id: 'k2', columnId: 'c1', title: 'старая 1', comments: [] },
      { id: 'k3', columnId: 'c1', title: 'старая 2', comments: [] },
    ];
    fs.writeFileSync(board + '.last-good', JSON.stringify(stale), 'utf8');
    const r = JSON.parse(snippet(dir, `import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(true);
    expect(r.lost).toEqual([]);
  });

  it('регрессия: панель пишет доску без поля revision — это не откат ревизии', () => {
    setup();
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
    `);
    const txn = JSON.parse(fs.readFileSync(board + '.txn.json', 'utf8'));
    expect(typeof txn.contentHash).toBe('string');
    const panel = read();
    delete panel.revision;
    fs.writeFileSync(board, JSON.stringify(panel), 'utf8');
    const r = JSON.parse(snippet(dir, `import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(true);
    expect(r.lost).toEqual([]);
    expect(r.reason).not.toMatch(/перезагрузи панель/);
  });

  it('регрессия: панель добавляет карточку без revision — потеря не выдумывается', () => {
    setup();
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
    `);
    const panel = read();
    delete panel.revision;
    panel.cards.push({ id: 'k3', columnId: 'c1', title: 'три', comments: [] });
    fs.writeFileSync(board, JSON.stringify(panel), 'utf8');
    const r = JSON.parse(snippet(dir, `import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(true);
    expect(r.lost).toEqual([]);
  });

  it('потеря карточки не маскируется добавленной новой (сравнение множеств id)', () => {
    setup();
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
    `);
    const good = read();
    const masked = { ...good, cards: [good.cards[0], { id: 'k3', columnId: 'c1', title: 'новая', comments: [] }] };
    fs.writeFileSync(board, JSON.stringify(masked), 'utf8');
    const r = JSON.parse(snippet(dir, `import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(false);
    expect(r.lost).toEqual(['k2']);
  });

  it('потеря карточки ловится и без revision (revFile === 0 не сравнивается)', () => {
    setup();
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
    `);
    const good = read();
    const rolled = { ...good, revision: 0, cards: [good.cards[0]] };
    fs.writeFileSync(board, JSON.stringify(rolled), 'utf8');
    const r = JSON.parse(snippet(dir, `import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(false);
    expect(r.lost).toEqual(['k2']);
    expect(r.reason).not.toMatch(/перезагрузи панель/);
  });

  it('транзакция ловит откат ревизии при revFile > 0 и потерю карточек', () => {
    setup();
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
      withBoard((b) => { b.cards.push({ id: 'k3', columnId: 'c1', title: 'три', comments: [] }); });
    `);
    const good = read();
    const rolled = { ...good, revision: 1, cards: [good.cards[0], good.cards[1]] };
    fs.writeFileSync(board, JSON.stringify(rolled), 'utf8');
    const r = JSON.parse(snippet(dir, `import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(false);
    expect(r.lost).toEqual(['k3']);
    expect(r.reason).toMatch(/перезагрузи панель/);
  });

  it('правка панели на той же ревизии (удаление карточки) считается согласованной', () => {
    setup();
    snippet(dir, `
      import { withBoard } from './scripts/lib/board.mjs';
      withBoard((b) => { b.cards.push({ id: 'k2', columnId: 'c1', title: 'два', comments: [] }); });
    `);
    const good = read();
    const panel = { ...good, cards: [good.cards[0]] };
    fs.writeFileSync(board, JSON.stringify(panel), 'utf8');
    const r = JSON.parse(snippet(dir, `import { detectLoss } from './scripts/lib/board.mjs'; console.log(JSON.stringify(detectLoss()));`));
    expect(r.ok).toBe(true);
  });
});

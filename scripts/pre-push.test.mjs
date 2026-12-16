// k4373: ворота pre-push «красный CI запрещает пуш, кроме пуша с CI-фиксом».
// Чистые правила - из scripts/lib/ci-status.mjs; exit-коды хука - реальным запуском
// scripts/pre-push.mjs в temp git-репозитории с поддельным tmp/ci-status.json.
// Ветка цикла берётся из scripts/process-config.json, а не из хардкода main.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ciFixCommits, ciRunsUrl, hasCiFixMarker, parsePushRefs, poolBranch, poolPushRefs, prePushDecision,
} from './lib/ci-status.mjs';

const RED = {
  red: true, conclusion: 'failure', jobs: ['Frontend Tests', 'Process Guard'],
  sha: 'a'.repeat(40), at: new Date().toISOString(),
};
const GREEN = { ...RED, red: false, conclusion: 'success', jobs: [] };
const NOW = new Date('2026-12-16T22:00:00Z');

describe('ci-status: ветка цикла из pool-конфига, не хардкод main', () => {
  it('pool.branch из process-config управляет веткой', () => {
    expect(poolBranch({ pool: { branch: 'dev' } })).toBe('dev');
    expect(poolBranch({ pool: { branch: 'trunk' } })).toBe('trunk');
  });

  it('нет настройки - дефолт main', () => {
    expect(poolBranch({})).toBe('main');
  });

  it('адрес статуса CI строится по этой ветке', () => {
    const url = ciRunsUrl('o/r', poolBranch({ pool: { branch: 'dev' } }));
    expect(url).toContain('branch=dev');
    expect(url).not.toContain('branch=main');
  });
});

describe('ci-status: разбор hook-stdin', () => {
  it('четыре поля на строку, мусор пропускается, CRLF не мешает', () => {
    const refs = parsePushRefs('refs/heads/dev 111 refs/heads/dev 222\r\nмусор\n\nrefs/heads/main 333 refs/heads/main 444');
    expect(refs).toHaveLength(2);
    expect(refs[0]).toEqual({ localRef: 'refs/heads/dev', localSha: '111', remoteRef: 'refs/heads/dev', remoteSha: '222' });
  });

  it('судим только ветку цикла: чужие refs и удаления мимо', () => {
    const zeros = '0'.repeat(40);
    const refs = parsePushRefs(`refs/heads/dev a refs/heads/dev b
refs/heads/main c refs/heads/main d
(delete) ${zeros} refs/heads/dev ${zeros}`);
    expect(poolPushRefs(refs, 'dev')).toHaveLength(1);
    expect(poolPushRefs(refs, 'dev')[0].localSha).toBe('a');
    expect(poolPushRefs(refs, 'main')).toHaveLength(1);
  });
});

describe('ci-status: маркер CI-фикса', () => {
  it('ci-red в заголовке или теле, регистр не важен', () => {
    expect(hasCiFixMarker('fix(k4386): ci-red: покрытие')).toBe(true);
    expect(hasCiFixMarker('feat: правка\n\nвезу CI-RED фикс')).toBe(true);
    expect(hasCiFixMarker('fix: обычная правка')).toBe(false);
  });

  it('ciFixCommits отбирает только маркированные', () => {
    const commits = [{ sha: 'a', message: 'ci-red: фикс' }, { sha: 'b', message: 'docs: правка' }];
    expect(ciFixCommits(commits).map((c) => c.sha)).toEqual(['a']);
  });
});

describe('ci-status: решение pre-push', () => {
  const decide = (over = {}) => prePushDecision({ branch: 'dev', remoteSha: RED.sha, now: NOW, ...over });

  it('красный CI по этому коммиту без фикса - блок', () => {
    const d = decide({ status: RED });
    expect(d.block).toBe(true);
    expect(d.reason).toMatch(/Frontend Tests/);
    expect(d.reason).toMatch(/ci-red/);
  });

  it('красный CI с CI-фиксом - пропуск (анти-дедлок)', () => {
    const d = decide({ status: RED, hasCiFix: true });
    expect(d.block).toBe(false);
    expect(d.reason).toMatch(/фикс/);
  });

  it('зелёный, нет статуса, чужой sha, старый статус - не блок', () => {
    expect(decide({ status: GREEN }).block).toBe(false);
    expect(decide({ status: null }).block).toBe(false);
    expect(decide({ status: { ...RED, sha: 'b'.repeat(40) } }).block).toBe(false);
    expect(decide({ status: { ...RED, at: new Date(NOW.getTime() - 25 * 3600 * 1000).toISOString() } }).block).toBe(false);
  });

  it('нет удалённого коммита - судить нечего', () => {
    expect(decide({ status: RED, remoteSha: '0'.repeat(40) }).block).toBe(false);
  });
});

describe('pre-push CLI: exit-коды хука в temp-репозитории', () => {
  const SCRIPT = path.resolve('scripts/pre-push.mjs');
  let dir;

  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const writeStatus = (status) => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'ci-status.json'), JSON.stringify(status), 'utf8');
  };
  const writeConfig = (branch) => {
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'scripts', 'process-config.json'), JSON.stringify({ pool: { branch } }), 'utf8');
  };
  const commit = (message) => {
    fs.appendFileSync(path.join(dir, 'file.txt'), message + '\n');
    git('add', '.');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const run = (refs) => {
    try {
      return { code: 0, out: execFileSync(process.execPath, [SCRIPT], { cwd: dir, input: refs, encoding: 'utf8' }) };
    } catch (e) {
      return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
    }
  };
  const pushLine = (local, remote, branch = 'dev') => `refs/heads/${branch} ${local} refs/heads/${branch} ${remote}`;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pre-push-'));
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'test');
    fs.writeFileSync(path.join(dir, 'file.txt'), 'x\n');
    git('add', '.');
    git('commit', '-q', '-m', 'chore: init');
    git('checkout', '-q', '-b', 'dev');
    writeConfig('dev');
  });

  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('красный CI без фикса: exit 1 и упавшие job-ы в тексте', () => {
    const head = git('rev-parse', 'HEAD');
    writeStatus({ ...RED, sha: head });
    const r = run(pushLine(head, head));
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/Frontend Tests/);
    expect(r.out).toMatch(/ci-red/);
  });

  it('красный CI + коммит ci-red: exit 0', () => {
    const base = git('rev-parse', 'HEAD');
    writeStatus({ ...RED, sha: base });
    const fix = commit('fix(k4373): ci-red: гейт pre-push');
    const r = run(pushLine(fix, base));
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/CI-фикс/);
  });

  it('зелёный статус и отсутствие статуса: exit 0', () => {
    const head = git('rev-parse', 'HEAD');
    writeStatus({ ...GREEN, sha: head });
    expect(run(pushLine(head, head)).code).toBe(0);
    fs.rmSync(path.join(dir, 'tmp', 'ci-status.json'));
    const r = run(pushLine(head, head));
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/не блокирует/);
  });

  it('статус от другого коммита: exit 0 (мягко)', () => {
    const head = git('rev-parse', 'HEAD');
    writeStatus({ ...RED, sha: 'f'.repeat(40) });
    expect(run(pushLine(head, head)).code).toBe(0);
  });

  it('ветка из конфига: пуш main при pool.branch=dev пропускается', () => {
    const head = git('rev-parse', 'HEAD');
    writeStatus({ ...RED, sha: head });
    const r = run(pushLine(head, head, 'main'));
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/не в ветку цикла dev/);
  });

  it('смена pool.branch в конфиге меняет судимую ветку', () => {
    writeConfig('trunk');
    git('checkout', '-q', '-b', 'trunk');
    const head = git('rev-parse', 'HEAD');
    writeStatus({ ...RED, sha: head });
    expect(run(pushLine(head, head, 'main')).code).toBe(0);
    expect(run(pushLine(head, head, 'trunk')).code).toBe(1);
  });
});

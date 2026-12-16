import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LOCK_TTL_MS, canAcquire, lockMessage, lockState, parseLock } from './stand-lock.mjs';

const NOW = new Date('2026-12-12T12:00:00Z').getTime();
const lock = (over = {}) => ({ owner: 'coder-1', at: new Date(NOW - 5 * 60000).toISOString(), reason: 'e2e', ...over });

describe('stand-lock: один стенд на E2E/гейты', () => {
  it('нет файла или мусор - замка нет', () => {
    expect(parseLock(null)).toBeNull();
    expect(parseLock('')).toBeNull();
    expect(parseLock('{oops')).toBeNull();
    expect(parseLock(JSON.stringify(lock())).owner).toBe('coder-1');
  });

  it('состояния: свободен, мой, чужой живой, протухший', () => {
    expect(lockState(null, { now: NOW }).state).toBe('free');
    expect(lockState(lock(), { owner: 'coder-1', now: NOW }).state).toBe('mine');
    expect(lockState(lock(), { owner: 'coder-2', now: NOW })).toMatchObject({ state: 'held', ageMin: 5 });
    const stale = lock({ at: new Date(NOW - LOCK_TTL_MS - 60000).toISOString() });
    expect(lockState(stale, { owner: 'coder-2', now: NOW }).state).toBe('stale');
  });

  it('живой чужой замок не берётся, протухший и свой - берутся', () => {
    expect(canAcquire(lock(), { owner: 'coder-2', now: NOW }).ok).toBe(false);
    expect(canAcquire(lock(), { owner: 'coder-1', now: NOW }).ok).toBe(true);
    expect(canAcquire(lock({ at: new Date(NOW - LOCK_TTL_MS - 1000).toISOString() }), { owner: 'coder-2', now: NOW }).ok).toBe(true);
    expect(canAcquire(null, { now: NOW }).ok).toBe(true);
  });

  it('замок без валидной даты считается протухшим, а не вечным', () => {
    expect(lockState({ owner: 'x', at: 'не дата' }, { owner: 'y', now: NOW }).state).toBe('stale');
  });

  it('сообщение: кто держит, сколько ждали и как освободить', () => {
    const msg = lockMessage(lock(), { ageMin: 5, waitedSec: 60 });
    expect(msg).toMatch(/стенд занят: coder-1/);
    expect(msg).toMatch(/5 мин/);
    expect(msg).toMatch(/ждали 60 с/);
    expect(msg).toMatch(/stand-lock\.mjs release --owner coder-1/);
  });
});

const SCRIPT = fileURLToPath(new URL('./stand-lock.mjs', import.meta.url));

/** CLI в изолированном cwd: LOCK_FILE относительный - реальный замок стенда не трогаем. */
function runCli(dir, args, env = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, AGENT_NAME: '', ...env },
  });
}

describe('stand-lock CLI: --agent - алиас --owner', () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stand-lock-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  const lockFile = () => path.join(dir, 'tmp', 'stand.lock');
  const lockOwner = () => JSON.parse(fs.readFileSync(lockFile(), 'utf8')).owner;

  it('acquire --agent берёт замок с owner=x, release --agent снимает свой', () => {
    const acquired = runCli(dir, ['acquire', '--agent', 'coder-x']);
    expect(acquired.status).toBe(0);
    expect(acquired.stdout).toMatch(/замок стенда взят: coder-x/);
    expect(lockOwner()).toBe('coder-x');

    const released = runCli(dir, ['release', '--agent', 'coder-x']);
    expect(released.status).toBe(0);
    expect(released.stdout).toMatch(/замок снят \(coder-x\)/);
    expect(fs.existsSync(lockFile())).toBe(false);
  });

  it('без --owner и --agent - exit 2 и подсказка про оба флага', () => {
    const res = runCli(dir, ['acquire']);
    expect(res.status).toBe(2);
    expect(res.stderr).toMatch(/--owner/);
    expect(res.stderr).toMatch(/--agent/);
    expect(res.stderr).toMatch(/acquire --owner coder-1/);
    expect(fs.existsSync(lockFile())).toBe(false);
  });

  it('--owner приоритетнее --agent', () => {
    expect(runCli(dir, ['acquire', '--agent', 'agent-x', '--owner', 'owner-y']).status).toBe(0);
    expect(lockOwner()).toBe('owner-y');
  });

  it('AGENT_NAME - фолбэк, когда флагов нет', () => {
    expect(runCli(dir, ['acquire'], { AGENT_NAME: 'coder-env' }).status).toBe(0);
    expect(lockOwner()).toBe('coder-env');
  });
});

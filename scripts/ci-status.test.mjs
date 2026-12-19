// k5843: статус CI - runtime-состояние в store, а не tmp-файл.
// Проверяем: запись/чтение репозитория, видимость из другого процесса, мягкий гейт без статуса
// и разбор ответа GitHub API продюсером (fetchCiStatus/ciStatusFromRun).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ciStatusFromRun, fetchCiStatus } from './ci-status.mjs';
import { readCiStatus } from './lib/ci-status.mjs';
import { prePushDecision } from './lib/ci-status.mjs';
import { openStore } from './lib/store/index.mjs';

const ROOT = process.cwd();
const STATUS = {
  branch: 'dev',
  sha: 'abc1234def',
  red: true,
  conclusion: 'failure',
  jobs: ['Frontend Tests', 'Process Guard'],
  runUrl: 'https://github.com/owner/repo/actions/runs/7',
  at: '2026-12-19T04:00:00.000Z',
};

let dir = null;
const storeFile = () => path.join(dir, '.dsh', 'orchestrator.db');

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-status-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ci_status: runtime-состояние в store', () => {
  it('репозиторий пишет и читает статус по ветке; ветка - ключ', () => {
    const store = openStore({ file: storeFile() });
    try {
      expect(store.ciStatus.get('dev')).toBeNull();
      store.ciStatus.save(STATUS);
      expect(store.ciStatus.get('dev')).toEqual(STATUS);
      store.ciStatus.save({ ...STATUS, branch: 'main', sha: 'fff', red: false, conclusion: 'success', jobs: [] });
      expect(store.ciStatus.get('main')).toMatchObject({ sha: 'fff', red: false, conclusion: 'success' });
      expect(store.ciStatus.get('dev')).toMatchObject({ sha: STATUS.sha, red: true });
    } finally {
      store.close();
    }
  });

  it('запись в одном процессе видна в другом', () => {
    const moduleUrl = pathToFileURL(path.join(ROOT, 'dsh-orchestrator', 'lib', 'store', 'ci-status.mjs')).href;
    const code = `import { writeCiStatus } from ${JSON.stringify(moduleUrl)};
writeCiStatus(${JSON.stringify(STATUS)}, { storeFile: ${JSON.stringify(storeFile())} });`;
    execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
    expect(readCiStatus({ branch: 'dev', storeFile: storeFile() })).toEqual(STATUS);
  });

  it('статуса нет - чтение не создаёт БД и даёт мягкий гейт, как раньше', () => {
    expect(readCiStatus({ branch: 'dev', storeFile: storeFile() })).toBeNull();
    expect(fs.existsSync(storeFile())).toBe(false);
    expect(prePushDecision({ status: null, remoteSha: 'abc1234' }).block).toBe(false);
  });
});

describe('ci-status.mjs: разбор ответа GitHub API', () => {
  it('red только у failure/timed_out, поля гейтов сохраняются', () => {
    const base = { head_sha: 'aaa', status: 'completed', html_url: 'https://example.test/run/1' };
    expect(ciStatusFromRun({ ...base, conclusion: 'failure' }, ['Lint'], { branch: 'dev', at: 't' }))
      .toEqual({ branch: 'dev', red: true, conclusion: 'failure', jobs: ['Lint'], sha: 'aaa', runUrl: 'https://example.test/run/1', at: 't' });
    expect(ciStatusFromRun({ ...base, conclusion: 'timed_out' }, []).red).toBe(true);
    expect(ciStatusFromRun({ ...base, conclusion: 'success' }, []).red).toBe(false);
    expect(ciStatusFromRun({ ...base, conclusion: 'cancelled' }, []).red).toBe(false);
  });

  it('берёт завершённый push-прогон workflow «CI», а не PR и не чужой workflow', async () => {
    const runs = {
      ok: true,
      json: async () => ({
        workflow_runs: [
          { id: 1, name: 'Docker Stack Smoke', event: 'push', status: 'completed', conclusion: 'success', head_sha: 'aaa' },
          { id: 2, name: 'CI', event: 'pull_request', status: 'completed', conclusion: 'failure', head_sha: 'bbb' },
          { id: 3, name: 'CI', event: 'push', status: 'completed', conclusion: 'failure', head_sha: 'ccc', html_url: 'https://example.test/run/3' },
          { id: 4, name: 'CI', event: 'push', status: 'in_progress', conclusion: null, head_sha: 'ddd' },
        ],
      }),
    };
    const jobs = {
      ok: true,
      json: async () => ({ jobs: [{ name: 'Frontend Tests', conclusion: 'failure' }, { name: 'Lint', conclusion: 'success' }] }),
    };
    const fetchImpl = async (url) => (url.includes('/jobs') ? jobs : runs);
    const { status, run } = await fetchCiStatus({
      repo: 'owner/repo', branch: 'dev', token: 't', fetchImpl, now: () => '2026-12-19T05:00:00.000Z',
    });
    expect(run.id).toBe(3);
    expect(status).toEqual({
      branch: 'dev', red: true, conclusion: 'failure', jobs: ['Frontend Tests'], sha: 'ccc',
      runUrl: 'https://example.test/run/3', at: '2026-12-19T05:00:00.000Z',
    });
  });

  it('нет прогонов - внятная ошибка, а не пустой статус', async () => {
    const fetchImpl = async () => ({ ok: true, json: async () => ({ workflow_runs: [] }) });
    await expect(fetchCiStatus({ repo: 'o/r', branch: 'dev', token: 't', fetchImpl })).rejects.toThrow(/нет запусков workflow/);
  });
});

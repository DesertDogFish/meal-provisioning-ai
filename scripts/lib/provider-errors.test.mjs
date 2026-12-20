// k4657: классификатор сбоев провайдера и политика повторов - тесты правила, а не реализации.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './test-fixtures.mjs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MAX_RETRIES,
  RETRY_DELAYS_SEC,
  classifyProviderError,
  failoverModelsEnabled,
  kickMessage,
  openProviderError,
  pickFailoverModel,
  providerErrorRecord,
  providerRecoveredRecord,
  retryPlan,
  summarizeProviderEvents,
} from '../../dsh-orchestrator/lib/process/provider-errors.mjs';

describe('classifyProviderError: статус сильнее текста', () => {
  it('429 - rate_limit, 401/403 - auth, 5xx/408 - server', () => {
    expect(classifyProviderError({ status: 429 })).toBe('rate_limit');
    expect(classifyProviderError({ status: 401 })).toBe('auth');
    expect(classifyProviderError({ status: 403 })).toBe('auth');
    expect(classifyProviderError({ status: 500 })).toBe('server');
    expect(classifyProviderError({ status: 503 })).toBe('server');
    expect(classifyProviderError({ status: 408 })).toBe('server');
    expect(classifyProviderError({ statusCode: '529' })).toBe('server');
    expect(classifyProviderError({ response: { status: 429 } })).toBe('rate_limit');
  });

  it('без статуса разбирает текст: невалидный ключ - auth, лимит - rate_limit, timeout - server', () => {
    expect(classifyProviderError(new Error('Invalid API key'))).toBe('auth');
    expect(classifyProviderError(new Error('401 Unauthorized'))).toBe('auth');
    expect(classifyProviderError(new Error('Too Many Requests'))).toBe('rate_limit');
    expect(classifyProviderError(new Error('rate limit exceeded, retry later'))).toBe('rate_limit');
    expect(classifyProviderError(Object.assign(new Error('request failed'), { code: 'ETIMEDOUT' }))).toBe('server');
    expect(classifyProviderError('connection reset by peer')).toBe('server');
  });

  it('400 с текстом про ключ - auth, пустое/непонятное - unknown', () => {
    expect(classifyProviderError({ status: 400, message: 'invalid api key' })).toBe('auth');
    expect(classifyProviderError({ status: 400, message: 'bad request' })).toBe('unknown');
    expect(classifyProviderError(null)).toBe('unknown');
    expect(classifyProviderError('')).toBe('unknown');
  });
});

describe('retryPlan: 3 повтора 10/30/60, подмена модели только с failoverModels', () => {
  it('задержки по порядку для rate_limit и auth (и server)', () => {
    expect(RETRY_DELAYS_SEC).toEqual([10, 30, 60]);
    expect(retryPlan({ type: 'rate_limit', attempt: 1 })).toMatchObject({ action: 'retry', delaySec: 10 });
    expect(retryPlan({ type: 'auth', attempt: 2 })).toMatchObject({ action: 'retry', delaySec: 30 });
    expect(retryPlan({ type: 'server', attempt: 3 })).toMatchObject({ action: 'retry', delaySec: 60 });
  });

  it('после 3 повторов по умолчанию - остановка с явным сообщением, без подмены модели', () => {
    const plan = retryPlan({ type: 'auth', attempt: MAX_RETRIES + 1 });
    expect(plan.action).toBe('stop');
    expect(plan.delaySec).toBeNull();
    expect(plan.message).toContain('failoverModels=false');
    expect(plan.message).toContain('модель не подменяю');
  });

  it('failoverModels=true - после повторов подмена, а не остановка', () => {
    expect(retryPlan({ type: 'rate_limit', attempt: 4, failoverModels: true }).action).toBe('failover');
    expect(retryPlan({ type: 'auth', attempt: 4, failoverModels: true }).action).toBe('failover');
  });

  it('unknown не повторяем и модель не подменяем даже при failoverModels=true', () => {
    const plan = retryPlan({ type: 'unknown', attempt: 1, failoverModels: true });
    expect(plan.action).toBe('stop');
    expect(plan.delaySec).toBeNull();
  });

  it('настройка failoverModels: строго true, по умолчанию false', () => {
    expect(failoverModelsEnabled({})).toBe(false);
    expect(failoverModelsEnabled({ providers: {} })).toBe(false);
    expect(failoverModelsEnabled({ providers: { failoverModels: 'true' } })).toBe(false);
    expect(failoverModelsEnabled({ providers: { failoverModels: true } })).toBe(true);
  });

  it('pickFailoverModel берёт первую другую модель пула, иначе null', () => {
    expect(pickFailoverModel('a', [{ model: 'a' }, { model: 'b' }])).toBe('b');
    expect(pickFailoverModel('a', ['a'])).toBeNull();
    expect(pickFailoverModel('a', [])).toBeNull();
  });
});

describe('kickMessage: продолжить с места, worktree и коммиты не трогаются', () => {
  it('содержит «продолжи с места», путь worktree и запрет начинать заново', () => {
    const text = kickMessage({ card: 'k4657', worktree: 'D:/wt/coder-2', errorType: 'rate_limit' });
    expect(text).toContain('Продолжи с места');
    expect(text).toContain('не начинай заново');
    expect(text).toContain('D:/wt/coder-2');
    expect(text).toContain('k4657');
  });
});

describe('события журнала и сводка', () => {
  const ts = '2026-12-17T10:00:00.000Z';
  const at = (min) => new Date(Date.parse(ts) + min * 60000).toISOString();

  it('providerErrorRecord фиксирует решение политики, а не только факт', () => {
    const rec = providerErrorRecord({ agent: 'c1', card: 'k1', model: 'm/1', err: { status: 429 }, attempt: 1, ts });
    expect(rec).toMatchObject({
      kind: 'provider-error', event: 'provider_error', agent: 'c1', card: 'k1', model: 'm/1',
      error_type: 'rate_limit', attempt: 1, max_attempts: 3, action: 'retry', delay_sec: 10,
    });
    expect(rec.message).toContain('10 с');
  });

  it('providerRecoveredRecord считает минуты от сбоя', () => {
    const rec = providerRecoveredRecord({ errorRecord: { ts, agent: 'c1', card: 'k1', model: 'm/1', error_type: 'auth' }, ts: at(2.5) });
    expect(rec).toMatchObject({ kind: 'provider-recovered', event: 'provider_recovered', recovery_min: 2.5, error_type: 'auth', from_ts: ts });
  });

  it('openProviderError закрывается движением агента или восстановлением', () => {
    const err = { kind: 'provider-error', ts, agent: 'c1' };
    expect(openProviderError([err], 'c1')).toBe(err);
    expect(openProviderError([err, { kind: 'stage', ts: at(1), agent: 'c1', name: 'implement' }], 'c1')).toBeNull();
    expect(openProviderError([err, { kind: 'provider-recovered', ts: at(1), agent: 'c1' }], 'c1')).toBeNull();
    expect(openProviderError([err, { kind: 'stage', ts: at(1), agent: 'c2' }], 'c1')).toBe(err);
  });

  it('summarizeProviderEvents: по типам/моделям, один всплеск - одно восстановление', () => {
    const records = [
      { kind: 'provider-error', ts, agent: 'c1', model: 'm/1', error_type: 'rate_limit', action: 'retry' },
      { kind: 'provider-error', ts: at(0.2), agent: 'c1', model: 'm/1', error_type: 'rate_limit', action: 'stop' },
      { kind: 'stage', ts: at(3), agent: 'c1', name: 'implement' },
      { kind: 'provider-error', ts: at(5), agent: 'c2', model: 'm/2', error_type: 'auth', action: 'stop' },
    ];
    const sum = summarizeProviderEvents(records);
    expect(sum.total).toBe(3);
    expect(sum.byType).toEqual({ rate_limit: 2, auth: 1 });
    expect(sum.byModel).toEqual({ 'm/1': 2, 'm/2': 1 });
    expect(sum.byAction).toEqual({ retry: 1, stop: 2 });
    expect(sum.recovered).toBe(1);
    expect(sum.avgRecoveryMin).toBe(2.8);
    expect(sum.unrecovered).toBe(1);
  });
});

describe('agent-timer: событие provider_error не закрывает замер', () => {
  let dir = null;
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });
  const makeProject = () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'provider-errors-'));
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    copyScriptsFixture(dir, ['agent-timer.mjs', 'blocked-reasons.mjs', 'mode-guard.mjs', 'process-budget.mjs']);
    return dir;
  };
  const run = (args) => spawnSync('node', ['scripts/agent-timer.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  const records = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8')
    .split('\n').filter(Boolean).map((l) => JSON.parse(l));

  it('429: запись retry в журнале, finish не пишется, exit 0', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--complexity', '2']);
    const res = run(['provider-error', '--agent', 'c1', '--card', 'k1', '--model', 'm/1', '--status', '429', '--attempt', '1']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('rate_limit');
    expect(res.stdout).toContain('через 10 с');
    const all = records();
    expect(all.filter((r) => r.kind === 'finish')).toHaveLength(0);
    expect(all.find((r) => r.kind === 'provider-error')).toMatchObject({ error_type: 'rate_limit', action: 'retry', delay_sec: 10, agent: 'c1' });
  });

  it('4-я попытка без failoverModels: остановка с сообщением, замер всё ещё открыт', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--complexity', '2']);
    const res = run(['provider-error', '--agent', 'c1', '--card', 'k1', '--error', 'Invalid API key', '--attempt', '4']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('модель не подменяю');
    const all = records();
    expect(all.find((r) => r.kind === 'provider-error')).toMatchObject({ error_type: 'auth', action: 'stop' });
    expect(all.filter((r) => r.kind === 'finish')).toHaveLength(0);
  });

  it('provider-recovered закрывает всплеск и пишет время восстановления', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--complexity', '2']);
    run(['provider-error', '--agent', 'c1', '--card', 'k1', '--status', '429']);
    const res = run(['provider-recovered', '--agent', 'c1']);
    expect(res.status).toBe(0);
    expect(records().find((r) => r.kind === 'provider-recovered')).toMatchObject({ agent: 'c1', error_type: 'rate_limit' });
  });
});

describe('spawn-slice: пересоздание после сбоя провайдера', () => {
  let wt = null;
  afterEach(() => {
    if (wt) fs.rmSync(wt, { recursive: true, force: true });
    wt = null;
  });
  const writeStub = (name, body) => fs.writeFileSync(path.join(wt, 'scripts', name), body, 'utf8');
  const nl = 'String.fromCharCode(10)';

  function makeProject({ failoverModels = false } = {}) {
    wt = fs.mkdtempSync(path.join(os.tmpdir(), 'provider-spawn-'));
    fs.mkdirSync(path.join(wt, 'tasks'), { recursive: true });
    copyScriptsFixture(wt, ['spawn-slice.mjs']);
    writeStub('brief.mjs', `import fs from 'node:fs';
const argv = process.argv.slice(2);
const get = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : ''; };
fs.mkdirSync('tmp', { recursive: true });
fs.writeFileSync(get('out'), ['# Бриф', 'Гипотеза цикла: H1', ''].join(${nl}));
`);
    writeStub('agent-timer.mjs', `import fs from 'node:fs';
const argv = process.argv.slice(2);
const cmd = argv[0];
const get = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : ''; };
fs.mkdirSync('tasks', { recursive: true });
if (cmd === 'provider-recovered') fs.appendFileSync('tasks/metrics-raw.jsonl', JSON.stringify({ kind: 'provider-recovered', agent: get('agent'), card: get('card') }) + ${nl});
else fs.appendFileSync('tasks/metrics-raw.jsonl', JSON.stringify({ kind: 'start', agent: get('agent'), card: get('card'), model: get('model'), role: get('role'), brief: get('brief') }) + ${nl});
`);
    writeStub('spawn-guard.mjs', "console.log('запуск разрешён'); process.exit(0);");
    writeStub('dispatch.mjs', `import fs from 'node:fs';
const argv = process.argv.slice(2);
const get = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : ''; };
fs.mkdirSync('tmp', { recursive: true });
fs.writeFileSync('tmp/dispatch-' + get('agent') + '.json', JSON.stringify({ agent: get('agent'), card: get('card') }));
console.log('PROMPT для ' + get('agent'));
`);
    writeStub('worktree-lease.mjs', `import fs from 'node:fs';
fs.mkdirSync('tmp', { recursive: true });
fs.appendFileSync('tmp/lease-calls.log', process.argv.slice(2).join(' ') + ${nl});
`);
    writeStub('worktree.mjs', `import fs from 'node:fs';
fs.mkdirSync('tmp', { recursive: true });
fs.appendFileSync('tmp/worktree-calls.log', process.argv.slice(2).join(' ') + ${nl});
`);
    fs.writeFileSync(path.join(wt, 'scripts', 'process-config.json'), JSON.stringify({
      agents: { maxSessionMinutes: 60 },
      providers: { failoverModels },
      pool: { models: [{ model: 'test/model', count: 1 }, { model: 'other/model', count: 1 }] },
    }));
    const old = new Date(Date.now() - 90 * 60000).toISOString();
    fs.writeFileSync(path.join(wt, 'tasks', 'metrics-raw.jsonl'), [
      { kind: 'start', ts: old, agent: 'coder-x', card: 'k0', model: 'test/model' },
      { kind: 'provider-error', ts: old, agent: 'coder-x', card: 'k0', model: 'test/model', error_type: 'rate_limit', action: 'stop' },
    ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
  const runSpawn = () => spawnSync(process.execPath, [path.join(wt, 'scripts', 'spawn-slice.mjs'), '--agent', 'coder-x', '--card', 'k1', '--model', 'test/model', '--worktree', 'D:/wt/x', '--json'], { cwd: wt, encoding: 'utf8' });
  const journal = () => fs.readFileSync(path.join(wt, 'tasks', 'metrics-raw.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

  it('failoverModels=false: пинок и восстановление, модель та же, worktree переиспользован', () => {
    makeProject();
    const res = runSpawn();
    expect(res.status).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out.agent).toBe('coder-x-2');
    expect(out.kick).toContain('Продолжи с места');
    expect(res.stderr).toContain('не подменяю');
    expect(fs.readFileSync(path.join(wt, 'tmp', 'task-coder-x-2.md'), 'utf8')).toContain('Продолжи с места');
    const all = journal();
    expect(all.filter((r) => r.kind === 'provider-recovered')).toHaveLength(1);
    expect(all.find((r) => r.kind === 'start' && r.agent === 'coder-x-2')).toMatchObject({ model: 'test/model' });
    expect(fs.readFileSync(path.join(wt, 'tmp', 'lease-calls.log'), 'utf8')).toContain('acquire --worktree D:/wt/x --owner coder-x-2 --card k1');
    expect(fs.readFileSync(path.join(wt, 'tmp', 'worktree-calls.log'), 'utf8').trim()).toBe('sync x');
  });

  it('failoverModels=true: модель подменяется на другую из пула', () => {
    makeProject({ failoverModels: true });
    const res = runSpawn();
    expect(res.status).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out.agent).toBe('coder-x-2');
    expect(out.model).toBe('other/model');
    expect(res.stderr).toContain('заменена на other/model');
    expect(journal().find((r) => r.kind === 'start' && r.agent === 'coder-x-2')).toMatchObject({ model: 'other/model' });
  });
});

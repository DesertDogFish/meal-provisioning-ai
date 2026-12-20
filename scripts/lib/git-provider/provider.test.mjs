// k4732: контракт GitProvider (§12.5) на фейковом fetch - правило статусов, деградация и manual.
import { describe, expect, it } from 'vitest';

import {
  CI_STATUS,
  ProviderError,
  assertProvider,
  ciEventFor,
  ciPanelLine,
  ciResult,
  classifyJobs,
  waitForCi,
} from '../../../dsh-orchestrator/lib/git-provider/provider.mjs';
import {
  GITHUB_TOKEN_SETTING,
  checkRunsPath,
  createGithubProvider,
  githubHttpError,
  parsePrUrl,
} from '../../../dsh-orchestrator/lib/git-provider/github.mjs';
import { createManualProvider } from '../../../dsh-orchestrator/lib/git-provider/manual.mjs';
import { createGitProvider, gitProviderMode, resolveGitProvider } from '../../../dsh-orchestrator/lib/git-provider/factory.mjs';

/* ---------- фейки: fetch, settings, ответы GitHub ---------- */

const settingsWith = (values = {}) => ({
  get: (key, fallback = null) => (Object.prototype.hasOwnProperty.call(values, key) ? values[key] : fallback),
});

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
});

const fetchQueue = (responses) => {
  const calls = [];
  const queue = [...responses];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (!queue.length) throw new Error('неожиданный запрос ' + url);
    const next = queue.shift();
    return typeof next === 'function' ? next(url, init) : next;
  };
  return { fetchImpl, calls };
};

const checkRun = (name, conclusion, status = 'completed', extra = {}) => ({
  name,
  status,
  conclusion,
  html_url: 'https://github.com/o/r/actions/' + name,
  head_sha: 'sha-1',
  ...extra,
});

const checkRuns = (...runs) => ({ total_count: runs.length, check_runs: runs });

const githubWith = (responses, { values = { [GITHUB_TOKEN_SETTING]: 'tok' }, repo = 'o/r', timeoutMs } = {}) => {
  const { fetchImpl, calls } = fetchQueue(responses);
  const provider = createGithubProvider({ settings: settingsWith(values), repo, fetchImpl, timeoutMs });
  return { provider, calls };
};

/* ---------- правило статусов по job-ам ---------- */

describe('classifyJobs: красный = хоть один job не success', () => {
  it('все success - green', () => {
    expect(classifyJobs([checkRun('build', 'success'), checkRun('lint', 'success')]).status).toBe(CI_STATUS.GREEN);
  });

  it('один failure среди success - red (красный важнее остального)', () => {
    expect(classifyJobs([checkRun('build', 'success'), checkRun('test', 'failure')]).status).toBe(CI_STATUS.RED);
  });

  it('failure при идущем job - всё равно red, «идёт» не перекрывает красный', () => {
    const result = classifyJobs([checkRun('test', 'failure'), checkRun('e2e', null, 'in_progress')]);
    expect(result.status).toBe(CI_STATUS.RED);
  });

  it('cancelled/timed_out/action_required - тоже red', () => {
    for (const conclusion of ['cancelled', 'timed_out', 'action_required']) {
      expect(classifyJobs([checkRun('j', conclusion)]).status).toBe(CI_STATUS.RED);
    }
  });

  it('cancelled среди успешных - red, pending красный не перекрывает', () => {
    expect(classifyJobs([checkRun('build', 'success'), checkRun('e2e', 'cancelled')]).status).toBe(CI_STATUS.RED);
    expect(classifyJobs([checkRun('e2e', 'cancelled'), checkRun('build', null, 'in_progress')]).status).toBe(CI_STATUS.RED);
  });

  it('идущий job без conclusion - pending', () => {
    expect(classifyJobs([checkRun('build', null, 'in_progress')]).status).toBe(CI_STATUS.PENDING);
  });

  it('neutral и skipped не красные: green, когда всё завершено', () => {
    const result = classifyJobs([checkRun('build', 'success'), checkRun('docs', 'skipped'), checkRun('x', 'neutral')]);
    expect(result.status).toBe(CI_STATUS.GREEN);
  });

  it('пустой список - unknown', () => {
    const result = classifyJobs([]);
    expect(result.status).toBe(CI_STATUS.UNKNOWN);
    expect(result.reason).toMatch(/нет ни одного job/);
  });
});

describe('ciResult / ciEventFor / ciPanelLine: P-3 - unknown не зелёный', () => {
  it('ciResult нормализует поля и отвергает статус вне enum', () => {
    const result = ciResult({ status: 'green', sha: 'abc', jobs: [{ name: 'build', conclusion: 'success' }] });
    expect(result).toMatchObject({ status: 'green', sha: 'abc', runUrl: null, reason: null });
    expect(result.jobs[0]).toEqual({ name: 'build', status: null, conclusion: 'success', url: null });
    expect(() => ciResult({ status: 'blue' })).toThrow(TypeError);
  });

  it('ci_green пишется только для green; red - ci_red; pending/unknown - ничего', () => {
    expect(ciEventFor({ status: 'green' })).toBe('ci_green');
    expect(ciEventFor({ status: 'red' })).toBe('ci_red');
    expect(ciEventFor({ status: 'pending' })).toBeNull();
    expect(ciEventFor({ status: 'unknown' })).toBeNull();
    expect(ciEventFor(null)).toBeNull();
  });

  it('панель: unknown - ровно «CI не проверен», остальные - честные строки', () => {
    expect(ciPanelLine({ status: 'unknown' })).toBe('CI не проверен');
    expect(ciPanelLine({ status: 'green' })).toBe('CI зелёный');
    expect(ciPanelLine({ status: 'red' })).toBe('CI красный');
    expect(ciPanelLine({ status: 'pending' })).toBe('CI идёт проверка');
  });

  it('assertProvider требует все четыре метода контракта', () => {
    const full = { getBranchCi() {}, getPrCi() {}, createPr() {}, mergePr() {} };
    expect(assertProvider(full)).toBe(full);
    expect(() => assertProvider({ getBranchCi() {} })).toThrow(/getPrCi, createPr, mergePr/);
    expect(() => assertProvider(null)).toThrow(/объект/);
  });
});

/* ---------- GitHub на фейковом fetch ---------- */

describe('github: getBranchCi', () => {
  it('читает токен из settings и отдаёт green с sha и runUrl', async () => {
    const { provider, calls } = githubWith([
      jsonResponse(checkRuns(checkRun('build', 'success', 'completed', { details_url: 'https://github.com/o/r/actions/runs/1' }))),
    ]);
    const result = await provider.getBranchCi('dev');
    expect(result).toMatchObject({ status: 'green', sha: 'sha-1', runUrl: 'https://github.com/o/r/actions/runs/1' });
    expect(calls[0].url).toBe('https://api.github.com' + checkRunsPath('o/r', 'dev'));
    expect(calls[0].init.headers.Authorization).toBe('Bearer tok');
    expect(calls[0].init.method).toBe('GET');
  });

  it('один failure в jobs - red', async () => {
    const { provider } = githubWith([jsonResponse(checkRuns(checkRun('build', 'success'), checkRun('test', 'failure')))]);
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('red');
    expect(result.jobs).toHaveLength(2);
  });

  it('без токена - unknown и запроса нет (не зелёный)', async () => {
    const { provider, calls } = githubWith([], { values: {} });
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/нет токена/);
    expect(calls).toHaveLength(0);
  });

  it('без repo - unknown с понятной причиной', async () => {
    const { provider, calls } = githubWith([], { repo: '' });
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/репозиторий не задан/);
    expect(calls).toHaveLength(0);
  });

  it('401 - unknown с текстом про токен', async () => {
    const { provider } = githubWith([jsonResponse({ message: 'Bad credentials' }, 401)]);
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/401/);
    expect(result.reason).toMatch(/git\.token/);
  });

  it('403 rate limit - unknown с текстом про лимит', async () => {
    const { provider } = githubWith([jsonResponse({ message: 'API rate limit exceeded' }, 403)]);
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/лимит/);
  });

  it('403 без rate limit - forbidden', async () => {
    const { provider } = githubWith([jsonResponse({ message: 'Resource not accessible' }, 403)]);
    const result = await provider.getBranchCi('dev');
    expect(result.reason).toMatch(/доступ запрещён/);
  });

  it('404 - unknown с путём', async () => {
    const { provider } = githubWith([jsonResponse({ message: 'Not Found' }, 404)]);
    const result = await provider.getBranchCi('dev');
    expect(result.reason).toMatch(/404/);
    expect(result.reason).toMatch(/репозиторий\/ветку\/ПР/);
  });

  it('429 - unknown про слишком много запросов', async () => {
    const { provider } = githubWith([jsonResponse({ message: 'too many' }, 429)]);
    const result = await provider.getBranchCi('dev');
    expect(result.reason).toMatch(/429/);
  });

  it('сеть упала - unknown, а не исключение', async () => {
    const { provider } = githubWith([async () => { throw new Error('ECONNREFUSED'); }]);
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/недоступен/);
  });

  it('пустые check_runs - unknown', async () => {
    const { provider } = githubWith([jsonResponse(checkRuns())]);
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
  });

  it('таймаут запроса - unknown про отсутствие ответа', async () => {
    const hanging = (url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
    const { provider } = githubWith([hanging], { timeoutMs: 10 });
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/не ответил/);
  });

  it('пустая ветка - unknown без запроса', async () => {
    const { provider, calls } = githubWith([]);
    const result = await provider.getBranchCi('  ');
    expect(result.status).toBe('unknown');
    expect(calls).toHaveLength(0);
  });

  it('нечитаемый JSON ответа - unknown, а не падение', async () => {
    const { provider } = githubWith([{ ok: true, status: 200, text: async () => 'не json' }]);
    expect((await provider.getBranchCi('dev')).status).toBe('unknown');
  });

  it('без fetch - unknown с причиной CONFIG', async () => {
    const provider = createGithubProvider({
      settings: settingsWith({ [GITHUB_TOKEN_SETTING]: 'tok' }), repo: 'o/r', fetchImpl: null,
    });
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/fetch/);
  });
});

describe('github: getPrCi', () => {
  it('по адресу ПР берёт head sha и проверки этого sha', async () => {
    const { provider, calls } = githubWith([
      jsonResponse({ head: { sha: 'pr-sha' } }),
      jsonResponse(checkRuns(checkRun('pr-check', 'success', 'completed', { head_sha: 'pr-sha' }))),
    ]);
    const result = await provider.getPrCi('https://github.com/o/r/pull/7');
    expect(result).toMatchObject({ status: 'green', sha: 'pr-sha' });
    expect(calls[0].url).toBe('https://api.github.com/repos/o/r/pulls/7');
    expect(calls[1].url).toBe('https://api.github.com' + checkRunsPath('o/r', 'pr-sha'));
  });

  it('кривой адрес - unknown с подсказкой формата', async () => {
    const { provider, calls } = githubWith([]);
    const result = await provider.getPrCi('https://example.com/o/r/pull/7');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/github\.com/);
    expect(calls).toHaveLength(0);
  });

  it('ПР без head sha - unknown', async () => {
    const { provider } = githubWith([jsonResponse({ head: {} })]);
    const result = await provider.getPrCi('https://github.com/o/r/pull/7');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/head sha/);
  });
});

describe('github: createPr / mergePr', () => {
  it('createPr шлёт POST с head/base/title/body и отдаёт url', async () => {
    const { provider, calls } = githubWith([jsonResponse({ html_url: 'https://github.com/o/r/pull/8', number: 8 }, 201)]);
    const result = await provider.createPr({ from: 'release-1', to: 'main', title: 'Release 1', body: 'тело' });
    expect(result).toEqual({ url: 'https://github.com/o/r/pull/8' });
    expect(calls[0].url).toBe('https://api.github.com/repos/o/r/pulls');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(calls[0].init.body)).toEqual({ head: 'release-1', base: 'main', title: 'Release 1', body: 'тело' });
  });

  it('createPr без repo - понятная ошибка CONFIG', async () => {
    const { provider } = githubWith([], { repo: '' });
    await expect(provider.createPr({ from: 'a', to: 'b' })).rejects.toMatchObject({ code: 'CONFIG' });
  });

  it('createPr 422 - ProviderError VALIDATION с текстом GitHub', async () => {
    const { provider } = githubWith([jsonResponse({ message: 'A pull request already exists' }, 422)]);
    await expect(provider.createPr({ from: 'a', to: 'b' })).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('mergePr шлёт PUT и отдаёт merged=true', async () => {
    const { provider, calls } = githubWith([jsonResponse({ merged: true, message: 'Pull Request successfully merged' })]);
    const result = await provider.mergePr('https://github.com/o/r/pull/8');
    expect(result).toEqual({ merged: true });
    expect(calls[0].url).toBe('https://api.github.com/repos/o/r/pulls/8/merge');
    expect(calls[0].init.method).toBe('PUT');
  });

  it('mergePr 405 - ProviderError VALIDATION (конфликт или проверки)', async () => {
    const { provider } = githubWith([jsonResponse({ message: 'Pull Request is not mergeable' }, 405)]);
    await expect(provider.mergePr('https://github.com/o/r/pull/8')).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('токен не принимается аргументом - только settings', () => {
    expect(() => createGithubProvider({ settings: settingsWith({}), repo: 'o/r', token: 'x' })).toThrow(/settings/);
  });

  it('githubHttpError: коды понятные и статус сохранён', () => {
    const error = githubHttpError(404, { message: 'Not Found' }, '/repos/o/r/x');
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: 'NOT_FOUND', status: 404 });
    expect(githubHttpError(500, {}, '/x')).toMatchObject({ code: 'SERVER', status: 500 });
    expect(githubHttpError(418, {}, '/x')).toMatchObject({ code: 'HTTP', status: 418 });
  });

  it('createPr: from и to обязательны, ответ без html_url - SERVER', async () => {
    const empty = githubWith([]);
    await expect(empty.provider.createPr({ from: '  ', to: 'main' })).rejects.toMatchObject({ code: 'VALIDATION' });

    const { provider } = githubWith([jsonResponse({ number: 9 })]);
    await expect(provider.createPr({ from: 'a', to: 'b' })).rejects.toMatchObject({ code: 'SERVER' });
  });
});

/* ---------- manual ---------- */

describe('manual: хранит введённое и таймаутит ожидание', () => {
  it('до ввода - unknown (не зелёный)', async () => {
    const provider = createManualProvider();
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/ещё не введён/);
  });

  it('setBranchCi принимает строку и объект, get её отдаёт', async () => {
    const provider = createManualProvider();
    provider.setBranchCi('dev', 'green');
    expect(await provider.getBranchCi('dev')).toMatchObject({ status: 'green' });
    provider.setBranchCi('dev', { status: 'red', sha: 'abc', jobs: [{ name: 'e2e', conclusion: 'failure' }], runUrl: 'https://x' });
    expect(await provider.getBranchCi('dev')).toMatchObject({ status: 'red', sha: 'abc', runUrl: 'https://x' });
    expect((await provider.getBranchCi('other')).status).toBe('unknown');
  });

  it('setPrCi по адресу ПР; мусорный статус отклоняется', async () => {
    const provider = createManualProvider();
    provider.setPrCi('https://github.com/o/r/pull/7', 'pending');
    expect(await provider.getPrCi('https://github.com/o/r/pull/7')).toMatchObject({ status: 'pending' });
    expect(() => provider.setBranchCi('dev', 'blue')).toThrow(TypeError);
    expect(() => provider.setBranchCi('', 'green')).toThrow(TypeError);
  });

  it('waitForBranchCi: введённый статус прекращает ожидание', async () => {
    let clock = 0;
    const provider = createManualProvider({
      now: () => clock,
      sleep: async (ms) => { clock += ms; if (clock >= 20) provider.setBranchCi('dev', 'green'); },
    });
    const result = await provider.waitForBranchCi('dev', { timeoutMs: 1000, intervalMs: 10 });
    expect(result.status).toBe('green');
    expect(result.timedOut).toBeUndefined();
  });

  it('waitForBranchCi: таймаут - unknown с timedOut, а не зелёный', async () => {
    let clock = 0;
    const provider = createManualProvider({ now: () => clock, sleep: async (ms) => { clock += ms; } });
    const result = await provider.waitForBranchCi('dev', { timeoutMs: 50, intervalMs: 10 });
    expect(result.status).toBe('unknown');
    expect(result.timedOut).toBe(true);
    expect(ciEventFor(result)).toBeNull();
  });

  it('createPr/mergePr в manual - NOT_SUPPORTED с объяснением', async () => {
    const provider = createManualProvider();
    await expect(provider.createPr({ from: 'a', to: 'b' })).rejects.toMatchObject({ code: 'NOT_SUPPORTED' });
    await expect(provider.mergePr('https://github.com/o/r/pull/7')).rejects.toMatchObject({ code: 'NOT_SUPPORTED' });
  });
});

/* ---------- общий таймаут ---------- */

describe('waitForCi: таймаут и ошибки не дают зелёный', () => {
  it('red прекращает ожидание сразу', async () => {
    const result = await waitForCi(async () => ciResult({ status: 'red' }), { timeoutMs: 100, sleep: async () => {} });
    expect(result.status).toBe('red');
  });

  it('ошибка проверки - unknown с её текстом', async () => {
    const result = await waitForCi(async () => { throw new ProviderError('NETWORK', 'сеть упала'); }, { timeoutMs: 100, sleep: async () => {} });
    expect(result.status).toBe('unknown');
    expect(result.reason).toMatch(/сеть упала/);
  });
});

/* ---------- factory ---------- */

describe('factory: release.gitProvider auto|github|manual', () => {
  it('auto с токеном - github', () => {
    const settings = settingsWith({ [GITHUB_TOKEN_SETTING]: 'tok' });
    expect(gitProviderMode(settings)).toBe('auto');
    expect(resolveGitProvider(settings)).toBe('github');
    expect(createGitProvider({ settings, repo: 'o/r' }).kind).toBe('github');
  });

  it('auto без токена - manual', () => {
    const settings = settingsWith({});
    expect(resolveGitProvider(settings)).toBe('manual');
    expect(createGitProvider({ settings }).kind).toBe('manual');
  });

  it('явный github без токена не подменяется: провайдер github, но статус unknown', async () => {
    const settings = settingsWith({ 'release.gitProvider': 'github' });
    const provider = createGitProvider({ settings, repo: 'o/r', fetchImpl: async () => { throw new Error('не должен вызываться'); } });
    expect(provider.kind).toBe('github');
    const result = await provider.getBranchCi('dev');
    expect(result.status).toBe('unknown');
  });

  it('явный manual при наличии токена - manual', () => {
    const settings = settingsWith({ 'release.gitProvider': 'manual', [GITHUB_TOKEN_SETTING]: 'tok' });
    expect(createGitProvider({ settings }).kind).toBe('manual');
  });

  it('мусорное значение - ProviderError CONFIG, а не тихий manual', () => {
    const settings = settingsWith({ 'release.gitProvider': 'jenkins' });
    expect(() => gitProviderMode(settings)).toThrow(ProviderError);
    try {
      gitProviderMode(settings);
    } catch (error) {
      expect(error.code).toBe('CONFIG');
    }
  });

  it('без settings - TypeError', () => {
    expect(() => createGitProvider({})).toThrow(/settings/);
  });
});

/* ---------- адреса ---------- */

describe('parsePrUrl', () => {
  it('разбирает адрес ПР с хвостом и без', () => {
    expect(parsePrUrl('https://github.com/o/r/pull/7')).toMatchObject({ owner: 'o', repo: 'r', number: 7, fullName: 'o/r' });
    expect(parsePrUrl('https://github.com/o/r/pull/7/files#diff')).toMatchObject({ number: 7 });
  });

  it('не GitHub-адрес - ProviderError VALIDATION', () => {
    expect(() => parsePrUrl('https://gitlab.com/o/r/merge_requests/7')).toThrow(ProviderError);
  });
});

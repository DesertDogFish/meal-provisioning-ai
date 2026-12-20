/**
 * k4732: GitProvider поверх GitHub API (§12.5): CI ветки и ПР, создание и мерж ПР.
 *
 * Токен читается ТОЛЬКО из settings (секрет git.token, §6.8), не из аргументов:
 * createGithubProvider({token}) бросает. Чтение CI при сбое деградирует в status=unknown
 * с reason (панель покажет «CI не проверен»), мутации бросают ProviderError с кодом.
 */
import { classifyJobs, ciResult, unknownCi, ProviderError } from './provider.mjs';
import { productProjectName } from '../runtime-paths.mjs';

/** Секрет с git-токеном в реестре настроек (§6.8): значение расшифровывает settings.get. */
export const GITHUB_TOKEN_SETTING = 'git.token';
export const GITHUB_API_BASE = 'https://api.github.com';
export const GITHUB_TIMEOUT_MS = 20000;

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Токен GitHub из настроек; пусто - нет токена (никогда не из аргументов). */
export function githubToken(settings) {
  const value = settings?.get?.(GITHUB_TOKEN_SETTING, '');
  return typeof value === 'string' ? value.trim() : '';
}

/** Адрес ПР GitHub -> {owner, repo, number, fullName}; иначе понятная ошибка. */
export function parsePrUrl(prUrl) {
  const match = String(prUrl ?? '').match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)(?:[/?#].*)?$/i);
  if (!match) {
    throw new ProviderError('VALIDATION', 'GitHub: не разобрать адрес ПР «' + prUrl + '» (ожидается https://github.com/<owner>/<repo>/pull/<номер>)');
  }
  const [, owner, repo, number] = match;
  return { owner, repo, number: Number(number), fullName: owner + '/' + repo };
}

/** Путь проверок коммита/ветки: один запрос отдаёт все job-ы с их статусами. */
export function checkRunsPath(repo, ref) {
  return '/repos/' + repo + '/commits/' + encodeURIComponent(ref) + '/check-runs?per_page=100';
}

/** Ответ check-runs -> результат контракта: jobs, sha, runUrl и статус по правилу classifyJobs. */
export function checkRunsResult(payload, { fallbackUrl = null } = {}) {
  const runs = Array.isArray(payload?.check_runs) ? payload.check_runs : [];
  const jobs = runs.map((run) => ({
    name: run?.name,
    status: run?.status,
    conclusion: run?.conclusion,
    url: run?.html_url ?? run?.details_url ?? null,
  }));
  const classified = classifyJobs(jobs);
  const sha = runs.find((run) => run?.head_sha)?.head_sha ?? null;
  const runUrl = runs.map((run) => run?.details_url ?? run?.html_url).find(Boolean) ?? fallbackUrl;
  return ciResult({ status: classified.status, sha, jobs: classified.jobs, runUrl, reason: classified.reason });
}

function isRateLimitBody(data) {
  return /rate limit/i.test(String(data?.message ?? ''));
}

/** HTTP-ответ GitHub -> ProviderError с понятным текстом и машинным кодом. */
export function githubHttpError(status, data, path = '') {
  const detail = typeof data?.message === 'string' && data.message.trim() ? ': ' + data.message.trim() : '';
  const where = path ? ' (' + path.split('?')[0] + ')' : '';
  const options = { status };
  if (status === 401) return new ProviderError('AUTH', 'GitHub 401: токен не принят' + detail + ' - проверь ' + GITHUB_TOKEN_SETTING + ' в настройках', options);
  if (status === 403) {
    if (isRateLimitBody(data)) return new ProviderError('RATE_LIMIT', 'GitHub 403: лимит запросов исчерпан' + detail + ' - повтори позже', options);
    return new ProviderError('FORBIDDEN', 'GitHub 403: доступ запрещён' + detail + ' - токену не хватает прав', options);
  }
  if (status === 404) return new ProviderError('NOT_FOUND', 'GitHub 404: не найдено' + detail + where + ' - проверь репозиторий/ветку/ПР и права токена', options);
  if (status === 429) return new ProviderError('RATE_LIMIT', 'GitHub 429: слишком много запросов' + detail + ' - повтори позже', options);
  if (status === 405 || status === 409) return new ProviderError('VALIDATION', 'GitHub ' + status + ': операция невозможна' + detail + ' - конфликт или ПР не готов к мержу', options);
  if (status === 422) return new ProviderError('VALIDATION', 'GitHub 422: запрос отклонён' + detail, options);
  if (status >= 500) return new ProviderError('SERVER', 'GitHub ' + status + ': серверная ошибка' + detail + ' - повтори позже', options);
  return new ProviderError('HTTP', 'GitHub ' + status + ': ошибка запроса' + detail, options);
}

/**
 * Провайдер GitHub. Токен - из settings; repo (owner/name) нужен для CI ветки и createPr,
 * для ПР по адресу берётся owner/repo из самого адреса. fetchImpl подменяется в тестах.
 * timeoutMs - таймаут одного HTTP-запроса (не ожидания CI: оно в waitForCi).
 */
export function createGithubProvider(options = {}) {
  if (options && Object.prototype.hasOwnProperty.call(options, 'token')) {
    throw new TypeError('createGithubProvider: токен передаётся только через settings (' + GITHUB_TOKEN_SETTING + '), не аргументом');
  }
  const {
    settings,
    repo = '',
    fetchImpl = globalThis.fetch,
    timeoutMs = GITHUB_TIMEOUT_MS,
    apiBase = GITHUB_API_BASE,
  } = options ?? {};
  if (!settings || typeof settings.get !== 'function') {
    throw new TypeError('createGithubProvider.settings: нужен доступ к настройкам (get) - токен читается только оттуда');
  }
  const base = String(apiBase ?? GITHUB_API_BASE).replace(/\/+$/, '');
  const repoName = String(repo ?? '').trim();
  const hasRepo = REPO_RE.test(repoName);

  async function request(path, { method = 'GET', body } = {}) {
    const token = githubToken(settings);
    if (!token) throw new ProviderError('AUTH', 'GitHub: нет токена - задай секрет ' + GITHUB_TOKEN_SETTING + ' в настройках');
    if (typeof fetchImpl !== 'function') throw new ProviderError('CONFIG', 'GitHub: fetch недоступен в этом runtime');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, Number(timeoutMs) || GITHUB_TIMEOUT_MS));
    try {
      const response = await fetchImpl(base + path, {
        method,
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          // k5980: имя продукта - настройка проекта, а не литерал бандла.
          'User-Agent': (productProjectName({ settings }) || 'dsh-orchestrator') + '-orchestrator',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = typeof response?.text === 'function' ? await response.text() : '';
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }
      if (!response?.ok) throw githubHttpError(Number(response?.status) || 0, data, path);
      return data;
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error?.name === 'AbortError') throw new ProviderError('TIMEOUT', 'GitHub API не ответил за ' + timeoutMs + ' мс - CI не проверен', { cause: error });
      throw new ProviderError('NETWORK', 'GitHub API недоступен: ' + (error?.message ?? error), { cause: error });
    } finally {
      clearTimeout(timer);
    }
  }

  /** Чтение CI: любая ошибка -> unknown с понятным reason, не падение тика. */
  async function readCi(load) {
    try {
      return await load();
    } catch (error) {
      return unknownCi(error instanceof ProviderError ? error.message : 'ошибка проверки CI: ' + (error?.message ?? error));
    }
  }

  async function getCiByRef(ref, fallbackUrl = null) {
    if (!hasRepo) return unknownCi('GitHub-репозиторий не задан (ожидается owner/name) - CI не проверен');
    const data = await request(checkRunsPath(repoName, ref));
    return checkRunsResult(data, { fallbackUrl });
  }

  return {
    kind: 'github',

    async getBranchCi(branch) {
      const ref = String(branch ?? '').trim();
      if (!ref) return unknownCi('ветка не задана - CI не проверен');
      const fallbackUrl = 'https://github.com/' + repoName + '/actions?query=branch%3A' + encodeURIComponent(ref);
      return readCi(() => getCiByRef(ref, fallbackUrl));
    },

    async getPrCi(prUrl) {
      return readCi(async () => {
        const pr = parsePrUrl(prUrl);
        const pull = await request('/repos/' + pr.fullName + '/pulls/' + pr.number);
        const sha = pull?.head?.sha ?? null;
        if (!sha) return unknownCi('GitHub не вернул head sha ПР - CI не проверен');
        const data = await request(checkRunsPath(pr.fullName, sha));
        return checkRunsResult(data, { fallbackUrl: 'https://github.com/' + pr.fullName + '/pull/' + pr.number + '/checks' });
      });
    },

    async createPr({ from, to, title, body = '' } = {}) {
      if (!hasRepo) throw new ProviderError('CONFIG', 'createPr: GitHub-репозиторий не задан (ожидается owner/name)');
      const head = String(from ?? '').trim();
      const baseBranch = String(to ?? '').trim();
      if (!head || !baseBranch) throw new ProviderError('VALIDATION', 'createPr: from и to обязательны');
      const data = await request('/repos/' + repoName + '/pulls', {
        method: 'POST',
        body: { head, base: baseBranch, title: String(title ?? '').trim() || head + ' → ' + baseBranch, body: String(body ?? '') },
      });
      if (!data?.html_url) throw new ProviderError('SERVER', 'GitHub не вернул адрес созданного ПР');
      return { url: data.html_url };
    },

    async mergePr(prUrl) {
      const pr = parsePrUrl(prUrl);
      const data = await request('/repos/' + pr.fullName + '/pulls/' + pr.number + '/merge', { method: 'PUT', body: {} });
      return { merged: data?.merged === true };
    },
  };
}

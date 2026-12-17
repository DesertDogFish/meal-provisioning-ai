/**
 * k4732: manual-GitProvider (§12.5): статус/URL вводит владелец или оркестратор,
 * плагин только хранит введённое и таймаутит ожидание (release.ciTimeoutMin на этап).
 *
 * Провайдер ничего не проверяет сам и не создаёт ПР: createPr/mergePr честно бросают
 * NOT_SUPPORTED - эти действия делает человек, а сюда вводится их результат.
 * До ввода статус unknown (не зелёный): панель показывает «CI не проверен» (P-3).
 */
import { ciResult, unknownCi, waitForCi, ProviderError } from './provider.mjs';

const textKey = (value, name) => {
  const key = String(value ?? '').trim();
  if (!key) throw new TypeError('manual.' + name + ': непустая строка обязательна');
  return key;
};

const toResult = (input) => {
  const value = typeof input === 'string' ? { status: input } : input;
  if (!value || typeof value !== 'object') {
    throw new TypeError('manual: статус - строка green|red|pending|unknown или объект {status, sha, jobs, runUrl, reason}');
  }
  return ciResult(value);
};

/**
 * Хранилище ручных статусов. timeoutMin - бюджет ожидания (минуты, из release.ciTimeoutMin);
 * sleep/now - для тестов ожидания без реальных минут.
 */
export function createManualProvider({ timeoutMin = 10, sleep, now } = {}) {
  const branchCi = new Map();
  const prCi = new Map();
  const defaultTimeoutMs = Math.max(0, Number(timeoutMin) || 0) * 60_000;

  const read = (map, key, label) => map.get(key)
    ?? unknownCi('manual: статус ' + label + ' ещё не введён владельцем или оркестратором');

  const getBranchCi = async (branch) => read(branchCi, textKey(branch, 'branch'), 'ветки ' + String(branch).trim());
  const getPrCi = async (prUrl) => read(prCi, textKey(prUrl, 'prUrl'), 'ПР ' + String(prUrl).trim());

  const waitOptions = (options = {}) => {
    const { timeoutMs = defaultTimeoutMs, ...rest } = options;
    return { timeoutMs, ...(sleep === undefined ? {} : { sleep }), ...(now === undefined ? {} : { now }), ...rest };
  };

  return {
    kind: 'manual',

    /** Ввести статус ветки: строка статуса или объект результата. */
    setBranchCi(branch, input) {
      const key = textKey(branch, 'branch');
      const result = toResult(input);
      branchCi.set(key, result);
      return result;
    },

    /** Ввести статус ПР по его адресу. */
    setPrCi(prUrl, input) {
      const key = textKey(prUrl, 'prUrl');
      const result = toResult(input);
      prCi.set(key, result);
      return result;
    },

    getBranchCi,
    getPrCi,

    /** Ждать введённый статус ветки до таймаута; таймаут - unknown с timedOut, не зелёный. */
    async waitForBranchCi(branch, options = {}) {
      return waitForCi(() => getBranchCi(branch), waitOptions(options));
    },

    /** То же для ПР. */
    async waitForPrCi(prUrl, options = {}) {
      return waitForCi(() => getPrCi(prUrl), waitOptions(options));
    },

    async createPr() {
      throw new ProviderError('NOT_SUPPORTED', 'manual: ПР создаёт владелец или оркестратор; провайдер только хранит введённый статус');
    },

    async mergePr() {
      throw new ProviderError('NOT_SUPPORTED', 'manual: мерж ПР делает владелец или оркестратор; провайдер только хранит введённый статус');
    },
  };
}

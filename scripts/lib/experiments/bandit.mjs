// k4739: выбор рычага бандитом (§15.4) - Thompson sampling по постериорам эффекта.
//
// Модель рычага: знак эффекта - Beta (выигрыши/проигрыши), величина - Normal с
// сопряжённым нормальным постериором (Welford по наблюдениям). Thompson тянет
// p ~ Beta и effect ~ Normal, а score = p × |effect| / стоимость; так исследуются
// и «вероятно лучше», и «недоказанные», и одновременно ограничивается число
// запущенных экспериментов (experiments.maxConcurrent, O.6, по умолчанию 2).
// expectedScore - тот же score по средним постериора (P(эффект>0) × E|эффект| / cost)
// для панели и детерминированных проверок.
import { mulberry32 } from '../metrics/queries.mjs';

export const DEFAULT_PRIORS = Object.freeze({ alpha: 1, beta: 1, mu: 0, sigma: 1 });
export const DEFAULT_MAX_CONCURRENT = 2;

const requirePositive = (value, name) => {
  if (!(Number.isFinite(value) && value > 0)) throw new RangeError('bandit.' + name + ': положительное число обязательно');
  return value;
};

/** Нормальное распределение (Box-Muller); rng - () => [0,1). */
export function sampleNormal(mu = 0, sigma = 1, rng = Math.random) {
  const u1 = Math.max(rng(), Number.EPSILON);
  const u2 = rng();
  return mu + sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Гамма-распределение (Marsaglia-Tsang): база Beta = Gamma(α)/(Gamma(α)+Gamma(β)). */
export function sampleGamma(shape, rng = Math.random) {
  requirePositive(shape, 'gamma.shape');
  if (shape < 1) return sampleGamma(shape + 1, rng) * Math.pow(rng(), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x;
    let v;
    do {
      x = sampleNormal(0, 1, rng);
      v = 1 + c * x;
    } while (v <= 0);
    v *= v * v;
    const u = rng();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** Бета через две гаммы: удобно для постериора вероятности «эффект положителен». */
export function sampleBeta(alpha, beta, rng = Math.random) {
  const x = sampleGamma(alpha, rng);
  const y = sampleGamma(beta, rng);
  return x / (x + y);
}

/** erf для детерминированного P(эффект>0): приближение Abramowitz-Stegun, ошибка < 1.5e-7. */
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}

const normalCdf = (z) => 0.5 * (1 + erf(z / Math.SQRT2));

/** E|X| для X ~ Normal(mu, sigma): нужен score «ожидаемая величина эффекта». */
export function expectedAbsNormal(mu, sigma) {
  if (!(sigma > 0)) return Math.abs(mu);
  return sigma * Math.sqrt(2 / Math.PI) * Math.exp(-(mu * mu) / (2 * sigma * sigma))
    + mu * (1 - 2 * normalCdf(-mu / sigma));
}

/**
 * Бандит по рычагам. priors - experiments.priors_json (alpha, beta, mu, sigma);
 * rng можно заменить детерминированным в тестах (mulberry32 из queries.mjs).
 */
export function createBandit({ priors = {}, rng = Math.random } = {}) {
  if (typeof rng !== 'function') throw new TypeError('bandit.rng: функция обязательна');
  const p = { ...DEFAULT_PRIORS, ...(priors ?? {}) };
  requirePositive(p.alpha, 'priors.alpha');
  requirePositive(p.beta, 'priors.beta');
  requirePositive(p.sigma, 'priors.sigma');
  if (!Number.isFinite(p.mu)) throw new TypeError('bandit.priors.mu: число обязательно');
  const levers = new Map();

  const stateOf = (leverId) => {
    if (typeof leverId !== 'string' || !leverId.trim()) throw new TypeError('bandit.leverId: непустая строка обязательна');
    if (!levers.has(leverId)) levers.set(leverId, { wins: 0, losses: 0, n: 0, mean: 0, m2: 0, cost: 1 });
    return levers.get(leverId);
  };

  const posterior = (leverId) => {
    const state = stateOf(leverId);
    const alpha = p.alpha + state.wins;
    const beta = p.beta + state.losses;
    const dataSd = state.n > 1 ? Math.sqrt(state.m2 / (state.n - 1)) : p.sigma;
    const priorPrecision = 1 / (p.sigma * p.sigma);
    const dataPrecision = dataSd > 0 ? state.n / (dataSd * dataSd) : 0;
    const precision = priorPrecision + dataPrecision;
    const mu = (p.mu * priorPrecision + state.n * state.mean * dataPrecision) / precision;
    return {
      leverId, alpha, beta, n: state.n, cost: state.cost,
      pPositive: alpha / (alpha + beta),
      mu,
      sigma: Math.sqrt(1 / precision),
    };
  };

  const sampleLever = (leverId) => {
    const post = posterior(leverId);
    const probability = sampleBeta(post.alpha, post.beta, rng);
    const effect = sampleNormal(post.mu, post.sigma, rng);
    return { leverId, probability, effect, score: (probability * Math.abs(effect)) / post.cost, ...post };
  };

  const expectedScore = (leverId) => {
    const post = posterior(leverId);
    return (post.pPositive * expectedAbsNormal(post.mu, post.sigma)) / post.cost;
  };

  const rank = (leverIds = [...levers.keys()]) => leverIds
    .map((leverId) => sampleLever(leverId))
    .sort((a, b) => b.score - a.score || a.leverId.localeCompare(b.leverId));

  return {
    /** Наблюдение эффекта рычага: effect > 0 - успех; cost - цена прогона (делит score). */
    observe(leverId, { effect, cost } = {}) {
      if (!Number.isFinite(effect)) throw new TypeError('bandit.effect: число обязательно');
      const state = stateOf(leverId);
      state.n += 1;
      const delta = effect - state.mean;
      state.mean += delta / state.n;
      state.m2 += delta * (effect - state.mean);
      if (effect > 0) state.wins += 1;
      else state.losses += 1;
      if (Number.isFinite(cost) && cost > 0) state.cost = cost;
      return posterior(leverId);
    },
    posterior,
    sample: sampleLever,
    expectedScore,
    rank,
    /** Не более maxConcurrent рычагов: бюджет параллельных экспериментов (O.6). */
    choose({ maxConcurrent = DEFAULT_MAX_CONCURRENT, leverIds } = {}) {
      if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) throw new RangeError('bandit.maxConcurrent: целое >= 1');
      return rank(leverIds).slice(0, maxConcurrent).map((draw) => draw.leverId);
    },
  };
}

/** Удобный детерминированный rng для тестов и воспроизводимых прогонов. */
export const seededRng = (seed = 1) => mulberry32(seed);

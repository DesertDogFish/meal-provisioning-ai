/**
 * Каталог моделей профиля DSH: model_catalog (App K, §13.7).
 *
 * Каталог - внешний сервис llm профиля, уже сведённый к массиву записей
 * (loadModelCatalog в registry.mjs): срез только группирует его по провайдерам
 * и фильтрует, ничего не пишет и не проверяет права на модель.
 * Запись каталога - строка provider/id или объект { model } / { provider, id }
 * с необязательным supportsImages: строка про картинки не знает, объект знает.
 */

export const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  CONFIG: 'CONFIG',
});

export class ModelToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ModelToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new ModelToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Маршрут модели provider/id: один слэш, без пробелов (O.6 - как у модели пула). */
const MODEL_PATTERN = /^[^/\s]+\/[^/\s]+$/;

const HINT = ' (проверь сервис llm профиля DSH)';

/** Запись каталога -> { route, supportsImages }: у объекта поле картинок есть, у строки - нет. */
function entryOf(entry) {
  if (typeof entry === 'string') return { route: entry.trim(), supportsImages: undefined };
  if (isPlainObject(entry)) {
    const route = typeof entry.model === 'string'
      ? entry.model
      : (typeof entry.provider === 'string' && typeof entry.id === 'string' ? entry.provider + '/' + entry.id : null);
    if (route !== null) return { route: route.trim(), supportsImages: entry.supportsImages === true };
  }
  return fail(ERROR_CODES.CONFIG,
    'catalog(): запись каталога - строка provider/id или объект {model} / {provider, id}, получено ' + JSON.stringify(entry));
}

/** Строка provider/id -> { provider, id }; кривая запись - CONFIG, а не тихо выброшенная модель. */
function splitRoute(route) {
  if (!MODEL_PATTERN.test(route)) {
    fail(ERROR_CODES.CONFIG, 'catalog(): ожидается модель provider/id, получено «' + route + '»');
  }
  const slash = route.indexOf('/');
  return { provider: route.slice(0, slash), id: route.slice(slash + 1) };
}

/** Группировка каталога по провайдерам: порядок первого появления, модели - как в каталоге. */
function groupByProvider(entries) {
  const providers = new Map();
  for (const entry of entries) {
    const { route, supportsImages } = entryOf(entry);
    const { provider, id } = splitRoute(route);
    const model = supportsImages === undefined ? { id } : { id, supportsImages };
    const models = providers.get(provider);
    if (models) models.push(model);
    else providers.set(provider, [model]);
  }
  return providers;
}

/**
 * Инструменты каталога моделей над каталогом профиля.
 *
 * @param {{catalog: () => Promise<Array<string|object>>}} params
 *   catalog - каталог моделей профиля DSH: строки provider/id (createModelCatalog в registry.mjs)
 *   или объекты с supportsImages.
 */
export function createModelTools({ catalog } = {}) {
  if (typeof catalog !== 'function') {
    fail(ERROR_CODES.CONFIG,
      'createModelTools.catalog: нужна функция каталога моделей профиля DSH (createModelCatalog в registry.mjs)');
  }

  /**
   * model_catalog: read-only каталог моделей профиля, сгруппированный по провайдерам.
   * provider фильтрует выдачу; незнакомый провайдер - пустой список, а не ошибка чтения.
   */
  const modelCatalog = async ({ provider } = {}) => {
    if (provider !== undefined && (typeof provider !== 'string' || !provider.trim())) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'model_catalog.provider: непустая строка или пропуск');
    }
    let entries;
    try {
      entries = await catalog();
    } catch (error) {
      fail(ERROR_CODES.CONFIG, 'model_catalog: каталог моделей профиля DSH недоступен: ' + (error?.message ?? error) + HINT);
    }
    if (!Array.isArray(entries)) {
      fail(ERROR_CODES.CONFIG, 'model_catalog: каталог моделей профиля DSH не прочитан: catalog() вернул не массив' + HINT);
    }
    const grouped = groupByProvider(entries);
    if (!grouped.size) {
      fail(ERROR_CODES.CONFIG, 'model_catalog: каталог моделей профиля пуст (llm без кредов?)' + HINT);
    }
    const providers = [...grouped].map(([name, models]) => ({ provider: name, models }));
    if (provider === undefined) return { ok: true, providers };
    const needle = provider.trim();
    return { ok: true, providers: providers.filter((group) => group.provider === needle) };
  };

  return Object.freeze({ modelCatalog });
}

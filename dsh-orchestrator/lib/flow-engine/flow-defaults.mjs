/**
 * k5990: дефолты настроек флоу (O.6) - типы карточек и реестр пресетов.
 *
 * flow.types[] решает, какой пресет получит карточка (flowForCard), flow.presets[] -
 * реестр пресетов для панели. Пустой store или store без этих ключей раньше давал
 * `standard` всем карточкам: этап testing и вердикт тестера не применялись вовсе.
 * Теперь незаданный (или пустой) ключ означает дефолт пакета, а записанное значение
 * владельца всегда сильнее: список из store заменяет дефолт целиком, а не смешивается с ним.
 *
 * Дефолты - данные, а не ветвление: тип -> пресет, testing - допустимость этапа testing
 * (полный пресет деградирует до standard при testing=false, O.3). Крупные и рисковые
 * работы (feat) идут полным циклом с testing, мелкий баг - quick (короткий путь без
 * ревью), процессная и техническая правка - standard, мелочь (docs/ci/chore) - lite.
 * Тип карточки выбирает режим: текст title/note и label в выборе не участвуют.
 */
import { PRESET_NAMES, preset } from './presets.mjs';

/** Ключ реестра §O.6: реестр пресетов. */
export const FLOW_PRESETS_SETTING = 'flow.presets';
/** Ключ реестра §O.6: типы карточек. */
export const FLOW_TYPES_SETTING = 'flow.types';

/**
 * Дефолтные типы карточек: имя, цвет чипа, пресет, допустимость testing, нужны ли картинки.
 * Цвета совпадают с палитрой чипов панели (shell.jsx --type-*-strip).
 */
export const DEFAULT_FLOW_TYPES = Object.freeze([
  Object.freeze({ name: 'feat', color: '#86EFAC', preset: 'full', testing: true, needsImages: false }),
  Object.freeze({ name: 'bug', color: '#FCA5A5', preset: 'quick', testing: false, needsImages: false }),
  Object.freeze({ name: 'process', color: '#93C5FD', preset: 'standard', testing: false, needsImages: false }),
  Object.freeze({ name: 'docs', color: '#D1D5DB', preset: 'lite', testing: false, needsImages: false }),
  Object.freeze({ name: 'ci', color: '#FDBA74', preset: 'lite', testing: false, needsImages: false }),
  Object.freeze({ name: 'tech', color: '#C4B5FD', preset: 'standard', testing: false, needsImages: false }),
  Object.freeze({ name: 'chore', color: '#FDE68A', preset: 'lite', testing: false, needsImages: false }),
  Object.freeze({ name: 'test', color: '#A7F3D0', preset: 'standard', testing: false, needsImages: false }),
]);

/** Пресет по умолчанию: тип карточки не назван или не найден в flow.types[]. */
export const DEFAULT_FLOW_PRESET = 'standard';

/**
 * Дефолтный реестр пресетов для панели: разрешённые этапы из presets.mjs.
 * Источник истины рантайма - код (presets.mjs); значение в store - его зеркало для UI.
 */
export const DEFAULT_FLOW_PRESETS = Object.freeze(PRESET_NAMES.map((name) => Object.freeze({
  name,
  stages: Object.freeze(Object.entries(preset(name).stages)
    .map(([id, stage]) => Object.freeze({ id, ...stage }))),
})));

/** Все дефолты флоу одной картой «ключ настройки -> значение». */
export const FLOW_SETTINGS_DEFAULTS = Object.freeze({
  [FLOW_PRESETS_SETTING]: DEFAULT_FLOW_PRESETS,
  [FLOW_TYPES_SETTING]: DEFAULT_FLOW_TYPES,
});

/**
 * Задано ли значение владельцем: непустой массив. null, пустой список и чужая форма -
 * это «не задано», и для них действует дефолт пакета.
 */
export const isFlowSettingFilled = (value) => Array.isArray(value) && value.length > 0;

/**
 * Карта настроек с дефолтами флоу: незаданный или пустой ключ получает дефолт пакета.
 * Чистая: вход не меняется, заданный владельцем список не смешивается с дефолтом.
 */
export function withFlowDefaults(settings = {}) {
  const result = { ...(settings ?? {}) };
  for (const [key, value] of Object.entries(FLOW_SETTINGS_DEFAULTS)) {
    if (!isFlowSettingFilled(result[key])) result[key] = value;
  }
  return result;
}

/**
 * Режим карточки (имя пресета) по настройкам: тип × деградация full → standard при
 * testing=false. Единственный вход - card.type из flow.types[]; текст title/note и label
 * не участвуют. Значение пишется в события флоу (flow_transition.preset).
 */
export function presetNameFor(card, settings = {}) {
  const map = withFlowDefaults(settings ?? {});
  const type = (Array.isArray(map[FLOW_TYPES_SETTING]) ? map[FLOW_TYPES_SETTING] : [])
    .find((entry) => entry && entry.name === card?.type) ?? null;
  const named = PRESET_NAMES.includes(type?.preset) ? type.preset : DEFAULT_FLOW_PRESET;
  return named === 'full' && type?.testing === false ? 'standard' : named;
}

/**
 * Значение можно заменить дефолтом: ключа нет или список пуст. Любое непустое
 * значение (даже незнакомой формы из старой БД) сохраняется как есть - миграция
 * ничего не теряет, а flowForCard незнакомую форму просто игнорирует.
 */
const isFlowSettingReplaceable = (value) => value === null || value === undefined
  || (Array.isArray(value) && value.length === 0);

/**
 * Миграция store: дописать дефолты флоу, только если ключ не задан (или пуст).
 * Идемпотентно: значения владельца не перетираются, повтор не пишет ничего.
 * Это инициализация, а не изменение настройки владельцем, поэтому событие
 * settings_change не пишется - как и у миграций схемы; журнал остаётся чистым.
 *
 * @param {{settings: object, transaction?: Function}} store - открытый store.
 * @returns {{seeded: string[], kept: string[]}} что записано и что осталось значением владельца.
 */
export function seedFlowSettings(store) {
  if (!store || typeof store.settings?.get !== 'function' || typeof store.settings?.set !== 'function') {
    throw new TypeError('seedFlowSettings.store: нужен открытый store с settings');
  }
  const run = () => {
    const seeded = [];
    const kept = [];
    for (const [key, value] of Object.entries(FLOW_SETTINGS_DEFAULTS)) {
      if (!isFlowSettingReplaceable(store.settings.get(key, null))) {
        kept.push(key);
        continue;
      }
      store.settings.set(key, value);
      seeded.push(key);
    }
    return { seeded, kept };
  };
  return typeof store.transaction === 'function' ? store.transaction(run) : run();
}

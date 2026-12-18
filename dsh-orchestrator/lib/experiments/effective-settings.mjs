// k4739: эффективные настройки карточки (§15.5) - ключевой механизм A/B.
//
// Настройка глобальна, а рука эксперимента - per-card. Поэтому сервисы, зависящие от
// рычага, читают не settings напрямую, а effectiveSettings(cardId): если по ключу идёт
// running-эксперимент и hash(cardId+expId) == B, значение берётся из руки B,
// иначе остаётся глобальным. После adopt глобальная настройка становится B, после
// revert эксперимент больше не running - и флаг автоматически возвращается к A.
//
// rules_version события = хэш эффективных значений на момент события (§15.5), поэтому
// события разных рук можно разложить по версиям правил без хранения лишних копий.
import crypto from 'node:crypto';

import { stableStringify } from '../store/db.mjs';
import { ARM_B, armOf } from './arm.mjs';

const field = (object, camel, snake, fallback = null) => object?.[camel] ?? object?.[snake] ?? fallback;

/** Настройки: репозиторий (all) или готовый объект key -> value. */
function settingsMap(settings) {
  if (!settings) return {};
  if (typeof settings.all === 'function') return settings.all();
  if (typeof settings === 'object' && !Array.isArray(settings)) return settings;
  throw new TypeError('effectiveSettings.settings: объект настроек или репозиторий с all()');
}

/** Эксперименты: репозиторий (list) или готовый массив. */
function experimentList(experiments) {
  if (!experiments) return [];
  if (Array.isArray(experiments)) return experiments;
  if (typeof experiments.list === 'function') return experiments.list();
  throw new TypeError('effectiveSettings.experiments: массив или репозиторий с list()');
}

/** Только running: у adopted/reverted/extended/set_aside рука больше не действует. */
export function runningExperiments(experiments = []) {
  return experiments.filter((experiment) => experiment && field(experiment, 'status', 'status') === 'running');
}

/** Значения рук из пре-регистрации (decision_rule_json.armValues); JSON-строка тоже принимается. */
export function experimentArmValues(experiment) {
  let rule = field(experiment, 'decisionRule', 'decision_rule_json', {}) ?? {};
  if (typeof rule === 'string') {
    try { rule = JSON.parse(rule); } catch { rule = {}; }
  }
  const values = (rule && typeof rule === 'object' && (rule.armValues ?? rule.arm_values)) ?? {};
  return { A: values.A ?? null, B: values.B ?? null };
}

/**
 * Эффективная карта настроек для карточки: копия глобальных значений плюс значения
 * руки B всех running-экспериментов, в которые карточка попала.
 */
export function effectiveSettings({ settings = {}, experiments = [], cardId } = {}) {
  if (typeof cardId !== 'string' || !cardId.trim()) throw new TypeError('effectiveSettings.cardId: непустая строка обязательна');
  const result = { ...settingsMap(settings) };
  for (const experiment of runningExperiments(experimentList(experiments))) {
    const id = field(experiment, 'id', 'id');
    if (!id) continue;
    const flagKey = field(experiment, 'flagKey', 'flag_key');
    if (typeof flagKey !== 'string' || !flagKey.trim()) {
      throw new TypeError('effectiveSettings: у running-эксперимента ' + id + ' нет flagKey (flag_key)');
    }
    if (armOf({ cardId, expId: String(id) }) !== ARM_B) continue;
    const { A, B } = experimentArmValues(experiment);
    const value = B ?? A;
    if (value === null || value === undefined) continue;
    result[flagKey] = value;
  }
  return result;
}

/** Одно эффективное значение: то же, что effectiveSettings(ctx)[key]. */
export function effectiveSetting(key, context = {}) {
  if (typeof key !== 'string' || !key.trim()) throw new TypeError('effectiveSetting.key: непустая строка обязательна');
  return effectiveSettings(context)[key] ?? null;
}

/** rules_version: короткий стабильный хэш эффективных значений (§15.5). */
export function rulesVersion(effective = {}) {
  return crypto.createHash('sha256').update(stableStringify(effective)).digest('hex').slice(0, 16);
}

/**
 * Атрибуция события A/B (§15.5) одним объектом: expId, arm и rulesVersion.
 * settings - база настроек (объект key -> value или репозиторий store.settings);
 * experiments - список экспериментов (store.settings.experiments.list() или массив);
 * cardId - карточка события. rulesVersion - хэш ЭФФЕКТИВНЫХ значений карточки, у
 * системного события без карточки - хэш глобальных. expId/arm есть только у карточного
 * события при running-эксперименте: берётся первый running (порядок репозитория
 * started_at, id), потому что колонка exp_id одна.
 */
export function attributionContext(settings = {}, { experiments = [], cardId = null } = {}) {
  const base = settingsMap(settings);
  const list = experimentList(experiments);
  const card = typeof cardId === 'string' && cardId.trim() ? cardId : null;
  const effective = card ? effectiveSettings({ settings: base, experiments: list, cardId: card }) : base;
  const experiment = card ? runningExperiments(list).find((item) => item && field(item, 'id', 'id')) : null;
  const expId = experiment ? String(field(experiment, 'id', 'id')) : null;
  return {
    expId,
    arm: expId ? armOf({ cardId: card, expId }) : null,
    rulesVersion: rulesVersion(effective),
  };
}

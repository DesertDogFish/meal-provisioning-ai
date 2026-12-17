// k4739: рука A/B эксперимента (§15.3/§15.5) - hash(cardId + expId) % 2.
//
// Стратификация: тип карточки добавляется солью к тому же хэшу, поэтому внутри каждого
// типа руки в ожидании сбалансированы, а назначение остаётся детерминированным и
// независимым от того, какие ещё карточки сейчас в эксперименте (карточку нельзя
// перекинуть в другую руку появлением соседа).
import crypto from 'node:crypto';

export const ARM_A = 0;
export const ARM_B = 1;
export const ARMS = Object.freeze([ARM_A, ARM_B]);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('arm.' + name + ': непустая строка обязательна');
  return value;
};

/** uint32 из sha256: стабильно между процессами и платформами (не зависит от Math.random). */
function hashToUint32(material) {
  return crypto.createHash('sha256').update(material, 'utf8').digest().readUInt32BE(0);
}

/**
 * Рука карточки: hash(cardId + expId + cardType) % 2.
 * cardType - страта (тип карточки); без него формула совпадает со спекой §15.3.
 */
export function armOf({ cardId, expId, cardType = '' } = {}) {
  const material = requireText(cardId, 'cardId') + requireText(expId, 'expId') + (cardType ?? '');
  return hashToUint32(material) % 2;
}

/** Рука B: на ней включается экспериментальное значение рычага (§15.5). */
export function isArmB(context) {
  return armOf(context) === ARM_B;
}

/** Баланс рук по стратам: сколько карточек в A/B и максимальный перекос (для панели и тестов). */
export function armBalance(assignments = []) {
  const byType = {};
  let total = 0;
  for (const item of assignments) {
    const type = item.cardType ?? 'unknown';
    const bucket = byType[type] ?? (byType[type] = { [ARM_A]: 0, [ARM_B]: 0 });
    bucket[armOf(item)] += 1;
    total += 1;
  }
  let maxSkew = 0;
  for (const bucket of Object.values(byType)) {
    const sum = bucket[ARM_A] + bucket[ARM_B];
    if (sum > 0) maxSkew = Math.max(maxSkew, Math.abs(bucket[ARM_A] - bucket[ARM_B]) / sum);
  }
  return { total, byType, maxSkew };
}

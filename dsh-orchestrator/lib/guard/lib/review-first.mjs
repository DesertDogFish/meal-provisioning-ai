/**
 * Правило «ревью-первым» (k2277, полировка k2288): в Review больше лимита - новый код не стартует.
 *
 * Один владелец правила для guard и spawn-guard: лимит 0 - валидный строгий режим,
 * reviewFirst:false выключает правило, подсказка не указывает на карточку самого автора,
 * активная локальная очередь (k4004) снимает лимит явно и с записанной причиной.
 */

export const DEFAULT_REVIEW_WIP_LIMIT = 2;

/** Настройки правила из scripts/process-config.json → workers: лимит (0 допустим) и включено ли. */
export function reviewSettingsOf(settings) {
  const raw = settings?.reviewWipLimit;
  const limit = Number.isInteger(raw) && raw >= 0 ? raw : DEFAULT_REVIEW_WIP_LIMIT;
  return { limit, enabled: settings?.reviewFirst !== false };
}

/** Автор карточки по createdBy или последнему комментарию. */
export function cardAuthorOf(card) {
  const byComment = (card?.comments ?? []).map((c) => c?.author).filter(Boolean).pop();
  return String(card?.createdBy ?? byComment ?? '');
}

/**
 * Какую карточку из Review взять: первую ЧУЖУЮ автору (не его работу), иначе первую.
 * Без карточек - null.
 */
export function pickReviewHint(cards, agent) {
  const list = cards ?? [];
  if (!list.length) return null;
  const foreign = list.find((c) => !agent || cardAuthorOf(c) !== String(agent));
  return (foreign ?? list[0]).id;
}

/**
 * Замечание guard по правилу или null: Review переполнен и есть работа в WIP.
 * k3952: repairOnly (в работе только починка CI/гейтов) снимает правило - владелец разрешил
 * одновременный спавн кодеров и ревьюеров. Тогда возвращается замечание с bypassed: true,
 * чтобы вызывающий написал, почему старт разрешён. Решение о repairOnly принимает вызывающий.
 */
export function reviewFirstIssue({ reviewCards, working, settings, agent, localQueueActive = false, repairOnly = false }) {
  const { limit, enabled } = reviewSettingsOf(settings);
  if (!enabled || localQueueActive || reviewCards.length <= limit || !working.length) return null;
  const issue = {
    limit,
    working: working.map((c) => c.id),
    hint: pickReviewHint(reviewCards, agent),
  };
  return repairOnly ? { ...issue, bypassed: true } : issue;
}

/**
 * k2159/k6000: режим карточки для legacy CLI flow.mjs.
 *
 * Режим = пресет карточки (flow-defaults.presetNameFor): тип карточки из flow.types[] -
 * единственный вход, label и текст title/note не участвуют. micro убран: короткий путь
 * дают lite/quick, полный - standard/full.
 */
import { presetNameFor } from './flow-engine/flow-defaults.mjs';

/** Уникальные файлы, упомянутые в тексте карточки (пути вида dir/...ext). */
export function mentionedFiles(text) {
  const files = new Set();
  for (const m of String(text ?? '').matchAll(/(?:src|scripts|backend|e2e|docs|tasks|provisions|public)\/[\w./-]+\.[a-z]+/gi)) {
    files.add(m[0].toLowerCase());
  }
  return [...files];
}

/** Режим по карточке: имя пресета (lite | quick | standard | full). */
export function modeOfCard(card) {
  return presetNameFor(card, {});
}

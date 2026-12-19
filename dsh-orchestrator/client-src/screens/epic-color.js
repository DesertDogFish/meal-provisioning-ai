// k5936: цвет рамки эпика детерминированно по id (FNV-1a) - один источник тона
// для доски и стека эпиков. Тона - токены --epic-* из shell.jsx; ребёнок наследует
// тон родителя (data-epic) и получает пунктирную рамку того же цвета.
export const EPIC_TONES = Object.freeze(['mint', 'blue', 'yellow', 'pink', 'violet', 'orange'])

/** Тон эпика по id: один и тот же id всегда даёт один и тот же тон. */
export function epicTone(id) {
  const text = String(id ?? '')
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return EPIC_TONES[(hash >>> 0) % EPIC_TONES.length]
}

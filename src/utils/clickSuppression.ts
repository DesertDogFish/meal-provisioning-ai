/**
 * k2938: подавление ложного клика после перетаскивания.
 *
 * Браузер после pointerup достреливает click по строке, и поверх переноса
 * открывался состав блюда (баг на мобильном). Флаг ставится на ЛЮБОЕ
 * завершение жеста, даже если бросок отменён, и живёт короткое окно:
 * первый click внутри окна гасится в фазе захвата.
 */
export const CLICK_SUPPRESSION_MS = 400;

let suppressUntil = 0;

/** Взвести подавление следующего клика (вызывается на pointerup/pointercancel). */
export function armClickSuppression(now: number = Date.now()): void {
  suppressUntil = now + CLICK_SUPPRESSION_MS;
}

/** Погасить ли этот клик: true один раз в окне после жеста. */
export function consumeClickSuppression(now: number = Date.now()): boolean {
  if (now >= suppressUntil) return false;
  suppressUntil = 0;
  return true;
}

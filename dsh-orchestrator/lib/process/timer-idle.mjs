/**
 * k2151: простой в замере агента.
 * Замер идёт от шагов агента (heartbeat), а разрыв больше порога считается паузой:
 * он не должен попадать в итоговые минуты (иначе получаются замеры на 344 минуты простоя).
 */
export const DEFAULT_IDLE_MIN = 30;

/** Минуты простоя сверх порога между соседними событиями (по возрастанию времени). */
export function pausedMinutes(timestamps, thresholdMin = DEFAULT_IDLE_MIN) {
  const ts = timestamps
    .map((t) => new Date(t).getTime())
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  let paused = 0;
  for (let i = 1; i < ts.length; i += 1) {
    const gap = (ts[i] - ts[i - 1]) / 60000;
    if (gap > thresholdMin) paused += gap - thresholdMin;
  }
  return Math.round(paused * 10) / 10;
}

/** Сколько прошло с последнего события и надо ли ставить паузу. */
export function idleSince(lastTs, nowIso, thresholdMin = DEFAULT_IDLE_MIN) {
  const last = new Date(lastTs).getTime();
  const cur = new Date(nowIso).getTime();
  if (!Number.isFinite(last) || !Number.isFinite(cur)) return { idleMin: null, paused: false };
  const idleMin = Math.round(((cur - last) / 60000) * 10) / 10;
  return { idleMin, paused: idleMin > thresholdMin };
}

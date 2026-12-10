/**
 * Паузы между попытками слияния при конфликте версии (`offline-replay-impl`).
 *
 * Вынесено отдельным модулем, чтобы тесты подменяли задержки нулями и не тратили
 * реальное время: поведение (сколько попыток, какой исход) — проверяется, а
 * «ждать 300 мс» — нет.
 */
export const REPLAY_ATTEMPTS = 3;

/** Паузы перед 2-й и 3-й попыткой (после конфликта версии). */
export const REPLAY_BACKOFF_MS = [0, 300, 900] as const;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

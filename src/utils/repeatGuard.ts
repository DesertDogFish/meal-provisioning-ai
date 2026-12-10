/**
 * k1644 (ревью P2-3): защита от повторной отправки одного и того же значения.
 *
 * В «Чеках» ввод подтверждается и по Enter, и по blur: Enter отправлял `PUT`
 * (200), следом blur — второй такой же `PUT` (409); очистка — `DELETE` (204) и
 * повторный `DELETE` (409). Один и тот же (позиция, значение) в пределах окна —
 * это одно действие пользователя, второй запрос лишний.
 *
 * Состояние намеренно живёт в объекте-гарде (в компоненте — `useRef`), а не в
 * модульной переменной: тесты и разные экраны не делят историю.
 */

export interface RepeatGuard {
  /** true — повтор (то же key/value в пределах окна): отправку надо пропустить. */
  isRepeat(key: string, value: string): boolean;
}

/**
 * @param windowMs окно дедупликации (Enter → blur приходят в пределах миллисекунд)
 * @param now часы — подменяются в тестах
 */
export function createRepeatGuard(windowMs = 1500, now: () => number = Date.now): RepeatGuard {
  const last = new Map<string, { value: string; at: number }>();
  return {
    isRepeat(key, value) {
      const at = now();
      const prev = last.get(key);
      last.set(key, { value, at });
      return prev != null && prev.value === value && at - prev.at < windowMs;
    },
  };
}

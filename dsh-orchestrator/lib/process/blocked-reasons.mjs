// Категории простоев (этап blocked): одна точка правды для agent-timer.mjs (валидация)
// и brief.mjs (правило в брифе). Список закрыт: новая категория добавляется только здесь.
//
//   env       стенд/порт/CLI
//   docker    docker/контейнеры
//   lock      блокировки файлов (Win32)
//   provider  обрывы модели/ключа
//   sandbox   ACCESS_DENIED
//   wait      ожидание сабагента
//   unknown   причина не разобрана
export const BLOCKED_REASONS = ['env', 'docker', 'lock', 'provider', 'sandbox', 'wait', 'unknown'];

export const BLOCKED_REASON_HINTS = {
  env: 'стенд/порт/CLI',
  docker: 'docker',
  lock: 'блокировки файлов (Win32)',
  provider: 'обрывы модели/ключа',
  sandbox: 'ACCESS_DENIED',
  wait: 'ожидание сабагента',
  unknown: 'не разобрался',
};

export const isValidBlockedReason = (reason) => BLOCKED_REASONS.includes(reason);

/** Список категорий для сообщений об ошибке и брифа. */
export const blockedReasonsHelp = () =>
  BLOCKED_REASONS.map((r) => `${r} (${BLOCKED_REASON_HINTS[r]})`).join(', ');

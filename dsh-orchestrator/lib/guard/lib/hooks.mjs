/** k2169: чистые части хуков: заголовок коммита и проверка установленного тела хука. */

export const COMMIT_TYPES = ['feat', 'fix', 'refactor', 'test', 'docs', 'chore', 'ci', 'perf'];
export const MAX_SUBJECT_LENGTH = 100;
// Scope как в CI: [a-z0-9._/-]+ - k-id проходит, заглавные буквы и пробелы нет.
export const COMMIT_SUBJECT_RE = new RegExp(`^(${COMMIT_TYPES.join('|')})(\\([a-z0-9._/-]+\\))?!?: .+$`);
export const COMMIT_FORMAT_EXAMPLE = 'fix(k2457): плавный бегунок в этапах похода';

/** Первая содержательная строка сообщения: пустые строки и git-комментарии пропускаются. */
export function commitSubject(message) {
  const line = String(message ?? '')
    .split(/\r?\n/)
    .find((l) => l.trim() && !l.trimStart().startsWith('#'));
  return (line ?? '').trim();
}

/**
 * k2564: проверка заголовка коммита. null - всё в порядке, иначе текст ошибки с примером.
 * Длину считаем в code points: «100 символов» в CI, а не UTF-16 единицы.
 */
export function commitSubjectProblem(message) {
  const subject = commitSubject(message);
  if (!subject) return 'пустое сообщение коммита: нужен заголовок, например ' + COMMIT_FORMAT_EXAMPLE;
  if (!COMMIT_SUBJECT_RE.test(subject)) {
    return `Заголовок не соответствует Conventional Commits: "${subject}"`;
  }
  const length = [...subject].length;
  if (length > MAX_SUBJECT_LENGTH) {
    return `Заголовок длиннее ${MAX_SUBJECT_LENGTH} символов: ${length}`;
  }
  return null;
}

/** Маркер хуков плагина: hook_install пишет его в тело первым комментарием (k5866). */
const PLUGIN_HOOK_MARKER = '# dsh-orchestrator';

/**
 * k5866/k5806: установленный хук должен быть от hook_install плагина и звать CLI пакета
 * для своего хука. null - хук в порядке. Легаси-хуков от scripts/install-hooks.mjs больше
 * нет: их генератор удалён вместе с продуктовой обвязкой (k5984).
 *
 * @param {string} name имя хука (pre-commit, commit-msg, pre-push).
 * @param {string|null} body прочитанное тело хука.
 * @returns {string|null} проблема или null.
 */
export function hookBodyProblem(name, body) {
  const text = String(body ?? '');
  if (!text.includes(PLUGIN_HOOK_MARKER)) return `${name} не установлен или не от плагина (нужен hook_install)`;
  if (text.includes('hook ' + name)) return null;
  return `${name}: хук плагина не зовёт CLI пакета для этого хука`;
}

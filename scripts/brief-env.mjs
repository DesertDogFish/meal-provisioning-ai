/**
 * k2040 (совет #17/#21/#24/#35/#36/#38): блок «Окружение» для брифа сабагента.
 *
 * Агент не должен выяснять сам: поднят ли стенд, куда идти фронтом, где лог,
 * какие креды и какую команду запускать. Всё это приходит готовым в брифе.
 * Чистая функция без файлов и процессов: состояние стенда передаёт brief.mjs.
 */

/** Фронт дев-стенда (vite dev). */
export const FRONT_URL = 'http://localhost:5173';
/** Лог дев-бэкенда, который пишет scripts/backend.mjs. */
export const BACKEND_LOG = 'tmp/backend.log';
/** Локальный сид: пароли не дублируем, а называем источник правды (.env). */
export const DEMO_CREDS = [
  'admin@provision.app / ADMIN_PASSWORD из .env',
  'user@provision.app / DEMO_USER_PASSWORD из .env',
  'ревьюер паритета: review@provision.app / review12345 (переопределяют REVIEW_EMAIL/REVIEW_PASSWORD)',
];

/**
 * Готовый markdown-блок. stand и front - уже вынесенные вердикты (поднят/не поднят),
 * standStatus - сырая первая строка status, чтобы было видно pid и HTTP.
 */
export function renderEnvironmentBlock({ stand = 'не определено', standStatus = '', front = 'не проверено', frontUrl = FRONT_URL, logPath = BACKEND_LOG, creds = DEMO_CREDS } = {}) {
  return [
    '## Окружение (снято машиной: не выясняй сам)',
    '- стенд :8080: ' + stand,
    standStatus ? '  status: ' + standStatus : '',
    '- фронт: ' + frontUrl + ' (`npm run dev`) - ' + front,
    '- лог бэкенда: `' + logPath + '` (хвост: `tail -n 40 ' + logPath + '`; разбор: `node scripts/backend.mjs doctor`)',
    '- креды (локальный сид): ' + creds.join('; '),
    '- стенд: `node scripts/backend.mjs status | up | wait | doctor | ensure`',
    '- полигон после проверок: `node scripts/polygon.mjs --reset`',
    '- паритет: `node scripts/parity/full-diff.mjs --screen <slug>`; структура: `node scripts/parity/check.mjs --screen trip|add-meal --view web|mobile`',
  ].filter(Boolean).join('\n');
}
/** Режимы среза (k2089): базовые, дополнительные и комбинации через запятую. */
export const BRIEF_MODES = {
  research: 'исследует: только чтение, результат - факты и план',
  plan: 'планирует: оформи план в файл задачи, без кода',
  code: 'кодит: реализация в границах задачи',
  tests: 'тестирует: тесты, red→green',
  checks: 'проверяет: typecheck, lint, coverage, гейты, полигон - отчёт числами',
  parity: 'сверяет макет: гейт паритета и доведение экрана',
  review: 'ревьюит: проверить чужой срез, вынести вердикт',
  docs: 'документирует: файлы задач, доки, статусы',
  backfill: 'заполняет: журналы, итерации, архив',
  fix: 'чинит баг: воспроизвёл → починил → тест',
};

/** Пресеты комбинаций: full, audit, port, review. */
export const MODE_PRESETS = {
  full: ['plan', 'code', 'tests', 'checks'],
  audit: ['research', 'checks'],
  port: ['parity', 'code', 'tests', 'checks'],
  review: ['review', 'checks'],
};

export const DEFAULT_MODE = 'code';

const isMode = (m) => Object.prototype.hasOwnProperty.call(BRIEF_MODES, m);

/** --mode в порядке аргумента: пресеты раскрыты на месте, дубли ещё не убраны. */
function expandModes(value) {
  const raw = String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const tokens = raw.length ? raw : [DEFAULT_MODE];
  return tokens.flatMap((token) => (Object.prototype.hasOwnProperty.call(MODE_PRESETS, token) ? MODE_PRESETS[token] : [token]));
}

/**
 * Разбор --mode БЕЗ подстановки дефолта: неизвестный токен остаётся в unknown.
 * Нужен слою правил (scripts/lib/slice-rules.mjs): неизвестному режиму профильных
 * правил не достаётся - только общий контракт.
 */
export function parseModeTokens(value) {
  const sequence = expandModes(value);
  return {
    modes: [...new Set(sequence.filter(isMode))],
    unknown: sequence.filter((m) => !isMode(m)),
  };
}

/**
 * Список режимов из --mode: пресеты раскрываются, порядок сохраняется, дубли убираются.
 * Неизвестный токен НЕ теряется молча: он попадает в unknown и считается как code.
 */
export function parseModes(value) {
  const sequence = expandModes(value);
  return {
    modes: [...new Set(sequence.map((m) => (isMode(m) ? m : DEFAULT_MODE)))],
    unknown: sequence.filter((m) => !isMode(m)),
  };
}

/** Блок режимов: каждый режим строкой, порядок - как в --mode (пресет раскрыт на месте). */
export function renderModeBlock(value = '') {
  const { modes, unknown } = parseModes(value);
  return [
    '## Режим среза: ' + modes.join(', '),
    ...modes.map((m) => '- ' + m + ': ' + BRIEF_MODES[m]),
    ...(unknown.length ? ['- ВНИМАНИЕ: неизвестный режим ' + unknown.join(', ') + ' - считаю как code'] : []),
  ].join('\n');
}

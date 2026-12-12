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
 * Готовый markdown-блок. stand - уже вынесенный вердикт (поднят/не поднят),
 * standStatus - сырая первая строка status, чтобы было видно pid и HTTP.
 */
export function renderEnvironmentBlock({ stand = 'не определено', standStatus = '', frontUrl = FRONT_URL, logPath = BACKEND_LOG, creds = DEMO_CREDS } = {}) {
  return [
    '## Окружение (готовое: не выясняй сам)',
    '- стенд :8080: ' + stand,
    standStatus ? '  status: ' + standStatus : '',
    '- фронт: ' + frontUrl + ' (`npm run dev`)',
    '- лог бэкенда: `' + logPath + '` (хвост: `tail -n 40 ' + logPath + '`; разбор: `node scripts/backend.mjs doctor`)',
    '- креды (локальный сид): ' + creds.join('; '),
    '- стенд: `node scripts/backend.mjs status | up | wait | doctor | ensure`',
    '- полигон после проверок: `node scripts/polygon.mjs --reset`',
    '- паритет: `node scripts/parity/full-diff.mjs --screen <slug>`; структура: `node scripts/parity/check.mjs --screen trip|add-meal --view web|mobile`',
  ].filter(Boolean).join('\n');
}
/** Режимы среза (k2089): кодит+тестит или исследует+план. */
export const BRIEF_MODES = { code: 'кодит+тестит', research: 'исследует+план' };

/** Неизвестный/пустой режим - безопасный дефолт code. */
export function normalizeMode(value) {
  const v = String(value ?? '');
  return Object.prototype.hasOwnProperty.call(BRIEF_MODES, v) ? v : 'code';
}

/** Блок режима: что агенту можно и что от него ждут. */
export function renderModeBlock(mode = 'code') {
  const m = normalizeMode(mode);
  return [
    '## Режим среза: ' + BRIEF_MODES[m],
    m === 'code'
      ? '- можно менять код и тесты в границах задачи; каждое изменение проверяй прогоном.'
      : '- только чтение и анализ: не меняй src/backend; результат - план на кодинг (файлы, шаги, риски) и предложения по тестам.',
  ].join('\n');
}

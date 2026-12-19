/**
 * k5949: ручка «без обходов» - настройка gates.forbidBypass и единые правила отказа.
 *
 * Настройка живёт в реестре settings (§O.6) и читается всеми слоями:
 *   - guard: правило «обход» делает красным учтённый обход (маркеры bypass-count);
 *   - инструменты: setting_change не меняет pool.models и не выключает саму ручку;
 *   - CLI: импорт хвоста журналов из файла отказывает, reviews import - тоже;
 *   - хуки: pre-commit/pre-push гоняют guard strict, поэтому правило действует и там.
 *
 * Что ручка НЕ может: запретить git commit --no-verify - флаг обрабатывает сам git,
 * плагин в этот момент не вызывается. Поэтому такой обход не «запрещается», а
 * учитывается явным маркером в журнале (bypass-count) и делает guard красным.
 * Прямой SQL в store тоже не перекрыть из кода - его ловят дрейф и аудит receipts.
 */

/** Ключ настройки: true - обходы запрещены, false (дефолт) - прежнее поведение. */
export const FORBID_BYPASS_SETTING = 'gates.forbidBypass';

/** Код отказа обхода: его ловят инструменты и CLI, чтобы отдать понятное сообщение. */
export const BYPASS_ERROR_CODE = 'BYPASS_FORBIDDEN';

/**
 * Реестр известных обходов: что это, можно ли перекрыть кодом и какой путь штатный.
 * enforceable=false - технически не запретить, только учесть и покрасить guard.
 */
export const BYPASS_ROUTES = Object.freeze([
  Object.freeze({
    id: 'no-verify',
    title: 'commit/push с --no-verify (хук не исполнялся)',
    enforceable: false,
    official: 'не обходить хуки: починить причину красного guard/CI (node scripts/guard-api.mjs --strict)',
    accounting: 'маркер no-verify (и другие маркеры обхода) в ретро/метрике; guard красит их при включённой ручке',
  }),
  Object.freeze({
    id: 'reviews-import',
    title: 'ручная строка tasks/reviews.jsonl и reviews import в store',
    enforceable: true,
    official: 'вердикт пишет ревьюер штатно: review_verdict (node scripts/review-record.mjs --card <id> --reviewer <кто> --verdict approve --commit <sha> --review-dir <снимок> --tests <evidence>)',
  }),
  Object.freeze({
    id: 'settings-pool',
    title: 'setting_change по pool.models вместо pool_change (удаление/правка модели)',
    enforceable: true,
    official: 'pool_change({ model: "provider/id", count: 0 }) выключает модель, не удаляя запись; count/maxWorkers меняются там же',
  }),
  Object.freeze({
    id: 'settings-bypass-switch',
    title: 'setting_change по gates.forbidBypass - выключить саму ручку не владельцем',
    enforceable: true,
    official: 'ручку выключает только владелец (user): setting_change({ key: "gates.forbidBypass", value: false }) из сессии владельца',
  }),
  Object.freeze({
    id: 'journals-import',
    title: 'journals import из markdown-файла в store',
    enforceable: true,
    official: 'штатный писатель итерации: iteration_close (метрика, ретро, guard одним ходом)',
  }),
  Object.freeze({
    id: 'theories-import',
    title: 'theories import из tasks/theories.jsonl в store',
    enforceable: true,
    official: 'штатный писатель теорий: theories check/add (dsh-orchestrator theories ...)',
  }),
  Object.freeze({
    id: 'ci-status-import',
    title: 'ci-status import из tmp/ci-status.json в store',
    enforceable: true,
    official: 'штатный писатель статуса CI: инструмент ci_status / git-provider (dsh-orchestrator ci-status show)',
  }),
  Object.freeze({
    id: 'store-sql',
    title: 'прямой SQL или ручной CLI-обход store',
    enforceable: false,
    official: 'только инструменты плагина (card_*, pool_*, setting_*); расхождения ловят guard, drift и аудит receipts',
    accounting: 'дрейф между доской, журналами и store; receipt-аудит заявлений инструментов',
  }),
]);

const ROUTE_BY_ID = new Map(BYPASS_ROUTES.map((route) => [route.id, route]));

/** Описание маршрута обхода по id (null - неизвестный маршрут). */
export function bypassRoute(id) {
  return ROUTE_BY_ID.get(String(id)) ?? null;
}

/**
 * Включена ли ручка. source - репозиторий settings store (get), снимок настроек
 * (объект «ключ -> значение») или null: нет источника - ручка выключена.
 */
export function forbidBypassOf(source) {
  if (!source) return false;
  if (typeof source.get === 'function') return source.get(FORBID_BYPASS_SETTING, false) === true;
  return source[FORBID_BYPASS_SETTING] === true;
}

/** Отказ обхода: код BYPASS_FORBIDDEN и маршрут, чтобы вызывающий мог дополнить сообщение. */
export class BypassForbiddenError extends Error {
  constructor(routeId, { detail = '' } = {}) {
    const route = bypassRoute(routeId) ?? {
      id: String(routeId),
      title: 'действие обходит штатный путь',
      official: 'используй штатный инструмент',
    };
    super(
      'обход запрещён (gates.forbidBypass=true): ' + route.title + '. '
      + 'Штатный путь: ' + route.official + (detail ? '. ' + detail : ''),
    );
    this.name = 'BypassForbiddenError';
    this.code = BYPASS_ERROR_CODE;
    this.route = route.id;
    this.official = route.official;
  }
}

/** Бросить отказ, если ручка включена; иначе ничего не делает. */
export function assertBypassAllowed({ source, route, detail = '' } = {}) {
  if (!forbidBypassOf(source)) return;
  throw new BypassForbiddenError(route, { detail });
}

/**
 * Маркеры обхода из отчёта bypass-count, которые делают guard красным:
 * попадания в последние THRESHOLD_ITERATIONS итераций. Чистая: отчёт не меняется.
 */
export function bypassMarkerHits(report) {
  if (!report || report.threshold?.failed !== true) return [];
  return (report.threshold.hits ?? []).map((hit) => ({ marker: hit.marker, iteration: hit.iteration }));
}

/**
 * Проблема guard для включённой ручки или null: текст с маркерами и итерациями
 * плюс команда починки. Чистая - тестируется без файлов и store.
 */
export function bypassGuardProblem(report) {
  const hits = bypassMarkerHits(report);
  if (!hits.length) return null;
  const span = report.threshold.iterations ?? [];
  const iterations = span.length ? span[0] + '–' + span[span.length - 1] : 'порогового окна';
  return {
    text: 'обходы запрещены (gates.forbidBypass=true), а в итерациях ' + iterations + ' учтены: '
      + hits.map((hit) => hit.marker + '@' + hit.iteration).join(', '),
    fix: 'обход не разрешён: устрани причину и запиши штатный путь; отчёт: node scripts/bypass-count.mjs',
  };
}

/** Маршрут обхода для команды импорта CLI (null - команда не импорт из файла). */
export function importBypassRoute(command, subcommand) {
  if (subcommand !== 'import') return null;
  return {
    reviews: 'reviews-import',
    journals: 'journals-import',
    theories: 'theories-import',
    'ci-status': 'ci-status-import',
  }[String(command)] ?? null;
}

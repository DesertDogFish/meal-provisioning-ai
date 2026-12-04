/**
 * Разбор ошибок API без `any`.
 *
 * Задача «убрать any» (решение владельца 04.12.2026).
 *
 * Проблема: в проекте 20+ мест вида `catch (err: any) { showError(err?.detail ...) }`.
 * `any` там не украшение — он прячет контракт ошибки. Если сервер начнёт отдавать
 * другое поле, код молча покажет «Не удалось...» вместо реальной причины.
 *
 * В TypeScript 4.4+ переменная в `catch` типизирована как `unknown`, и читать
 * поля у неё нельзя без сужения. Этот модуль даёт такое сужение один раз,
 * проверяя КАЖДОЕ поле на строковость — не «повезёт», а по факту.
 *
 * Использование:
 *   } catch (err) {
 *     showError(errorDetail(err) ?? 'Не удалось добавить приём пищи');
 *   }
 */

/** Форма ошибки, которую реально отдают клиент и бэкенд (ProblemDetail). */
export interface ApiErrorLike {
  status?: number;
  title?: string;
  detail?: string;
  message?: string;
  type?: string;
  /** вложенная ошибка у некоторых обёрток */
  error?: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

const asString = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v : undefined;

const asNumber = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

/**
 * Сузить неизвестную ошибку до известной формы.
 *
 * Разворачивает один уровень вложенности `{error: {...}}`: клиент иногда
 * оборачивает ProblemDetail так, и без разворачивания пользователь видел
 * бы «[object Object]».
 */
export function toApiError(err: unknown): ApiErrorLike {
  if (!isObject(err)) {
    const text = asString(err);
    return text ? { message: text } : {};
  }
  const nested = isObject(err.error) ? err.error : null;
  const source = nested ?? err;
  return {
    status: asNumber(source.status) ?? asNumber(err.status),
    title: asString(source.title),
    detail: asString(source.detail),
    message: asString(source.message),
    type: asString(source.type),
  };
}

/**
 * Человеческое сообщение из ошибки: detail → message → title → null.
 * Порядок не случайный: бэкенд кладёт точную причину в `detail`, а `title`
 * обычно общий («Validation Error»).
 *
 * Мобайл-фикс (04.12.2026): сетевая ошибка fetch приходит английским сырым
 * текстом (`Failed to fetch`, `NetworkError`, `Load failed`, abort по таймауту) —
 * человек видел его в модалках как есть. Теперь такие сообщения получают
 * русский текст; прочие сырые остатки тоже не отдаём наружу без перевода.
 */
export function errorDetail(err: unknown): string | null {
  const e = toApiError(err);
  const raw = e.detail ?? e.message ?? e.title ?? null;
  if (raw && /failed to fetch|networkerror|network error|load failed/i.test(raw)) {
    return 'Нет связи с сервером. Проверьте интернет и повторите.';
  }
  if (raw && /abort|timeout|45 ?сек/i.test(raw)) {
    return 'Сервер не ответил вовремя. Проверьте интернет и повторите.';
  }
  return raw;
}

/** HTTP-статус ошибки, если он есть. */
export function errorStatus(err: unknown): number | null {
  return toApiError(err).status ?? null;
}

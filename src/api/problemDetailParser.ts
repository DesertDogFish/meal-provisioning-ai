/**
 * Подзадача 24 (план plans/done/2026-10-29-full-audit.md): разбор ответов бэкенда.
 *
 * 4xx/5xx → ApiClientError (RFC7807 ProblemDetail: status/type/title/detail/instance/
 * field-errors/usedIn), 204 и 200 с пустым телом → null, иначе JSON.
 * Выделено из client.ts без изменения логики; client.ts реэкспортирует ApiError/
 * ApiClientError, поэтому публичный контракт не меняется.
 */

export interface ApiError {
  status: number;
  type?: string;
  title: string;
  detail?: string;
  instance?: string;
  errors?: Array<{ field: string; message: string; rejectedValue?: unknown }>;
  // Контракт совпадает с бэкендом ErrorResponse.UsedInResource (record):
  // resourceType / resourceId / resourceName (id — число, Long→String Jackson не применяется к error-телам).
  usedIn?: Array<{ resourceType: string; resourceId: number; resourceName: string }>;
}

export class ApiClientError extends Error {
  constructor(public readonly error: ApiError) {
    super(error.detail || error.title);
    this.name = 'ApiClientError';
  }
}

/**
 * Мобайл-фикс (04.12.2026): сетевая ошибка fetch (`Failed to fetch`,
 * `NetworkError`, abort по таймауту) приходит английским сырым текстом и
 * показывается в модалках как есть — владелец видит «Failed to fetch» вместо
 * понятного сообщения. Даём человеческое сообщение по-русски и держим
 * диагностику в `apiError`. Правило общее: любой потребитель, показывающий
 * `err.message`, получает готовый русский текст.
 */
export function humanizeNetworkError(err: unknown): ApiError {
  const raw = err instanceof Error ? err.message : String(err);
  const isTimeout = /abort|timeout|45 ?сек/i.test(raw) || (err as Error)?.name === 'AbortError';
  const isNetwork = /failed to fetch|networkerror|network error|load failed/i.test(raw);
  if (isTimeout) {
    return {
      status: 0,
      title: 'Сервер не ответил',
      detail: 'Сервер не ответил вовремя. Проверьте интернет и повторите.',
    };
  }
  if (isNetwork) {
    return {
      status: 0,
      title: 'Нет связи с сервером',
      detail: 'Нет связи с сервером. Проверьте интернет, затем повторите.',
    };
  }
  // Прочие сырые ошибки — не показываем английский текст в UI без перевода.
  return {
    status: 0,
    title: 'Не удалось выполнить запрос',
    detail: 'Не удалось выполнить запрос. Повторите.',
  };
}

/**
 * Разбор ответа бэкенда: 4xx/5xx → ApiClientError (ProblemDetail),
 * 204/пустое тело → null, иначе JSON.
 */
export async function readEnvelope<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let errorData: ApiError;
    try {
      errorData = await response.json();
    } catch {
      // Мобайл-фикс (04.12.2026): тело не разобралось (обрыв/пусто) — не показываем
      // английский `Unknown Error` и `statusText`. Даём человеческое сообщение по статусу.
      errorData = {
        status: response.status,
        title: response.status >= 500 ? 'Сервер отдал ошибку' : 'Не удалось выполнить запрос',
        detail: response.status >= 500
          ? 'Сервер отдал ошибку. Повторите позже.'
          : 'Не удалось выполнить запрос. Повторите.',
      };
    }
    throw new ApiClientError(errorData);
  }

  if (response.status === 204) {
    return null as T;
  }

  // Fix-15 (баг «Failed to execute 'json' on 'Response': Unexpected end of
  // JSON input»): эндпоинты, отвечающие 200 с ПУСТЫМ телом, роняли парсинг —
  // вызывающий код получал исключение при фактически успешной операции.
  // Пустой текст → null. Ответы-фейки в тестах могут не иметь text() — фолбэк на .json().
  if (typeof response.text === 'function') {
    const text = await response.text();
    if (!text.trim()) return null as T;
    return JSON.parse(text) as T;
  }
  return response.json();
}

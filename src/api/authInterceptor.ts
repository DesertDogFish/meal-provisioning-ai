/**
 * Подзадача 24 (план plans/done/2026-10-29-full-audit.md): auth-интерсептор.
 *
 * Хранение access/refresh-токенов (localStorage), single-flight обновление
 * access-токена по refresh (P0.5#1), 401-retry незащищённых вызовов, очистка
 * сессии и событие `auth:session-lost` при безвозвратной потере.
 * Выделено из client.ts без изменения логики; состояние — на экземпляр
 * (как было в ApiClient), baseUrl передаётся вызывающим на каждый вызов
 * (тесты подменяют его после конструктора).
 */

const LS_ACCESS_KEY = 'accessToken';
const LS_REFRESH_KEY = 'refreshToken';

/**
 * Имя Web Locks-мьютекса для refresh.
 *
 * Лок общий для всех вкладок одного origin. Без него две вкладки могут
 * одновременно отправить один и тот же refresh UUID: бэкенд считает вторую
 * ротацию reuse/race и отзывает всю семью токенов (AuthService). Web Locks
 * есть в современных браузерах; без него поведение прежнее (single-flight
 * внутри вкладки).
 */
const REFRESH_LOCK_NAME = 'provision-auth-refresh';

/**
 * Таймаут запроса.
 *
 * Найден на живом устройстве: приложение висело на «Проверяем сессию…»
 * около МИНУТЫ. Причина не в коде экрана, а в отсутствии таймаута: бэкенд на
 * бесплатном Render засыпает, и первый запрос ждёт пробуждения 30–60 секунд.
 * `fetch` без таймаута ждёт столько, сколько нужно серверу, — а `AuthProvider`
 * держит `loading = true` ровно до ответа `/auth/me`. Пользователь всё это
 * время смотрит на спиннер и не понимает, работает приложение или нет.
 *
 * 45 секунд — компромисс: холодный старт Render (30–60 с) в большинстве
 * случаев укладывается, а настоящий обрыв сети не заставляет ждать вечно.
 * По истечении запрос отклоняется как сетевая ошибка — `AuthProvider` уже
 * умеет отличать её от «сессия мертва» и пускает по кэшу профиля.
 */
const REQUEST_TIMEOUT_MS = 45_000;

/**
 * `fetch` с таймаутом через AbortController.
 *
 * AbortError приводим к понятной сетевой ошибке: вызывающий код отличает
 * «сервер не ответил» от «сервер отказал» по наличию HTTP-статуса, и таймаут
 * обязан попасть в первую категорию (иначе офлайн-логин снова сломается).
 */
async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      // Мобайл-фикс (04.12.2026): сообщение видит человек — по-русски, без
      // английского «Failed to fetch» (иначе оно всплывает в модалках как есть).
      // `cause` недоступен (tsconfig без ES2022 в lib), поэтому исходную ошибку
      // оставляем в поле для диагностики.
      const timeoutError = new TypeError('Сервер не ответил вовремя. Проверьте интернет и повторите.');
      (timeoutError as TypeError & { cause?: unknown }).cause = err;
      throw timeoutError;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
}

/** Вызывается при безвозвратной потере сессии (refresh не помог) */
export type SessionLostHandler = () => void;

export function emitSessionLost() {
  window.dispatchEvent(new Event('auth:session-lost'));
}

export class AuthInterceptor {
  /**
   * P0.5#1: обновление access-токена по refresh-токену.
   * Single-flight: параллельные 401 ждут один общий refresh,
   * чтобы не устроить гонку ротации refresh-токенов на бэкенде.
   */
  private refreshPromise: Promise<boolean> | null = null;

  getToken(): string | null {
    return localStorage.getItem(LS_ACCESS_KEY);
  }

  refreshTokens(baseUrl: string): Promise<boolean> {
    if (this.refreshPromise) return this.refreshPromise;

    this.refreshPromise = (async () => {
      try {
        const refreshToken = localStorage.getItem(LS_REFRESH_KEY);
        if (!refreshToken) return false;

        const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
        if (!locks || typeof locks.request !== 'function') {
          return await this.performRefresh(baseUrl, refreshToken);
        }
        return await locks.request(REFRESH_LOCK_NAME, async () => {
          // Пока ждали лок, другая вкладка могла ротировать пару (или потерять
          // сессию). Тогда свой запрос не шлём: он был бы reuse-гонкой.
          if (localStorage.getItem(LS_REFRESH_KEY) !== refreshToken) {
            return Boolean(localStorage.getItem(LS_ACCESS_KEY));
          }
          return this.performRefresh(baseUrl, refreshToken);
        });
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  /** Сам запрос ротации; вызывается только под single-flight/кросс-вкладочным локом. */
  private async performRefresh(baseUrl: string, refreshToken: string): Promise<boolean> {
    try {
      // fetch напрямую: этот вызов сам не должен попадать в retry-цикл
      const response = await fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
      if (!response.ok) return false;
      const data = (await response.json()) as AuthTokens;
      if (!data.accessToken) return false;
      localStorage.setItem(LS_ACCESS_KEY, data.accessToken);
      // Бэкенд ротирует refresh-токен (старый удаляется) — сохраняем новый
      if (data.refreshToken) {
        localStorage.setItem(LS_REFRESH_KEY, data.refreshToken);
      }
      return true;
    } catch {
      return false;
    }
  }

  clearSession() {
    localStorage.removeItem(LS_ACCESS_KEY);
    localStorage.removeItem(LS_REFRESH_KEY);
  }

  /** Подписка на событие безвозвратной потери сессии (для ProtectedRoute/Layout) */
  onSessionLost(handler: SessionLostHandler): () => void {
    window.addEventListener('auth:session-lost', handler);
    return () => window.removeEventListener('auth:session-lost', handler);
  }

  async sendAuthHeader(
    method: string,
    url: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<Response> {
    const token = this.getToken();
    return fetchWithTimeout(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
        ...extraHeaders,
      },
      body: body ? JSON.stringify(body) : undefined
    });
  }

  /**
   * Отправка multipart-тела (загрузка файла). Content-Type НЕ ставим: браузер
   * сам подставляет его вместе с границей multipart — ручной заголовок ломает запрос.
   */
  async sendFile(url: string, form: FormData): Promise<Response> {
    const token = this.getToken();
    return fetch(url, {
      method: 'POST',
      headers: { ...(token && { Authorization: `Bearer ${token}` }) },
      body: form
    });
  }

  /**
   * P0.5#1: 401 от protected-эндпоинта → один refresh + повтор исходного запроса.
   * Запросы к /auth/* не ретраим (иначе гонка ротации и рекурсия).
   * Неудачный refresh → очистка сессии + `auth:session-lost`.
   *
   * @returns исходный ответ (не 401 / нет токенов) или ответ повторного запроса
   */
  async retryOnUnauthorized(params: {
    response: Response;
    /** путь без baseUrl — по нему определяем /auth/*-исключение */
    path: string;
    method: string;
    url: string;
    body?: unknown;
    headers?: Record<string, string>;
    baseUrl: string;
  }): Promise<Response> {
    let { response } = params;
    if (
      response.status === 401 &&
      !params.path.startsWith('/auth/') &&
      this.getToken() &&
      localStorage.getItem(LS_REFRESH_KEY)
    ) {
      const refreshed = await this.refreshTokens(params.baseUrl);
      if (refreshed) {
        response = await this.sendAuthHeader(params.method, params.url, params.body, params.headers);
      } else {
        this.clearSession();
        emitSessionLost();
      }
    }
    return response;
  }
}

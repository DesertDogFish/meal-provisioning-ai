/* k4943: auth-инструменты data-интерфейса для секции «Доступ» панели.
   Контракт повторяет scripts/lib/auth.mjs (k4928): наружу отдаётся только факт
   «токен задан», сам токен - один раз при генерации/перевыпуске. Реального
   бэкенда у панели пока нет, поэтому мок отвечает теми же конвертами (Приложение F). */

import { errorFromEnvelope, malformedError } from './errors';
import type { ErrorEnvelope, SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject } from './types';

/** Свитч «доступ к данным»: при true токен нужен даже с loopback (scripts/lib/auth.mjs). */
export const DATA_AUTH_SETTING = 'access.dataAuth';
/** В settings лежит только sha256-хэш токена; сам токен не хранится. */
export const TOKEN_HASH_SETTING = 'access.tokenHash';
/** Заголовок data-интерфейса. */
export const DATA_TOKEN_HEADER = 'X-Orchestrator-Token';

/** Статус для UI: только флаги, без значения токена и хэша (O.6). */
export interface AccessStatus {
  /** access.tokenHash задан: токен существует, но не восстанавливается. */
  tokenSet: boolean;
  /** access.dataAuth: токен обязателен даже с loopback-адреса. */
  dataAuth: boolean;
}

/** Контракт auth-инструментов: имена, аргументы и результаты. */
export interface AuthToolContract {
  access_status: { args: Record<string, never>; result: AccessStatus };
  access_token_show: { args: Record<string, never>; result: { token: string | null; tokenSet: boolean } };
  access_token_reissue: { args: Record<string, never>; result: { token: string; tokenSet: boolean } };
  access_auth_set: { args: { enabled: boolean }; result: AccessStatus };
}

export type AuthToolName = keyof AuthToolContract;
export type AuthToolArgs<K extends AuthToolName> = AuthToolContract[K]['args'];

/** Транспорт auth-инструментов: конверт тот же, что у инструментов плагина. */
export interface AuthTransport {
  call<K extends AuthToolName>(name: K, args: AuthToolArgs<K>): Promise<ToolEnvelope>;
}

/** Доменные операции «Доступа»: UI не знает имён инструментов и конвертов. */
export interface AuthTools {
  status(): Promise<AccessStatus>;
  /** Сгенерировать токен, если его нет, и вернуть для однократного показа; задан - null. */
  showTokenOnce(): Promise<string | null>;
  /** Перевыпуск: старый токен перестаёт работать; подтверждение спрашивает UI. */
  reissueToken(): Promise<string>;
  setDataAuth(enabled: boolean): Promise<AccessStatus>;
}

function okOrThrow(envelope: ToolEnvelope): SuccessEnvelope {
  if (envelope.ok) return envelope;
  throw errorFromEnvelope(envelope);
}

function statusFrom(envelope: SuccessEnvelope): AccessStatus {
  const tokenSet = envelope.tokenSet;
  const dataAuth = envelope.dataAuth;
  if (typeof tokenSet !== 'boolean' || typeof dataAuth !== 'boolean') {
    throw malformedError('Ответ auth-инструмента без статуса токена');
  }
  return { tokenSet, dataAuth };
}

function tokenFrom(envelope: SuccessEnvelope, allowNull: boolean): string | null {
  const token = envelope.token;
  if (token === null && allowNull) return null;
  if (typeof token !== 'string' || !token) throw malformedError('Ответ auth-инструмента без токена');
  return token;
}

export function createAuthTools(transport: AuthTransport): AuthTools {
  const call = <K extends AuthToolName>(name: K, args: AuthToolArgs<K>) => transport.call(name, args);

  return {
    async status() {
      return statusFrom(okOrThrow(await call('access_status', {})));
    },

    async showTokenOnce() {
      return tokenFrom(okOrThrow(await call('access_token_show', {})), true);
    },

    async reissueToken() {
      const token = tokenFrom(okOrThrow(await call('access_token_reissue', {})), false);
      if (token === null) throw malformedError('Перевыпуск не вернул токен');
      return token;
    },

    async setDataAuth(enabled) {
      return statusFrom(okOrThrow(await call('access_auth_set', { enabled })));
    },
  };
}

/* ---------- демо-мок: панель без реального бэкенда ---------- */

export interface MockAuthSeed {
  /** access.tokenHash задан: токен существует (значение не показывается). */
  tokenSet?: boolean;
  /** Сам токен для тестов: проверка «старый перестал работать после перевыпуска». */
  token?: string;
  /** access.dataAuth: требовать токен и с loopback. */
  dataAuth?: boolean;
}

export interface AuthCall {
  name: AuthToolName;
  args: unknown;
}

export interface MockAuthTransport extends AuthTransport {
  /** Текущий статус без вызова инструмента - для ассертов в тестах. */
  status(): AccessStatus;
  /** Примет ли data-интерфейс этот токен: после перевыпуска старый - нет. */
  accepts(token: string): boolean;
  /** Журнал вызовов: доказывает, что до подтверждения сервер не звали. */
  calls(): readonly AuthCall[];
}

let demoSeq = 0;

/** Демо-токен той же формы, что боевой (32 байта base64url), но не секрет. */
function demoToken(): string {
  const bytes = new Uint8Array(32);
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 31 + demoSeq) % 256;
    demoSeq += 1;
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function ok(fields: JsonObject = {}): ToolEnvelope {
  return { ok: true, ...fields } as ToolEnvelope;
}

function fail(code: string, message: string, hint?: string): ToolEnvelope {
  const envelope: ErrorEnvelope = { ok: false, code, message };
  if (hint) envelope.hint = hint;
  return envelope;
}

/**
 * Мок auth-инструментов: состояние в памяти, правила как у scripts/lib/auth.mjs -
 * токен отдаётся один раз, перевыпуск меняет его, dataAuth без токена не включается.
 */
export function createMockAuthTransport(seed: MockAuthSeed = {}): MockAuthTransport {
  let tokenSet = seed.tokenSet ?? false;
  let dataAuth = seed.dataAuth ?? false;
  let currentToken = tokenSet ? (seed.token ?? null) : null;
  const log: AuthCall[] = [];

  const status = (): AccessStatus => ({ tokenSet, dataAuth });

  const handlers: { [K in AuthToolName]: (args: AuthToolArgs<K>) => ToolEnvelope } = {
    access_status: () => ok({ tokenSet, dataAuth }),

    access_token_show: () => {
      if (tokenSet) return ok({ token: null, tokenSet: true });
      currentToken = demoToken();
      tokenSet = true;
      return ok({ token: currentToken, tokenSet: true });
    },

    access_token_reissue: () => {
      currentToken = demoToken();
      tokenSet = true;
      return ok({ token: currentToken, tokenSet: true });
    },

    access_auth_set: (args) => {
      if (args.enabled && !tokenSet) {
        return fail(
          'TOKEN_REQUIRED',
          'Сначала задай токен: иначе data-интерфейс закроется даже для loopback',
          'Сгенерируй токен кнопкой «Показать один раз»',
        );
      }
      dataAuth = args.enabled;
      return ok({ tokenSet, dataAuth });
    },
  };

  const call = async <K extends AuthToolName>(name: K, args: AuthToolArgs<K>): Promise<ToolEnvelope> => {
    log.push({ name, args });
    return handlers[name](args);
  };

  return {
    call,
    status,
    accepts: (token) => tokenSet && currentToken !== null && token === currentToken,
    calls: () => log,
  };
}

/** Демо-инструменты без бэкенда: пустой доступ, который наполняется из UI. */
export function createDemoAuthTools(): AuthTools {
  return createAuthTools(createMockAuthTransport());
}

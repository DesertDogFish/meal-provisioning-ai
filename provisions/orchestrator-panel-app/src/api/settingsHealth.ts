/* k5248: health-check реестра настроек панели (S7): тип находок, контракт
   settings_health и мок-транспорт с тем же конвертом {ok,...}, что у инструментов
   плагина. Классификация повторяет store (k5184): каждый ключ БД попадает ровно
   в одну категорию, а превью неизвестного значения маскирует секреты. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import { formatSettingValue } from './settings';
import type { SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonValue } from './types';

/** Заглушка секрета в превью: значение неизвестного ключа наружу не отдаётся. */
export const HEALTH_SECRET_MASK = '<secret>';

/** Длина превью: как в store - строка читается глазами, а не парсится. */
export const HEALTH_PREVIEW_LIMIT = 60;

/** Префикс зашифрованного секрета store (§6.8): такое значение не показывается. */
const ENCRYPTED_SECRET_PREFIX = 'enc:v1:';

/** Неизвестный ключ: нет в реестре §6.6, значение показано превью. */
export interface UnknownSetting {
  key: string;
  preview: string;
}

/** Невалидный ключ реестра: значение не прошло проверку, текст ошибки рядом. */
export interface InvalidSetting {
  key: string;
  error: string;
}

/** Здоровье реестра: известные ключи и три вида находок. */
export interface SettingsHealth {
  known: string[];
  unknown: UnknownSetting[];
  deprecated: string[];
  invalid: InvalidSetting[];
}

/** Контракт инструмента health-check: без аргументов, ответ - снимок реестра. */
export interface SettingsHealthToolContract {
  settings_health: { args: Record<string, never>; result: SettingsHealth };
}

export type SettingsHealthToolName = keyof SettingsHealthToolContract;
export type SettingsHealthToolArgs<K extends SettingsHealthToolName> = SettingsHealthToolContract[K]['args'];

/** Транспорт health-check: тот же конверт {ok,...}, что у инструментов плагина. */
export interface SettingsHealthTransport {
  call<K extends SettingsHealthToolName>(name: K, args: SettingsHealthToolArgs<K>): Promise<ToolEnvelope>;
}

/** Доменные операции health-check: UI не знает имён инструментов и конвертов. */
export interface SettingsHealthTools {
  check(): Promise<SettingsHealth>;
}

/* ---------- разбор ответа ---------- */

function isRecord(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringList(value: JsonValue | undefined, what: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw malformedError('Ответ settings_health: ' + what + ' - не список ключей');
  }
  return value;
}

function unknownSetting(value: JsonValue, index: number): UnknownSetting {
  if (!isRecord(value)) throw malformedError('unknown[' + index + '] - не объект');
  const { key, preview } = value;
  if (typeof key !== 'string' || !key) throw malformedError('unknown[' + index + ']: нет ключа');
  if (typeof preview !== 'string') throw malformedError('unknown[' + index + ']: нет превью значения');
  return { key, preview };
}

function invalidSetting(value: JsonValue, index: number): InvalidSetting {
  if (!isRecord(value)) throw malformedError('invalid[' + index + '] - не объект');
  const { key, error } = value;
  if (typeof key !== 'string' || !key) throw malformedError('invalid[' + index + ']: нет ключа');
  if (typeof error !== 'string' || !error) throw malformedError('invalid[' + index + ']: нет текста ошибки');
  return { key, error };
}

/**
 * Ответ settings_health -> SettingsHealth. Неполный ответ - malformed:
 * пустой баннер по битому ответу врал бы «всё ок».
 */
export function parseSettingsHealth(envelope: SuccessEnvelope): SettingsHealth {
  const { known, unknown, deprecated, invalid } = envelope;
  if (!Array.isArray(unknown)) throw malformedError('Ответ settings_health без списка unknown');
  if (!Array.isArray(invalid)) throw malformedError('Ответ settings_health без списка invalid');
  return {
    known: stringList(known, 'known'),
    unknown: unknown.map(unknownSetting),
    deprecated: stringList(deprecated, 'deprecated'),
    invalid: invalid.map(invalidSetting),
  };
}

export function createSettingsHealthTools(transport: SettingsHealthTransport): SettingsHealthTools {
  return {
    async check() {
      const envelope = await transport.call('settings_health', {});
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      return parseSettingsHealth(envelope);
    },
  };
}

/* ---------- мок-транспорт: снимок реестра, превью как в store ---------- */

/**
 * Превью значения неизвестного ключа: секреты (по имени ключа или префиксу
 * шифрования) маскируются, длинное обрезается - правила store (k5184).
 */
export function previewSettingValue(key: string, value: JsonValue): string {
  if (/secret|token|password/i.test(key)) return HEALTH_SECRET_MASK;
  const text = formatSettingValue(value);
  if (text.startsWith(ENCRYPTED_SECRET_PREFIX)) return HEALTH_SECRET_MASK;
  return text.length > HEALTH_PREVIEW_LIMIT ? text.slice(0, HEALTH_PREVIEW_LIMIT - 1) + '…' : text;
}

/** Снимок для мока: как будто в БД уже лежат такие ключи. */
export interface MockSettingsHealthSeed {
  /** Здоровые ключи реестра §6.6. */
  known?: string[];
  /** Ключи вне реестра и их сырые значения: превью маскирует секреты. */
  unknown?: { key: string; value: JsonValue }[];
  /** Ключи реестра, помеченные устаревшими. */
  deprecated?: string[];
  /** Ключи реестра с невалидным значением и текстом ошибки. */
  invalid?: { key: string; error: string }[];
}

/**
 * Демо-снимок: в реестре есть находки, чтобы баннер было видно без бэкенда.
 * Неизвестный секрет лежит открытым значением - маску считает сам мок.
 */
const DEMO_SETTINGS_HEALTH_SEED: MockSettingsHealthSeed = {
  known: ['board.theme', 'review.wipLimit'],
  unknown: [
    { key: 'legacy.oldFlag', value: true },
    { key: 'git.token', value: 'ghp_demo_secret' },
  ],
  deprecated: ['agentCannotChangeSettings'],
  invalid: [{ key: 'pool.branch', error: 'settings.pool.branch: ожидается непустая строка' }],
};

export interface SettingsHealthCall {
  name: SettingsHealthToolName;
  args: unknown;
}

export interface MockSettingsHealthTransport extends SettingsHealthTransport {
  /** Подбросить ошибку в следующий вызов инструмента. */
  failNext(name: SettingsHealthToolName, error: ToolError): void;
  /** Журнал вызовов: видно, что проверка идёт без аргументов и одним вызовом. */
  calls(): readonly SettingsHealthCall[];
}

function ok(fields: Record<string, unknown> = {}): SuccessEnvelope {
  return { ok: true, ...fields } as SuccessEnvelope;
}

/**
 * Мок-транспорт health-check: отдаёт снимок сида (по умолчанию - пустой реестр
 * без находок). Ключи сортируются, превью неизвестных значений считаются
 * теми же правилами, что и в store.
 */
export function createMockSettingsHealthTransport(seed: MockSettingsHealthSeed = {}): MockSettingsHealthTransport {
  const failures = new Map<SettingsHealthToolName, ToolError[]>();
  const log: SettingsHealthCall[] = [];

  const snapshot = (): Record<string, unknown> => ({
    known: [...(seed.known ?? [])].sort((a, b) => a.localeCompare(b)),
    unknown: (seed.unknown ?? [])
      .map(({ key, value }) => ({ key, preview: previewSettingValue(key, value) }))
      .sort((a, b) => a.key.localeCompare(b.key)),
    deprecated: [...(seed.deprecated ?? [])].sort((a, b) => a.localeCompare(b)),
    invalid: [...(seed.invalid ?? [])].sort((a, b) => a.key.localeCompare(b.key)),
  });

  const handlers: { [K in SettingsHealthToolName]: (args: SettingsHealthToolArgs<K>) => ToolEnvelope } = {
    settings_health: () => ok(snapshot()),
  };

  const call = async <K extends SettingsHealthToolName>(name: K, args: SettingsHealthToolArgs<K>): Promise<ToolEnvelope> => {
    log.push({ name, args });
    const injected = failures.get(name)?.shift();
    if (injected) throw injected;
    return handlers[name](args);
  };

  return {
    call,
    failNext(name, error) {
      const queue = failures.get(name) ?? [];
      queue.push(error);
      failures.set(name, queue);
    },
    calls() {
      return log;
    },
  };
}

/** Демо-инструменты без бэкенда: снимок с unknown и invalid - баннер виден сразу. */
export function createDemoSettingsHealthTools(): SettingsHealthTools {
  return createSettingsHealthTools(createMockSettingsHealthTransport(DEMO_SETTINGS_HEALTH_SEED));
}

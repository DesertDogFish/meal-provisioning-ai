/* k5235: перенос настроек панели (S7) - выгрузка с маскировкой секретов и импорт
   планом «ключ: старое → новое». Контракт settings_export/settings_import повторяет
   форму store (объект «ключ → значение», как у CLI settings-transfer.mjs), а мок-
   транспорт стоит поверх мока настроек: реестр §6.6 и правила значений не дублируются. */

import { ToolError, errorFromEnvelope, malformedError } from './errors';
import {
  SECRET_PLACEHOLDER,
  createMockSettingsTransport,
  createSettingsTools,
  type MockSettingsSeed,
} from './settings';
import type { SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- формы переноса ---------- */

/** Одна настройка в плане переноса: ключ реестра §6.6 и значение. */
export interface SettingEntry {
  key: string;
  value: JsonValue;
}

/** Строка плана: что было и что станет; у секретов обе стороны - заглушка. */
export interface SettingChange {
  key: string;
  old: JsonValue;
  new: JsonValue;
}

/** Ключ, который не переносится, и причина. */
export interface SettingSkip {
  key: string;
  reason: string;
}

/** Итог импорта: применённые изменения, пропуски и совпавшие ключи. */
export interface TransferResult {
  applied: SettingChange[];
  skipped: SettingSkip[];
  unchanged: string[];
}

/** Причина пропуска секрета: выгрузка несёт заглушку, а не значение. */
export const SECRET_SKIP_REASON = 'секрет: не меняется';

/* ---------- контракт инструментов settings_export / settings_import ---------- */

export interface SettingsTransferToolContract {
  settings_export: { args: Record<string, never>; result: { settings: JsonObject } };
  settings_import: { args: { settings: JsonObject; dryRun: boolean }; result: TransferResult };
}

export type SettingsTransferToolName = keyof SettingsTransferToolContract;
export type SettingsTransferToolArgs<K extends SettingsTransferToolName> = SettingsTransferToolContract[K]['args'];

/** Транспорт переноса: тот же конверт {ok,...}, что у инструментов плагина. */
export interface SettingsTransferTransport {
  call<K extends SettingsTransferToolName>(name: K, args: SettingsTransferToolArgs<K>): Promise<ToolEnvelope>;
}

export interface ImportOptions {
  /** true (по умолчанию) - только план, ничего не пишется; false - применить. */
  dryRun?: boolean;
}

/** Доменные операции переноса: UI не знает имён инструментов и конвертов. */
export interface SettingsTransferTools {
  exportSettings(): Promise<SettingEntry[]>;
  importSettings(plan: readonly SettingEntry[], options?: ImportOptions): Promise<TransferResult>;
}

/* ---------- разбор ответов ---------- */

function okOrThrow(envelope: ToolEnvelope): SuccessEnvelope {
  if (envelope.ok) return envelope;
  throw errorFromEnvelope(envelope);
}

function isRecord(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseChange(value: JsonValue | undefined): SettingChange {
  if (!isRecord(value)) throw malformedError('Строка плана - не объект');
  const { key } = value;
  if (typeof key !== 'string' || !key) throw malformedError('У строки плана нет ключа');
  if (!('old' in value) || !('new' in value)) throw malformedError('Строка плана ' + key + ': нет старого или нового значения');
  return { key, old: value.old, new: value.new };
}

function parseSkip(value: JsonValue | undefined): SettingSkip {
  if (!isRecord(value)) throw malformedError('Пропуск плана - не объект');
  const { key, reason } = value;
  if (typeof key !== 'string' || !key) throw malformedError('У пропуска плана нет ключа');
  if (typeof reason !== 'string' || !reason) throw malformedError('Пропуск ' + key + ': нет причины');
  return { key, reason };
}

/** Ответ импорта -> TransferResult; неполный ответ - malformed, а не пустой план. */
function parseResult(envelope: SuccessEnvelope): TransferResult {
  const { applied, skipped, unchanged } = envelope;
  if (!Array.isArray(applied)) throw malformedError('Ответ импорта без списка изменений');
  if (!Array.isArray(skipped)) throw malformedError('Ответ импорта без списка пропусков');
  if (!Array.isArray(unchanged) || !unchanged.every((item) => typeof item === 'string')) {
    throw malformedError('Ответ импорта: unchanged - не список ключей');
  }
  return { applied: applied.map(parseChange), skipped: skipped.map(parseSkip), unchanged };
}

/** План -> объект «ключ → значение»: ключи уникальны, иначе ошибка до запроса. */
function entriesToObject(entries: readonly SettingEntry[]): JsonObject {
  const settings: JsonObject = {};
  for (const { key, value } of entries) {
    if (!key) throw new ToolError({ code: 'validation', message: 'У записи переноса нет ключа' });
    if (Object.hasOwn(settings, key)) throw new ToolError({ code: 'validation', message: 'Ключ «' + key + '» повторяется в плане импорта' });
    settings[key] = value;
  }
  return settings;
}

/** Объект из файла/ответа -> упорядоченный план: ключи по алфавиту, как в store. */
export function entriesFromObject(settings: JsonObject): SettingEntry[] {
  return Object.keys(settings)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => ({ key, value: settings[key] }));
}

export function createSettingsTransferTools(transport: SettingsTransferTransport): SettingsTransferTools {
  return {
    async exportSettings() {
      const envelope = okOrThrow(await transport.call('settings_export', {}));
      if (!isRecord(envelope.settings)) throw malformedError('Ответ settings_export без объекта настроек');
      return entriesFromObject(envelope.settings);
    },

    async importSettings(plan, options = {}) {
      const envelope = okOrThrow(await transport.call('settings_import', {
        settings: entriesToObject(plan),
        dryRun: options.dryRun ?? true,
      }));
      return parseResult(envelope);
    },
  };
}

/* ---------- файл переноса ---------- */

/**
 * Текст файла переноса -> план. Формат - объект «ключ → значение» (его пишут и
 * панель, и CLI settings-transfer); битый JSON - ошибка validation для строки UI.
 */
export function parseTransferFile(text: string): SettingEntry[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ToolError({ code: 'validation', message: 'Файл не JSON: ' + (error instanceof Error ? error.message : String(error)) });
  }
  if (!isRecord(data as JsonValue)) {
    throw new ToolError({ code: 'validation', message: 'Файл переноса: ожидается объект «ключ → значение»' });
  }
  return entriesFromObject(data as JsonObject);
}

/** Содержимое файла выгрузки: объект «ключ → значение», совместимый с CLI settings-transfer. */
export function transferFileContent(entries: readonly SettingEntry[]): string {
  return JSON.stringify(entriesToObject(entries), null, 2) + '\n';
}

/* ---------- мок-транспорт: реестр настроек в памяти, маскировка как в store ---------- */

export interface MockTransferCall {
  name: SettingsTransferToolName;
  args: unknown;
}

export interface MockSettingsTransferTransport extends SettingsTransferTransport {
  /** Логическое значение ключа (у секрета - открытое) для ассертов тестов. */
  value(key: string): JsonValue;
  /** Подбросить ошибку в следующий вызов инструмента. */
  failNext(name: SettingsTransferToolName, error: ToolError): void;
  /** Журнал вызовов: видно, что в запрос не уехал открытый секрет. */
  calls(): readonly MockTransferCall[];
}

function ok(fields: Record<string, unknown> = {}): SuccessEnvelope {
  return { ok: true, ...fields } as SuccessEnvelope;
}

function fail(code: string, message: string, hint?: string, extra: JsonObject = {}): ToolEnvelope {
  return { ok: false, code, message, ...(hint ? { hint } : {}), ...extra };
}

/**
 * Мок-транспорт переноса: значения и реестр держит мок настроек, поэтому
 * export маскирует секреты теми же правилами, а import валидирует ключи до записи.
 * apply идёт по строкам плана; сбой строки откатывает уже записанные.
 */
export function createMockSettingsTransferTransport(seed: MockSettingsSeed = {}): MockSettingsTransferTransport {
  const settings = createMockSettingsTransport(seed);
  const tools = createSettingsTools(settings);
  const failures = new Map<SettingsTransferToolName, ToolError[]>();
  const log: MockTransferCall[] = [];

  const kinds = async (): Promise<Map<string, string>> => {
    const fields = await tools.list();
    return new Map(fields.map((field) => [field.key, field.kind]));
  };

  const handlers: { [K in SettingsTransferToolName]: (args: SettingsTransferToolArgs<K>) => Promise<ToolEnvelope> } = {
    settings_export: async () => {
      const fields = await tools.list();
      const exported: JsonObject = {};
      for (const field of fields) exported[field.key] = field.kind === 'secret' ? SECRET_PLACEHOLDER : field.value;
      return ok({ settings: exported });
    },

    settings_import: async (args) => {
      const known = await kinds();
      for (const key of Object.keys(args.settings)) {
        if (!known.has(key)) {
          return fail('SETTING_UNKNOWN', 'Ключ «' + key + '» не найден в реестре §6.6', 'settings_list() покажет всё дерево', { field: key });
        }
      }
      const applied: SettingChange[] = [];
      const skipped: SettingSkip[] = [];
      const unchanged: string[] = [];
      const changes: { key: string; old: JsonValue; value: JsonValue }[] = [];
      for (const { key, value } of entriesFromObject(args.settings)) {
        const secret = known.get(key) === 'secret';
        if (secret && value === SECRET_PLACEHOLDER) {
          skipped.push({ key, reason: SECRET_SKIP_REASON });
          continue;
        }
        const old = settings.value(key);
        if (JSON.stringify(old) === JSON.stringify(value)) {
          unchanged.push(key);
          continue;
        }
        applied.push({ key, old: secret ? SECRET_PLACEHOLDER : old, new: secret ? SECRET_PLACEHOLDER : value });
        changes.push({ key, old, value });
      }
      if (!args.dryRun) {
        const done: { key: string; old: JsonValue }[] = [];
        for (const change of changes) {
          const envelope = await settings.call('settings_set', { key: change.key, value: change.value });
          if (!envelope.ok) {
            for (const prev of done.reverse()) await settings.call('settings_set', { key: prev.key, value: prev.old });
            return envelope;
          }
          done.push(change);
        }
      }
      return ok({ applied, skipped, unchanged });
    },
  };

  const call = async <K extends SettingsTransferToolName>(name: K, args: SettingsTransferToolArgs<K>): Promise<ToolEnvelope> => {
    log.push({ name, args });
    const injected = failures.get(name)?.shift();
    if (injected) throw injected;
    return handlers[name](args);
  };

  return {
    call,
    value(key) {
      return settings.value(key);
    },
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

/** Демо-инструменты без бэкенда: реестр с дефолтами и пустым секретом. */
export function createDemoSettingsTransferTools(): SettingsTransferTools {
  return createSettingsTransferTools(createMockSettingsTransferTransport());
}

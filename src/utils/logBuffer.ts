/**
 * Кольцевой буфер логов в памяти + зеркало в localStorage с ротацией.
 *
 * Память ограничена capacity (новейшие записи), хранилище - maxStoredBytes:
 * при переполнении в localStorage остаются только новейшие записи, старые
 * выбрасываются целиком (запись не режется). Любая ошибка хранилища (quota,
 * приватный режим, отключённый localStorage) не роняет приложение - буфер
 * просто остаётся в памяти.
 */

import type { LogEntry } from './logTypes';

export interface LogBufferOptions {
  /** Сколько записей держать в памяти. */
  capacity?: number;
  /** Хранилище; undefined - взять localStorage, null - не сохранять. */
  storage?: Storage | null;
  storageKey?: string;
  /** Бюджет зеркала в байтах (по умолчанию 64 КиБ). */
  maxStoredBytes?: number;
}

const DEFAULT_CAPACITY = 200;
const DEFAULT_STORAGE_KEY = 'dsh.client-logs.v1';
const DEFAULT_MAX_STORED_BYTES = 64 * 1024;

function resolveStorage(storage: Storage | null | undefined): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function isLogEntry(value: unknown): value is LogEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'level' in value &&
    'message' in value &&
    'ts' in value
  );
}

export class LogBuffer {
  private entries: LogEntry[] = [];
  private readonly capacity: number;
  private readonly storage: Storage | null;
  private readonly storageKey: string;
  private readonly maxStoredBytes: number;

  constructor(options: LogBufferOptions = {}) {
    this.capacity = options.capacity ?? DEFAULT_CAPACITY;
    this.storage = resolveStorage(options.storage);
    this.storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;
    this.maxStoredBytes = options.maxStoredBytes ?? DEFAULT_MAX_STORED_BYTES;
    this.entries = this.load();
  }

  get size(): number {
    return this.entries.length;
  }

  push(entry: LogEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.capacity) {
      this.entries.splice(0, this.entries.length - this.capacity);
    }
    this.persist();
  }

  /** Копия записей от старых к новым. */
  snapshot(): LogEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
    this.removeStored();
  }

  private load(): LogEntry[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isLogEntry).slice(-this.capacity);
    } catch {
      return [];
    }
  }

  /** Ротация: newest-first, пока суммарный размер не упрётся в бюджет. */
  private persist(): void {
    if (!this.storage) return;
    try {
      const kept: LogEntry[] = [];
      let bytes = 0;
      for (let index = this.entries.length - 1; index >= 0; index -= 1) {
        const entry = this.entries[index];
        const size = JSON.stringify(entry).length;
        if (kept.length > 0 && bytes + size > this.maxStoredBytes) break;
        bytes += size;
        kept.unshift(entry);
      }
      this.storage.setItem(this.storageKey, JSON.stringify(kept));
    } catch {
      this.removeStored();
    }
  }

  private removeStored(): void {
    try {
      this.storage?.removeItem(this.storageKey);
    } catch {
      // Хранилище недоступно - в памяти буфер уже очищен.
    }
  }
}

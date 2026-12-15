import { afterEach, describe, expect, it, vi } from 'vitest';

import { LogBuffer } from './logBuffer';
import { REDACTED, redactContext, redactError, redactString } from './logRedaction';
import { LOG_LEVEL_WEIGHT, isLogLevel } from './logTypes';
import type { LogEntry } from './logTypes';
import { LogTransport } from './logTransport';
import { Logger, resolveLogLevel } from './logger';
import { installDebugLogPanel } from './debugLogPanel';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  failWrites = false;

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.set(key, value);
  }
}

const entry = (id: number, message = `e${id}`): LogEntry => ({
  id,
  ts: `2026-12-15T10:00:0${id % 10}.000Z`,
  level: 'error',
  message,
  context: {},
});

const silentLogger = (options: ConstructorParameters<typeof Logger>[0] = {}): Logger =>
  new Logger({ consoleSink: null, buffer: new LogBuffer({ storage: null }), ...options });

describe('logTypes', () => {
  it('знает уровни и их веса', () => {
    expect(isLogLevel('warn')).toBe(true);
    expect(isLogLevel('trace')).toBe(false);
    expect(isLogLevel(undefined)).toBe(false);
    expect(LOG_LEVEL_WEIGHT.debug).toBeLessThan(LOG_LEVEL_WEIGHT.error);
  });
});

describe('logRedaction', () => {
  it('вырезает поля по смыслу ключа, включая вложенные', () => {
    const result = redactContext({
      password: 'p@ss',
      token: 'abc',
      nested: { refreshToken: 'r', Authorization: 'Bearer x', safe: 'видно' },
      list: [{ apiKey: 'k', status: 409 }],
      status: 500,
    });

    expect(result.password).toBe(REDACTED);
    expect(result.token).toBe(REDACTED);
    expect(result.nested).toEqual({ refreshToken: REDACTED, Authorization: REDACTED, safe: 'видно' });
    expect(result.list).toEqual([{ apiKey: REDACTED, status: 409 }]);
    expect(result.status).toBe(500);
  });

  it('чистит строки: Bearer, JWT, секрет в URL, e-mail, телефон', () => {
    // nosemgrep: generic.secrets.security.detected-jwt-token.detected-jwt-token -- тестовый JWT-образец для проверки редакции логов, не секрет
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature';
    const text = redactString(
      `Authorization: Bearer abc.def.ghi; jwx=${jwt}; url=/x?token=secret123&ok=1; mail=user@example.com; tel=+7 999 123-45-67`,
    );

    expect(text).not.toContain('abc.def.ghi');
    expect(text).not.toContain(jwt);
    expect(text).not.toContain('secret123');
    expect(text).not.toContain('user@example.com');
    expect(text).not.toContain('999 123-45-67');
    expect(text).toContain('ok=1');
  });

  it('обрезает длинные строки и глубину, разрывает циклы', () => {
    expect(redactString('x'.repeat(3000))).toHaveLength(2001);

    const deep: Record<string, unknown> = {};
    let cursor = deep;
    for (let i = 0; i < 8; i += 1) {
      cursor.next = {};
      cursor = cursor.next as Record<string, unknown>;
    }
    expect(JSON.stringify(redactValueDeep(deep))).toContain('[Truncated]');

    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(redactContext(cyclic).self).toBe('[Circular]');
  });

  it('redactError: имя/сообщение/стек для Error, строка для остального', () => {
    const error = new Error('boom token=secret');
    error.name = 'BoomError';
    const redacted = redactError(error);
    expect(redacted.name).toBe('BoomError');
    expect(redacted.message).toContain('[REDACTED]');
    expect(redacted.stack).toBeDefined();

    expect(redactError('строку')).toEqual({ name: 'UnknownError', message: 'строку' });
  });
});

// redactValue не экспортируется в тестовый контракт - проверяем через контекст.
function redactValueDeep(value: unknown): unknown {
  return redactContext({ value }).value;
}

describe('LogBuffer', () => {
  it('держит в памяти не больше capacity, вытесняя старые', () => {
    const buffer = new LogBuffer({ capacity: 3, storage: null });
    for (let i = 1; i <= 5; i += 1) buffer.push(entry(i));
    expect(buffer.size).toBe(3);
    expect(buffer.snapshot().map((e) => e.id)).toEqual([3, 4, 5]);
  });

  it('сохраняет в storage и восстанавливает при следующем запуске', () => {
    const storage = new MemoryStorage();
    const first = new LogBuffer({ storage, storageKey: 'k' });
    first.push(entry(1));
    first.push(entry(2));

    const second = new LogBuffer({ storage, storageKey: 'k' });
    expect(second.snapshot().map((e) => e.id)).toEqual([1, 2]);
  });

  it('ротация по бюджету байт оставляет новейшие записи', () => {
    const storage = new MemoryStorage();
    const buffer = new LogBuffer({ storage, storageKey: 'k', maxStoredBytes: 300 });
    for (let i = 1; i <= 6; i += 1) buffer.push({ ...entry(i), message: 'm'.repeat(60) });

    const restored = new LogBuffer({ storage, storageKey: 'k' });
    const ids = restored.snapshot().map((e) => e.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThan(6);
    expect(ids[ids.length - 1]).toBe(6);
  });

  it('битое хранилище не роняет, clear удаляет ключ', () => {
    const storage = new MemoryStorage();
    storage.setItem('k', 'не json');
    const buffer = new LogBuffer({ storage, storageKey: 'k' });
    expect(buffer.size).toBe(0);

    buffer.push(entry(1));
    buffer.clear();
    expect(storage.getItem('k')).toBeNull();
  });

  it('ошибка записи в storage проглатывается, буфер живёт в памяти', () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    const buffer = new LogBuffer({ storage, storageKey: 'k' });
    expect(() => buffer.push(entry(1))).not.toThrow();
    expect(buffer.size).toBe(1);
  });
});

describe('LogTransport', () => {
  it('отправляет пачку с correlationId и Authorization, тело - без токена', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    const transport = new LogTransport({
      endpoint: '/api/v1/client-logs',
      fetchImpl: fetchMock,
      batchSize: 2,
      getAuthToken: () => 'access-token',
    });
    transport.enqueue({ ...entry(1), context: { correlationId: 'corr-1' } });
    transport.enqueue({ ...entry(2), context: { correlationId: 'corr-1' } });
    await transport.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/client-logs');
    expect((init.headers as Record<string, string>)['X-Correlation-Id']).toBe('corr-1');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer access-token');
    const body = JSON.parse(String(init.body)) as { entries: unknown[] };
    expect(body.entries).toHaveLength(2);
    expect(String(init.body)).not.toContain('access-token');
    expect(transport.pending).toBe(0);
  });

  it('обрыв сети сохраняет пачку и повтор идёт с тем же correlationId', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    const errors: unknown[] = [];
    const transport = new LogTransport({
      endpoint: '/logs',
      fetchImpl: fetchMock,
      getAuthToken: () => null,
      onSendError: (error) => errors.push(error),
    });
    transport.enqueue({ ...entry(1), context: { correlationId: 'corr-1' } });
    await transport.flush();
    expect(transport.pending).toBe(1);
    expect(errors).toHaveLength(1);

    await transport.flush();
    expect(transport.pending).toBe(0);
    const retryHeaders = fetchMock.mock.calls[1][1].headers as Record<string, string>;
    expect(retryHeaders['X-Correlation-Id']).toBe('corr-1');
    expect(retryHeaders.Authorization).toBeUndefined();
  });

  it('4xx (кроме 401/429) выбрасывает пачку, 5xx - оставляет на повтор', async () => {
    const badRequest = vi.fn().mockResolvedValue(new Response(null, { status: 400 }));
    const first = new LogTransport({ endpoint: '/logs', fetchImpl: badRequest });
    first.enqueue(entry(1));
    await first.flush();
    expect(first.pending).toBe(0);

    const serverError = vi.fn().mockResolvedValue(new Response(null, { status: 500 }));
    const second = new LogTransport({ endpoint: '/logs', fetchImpl: serverError });
    second.enqueue(entry(1));
    await second.flush();
    expect(second.pending).toBe(1);
  });

  it('очередь ограничена maxQueue: самые старые записи выбрасываются', () => {
    const transport = new LogTransport({ endpoint: '/logs', fetchImpl: vi.fn(), maxQueue: 2 });
    transport.enqueue(entry(1));
    transport.enqueue(entry(2));
    transport.enqueue(entry(3));
    expect(transport.pending).toBe(2);
  });

  it('параллельные flush ждут один и тот же промис', async () => {
    let resolveFetch: (value: Response) => void = () => {};
    const fetchMock = vi.fn().mockImplementation(
      () => new Promise<Response>((resolve) => { resolveFetch = resolve; }),
    );
    const transport = new LogTransport({ endpoint: '/logs', fetchImpl: fetchMock });
    transport.enqueue(entry(1));
    const a = transport.flush();
    const b = transport.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch(new Response(null, { status: 202 }));
    await Promise.all([a, b]);
  });
});

describe('Logger', () => {
  it('фильтрует по уровню: prod по умолчанию только warn/error', () => {
    expect(resolveLogLevel({ PROD: true })).toBe('warn');
    expect(resolveLogLevel({ PROD: false })).toBe('debug');
    expect(resolveLogLevel({ PROD: true, VITE_LOG_LEVEL: 'debug' })).toBe('debug');
    expect(resolveLogLevel({ PROD: false, VITE_LOG_LEVEL: 'мусор' })).toBe('debug');

    const logger = silentLogger({ level: 'warn' });
    logger.debug('d');
    logger.info('i');
    logger.warn('w');
    logger.error('e');
    expect(logger.getEntries().map((e) => e.level)).toEqual(['warn', 'error']);
  });

  it('пишет контекст, чистит секреты, складывает ошибку', () => {
    const logger = silentLogger();
    logger.error('упало', { screen: '/trips/37', password: 'x', status: 500 }, new Error('boom'));

    const [record] = logger.getEntries();
    expect(record.message).toBe('упало');
    expect(record.context.screen).toBe('/trips/37');
    expect(record.context.password).toBe(REDACTED);
    expect(record.context.status).toBe(500);
    expect(record.error?.message).toBe('boom');
  });

  it('базовый контекст логгера складывается с контекстом вызова', () => {
    const logger = silentLogger({ context: { screen: '/trips', card: 'k3609' } });
    logger.info('событие', { action: 'save' });
    expect(logger.getEntries()[0].context).toMatchObject({ screen: '/trips', card: 'k3609', action: 'save' });
  });

  it('подписка получает запись, отписка прекращает, exportText фильтрует', () => {
    const logger = silentLogger();
    const seen: LogEntry[] = [];
    const unsubscribe = logger.subscribe((record) => seen.push(record));
    logger.warn('первое');
    unsubscribe();
    logger.error('второе');

    expect(seen).toHaveLength(1);
    expect(logger.exportText()).toContain('первое');
    expect(logger.exportText()).toContain('второе');
    expect(logger.exportText('error')).not.toContain('первое');
  });

  it('setLevel меняет порог на лету, clear опустошает буфер', () => {
    const logger = silentLogger({ level: 'error' });
    logger.warn('скрыто');
    logger.setLevel('debug');
    logger.warn('видно');
    expect(logger.getEntries().map((e) => e.message)).toEqual(['видно']);

    logger.clear();
    expect(logger.getEntries()).toEqual([]);
  });

  it('в transport уходят только warn/error, flush доходит до транспорта', async () => {
    const enqueue = vi.fn();
    const flush = vi.fn().mockResolvedValue(undefined);
    const logger = silentLogger({ transport: { enqueue, flush } });
    logger.debug('d');
    logger.info('i');
    logger.warn('w');
    logger.error('e');
    expect(enqueue).toHaveBeenCalledTimes(2);

    await logger.flushLogs();
    expect(flush).toHaveBeenCalledTimes(1);
  });
});

describe('installDebugLogPanel', () => {
  afterEach(() => {
    document.querySelector('[data-log-panel]')?.remove();
  });

  it('показывает записи, фильтрует по уровню и тексту, копирует и чистится', async () => {
    const logger = silentLogger();
    const panel = installDebugLogPanel({ logger, doc: document });
    logger.debug('тихая отладка');
    logger.error('упал запрос', { url: '/api/x' });

    const panelElement = document.querySelector<HTMLElement>('[data-log-panel]');
    expect(panelElement).not.toBeNull();
    expect(panelElement?.textContent).toContain('тихая отладка');
    expect(panelElement?.textContent).toContain('упал запрос');

    const select = panelElement?.querySelector('select') as HTMLSelectElement;
    select.value = 'error';
    select.dispatchEvent(new Event('change'));
    expect(panelElement?.textContent).not.toContain('тихая отладка');
    expect(panelElement?.textContent).toContain('упал запрос');

    select.value = 'all';
    select.dispatchEvent(new Event('change'));
    const search = panelElement?.querySelector('input') as HTMLInputElement;
    search.value = '/api/x';
    search.dispatchEvent(new Event('input'));
    expect(panelElement?.textContent).toContain('упал запрос');
    expect(panelElement?.textContent).not.toContain('тихая отладка');

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const copy = [...(panelElement?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Копировать');
    copy?.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(String(writeText.mock.calls[0][0])).toContain('упал запрос');

    const clear = [...(panelElement?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Очистить');
    clear?.click();
    expect(logger.getEntries()).toEqual([]);

    panel.destroy();
    expect(document.querySelector('[data-log-panel]')).toBeNull();
  });
});
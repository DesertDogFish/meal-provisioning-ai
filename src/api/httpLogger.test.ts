import { afterEach, describe, expect, it, vi } from 'vitest';

import { LogBuffer } from '../utils/logBuffer';
import { Logger } from '../utils/logger';

import { createCorrelationId, createLoggedFetch } from './httpLogger';

const last = <T>(items: T[]): T => items[items.length - 1];

const makeLogger = (): Logger =>
  new Logger({ level: 'debug', consoleSink: null, buffer: new LogBuffer({ storage: null }) });

describe('createCorrelationId', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('берёт crypto.randomUUID, когда он есть', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    expect(createCorrelationId()).toBe('uuid-1');
  });

  it('падает в запасной вариант без randomUUID', () => {
    vi.stubGlobal('crypto', {});
    expect(createCorrelationId()).toMatch(/^c-[a-z0-9]+-[a-z0-9]+$/);
  });
});

describe('createLoggedFetch', () => {
  it('логирует успешный запрос: correlationId, requestId, статус, длительность, экран', async () => {
    const logger = makeLogger();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const ids = ['corr-1', 'req-1'];
    const times = [1000, 1042];
    const logged = createLoggedFetch({
      logger,
      fetchImpl: fetchMock,
      createId: () => ids.shift() ?? 'extra',
      now: () => times.shift() ?? 1042,
      getScreen: () => '/trips/37',
    });

    const response = await logged('/api/v1/trips/37', {
      method: 'post',
      headers: { Authorization: 'Bearer secret-token' },
    });

    expect(response.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Correlation-Id']).toBe('corr-1');
    expect(headers.Authorization).toBe('Bearer secret-token');
    expect(init.method).toBe('post');

    const record = last(logger.getEntries());
    expect(record.level).toBe('debug');
    expect(record.context).toMatchObject({
      screen: '/trips/37',
      action: 'POST /api/v1/trips/37',
      correlationId: 'corr-1',
      requestId: 'req-1',
      status: 200,
      durationMs: 42,
    });
    expect(JSON.stringify(record)).not.toContain('secret-token');
  });

  it('4xx логирует warn и код ProblemDetail из клона ответа', async () => {
    const logger = makeLogger();
    const body = JSON.stringify({ type: 'about:blank', title: 'Conflict', status: 409, code: 'CONCURRENT_MODIFICATION' });
    const fetchMock = vi.fn().mockResolvedValue(new Response(body, { status: 409 }));
    const logged = createLoggedFetch({ logger, fetchImpl: fetchMock, getScreen: () => '/trips' });

    await logged('/api/v1/trips/37');

    const record = last(logger.getEntries());
    expect(record.level).toBe('warn');
    expect(record.context.status).toBe(409);
    expect(record.context.code).toBe('CONCURRENT_MODIFICATION');
  });

  it('сохраняет переданный correlationId (ретрай) и даёт новый requestId на попытку', async () => {
    const logger = makeLogger();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const requestIds = ['req-1', 'req-2'];
    const logged = createLoggedFetch({
      logger,
      fetchImpl: fetchMock,
      createId: () => requestIds.shift() ?? 'extra',
      getScreen: () => '/trips',
    });
    const headers = { 'X-Correlation-Id': 'corr-fixed' };

    await logged('/api/v1/trips/37', { headers });
    await logged('/api/v1/trips/37', { headers });

    const calls = fetchMock.mock.calls as [string, RequestInit][];
    expect((calls[0][1].headers as Record<string, string>)['X-Correlation-Id']).toBe('corr-fixed');
    expect((calls[1][1].headers as Record<string, string>)['X-Correlation-Id']).toBe('corr-fixed');
    const outgoing = logger.getEntries().filter((entry) => entry.message.startsWith('→'));
    expect(outgoing.map((entry) => entry.context.requestId)).toEqual(['req-1', 'req-2']);
  });

  it('достаёт код из префикса detail, когда отдельного поля нет', async () => {
    const logger = makeLogger();
    const body = JSON.stringify({ title: 'Conflict', status: 409, detail: 'CONCURRENT_MODIFICATION: данные изменились' });
    const logged = createLoggedFetch({
      logger,
      fetchImpl: vi.fn().mockResolvedValue(new Response(body, { status: 409 })),
    });

    await logged('/api/v1/trips/37');

    const entries = logger.getEntries();
    expect(entries[entries.length - 1].context.code).toBe('CONCURRENT_MODIFICATION');
  });

  it('5xx логирует error', async () => {
    const logger = makeLogger();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    const logged = createLoggedFetch({ logger, fetchImpl: fetchMock });

    await logged('/api/v1/meta');

    expect(last(logger.getEntries()).level).toBe('error');
    expect(last(logger.getEntries()).context.code).toBeUndefined();
  });

  it('сетевой обрыв логирует error с причиной и пробрасывает исключение', async () => {
    const logger = makeLogger();
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const logged = createLoggedFetch({ logger, fetchImpl: fetchMock });

    await expect(logged('/api/v1/meta')).rejects.toThrow('Failed to fetch');

    const record = last(logger.getEntries());
    expect(record.level).toBe('error');
    expect(record.error?.message).toBe('Failed to fetch');
    expect(record.context.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('модуль ставит window.__logs и dev-панель', () => {
    expect(typeof window.__logs).toBe('function');
    expect(typeof window.__logEntries).toBe('function');
    expect(typeof window.__logClear).toBe('function');
    expect(document.querySelector('[data-log-panel]')).not.toBeNull();
  });
});
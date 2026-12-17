import { describe, expect, it } from 'vitest';
import { createHttpTransport, httpCodeToErrorCode, parseEnvelope } from '../transport';
import { ToolError } from '../errors';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('parseEnvelope', () => {
  it('accepts the ok envelope and keeps extra fields', () => {
    const envelope = parseEnvelope({ ok: true, cards: [], message: 'Найдено 0' });
    expect(envelope.ok).toBe(true);
    if (envelope.ok) expect(envelope.message).toBe('Найдено 0');
  });

  it('normalizes the error envelope and keeps the hint', () => {
    const envelope = parseEnvelope({ ok: false, code: 'CARD_NOT_FOUND', message: 'нет', hint: 'card_find' });
    expect(envelope.ok).toBe(false);
    if (!envelope.ok) {
      expect(envelope.code).toBe('CARD_NOT_FOUND');
      expect(envelope.hint).toBe('card_find');
    }
  });

  it('rejects a body without ok or a non-object', () => {
    expect(() => parseEnvelope({ cards: [] })).toThrowError(/ok/);
    expect(() => parseEnvelope('nope')).toThrowError(/объект/);
  });
});

describe('httpCodeToErrorCode', () => {
  it('maps HTTP statuses to panel codes', () => {
    expect(httpCodeToErrorCode(400)).toBe('validation');
    expect(httpCodeToErrorCode(401)).toBe('forbidden');
    expect(httpCodeToErrorCode(403)).toBe('forbidden');
    expect(httpCodeToErrorCode(404)).toBe('not_found');
    expect(httpCodeToErrorCode(409)).toBe('conflict');
    expect(httpCodeToErrorCode(429)).toBe('rate_limited');
    expect(httpCodeToErrorCode(500)).toBe('server');
    expect(httpCodeToErrorCode(418)).toBe('unknown');
  });
});

describe('createHttpTransport', () => {
  it('posts args as JSON to the tool route', async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const transport = createHttpTransport({
      fetchImpl: async (input, init) => {
        seen.push({ url: String(input), init });
        return jsonResponse({ ok: true, cards: [] });
      },
    });

    const envelope = await transport.call('card_find', { column: 'todo' });
    expect(envelope.ok).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('/api/orchestrator/tools/card_find');
    expect(seen[0].init?.method).toBe('POST');
    expect(JSON.parse(String(seen[0].init?.body))).toEqual({ column: 'todo' });
  });

  it('uses a custom endpoint and headers', async () => {
    let url = '';
    const transport = createHttpTransport({
      endpoint: (name) => '/plugin/' + name,
      headers: () => ({ 'x-token': 't1' }),
      fetchImpl: async (input, init) => {
        url = String(input);
        expect((init?.headers as Record<string, string>)['x-token']).toBe('t1');
        return jsonResponse({ ok: true, models: [] });
      },
    });
    await transport.call('pool_show', {});
    expect(url).toBe('/plugin/pool_show');
  });

  it('fails offline before touching fetch when there is no connection', async () => {
    let called = 0;
    const transport = createHttpTransport({
      isOnline: () => false,
      fetchImpl: async () => {
        called += 1;
        return jsonResponse({ ok: true, cards: [] });
      },
    });
    await expect(transport.call('card_find', {})).rejects.toMatchObject({ code: 'offline' });
    expect(called).toBe(0);
  });

  it('maps a network failure to offline', async () => {
    const transport = createHttpTransport({
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await expect(transport.call('card_find', {})).rejects.toMatchObject({ code: 'offline' });
  });

  it('maps a hung request to a timeout', async () => {
    const hanging: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    const transport = createHttpTransport({ fetchImpl: hanging, timeoutMs: 10 });
    await expect(transport.call('tick_report', {})).rejects.toMatchObject({ code: 'timeout' });
  });

  it('treats gateway errors as offline', async () => {
    const transport = createHttpTransport({ fetchImpl: async () => jsonResponse({ ok: false }, 503) });
    await expect(transport.call('card_find', {})).rejects.toMatchObject({ code: 'offline' });
  });

  it('reads a ProblemDetail body on 404', async () => {
    const transport = createHttpTransport({
      fetchImpl: async () => jsonResponse({ title: 'Not Found', detail: 'k9999 не найдена' }, 404),
    });
    await expect(transport.call('card_show', { id: 'k9999' })).rejects.toMatchObject({
      code: 'not_found',
      message: 'k9999 не найдена',
    });
  });

  it('prefers the tool error envelope over the HTTP code', async () => {
    const transport = createHttpTransport({
      fetchImpl: async () => jsonResponse({ ok: false, code: 'NEEDS_OWNER_INSTRUCTION', message: 'нужна команда', hint: 'ownerInstruction' }, 400),
    });
    const error = await transport.call('setting_change', { key: 'release.autoPush', value: true }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolError);
    expect(error).toMatchObject({ code: 'needs_owner_instruction', serverCode: 'NEEDS_OWNER_INSTRUCTION', hint: 'ownerInstruction' });
  });

  it('rejects a non-JSON body as malformed', async () => {
    const transport = createHttpTransport({ fetchImpl: async () => new Response('oops', { status: 200 }) });
    await expect(transport.call('card_find', {})).rejects.toMatchObject({ code: 'malformed' });
  });
});

/* Транспорт панели: адреса роутов хоста, конверты ошибок и честный отказ без мока. */
import { describe, expect, it, vi } from 'vitest';
import { PANEL_ROUTES, createPanelHttp, createPanelTransport, notConnected } from '../httpTransport';
import { ToolError } from '../errors';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

interface Call {
  url: string;
  init: RequestInit;
}

/** fetch, который записывает вызовы и отвечает заданной очередью ответов. */
function recordingFetch(...responses: Response[]) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error('лишний запрос: ' + String(input));
    return next;
  });
  return { calls, fetchImpl };
}

describe('createPanelHttp', () => {
  it('GET-роут: путь, workspaceId в query и same-origin без тела', async () => {
    const { calls, fetchImpl } = recordingFetch(jsonResponse({ columns: [], cards: [] }));
    const http = createPanelHttp({ fetchImpl, isOnline: () => true, workspaceId: () => 'ws-1' });
    await http.request('board');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/orchestrator/board?workspaceId=ws-1');
    expect(calls[0].init.method).toBe('GET');
    expect(calls[0].init.body).toBeUndefined();
    expect(calls[0].init.credentials).toBe('same-origin');
  });

  it('POST-роут: JSON-тело и content-type, пустые query не пишутся', async () => {
    const { calls, fetchImpl } = recordingFetch(jsonResponse({ ok: true, card: { id: 'k1' } }));
    const http = createPanelHttp({ fetchImpl, isOnline: () => true });
    await http.request('change', { body: { id: 'k1', patch: { priority: 'P1' } } });
    expect(calls[0].url).toBe('/api/orchestrator/card/change');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers).toMatchObject({ 'content-type': 'application/json' });
    expect(calls[0].init.body).toBe(JSON.stringify({ id: 'k1', patch: { priority: 'P1' } }));
  });

  it('конверт отказа хоста -> ToolError с серверным кодом', async () => {
    const { fetchImpl } = recordingFetch(jsonResponse({ ok: false, code: 'CARD_NOT_FOUND', message: 'нет карточки' }, 404));
    const http = createPanelHttp({ fetchImpl, isOnline: () => true });
    await expect(http.request('card', { query: { id: 'k404' } })).rejects.toMatchObject({
      code: 'not_found',
      serverCode: 'CARD_NOT_FOUND',
      message: 'нет карточки',
    });
  });

  it('502/503/504 - offline, а не ошибка сервера', async () => {
    const { fetchImpl } = recordingFetch(new Response('', { status: 503 }));
    const http = createPanelHttp({ fetchImpl, isOnline: () => true });
    await expect(http.request('health')).rejects.toMatchObject({ code: 'offline' });
  });

  it('офлайн не доходит до сети', async () => {
    const fetchImpl = vi.fn();
    const http = createPanelHttp({ fetchImpl, isOnline: () => false });
    await expect(http.request('board')).rejects.toMatchObject({ code: 'offline' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('таблица роутов повторяет хост: пути под /api/orchestrator', () => {
    const names = Object.keys(PANEL_ROUTES);
    expect(names).toContain('board');
    expect(names).toContain('flowEvent');
    expect(names).toContain('soulRestore');
    for (const route of Object.values(PANEL_ROUTES)) expect(route.path.startsWith('/')).toBe(true);
  });
});

describe('createPanelTransport', () => {
  it('card_show: ответ роута card становится конвертом инструмента', async () => {
    const { fetchImpl } = recordingFetch(jsonResponse({
      id: 'k1', title: 'Карточка', comments: [{ id: 'c1' }], children: [], events: [{ id: 7 }],
    }));
    const transport = createPanelTransport({ fetchImpl, isOnline: () => true });
    const envelope = await transport.call('card_show', { id: 'k1' });
    expect(envelope).toMatchObject({ ok: true, comments: [{ id: 'c1' }], events: [{ id: 7 }] });
  });

  it('setting_show: значение берётся из дерева настроек по ключу', async () => {
    const { fetchImpl } = recordingFetch(jsonResponse({ settings: { pool: { size: 3 } } }));
    const transport = createPanelTransport({ fetchImpl, isOnline: () => true });
    await expect(transport.call('setting_show', { key: 'pool.size' })).resolves.toMatchObject({
      ok: true, settings: { pool: { size: 3 } }, key: 'pool.size', value: 3,
    });
  });

  it('инструмент без хост-роута - «не подключено», без мока и без сети', async () => {
    const fetchImpl = vi.fn();
    const transport = createPanelTransport({ fetchImpl, isOnline: () => true });
    await expect(transport.call('card_create', { title: 'Новая', type: 'feat' })).rejects.toMatchObject({
      serverCode: 'NOT_CONNECTED',
      message: expect.stringContaining('не подключён'),
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(notConnected('card_move')).toBeInstanceOf(ToolError);
  });
});

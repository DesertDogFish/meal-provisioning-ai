// @vitest-environment happy-dom
/* k5088 · экран «Агенты»: мок-инструмент agents_list, таблица live-статусов,
   фильтр по статусу, пусто/ошибка, автообновление по курсору. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ToolError } from '../api/errors';
import {
  AGENT_STATUS_LABELS,
  SEED_AGENTS,
  SEED_AGENTS_CURSOR,
  createAgentsApi,
  createMockAgentsTransport,
  formatContact,
  type Agent,
  type AgentsApi,
  type MockAgentSeed,
} from '../api/agents';
import { Agents } from './Agents';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(seed?: MockAgentSeed) {
  const transport = createMockAgentsTransport(seed ? { seed } : {});
  return { transport, api: createAgentsApi(transport) };
}

describe('агенты: контракт и мок-транспорт', () => {
  it('list разбирает конверт, а курсор возвращается и уходит в следующий вызов', async () => {
    const { transport, api } = setup();
    const page = await api.list();
    expect(page.agents.map((agent) => agent.id)).toEqual(SEED_AGENTS.map((agent) => agent.id));
    expect(page.cursor).toBe(SEED_AGENTS_CURSOR);

    await api.list({ cursor: page.cursor });
    const calls = transport.calls();
    expect(calls.map((call) => call.name)).toEqual(['agents_list', 'agents_list']);
    expect(calls[1].args).toEqual({ cursor: SEED_AGENTS_CURSOR });
  });

  it('failNext бросает ошибку один раз, snapshot остаётся прежним', async () => {
    const { transport, api } = setup();
    transport.failNext('agents_list', new ToolError({ code: 'server', message: 'store недоступен' }));
    await expect(api.list()).rejects.toThrow('store недоступен');
    await expect(api.list()).resolves.toMatchObject({ cursor: SEED_AGENTS_CURSOR });
    expect(transport.snapshot().agents).toHaveLength(SEED_AGENTS.length);
  });

  it('битая строка реестра - malformed, а не пустая таблица', async () => {
    const { api } = setup({ agents: [{ ...SEED_AGENTS[0], id: '' }] });
    await expect(api.list()).rejects.toThrow(/нет id/);
  });
});

describe('агенты: формат контакта', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  it('минуты, часы, дни и прочерк вместо мусора', () => {
    expect(formatContact('2026-12-18T11:59:40Z', now)).toBe('только что');
    expect(formatContact('2026-12-18T11:48:00Z', now)).toBe('12 мин назад');
    expect(formatContact('2026-12-18T09:00:00Z', now)).toBe('3 ч назад');
    expect(formatContact('2026-12-16T12:00:00Z', now)).toBe('2 дн назад');
    expect(formatContact(null, now)).toBe('—');
    expect(formatContact('не дата', now)).toBe('—');
  });
});

describe('агенты: экран', () => {
  it('таблица показывает все live-статусы и поля строки', async () => {
    const { api } = setup();
    render(<Agents api={api} refreshMs={0} />);
    const table = await screen.findByRole('table', { name: 'Агенты' });
    for (const name of ['агент', 'статус', 'карточка', 'модель', 'последний контакт']) {
      expect(within(table).getByRole('columnheader', { name })).toBeTruthy();
    }
    for (const agent of SEED_AGENTS) {
      const row = within(table).getByText(agent.id).closest('tr');
      if (!row) throw new Error('нет строки ' + agent.id);
      expect(within(row).getByText(AGENT_STATUS_LABELS[agent.status])).toBeTruthy();
      expect(row.querySelector('.agent-status.is-' + agent.status)).toBeTruthy();
      if (agent.cardId) expect(within(row).getByText(agent.cardId)).toBeTruthy();
      if (agent.model) expect(within(row).getByText(agent.model)).toBeTruthy();
    }
    expect(screen.getByText(/6 агентов/)).toBeTruthy();
  });

  it('фильтр по статусу сужает таблицу, «все» возвращает', async () => {
    const { api } = setup();
    render(<Agents api={api} refreshMs={0} />);
    await screen.findByRole('table', { name: 'Агенты' });
    const filter = screen.getByRole('group', { name: 'Фильтр по статусу' });

    fireEvent.click(within(filter).getByRole('button', { name: /^упал/ }));
    expect(screen.getByRole('table', { name: 'Агенты' }).querySelectorAll('tbody tr')).toHaveLength(1);
    expect(screen.getByText('reviewer-1m')).toBeTruthy();

    fireEvent.click(within(filter).getByRole('button', { name: /^все/ }));
    expect(screen.getByRole('table', { name: 'Агенты' }).querySelectorAll('tbody tr')).toHaveLength(SEED_AGENTS.length);
  });

  it('пустой результат фильтра честно говорит об этом и сбрасывается', async () => {
    const { api } = setup({ agents: [SEED_AGENTS[0]] });
    render(<Agents api={api} refreshMs={0} />);
    await screen.findByRole('table', { name: 'Агенты' });

    fireEvent.click(screen.getByRole('button', { name: /^упал/ }));
    expect(screen.getByText('Нет агентов со статусом «упал»')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Агенты' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтр' }));
    expect(screen.getByRole('table', { name: 'Агенты' })).toBeTruthy();
  });

  it('пусто: «Агентов нет», без таблицы', async () => {
    const { api } = setup({ agents: [] });
    render(<Agents api={api} refreshMs={0} />);
    expect(await screen.findByText('Агентов нет')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('ошибка загрузки: причина и «Повторить» до данных', async () => {
    const { transport, api } = setup();
    transport.failNext('agents_list', new ToolError({ code: 'offline', message: 'Нет связи с плагином' }));
    render(<Agents api={api} refreshMs={0} />);
    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('Нет связи с плагином')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByRole('table', { name: 'Агенты' })).toBeTruthy();
  });

  it('автообновление продолжает с курсора прошлого ответа', async () => {
    const { transport, api } = setup();
    render(<Agents api={api} refreshMs={20} />);
    await screen.findByRole('table', { name: 'Агенты' });
    await waitFor(() => expect(transport.calls().filter((call) => call.name === 'agents_list').length).toBeGreaterThanOrEqual(2));
    const calls = transport.calls().filter((call) => call.name === 'agents_list');
    expect(calls[0].args).toEqual({});
    expect(calls[1].args).toEqual({ cursor: SEED_AGENTS_CURSOR });
  });

  it('новый ответ обновления заменяет таблицу', async () => {
    const pages: Agent[][] = [
      [SEED_AGENTS[0]],
      [{ ...SEED_AGENTS[0], id: 'coder-9z', status: 'idle', cardId: null }],
    ];
    let call = 0;
    const api: AgentsApi = {
      list: async () => ({ agents: pages[Math.min(call++, pages.length - 1)], cursor: call }),
    };
    render(<Agents api={api} refreshMs={20} />);
    expect(await screen.findByText('lead')).toBeTruthy();
    expect(await screen.findByText('coder-9z')).toBeTruthy();
    expect(screen.queryByText('lead')).toBeNull();
  });

  it('маршрут /agents открывает экран внутри каркаса, таб «Агенты» активен', async () => {
    render(
      <MemoryRouter initialEntries={['/agents']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('table', { name: 'Агенты' })).toBeTruthy();
    const tabs = screen.getByRole('navigation', { name: 'Разделы оркестратора' });
    expect(tabs.getAttribute('data-active')).toBe('agents');
  });

  it('таб «Агенты» в шапке ведёт на /agents и становится активным', async () => {
    render(
      <MemoryRouter initialEntries={['/board']}>
        <App />
      </MemoryRouter>,
    );
    const tabs = screen.getByRole('navigation', { name: 'Разделы оркестратора' });
    expect(tabs.getAttribute('data-active')).toBe('board');

    fireEvent.click(within(tabs).getByRole('link', { name: 'Агенты' }));

    expect(await screen.findByRole('table', { name: 'Агенты' })).toBeTruthy();
    expect(tabs.getAttribute('data-active')).toBe('agents');
  });

  it('скелетон загрузки StateView не даёт warning о дублях React-key', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { api } = setup();
    render(<Agents api={api} refreshMs={0} />);
    await screen.findByRole('table', { name: 'Агенты' });

    const duplicateKeys = error.mock.calls
      .map((call) => call.map(String).join(' '))
      .filter((line) => line.includes('same key'));
    expect(duplicateKeys).toEqual([]);
  });
});

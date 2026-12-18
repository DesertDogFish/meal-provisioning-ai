// @vitest-environment happy-dom
/* k5257 · действия над агентом в экране «Агенты»: пинг и ретайр с оптимистичным
   статусом, откатом при ошибке и недоступными кнопками у retired. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolError } from '../api/errors';
import { SEED_AGENTS, createAgentsApi, createMockAgentsTransport, type Agent } from '../api/agents';
import { Agents } from './Agents';

afterEach(cleanup);

function setup(options: { agents?: Agent[]; delayMs?: number } = {}) {
  const transport = createMockAgentsTransport({
    ...(options.agents ? { seed: { agents: options.agents } } : {}),
    ...(options.delayMs ? { delayMs: options.delayMs } : {}),
  });
  return { transport, api: createAgentsApi(transport) };
}

type Setup = ReturnType<typeof setup>;

async function renderTable({ api }: Setup) {
  render(<Agents api={api} refreshMs={0} />);
  return screen.findByRole('table', { name: 'Агенты' });
}

/** Строка таблицы по id агента: модалка тоже называет id, поэтому поиск в пределах таблицы. */
function rowOf(id: string): HTMLElement {
  const table = screen.getByRole('table', { name: 'Агенты' });
  const row = within(table).getByText(id).closest('tr');
  if (!row) throw new Error('нет строки ' + id);
  return row;
}

function openRetire(id: string): HTMLElement {
  fireEvent.click(within(rowOf(id)).getByRole('button', { name: 'Ретайр' }));
  return screen.getByRole('alertdialog', { name: 'Вывести агента' });
}

describe('агенты: пинг', () => {
  it('пинг успешен: кнопка занята, ответ обновляет последний контакт', async () => {
    const setupResult = setup({ delayMs: 20 });
    await renderTable(setupResult);

    fireEvent.click(within(rowOf('lead')).getByRole('button', { name: 'Пинг' }));

    const busy = within(rowOf('lead')).getByRole('button', { name: 'Пинг…' });
    expect(busy).toHaveProperty('disabled', true);
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(within(rowOf('lead')).getByText('пинг…')).toBeTruthy();

    await waitFor(() => expect(within(rowOf('lead')).getByRole('button', { name: 'Пинг' })).toHaveProperty('disabled', false));
    expect(rowOf('lead').querySelector('time')?.textContent).toBe('только что');
    expect(setupResult.transport.calls().filter((call) => call.name === 'agent_ping')).toEqual([
      { name: 'agent_ping', args: { id: 'lead' } },
    ]);
  });

  it('пинг с ошибкой: строка откатывается, таблица цела, причина видна', async () => {
    const setupResult = setup();
    setupResult.transport.failNext('agent_ping', new ToolError({ code: 'server', message: 'store недоступен' }));
    await renderTable(setupResult);
    const before = rowOf('lead').querySelector('time')?.textContent;

    fireEvent.click(within(rowOf('lead')).getByRole('button', { name: 'Пинг' }));

    expect(await screen.findByText('store недоступен')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Агенты' })).toBeTruthy();
    expect(rowOf('lead').querySelector('time')?.textContent).toBe(before);
    expect(within(rowOf('lead')).getByRole('button', { name: 'Пинг' })).toHaveProperty('disabled', false);
    expect(setupResult.transport.snapshot().agents.find((agent) => agent.id === 'lead')?.lastContactAt).toBe(
      SEED_AGENTS[0].lastContactAt,
    );
  });
});

describe('агенты: ретайр', () => {
  it('ретайр требует причину: пустая не уходит в инструмент, модалка остаётся', async () => {
    const setupResult = setup();
    await renderTable(setupResult);
    const dialog = openRetire('coder-3au');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Ретайр' }));

    expect(await within(dialog).findByText('Причина обязательна: без неё агент не выводится')).toBeTruthy();
    expect(setupResult.transport.calls().some((call) => call.name === 'agent_retire')).toBe(false);
    expect(screen.getByRole('alertdialog', { name: 'Вывести агента' })).toBeTruthy();
  });

  it('ретайр успешен: причина уходит в инструмент, строка сразу «выведен», кнопки исчезают', async () => {
    const setupResult = setup({ delayMs: 20 });
    await renderTable(setupResult);
    const dialog = openRetire('coder-3au');
    fireEvent.change(within(dialog).getByLabelText('Причина'), { target: { value: 'слот освобождён' } });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Ретайр' }));

    // оптимистично: терминальный статус виден до ответа инструмента
    expect(within(rowOf('coder-3au')).getByText('выведен')).toBeTruthy();
    expect(within(rowOf('coder-3au')).queryByRole('button', { name: 'Пинг' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Ретайр…' })).toHaveProperty('disabled', true);

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(setupResult.transport.calls().find((call) => call.name === 'agent_retire')?.args).toEqual({
      id: 'coder-3au',
      reason: 'слот освобождён',
    });
    expect(setupResult.transport.snapshot().agents.find((agent) => agent.id === 'coder-3au')?.status).toBe('retired');
  });

  it('ретайр с ошибкой: статус откатывается, причина ошибки остаётся в модалке', async () => {
    const setupResult = setup();
    setupResult.transport.failNext('agent_retire', new ToolError({ code: 'conflict', message: 'Агент уже выведен' }));
    await renderTable(setupResult);
    const dialog = openRetire('coder-3au');
    fireEvent.change(within(dialog).getByLabelText('Причина'), { target: { value: 'слот освобождён' } });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Ретайр' }));

    expect(await within(dialog).findByText('Агент уже выведен')).toBeTruthy();
    expect(within(rowOf('coder-3au')).getByText('идёт')).toBeTruthy();
    expect(within(rowOf('coder-3au')).getByRole('button', { name: 'Пинг' })).toBeTruthy();
    expect(screen.getByRole('alertdialog', { name: 'Вывести агента' })).toBeTruthy();
  });

  it('у retired нет кнопок действий', async () => {
    const setupResult = setup();
    await renderTable(setupResult);
    const retired = SEED_AGENTS.find((agent) => agent.status === 'retired');
    if (!retired) throw new Error('в сиде нет retired');

    const row = rowOf(retired.id);
    expect(within(row).queryByRole('button', { name: 'Пинг' })).toBeNull();
    expect(within(row).queryByRole('button', { name: 'Ретайр' })).toBeNull();
    expect(within(rowOf('lead')).getByRole('button', { name: 'Пинг' })).toBeTruthy();
  });
});

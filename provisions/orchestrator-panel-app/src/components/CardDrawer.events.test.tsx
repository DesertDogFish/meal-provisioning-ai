// @vitest-environment happy-dom
/* k5232 · история событий карточки в drawer: контракт log_tail с фильтром card,
   лента с чипом типа, временем, актором и кратким payload, фильтр по типу,
   «показать ещё» по курсору, дедуп по id, пусто/ошибка/загрузка. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '../api/errors';
import {
  applyPage,
  createCardEventsApi,
  formatEventTime,
  mergeEvents,
  payloadBrief,
  type CardEventsApi,
  type CardEventsPage,
} from '../api/cardEvents';
import {
  createMockJournalTransport,
  journalEnvelope,
  parseJournalEvent,
  type JournalEvent,
} from '../api/journal';
import type { JsonValue } from '../api/types';
import { PanelProvider, usePanel } from './panelStore';
import { CardDrawer, CardEventsSection } from './CardDrawer';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function eventsApi(seed?: Parameters<typeof createMockJournalTransport>[0]) {
  const transport = createMockJournalTransport(seed);
  return { transport, api: createCardEventsApi(transport) };
}

function ev(id: number): JournalEvent {
  return parseJournalEvent(journalEnvelope({ id, ts: '2026-12-18T10:0' + id + ':00', kind: 'ci', cardId: 'k1' }));
}

describe('card events: контракт log_tail и мок-транспорт', () => {
  it('list передаёт card, limit и since курсором', async () => {
    const { transport, api } = eventsApi();
    const first = await api.list('k4687', { limit: 2 });
    expect(transport.calls()).toEqual([{ name: 'log_tail', args: { card: 'k4687', limit: 2 } }]);
    expect(first.events.map((event) => event.id)).toEqual([103, 104]);
    expect(first.cursor).toBe(104);
    expect(first.hasMore).toBe(true);

    const second = await api.list('k4687', { since: first.cursor, limit: 2 });
    expect(transport.calls()[1]).toEqual({ name: 'log_tail', args: { card: 'k4687', since: 104, limit: 2 } });
    expect(second.events.map((event) => event.id)).toEqual([105, 106]);
  });

  it('дедуп по id: повтор и события не старше курсора отбрасываются', async () => {
    const batch = [
      journalEnvelope({ id: 3, ts: '2026-12-18T10:03:00', kind: 'ci', cardId: 'k1' }),
      journalEnvelope({ id: 1, ts: '2026-12-18T10:01:00', kind: 'create', cardId: 'k1' }),
      journalEnvelope({ id: 3, ts: '2026-12-18T10:03:00', kind: 'ci', cardId: 'k1' }),
      journalEnvelope({ id: 2, ts: '2026-12-18T10:02:00', kind: 'commit', cardId: 'k1' }),
    ];
    const api = createCardEventsApi({
      call: async () => ({ ok: true, events: JSON.parse(JSON.stringify(batch)) as JsonValue }),
    });
    const page = await api.list('k1', { limit: 2 });
    expect(page.events.map((event) => event.id)).toEqual([1, 2, 3]);
    expect(page.cursor).toBe(3);
    expect(page.hasMore).toBe(true);

    const afterCursor = await api.list('k1', { since: 2 });
    expect(afterCursor.events.map((event) => event.id)).toEqual([3]);
    expect(afterCursor.cursor).toBe(3);
  });

  it('applyPage считает дубли и не двигает курсор назад', () => {
    expect(applyPage([{ id: 5 }, { id: 4 }, { id: 5 }], 4)).toEqual({ events: [{ id: 5 }], cursor: 5, duplicates: 2 });
    expect(applyPage([], 7)).toEqual({ events: [], cursor: 7, duplicates: 0 });
    expect(applyPage([], null)).toEqual({ events: [], cursor: null, duplicates: 0 });
  });

  it('неверная форма события - malformed, а не пустая строка', async () => {
    const api = createCardEventsApi({ call: async () => ({ ok: true, events: [{ id: 'oops' }] }) });
    await expect(api.list('k1')).rejects.toThrow(/нет числового id/);
  });

  it('ответ без списка events - malformed', async () => {
    const api = createCardEventsApi({ call: async () => ({ ok: true }) });
    await expect(api.list('k1')).rejects.toThrow(/без списка events/);
  });

  it('ошибка конверта приходит как ToolError с кодом панели', async () => {
    const api = createCardEventsApi({
      call: async () => ({ ok: false, code: 'CARD_NOT_FOUND', message: 'k1 не найдена', hint: 'проверь id' }),
    });
    await expect(api.list('k1')).rejects.toMatchObject({ code: 'not_found', hint: 'проверь id' });
  });

  it('пустой cardId - ошибка до вызова транспорта', async () => {
    const { transport, api } = eventsApi();
    await expect(api.list('')).rejects.toThrow(/нужен cardId/);
    expect(transport.calls()).toHaveLength(0);
  });
});

describe('правила показа события', () => {
  it('mergeEvents сливает страницы без дублей, новые сверху', () => {
    expect(mergeEvents([ev(2), ev(1)], [ev(2), ev(3)]).map((event) => event.id)).toEqual([3, 2, 1]);
  });

  it('formatEventTime: ДД.ММ ЧЧ:ММ из ISO, нераспознанное как есть', () => {
    expect(formatEventTime('2026-12-18T14:32:05')).toBe('18.12 14:32');
    expect(formatEventTime('вчера')).toBe('вчера');
  });

  it('payloadBrief: пары ключ-значение, пустой payload, обрезка', () => {
    expect(payloadBrief({ from: 'todo', to: 'in_progress' })).toBe('from: todo · to: in_progress');
    expect(payloadBrief({})).toBe('без payload');
    expect(payloadBrief({ text: 'x'.repeat(50) }, 20)).toBe('text: ' + 'x'.repeat(13) + '…');
  });
});

describe('CardEventsSection: лента, фильтр, пагинация, пусто, ошибка, загрузка', () => {
  it('лента: чип типа, время, актор и краткий payload каждого события', async () => {
    const { api } = eventsApi();
    render(<CardEventsSection cardId="k4687" api={api} />);
    const list = await screen.findByRole('list', { name: 'Лента событий' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(6);

    expect(rows[0].getAttribute('data-kind')).toBe('ci');
    expect(within(rows[0]).getByText('ci')).toBeTruthy();
    expect(within(rows[0]).getByText(/run: 4821/)).toBeTruthy();
    expect(within(rows[0]).getByText(/· system/)).toBeTruthy();
    expect(rows[0].querySelector('time')?.getAttribute('datetime')).toBe('2026-12-18T14:32:00');

    expect(rows[1].getAttribute('data-kind')).toBe('commit');
    expect(within(rows[1]).getByText(/· coder-1m/)).toBeTruthy();
  });

  it('фильтр по типу: запрос с kind и в ленте только этот тип', async () => {
    const { transport, api } = eventsApi();
    render(<CardEventsSection cardId="k4687" api={api} />);
    await screen.findByRole('list', { name: 'Лента событий' });

    fireEvent.change(screen.getByRole('combobox', { name: 'Фильтр по типу события' }), { target: { value: 'transition' } });
    await waitFor(() => {
      const rows = within(screen.getByRole('list', { name: 'Лента событий' })).getAllByRole('listitem');
      expect(rows).toHaveLength(1);
      expect(rows[0].getAttribute('data-kind')).toBe('transition');
    });
    const last = transport.calls()[transport.calls().length - 1];
    expect(last.args).toMatchObject({ card: 'k4687', kind: 'transition' });
  });

  it('показать ещё: следующая страница по курсору без дублей', async () => {
    const seed = [1, 2, 3].map((id) => journalEnvelope({ id, ts: '2026-12-18T10:0' + id + ':00', kind: 'ci', cardId: 'k1' }));
    const transport = createMockJournalTransport({ seed });
    render(<CardEventsSection cardId="k1" api={createCardEventsApi(transport)} pageSize={2} />);

    const list = await screen.findByRole('list', { name: 'Лента событий' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));

    await waitFor(() => {
      const rows = within(screen.getByRole('list', { name: 'Лента событий' })).getAllByRole('listitem');
      expect(rows.map((row) => row.getAttribute('data-event-id'))).toEqual(['3', '2', '1']);
    });
    expect(transport.calls().map((call) => call.args)).toEqual([
      { card: 'k1', limit: 2 },
      { card: 'k1', since: 2, limit: 2 },
    ]);
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Это все события' })).toBeTruthy();
  });

  it('дедуп при доборе: повтор id со страницы не удваивает строку', async () => {
    const pages: CardEventsPage[] = [
      { events: [ev(2), ev(1)], cursor: 2, hasMore: true },
      { events: [ev(2), ev(3)], cursor: 3, hasMore: false },
    ];
    const api: CardEventsApi = { list: vi.fn(async () => pages.shift() as CardEventsPage) };
    render(<CardEventsSection cardId="k1" api={api} />);

    await screen.findByRole('list', { name: 'Лента событий' });
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => {
      const rows = within(screen.getByRole('list', { name: 'Лента событий' })).getAllByRole('listitem');
      expect(rows.map((row) => row.getAttribute('data-event-id'))).toEqual(['3', '2', '1']);
    });
  });

  it('пусто: «Событий нет» без ленты', async () => {
    const { api } = eventsApi({ seed: [] });
    render(<CardEventsSection cardId="k1" api={api} />);
    expect(await screen.findByText('Событий нет')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Лента событий' })).toBeNull();
  });

  it('ошибка: причина и «Повторить» возвращают ленту', async () => {
    const { transport, api } = eventsApi();
    transport.failNext('log_tail', new ToolError({ code: 'offline', message: 'Нет связи с плагином' }));
    render(<CardEventsSection cardId="k4687" api={api} />);

    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('Нет связи с плагином')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByRole('list', { name: 'Лента событий' })).toBeTruthy();
  });

  it('загрузка: скелет до данных', async () => {
    let resolve!: (page: CardEventsPage) => void;
    const api: CardEventsApi = { list: () => new Promise((done) => { resolve = done; }) };
    render(<CardEventsSection cardId="k1" api={api} />);
    expect(screen.getByRole('status', { name: 'Загрузка' })).toBeTruthy();

    resolve({ events: [ev(1)], cursor: 1, hasMore: false });
    expect(await screen.findByRole('list', { name: 'Лента событий' })).toBeTruthy();
  });
});

function DrawerHarness({ api }: { api?: CardEventsApi }) {
  const { openCard } = usePanel();
  return (
    <>
      <button type="button" onClick={() => openCard('k4687')}>открыть k4687</button>
      <CardDrawer eventsApi={api} />
    </>
  );
}

function renderDrawer(api?: CardEventsApi) {
  return render(
    <MemoryRouter>
      <PanelProvider>
        <DrawerHarness api={api} />
      </PanelProvider>
    </MemoryRouter>,
  );
}

describe('CardDrawer: таб «История»', () => {
  it('лента событий живёт в табе «История» сырого drawer', async () => {
    const { api } = eventsApi();
    renderDrawer(api);
    fireEvent.click(screen.getByRole('button', { name: 'открыть k4687' }));

    const tab = screen.getByRole('link', { name: 'История' });
    expect(tab.getAttribute('href')).toBe('?state=history');
    expect(document.querySelector('[data-history-host]')).not.toBeNull();
    expect(await screen.findByRole('region', { name: 'История карточки' })).toBeTruthy();
    expect(await screen.findByRole('list', { name: 'Лента событий' })).toBeTruthy();

    fireEvent.click(tab);
    expect(document.querySelector('.drawer-host')?.getAttribute('data-state')).toBe('history');
  });

  it('Escape закрывает drawer вместе с лентой', async () => {
    const { api } = eventsApi();
    renderDrawer(api);
    fireEvent.click(screen.getByRole('button', { name: 'открыть k4687' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('region', { name: 'История карточки' })).toBeNull();
  });
});

// @vitest-environment happy-dom
/* k5121 · Журнал: контракт log_tail с мок-транспортом, клиентские фильтры,
   пагинация по курсору, query-параметры, пусто/ошибка/loading и drawer с payload. */
import { act } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PanelProvider } from '../components/panelStore';
import { ToolError } from '../api/errors';
import {
  ALL,
  EMPTY_JOURNAL_FILTERS,
  SEED_JOURNAL_EVENTS,
  createJournalApi,
  createMockJournalTransport,
  filterJournalEvents,
  filtersFromQuery,
  filtersToQuery,
  hasJournalFilters,
  journalEnvelope,
  localDayKey,
  matchesActor,
  matchesCard,
  matchesPeriod,
  matchesType,
  pageByCursor,
  parseJournalEvent,
  sortNewestFirst,
  type JournalApi,
  type JournalEvent,
} from '../api/journal';
import type { EventEnvelope } from '../api/types';
import { JOURNAL_TYPES, Journal, eventTitle, groupByDay } from './Journal';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const TODAY = '2026-12-18';

const EVENTS: EventEnvelope[] = [
  journalEnvelope({ id: 5, ts: '2026-12-18T14:32:00', kind: 'ci', cardId: 'k4687', payload: { text: 'CI: прогон #4821 зелёный', run: 4821 } }),
  journalEnvelope({ id: 4, ts: '2026-12-18T14:28:00', kind: 'commit', agent: 'coder-1m', cardId: 'k4687', payload: { text: 'Коммит a1f3c2e', commit: 'a1f3c2e' } }),
  journalEnvelope({ id: 3, ts: '2026-12-17T14:12:00', kind: 'transition', agent: 'coder-1m', cardId: 'k4687', payload: { text: 'Переход Todo → In Progress', from: 'todo' } }),
  journalEnvelope({ id: 2, ts: '2026-12-17T13:55:00', kind: 'measure', actor: 'lead', agent: 'lead', arm: 1, cardId: 'k4694', payload: { text: 'Замер t_code — 22 мин', minutes: 22 } }),
  journalEnvelope({ id: 1, ts: '2026-11-01T10:00:00', kind: 'ci', cardId: 'k4700', payload: { text: 'CI: прогон #4802 зелёный' } }),
];

const JOURNAL_EVENTS: JournalEvent[] = EVENTS.map(parseJournalEvent);

function setup(seed: EventEnvelope[] = EVENTS) {
  const transport = createMockJournalTransport({ seed });
  return { transport, api: createJournalApi(transport) };
}

function SearchProbe() {
  const location = useLocation();
  return <output data-testid="search">{location.search}</output>;
}

interface RenderOptions {
  api?: JournalApi;
  entry?: string;
  incoming?: JournalEvent[];
  pageSize?: number;
  liveIntervalMs?: number;
}

function renderJournal(options: RenderOptions = {}) {
  const api = options.api ?? setup().api;
  return render(
    <MemoryRouter initialEntries={[options.entry ?? '/journal']}>
      <PanelProvider>
        <Journal api={api} incoming={options.incoming} pageSize={options.pageSize} liveIntervalMs={options.liveIntervalMs} today={TODAY} />
        <SearchProbe />
      </PanelProvider>
    </MemoryRouter>,
  );
}

function rowTexts(): string[] {
  return [...document.querySelectorAll('.j-text')].map((node) => node.textContent ?? '');
}

function search(): string {
  return screen.getByTestId('search').textContent ?? '';
}

async function flushMicrotasks(times = 20) {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

describe('журнал: событие и разбор провода', () => {
  it('parseJournalEvent проецирует конверт: тип, актор, рука, карточка, payload', () => {
    const event = parseJournalEvent(EVENTS[3]);
    expect(event).toEqual({
      id: 2,
      ts: '2026-12-17T13:55:00',
      type: 'measure',
      actor: 'lead',
      arm: 1,
      cardId: 'k4694',
      payload: { text: 'Замер t_code — 22 мин', minutes: 22 },
    });
    // актор без имени агента - роль с провода
    expect(parseJournalEvent(EVENTS[0]).actor).toBe('system');
    expect(parseJournalEvent(EVENTS[0]).arm).toBeNull();
  });

  it('неверная форма события - malformed, а не тихая пустая строка', () => {
    expect(() => parseJournalEvent(null)).toThrow(/не объект/);
    expect(() => parseJournalEvent({ ts: 't', kind: 'ci' })).toThrow(/id/);
    expect(() => parseJournalEvent({ id: 1, kind: 'ci' })).toThrow(/ts/);
    expect(() => parseJournalEvent({ id: 1, ts: 't' })).toThrow(/kind/);
  });

  it('сортировка от новых к старым и группировка по дням', () => {
    expect(sortNewestFirst(JOURNAL_EVENTS).map((event) => event.id)).toEqual([5, 4, 3, 2, 1]);
    const groups = groupByDay(JOURNAL_EVENTS);
    expect(groups.map((group) => group.day)).toEqual(['2026-12-18', '2026-12-17', '2026-11-01']);
    expect(groups[0].events.map((event) => event.id)).toEqual([5, 4]);
  });

  it('eventTitle берёт текст из payload, иначе собирает из типа и полей', () => {
    expect(eventTitle(JOURNAL_EVENTS[0])).toBe('CI: прогон #4821 зелёный');
    const noText = parseJournalEvent({ id: 7, ts: '2026-12-18T10:00:00', kind: 'ci', actor: 'system', payload: { run: 9 } });
    expect(eventTitle(noText)).toBe('CI · run: 9');
    const unknown = parseJournalEvent({ id: 8, ts: '2026-12-18T10:00:00', kind: 'custom', actor: 'user', payload: {} });
    expect(eventTitle(unknown)).toBe('custom');
    expect(JOURNAL_TYPES.map((info) => info.id)).toContain('transition');
  });

  it('localDayKey - локальный день в YYYY-MM-DD', () => {
    expect(localDayKey(new Date(2026, 11, 18, 23, 30))).toBe('2026-12-18');
    expect(localDayKey(new Date(2026, 0, 5, 1, 0))).toBe('2026-01-05');
  });
});

describe('журнал: клиентские фильтры', () => {
  it('тип - мультиселект: пусто значит все, иначе объединение', () => {
    const [first, , third] = JOURNAL_EVENTS;
    expect(matchesType(first, [])).toBe(true);
    expect(matchesType(first, ['ci'])).toBe(true);
    expect(matchesType(first, ['ci', 'commit'])).toBe(true);
    expect(matchesType(third, ['ci'])).toBe(false);
  });

  it('актор и карточка: ALL не ограничивает', () => {
    expect(matchesActor(JOURNAL_EVENTS[3], ALL)).toBe(true);
    expect(matchesActor(JOURNAL_EVENTS[3], 'lead')).toBe(true);
    expect(matchesActor(JOURNAL_EVENTS[3], 'coder-1m')).toBe(false);
    expect(matchesCard(JOURNAL_EVENTS[3], ALL)).toBe(true);
    expect(matchesCard(JOURNAL_EVENTS[3], 'k4694')).toBe(true);
    expect(matchesCard(JOURNAL_EVENTS[3], 'k4687')).toBe(false);
  });

  it('период: границы включительно и независимы', () => {
    const event = JOURNAL_EVENTS[2];
    expect(matchesPeriod(event, '', '')).toBe(true);
    expect(matchesPeriod(event, '2026-12-17', '2026-12-17')).toBe(true);
    expect(matchesPeriod(event, '2026-12-18', '')).toBe(false);
    expect(matchesPeriod(event, '', '2026-12-16')).toBe(false);
  });

  it('все условия сразу и признак «фильтры не пустые»', () => {
    expect(filterJournalEvents(JOURNAL_EVENTS, { ...EMPTY_JOURNAL_FILTERS, types: ['ci'] }).map((event) => event.id)).toEqual([5, 1]);
    expect(filterJournalEvents(JOURNAL_EVENTS, { ...EMPTY_JOURNAL_FILTERS, actor: 'lead' }).map((event) => event.id)).toEqual([2]);
    expect(filterJournalEvents(JOURNAL_EVENTS, { ...EMPTY_JOURNAL_FILTERS, card: 'k4687', types: ['commit'] }).map((event) => event.id)).toEqual([4]);
    expect(filterJournalEvents(JOURNAL_EVENTS, { ...EMPTY_JOURNAL_FILTERS, from: '2026-12-17', to: '2026-12-17' }).map((event) => event.id)).toEqual([3, 2]);
    expect(filterJournalEvents(JOURNAL_EVENTS, { ...EMPTY_JOURNAL_FILTERS, search: 'LEAD' }).map((event) => event.id)).toEqual([2]);

    expect(hasJournalFilters(EMPTY_JOURNAL_FILTERS)).toBe(false);
    expect(hasJournalFilters({ ...EMPTY_JOURNAL_FILTERS, types: ['ci'] })).toBe(true);
    expect(hasJournalFilters({ ...EMPTY_JOURNAL_FILTERS, search: '  ' })).toBe(false);
  });
});

describe('журнал: пагинация по курсору', () => {
  it('окно растёт страницами после последнего показанного', () => {
    const events = sortNewestFirst(JOURNAL_EVENTS);
    const first = pageByCursor(events, null, 2);
    expect(first.events.map((event) => event.id)).toEqual([5, 4]);
    expect(first.nextCursor).toBe(4);
    expect(first.total).toBe(5);

    const second = pageByCursor(events, first.nextCursor, 2);
    expect(second.events.map((event) => event.id)).toEqual([5, 4, 3, 2]);
    expect(second.nextCursor).toBe(2);

    const third = pageByCursor(events, second.nextCursor, 2);
    expect(third.events.map((event) => event.id)).toEqual([5, 4, 3, 2, 1]);
    expect(third.nextCursor).toBeNull();
  });

  it('пропавший курсор возвращает первую страницу, limit не меньше единицы', () => {
    const events = sortNewestFirst(JOURNAL_EVENTS);
    expect(pageByCursor(events, 999, 2).events.map((event) => event.id)).toEqual([5, 4]);
    expect(pageByCursor(events, null, 0).events.map((event) => event.id)).toEqual([5]);
  });
});

describe('журнал: фильтры в query-параметрах', () => {
  it('круговой обход: непустые значения сохраняются, пустые не пишутся', () => {
    const filters = { types: ['ci', 'commit'], actor: 'lead', card: 'k4687', from: '2026-12-17', to: '2026-12-18', search: 'ci зелёный' };
    const query = filtersToQuery(filters);
    expect(query.toString()).toBe('type=ci%2Ccommit&actor=lead&card=k4687&from=2026-12-17&to=2026-12-18&q=ci+%D0%B7%D0%B5%D0%BB%D1%91%D0%BD%D1%8B%D0%B9');
    expect(filtersFromQuery(query)).toEqual(filters);
    expect(filtersToQuery(EMPTY_JOURNAL_FILTERS).toString()).toBe('');
  });

  it('мусор в адресе откатывается к значениям по умолчанию', () => {
    const filters = filtersFromQuery(new URLSearchParams('type=ci,,ci, &from=вчера&to=2026-13-99&actor=&q='));
    expect(filters.types).toEqual(['ci']);
    expect(filters.from).toBe('');
    expect(filters.to).toBe('');
    expect(filters.actor).toBe(ALL);
    expect(filters.search).toBe('');
    expect(filtersFromQuery(new URLSearchParams('')).actor).toBe(ALL);
  });
});

describe('журнал: контракт log_tail и мок-транспорт', () => {
  it('loadEvents добирает страницы по курсору since до короткой страницы', async () => {
    const { transport, api } = setup();
    const events = await api.loadEvents({ pageSize: 2 });
    expect(events.map((event) => event.id)).toEqual([1, 2, 3, 4, 5]);
    expect(transport.calls()).toEqual([
      { name: 'log_tail', args: { limit: 2 } },
      { name: 'log_tail', args: { since: 2, limit: 2 } },
      { name: 'log_tail', args: { since: 4, limit: 2 } },
    ]);
  });

  it('мок уважает kind/card/since, failNext бросает один раз, offline - ошибка связи', async () => {
    const { transport, api } = setup();
    expect((await transport.call('log_tail', { kind: 'ci' })).ok).toBe(true);

    transport.failNext('log_tail', new ToolError({ code: 'server', message: 'лента недоступна' }));
    await expect(api.loadEvents()).rejects.toThrow('лента недоступна');
    await expect(api.loadEvents()).resolves.toHaveLength(EVENTS.length);

    transport.setOffline(true);
    await expect(api.loadEvents()).rejects.toMatchObject({ code: 'offline' });
    transport.setOffline(false);
    expect(transport.snapshot().events).toHaveLength(EVENTS.length);
  });

  it('ошибка конверта приходит ToolError, ответ без events - malformed', async () => {
    const failed = createJournalApi({
      call: async () => ({ ok: false, code: 'SERVER_ERROR', message: 'внутренняя ошибка', hint: 'повтори' }),
    });
    await expect(failed.loadEvents()).rejects.toMatchObject({ code: 'server', hint: 'повтори' });

    const empty = createJournalApi({ call: async () => ({ ok: true }) });
    await expect(empty.loadEvents()).rejects.toThrow(/без списка events/);
  });

  it('курсор, который не двигается, - malformed, а не вечный цикл', async () => {
    const stuck = createJournalApi({
      call: async () => ({
        ok: true,
        events: [
          { id: 1, ts: '2026-12-18T10:00:00', kind: 'ci', actor: 'system', arm: null, cardId: null, payload: {} },
          { id: 2, ts: '2026-12-18T10:01:00', kind: 'ci', actor: 'system', arm: null, cardId: null, payload: {} },
        ],
      }),
    });
    await expect(stuck.loadEvents({ pageSize: 2 })).rejects.toThrow(/курсор since/);
  });

  it('демо-сид покрывает все известные типы', () => {
    const types = new Set(SEED_JOURNAL_EVENTS.map((event) => event.kind));
    for (const info of JOURNAL_TYPES) expect(types.has(info.id)).toBe(true);
  });
});

describe('журнал: экран', () => {
  it('лента грузится через log_tail и группируется по дням', async () => {
    renderJournal();
    expect(await screen.findByText('CI: прогон #4821 зелёный')).toBeTruthy();
    expect([...document.querySelectorAll('.day-head h2')].map((node) => node.textContent)).toEqual(['Сегодня', 'Вчера', '1 ноября']);
    expect(rowTexts()).toHaveLength(5);
  });

  it('loading: пока транспорт молчит, показан скелетон', () => {
    const silent: JournalApi = { loadEvents: () => new Promise(() => undefined) };
    renderJournal({ api: silent });
    expect(screen.getByRole('status', { name: 'Загрузка' })).toBeTruthy();
  });

  it('мультиселект типов: два типа сразу и адрес обновляется', async () => {
    renderJournal();
    await screen.findByText('CI: прогон #4821 зелёный');
    const group = screen.getByRole('group', { name: 'Типы событий' });

    fireEvent.click(within(group).getByRole('button', { name: 'CI' }));
    expect(rowTexts()).toEqual(['CI: прогон #4821 зелёный', 'CI: прогон #4802 зелёный']);
    expect(search()).toBe('?type=ci');

    fireEvent.click(within(group).getByRole('button', { name: 'Замер' }));
    expect(rowTexts()).toHaveLength(3);
    expect(search()).toBe('?type=ci%2Cmeasure');

    fireEvent.click(within(group).getByRole('button', { name: 'CI' }));
    expect(rowTexts()).toEqual(['Замер t_code — 22 мин']);
  });

  it('актор, карточка и диапазон дат сужают ленту', async () => {
    renderJournal();
    await screen.findByText('CI: прогон #4821 зелёный');

    fireEvent.change(screen.getByLabelText('Актор'), { target: { value: 'lead' } });
    expect(rowTexts()).toEqual(['Замер t_code — 22 мин']);
    expect(search()).toBe('?actor=lead');

    fireEvent.change(screen.getByLabelText('Актор'), { target: { value: ALL } });
    fireEvent.change(screen.getByLabelText('Карточка'), { target: { value: 'k4700' } });
    expect(rowTexts()).toEqual(['CI: прогон #4802 зелёный']);
    fireEvent.change(screen.getByLabelText('Карточка'), { target: { value: ALL } });

    fireEvent.change(screen.getByLabelText('С даты'), { target: { value: '2026-12-17' } });
    expect(rowTexts()).toHaveLength(4);
    fireEvent.change(screen.getByLabelText('По дату'), { target: { value: '2026-12-17' } });
    expect(rowTexts()).toHaveLength(2);
    expect(search()).toBe('?from=2026-12-17&to=2026-12-17');
  });

  it('фильтры из адреса применяются после перезагрузки', async () => {
    renderJournal({ entry: '/journal?type=ci&actor=all' });
    await screen.findByText('CI: прогон #4821 зелёный');
    const group = screen.getByRole('group', { name: 'Типы событий' });
    expect(within(group).getByRole('button', { name: 'CI' }).getAttribute('aria-pressed')).toBe('true');
    expect(rowTexts()).toEqual(['CI: прогон #4821 зелёный', 'CI: прогон #4802 зелёный']);
  });

  it('битые query-параметры не ломают экран', async () => {
    renderJournal({ entry: '/journal?from=вчера&to=2026-13-99&type=' });
    await screen.findByText('CI: прогон #4821 зелёный');
    expect(rowTexts()).toHaveLength(5);
  });

  it('пагинация «показать ещё» по курсору не ходит на сервер', async () => {
    const { transport, api } = setup();
    renderJournal({ api, pageSize: 2 });
    await screen.findByText('CI: прогон #4821 зелёный');
    expect(rowTexts()).toHaveLength(2);
    expect(screen.getByText(/курсор 4/)).toBeTruthy();
    const calls = transport.calls().length;

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(rowTexts()).toHaveLength(4);
    expect(screen.getByText(/курсор 2/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(rowTexts()).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Старых событий нет' })).toBeTruthy();
    expect(transport.calls().length).toBe(calls);
  });

  it('пусто по фильтру: подсказка и сброс возвращают ленту', async () => {
    renderJournal();
    await screen.findByText('CI: прогон #4821 зелёный');
    fireEvent.change(screen.getByLabelText('Поиск'), { target: { value: 'zzz' } });
    expect(screen.getByText('Нет событий по фильтру.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(rowTexts()).toHaveLength(5);
    expect(search()).toBe('');
  });

  it('пусто без данных: «Журнал пуст»', async () => {
    renderJournal({ api: setup([]).api });
    expect(await screen.findByText('Журнал пуст')).toBeTruthy();
  });

  it('ошибка загрузки: причина и «Повторить» до данных', async () => {
    const { transport, api } = setup();
    transport.failNext('log_tail', new ToolError({ code: 'server', message: 'log_tail недоступен' }));
    renderJournal({ api });
    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('log_tail недоступен')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByText('CI: прогон #4821 зелёный')).toBeTruthy();
  });

  it('клик по строке: подсветка и drawer с payload, Escape закрывает', async () => {
    renderJournal();
    const row = (await screen.findByText('Переход Todo → In Progress')).closest('.j-row');
    if (!row) throw new Error('нет строки события');
    fireEvent.click(row);

    const dialog = screen.getByRole('dialog', { name: 'Событие 3' });
    expect(within(dialog).getByText('Payload')).toBeTruthy();
    expect(within(dialog).getByText(/"from": "todo"/)).toBeTruthy();
    expect(row.className).toContain('is-selected');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('клик по карточке открывает карточку панели, а не drawer события', async () => {
    renderJournal();
    await screen.findByText('CI: прогон #4821 зелёный');
    fireEvent.click(screen.getAllByText('k4687')[0]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('пауза копит новые, кнопка «+N новых» выливает их в ленту', async () => {
    vi.useFakeTimers();
    const incoming = [parseJournalEvent(journalEnvelope({ id: 9, ts: '2026-12-18T15:00:00', kind: 'transition', agent: 'coder-1m', cardId: 'k4687', payload: { text: 'Переход Review → Done' } }))];
    renderJournal({ incoming, pageSize: 20, liveIntervalMs: 1000 });
    await flushMicrotasks();
    expect(screen.getByText('CI: прогон #4821 зелёный')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Пауза/ }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('button', { name: '+1 новых' })).toBeTruthy();
    expect(rowTexts()).not.toContain('Переход Review → Done');

    fireEvent.click(screen.getByRole('button', { name: '+1 новых' }));
    expect(rowTexts()).toContain('Переход Review → Done');
  });
});

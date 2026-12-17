// @vitest-environment happy-dom
import { act } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PanelProvider } from '../components/panelStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  EMPTY_FILTERS,
  Journal,
  filterEvents,
  groupByDay,
  type JournalEvent,
} from './Journal';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const TODAY = '2026-12-18';

function event(id: number, kind: JournalEvent['kind'], text: string, at: string, overrides: Partial<JournalEvent> = {}): JournalEvent {
  return { id, kind, text, cardId: 'k4687', actor: 'агент', agent: 'coder-1m', at, ...overrides };
}

const EVENTS: JournalEvent[] = [
  event(4, 'ci', 'CI: прогон #4821 зелёный', '2026-12-18T14:32:00', { agent: 'ci', actor: 'система' }),
  event(3, 'commit', 'Коммит a1f3c2e — «store: card.moved»', '2026-12-18T14:28:00'),
  event(2, 'transition', 'Переход Todo → In Progress', '2026-12-17T14:12:00'),
  event(1, 'measure', 'Замер t_code — 22 мин', '2026-12-17T13:55:00', { agent: 'lead', cardId: 'k4694' }),
  event(0, 'ci', 'CI: прогон #4802 зелёный', '2026-11-01T10:00:00', { agent: 'ci' }),
];

function renderJournal(ui: React.ReactElement) {
  return render(<PanelProvider>{ui}</PanelProvider>);
}

function rowTexts(): string[] {
  return [...document.querySelectorAll('.j-text')].map((node) => node.textContent ?? '');
}

describe('журнал: фильтры', () => {
  it('фильтр по типу, карточке, агенту, периоду и поиску', () => {
    expect(filterEvents(EVENTS, { ...EMPTY_FILTERS, kind: 'ci' }, TODAY).map((item) => item.id)).toEqual([4]);
    expect(filterEvents(EVENTS, { ...EMPTY_FILTERS, card: 'k4694' }, TODAY).map((item) => item.id)).toEqual([1]);
    expect(filterEvents(EVENTS, { ...EMPTY_FILTERS, agent: 'lead' }, TODAY).map((item) => item.id)).toEqual([1]);
    expect(filterEvents(EVENTS, { ...EMPTY_FILTERS, search: 'store' }, TODAY).map((item) => item.id)).toEqual([3]);
    // период 2 дня от 18.12: ноябрьское событие отсекается
    expect(filterEvents(EVENTS, EMPTY_FILTERS, TODAY).map((item) => item.id)).toEqual([4, 3, 2, 1]);
  });

  it('группировка по дням: дни от новых к старым', () => {
    const groups = groupByDay(EVENTS);
    expect(groups.map((group) => group.day)).toEqual(['2026-12-18', '2026-12-17', '2026-11-01']);
    expect(groups[0].events.map((item) => item.id)).toEqual([4, 3]);
  });
});

describe('журнал: экран', () => {
  it('разметка по дням и смена фильтра типа', () => {
    renderJournal(<Journal events={EVENTS} incoming={[]} today={TODAY} />);
    expect([...document.querySelectorAll('.day-head h2')].map((node) => node.textContent)).toEqual(['Сегодня', 'Вчера']);
    expect(rowTexts().length).toBe(4);

    fireEvent.change(screen.getByLabelText('Тип события'), { target: { value: 'ci' } });
    expect(rowTexts()).toEqual(['CI: прогон #4821 зелёный']);
  });

  it('поиск и пустое состояние со сбросом', () => {
    renderJournal(<Journal events={EVENTS} incoming={[]} today={TODAY} />);
    fireEvent.change(screen.getByLabelText('Поиск'), { target: { value: 'zzz' } });
    expect(screen.getByText('Событий нет - измени фильтры или период.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(rowTexts().length).toBe(4);
  });

  it('пауза копит новые, кнопка «+N новых» выливает их в ленту', () => {
    vi.useFakeTimers();
    const incoming = [event(9, 'transition', 'Переход Review → Done', '2026-12-18T15:00:00')];
    renderJournal(<Journal events={EVENTS} incoming={incoming} today={TODAY} liveIntervalMs={1000} />);

    fireEvent.click(screen.getByRole('button', { name: /Пауза/ }));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole('button', { name: '+1 новых' })).toBeTruthy();
    expect(rowTexts()).not.toContain('Переход Review → Done');

    fireEvent.click(screen.getByRole('button', { name: '+1 новых' }));
    expect(rowTexts()).toContain('Переход Review → Done');
  });

  it('подгрузка старых по курсору', () => {
    renderJournal(<Journal events={EVENTS} incoming={[]} today={TODAY} pageSize={2} />);
    expect(rowTexts().length).toBe(2);
    expect(screen.getByText(/курсор 3/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить старые' }));
    expect(rowTexts().length).toBe(4);
    expect(screen.getByRole('button', { name: 'Старых событий нет' })).toBeTruthy();
  });
});

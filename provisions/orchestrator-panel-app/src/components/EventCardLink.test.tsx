// @vitest-environment happy-dom
/* k5239 · чип cardId в лентах событий: кнопка открывает drawer карточки и ставит фокус,
   Esc возвращает фокус чипу; без cardId чипа нет. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCardEventsApi, type CardEventsApi } from '../api/cardEvents';
import {
  createJournalApi,
  createMockJournalTransport,
  journalEnvelope,
  parseJournalEvent,
  type JournalEvent,
} from '../api/journal';
import { Journal } from '../screens/Journal';
import { CardDrawer, CardEventsSection, EventCardLink, useEventCardOpen } from './CardDrawer';
import { PanelProvider } from './panelStore';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function event(input: { id: number; cardId: string | null; text: string }): JournalEvent {
  return parseJournalEvent(journalEnvelope({
    id: input.id,
    ts: '2026-12-18T10:' + String(input.id).padStart(2, '0') + ':00',
    kind: 'ci',
    cardId: input.cardId,
    payload: { text: input.text },
  }));
}

function feedApi(events: JournalEvent[]): CardEventsApi {
  return { list: async () => ({ events, cursor: events.at(-1)?.id ?? null, hasMore: false }) };
}

function renderPanel(ui: ReactNode, entry = '/journal') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <PanelProvider>{ui}</PanelProvider>
    </MemoryRouter>,
  );
}

function journalApi(text: string, cardId: string | null = 'k4687') {
  const transport = createMockJournalTransport({
    seed: [journalEnvelope({ id: 1, ts: '2026-12-18T10:00:00', kind: 'ci', cardId, payload: { text } })],
  });
  return createJournalApi(transport);
}

describe('EventCardLink: чип cardId', () => {
  it('чип - кнопка с id карточки', () => {
    renderPanel(<EventCardLink cardId="k4687" onOpen={vi.fn()} />);
    const chip = screen.getByRole('button', { name: 'k4687' });
    expect(chip.tagName).toBe('BUTTON');
    expect(chip.getAttribute('type')).toBe('button');
    expect(chip.getAttribute('tabindex')).toBeNull();
    expect(chip.getAttribute('title')).toBe('Открыть карточку k4687');
  });

  it('в истории drawer чип есть у события с cardId и нет без него', async () => {
    const events = [
      event({ id: 2, cardId: 'k4687', text: 'с карточкой' }),
      event({ id: 1, cardId: null, text: 'без карточки' }),
    ];
    renderPanel(<CardEventsSection cardId="k1" api={feedApi(events)} onOpenCard={vi.fn()} />);
    const list = await screen.findByRole('list', { name: 'Лента событий' });
    const rows = within(list).getAllByRole('listitem');
    expect(within(rows[0]).getByRole('button', { name: 'k4687' })).toBeTruthy();
    expect(within(rows[1]).queryByRole('button')).toBeNull();
  });

  it('в журнале чип есть у события с cardId, без cardId - прочерк', async () => {
    const transport = createMockJournalTransport({
      seed: [
        journalEnvelope({ id: 2, ts: '2026-12-18T10:02:00', kind: 'ci', cardId: 'k4687', payload: { text: 'с карточкой' } }),
        journalEnvelope({ id: 1, ts: '2026-12-18T10:01:00', kind: 'ci', cardId: null, payload: { text: 'без карточки' } }),
      ],
    });
    renderPanel(<Journal api={createJournalApi(transport)} today="2026-12-18" />);
    await screen.findByText('с карточкой');
    expect(screen.getByRole('button', { name: 'k4687' })).toBeTruthy();
    expect(document.querySelector('.j-card-none')?.textContent).toBe('-');
  });
});

function JournalWithDrawer({ text = 'событие с карточкой' }: { text?: string }) {
  return (
    <>
      <Journal api={journalApi(text)} today="2026-12-18" />
      <CardDrawer eventsApi={feedApi([])} />
    </>
  );
}

describe('переход из события в карточку', () => {
  it('клик чипа открывает drawer карточки и ставит в него фокус', async () => {
    renderPanel(<JournalWithDrawer />);
    await screen.findByText('событие с карточкой');
    fireEvent.click(screen.getByRole('button', { name: 'k4687' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('.drawer-id')?.textContent).toBe('k4687');
    expect(document.activeElement).toBe(dialog);
  });

  it('Esc закрывает drawer и возвращает фокус чипу', async () => {
    renderPanel(<JournalWithDrawer />);
    await screen.findByText('событие с карточкой');
    const chip = screen.getByRole('button', { name: 'k4687' });
    fireEvent.click(chip);
    await screen.findByRole('dialog');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(chip);
  });

  it('карточки нет на доске - переход на /card/:id', () => {
    function LinkHarness() {
      const open = useEventCardOpen();
      return <EventCardLink cardId="k9999" onOpen={open} />;
    }
    function PathProbe() {
      const location = useLocation();
      return <output data-testid="path">{location.pathname}</output>;
    }
    renderPanel(<><LinkHarness /><PathProbe /></>);
    fireEvent.click(screen.getByRole('button', { name: 'k9999' }));
    expect(screen.getByTestId('path').textContent).toBe('/card/k9999');
  });

  it('Enter на чипе не проваливается в строку журнала', async () => {
    renderPanel(<Journal api={journalApi('событие')} today="2026-12-18" />);
    await screen.findByText('событие');
    fireEvent.keyDown(screen.getByRole('button', { name: 'k4687' }), { key: 'Enter' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

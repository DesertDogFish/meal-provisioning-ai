// @vitest-environment happy-dom
/* k5096 · экран «Очередь Review»: мок-инструмент review_queue_list, классификация
   review-drain, KPI, таблица «карточка · почему · что нужно», фильтр, поиск,
   сортировка, пусто/ошибка, drawer и команда закрытия без закрытия. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ToolError } from '../api/errors';
import {
  SEED_REVIEW_CARDS,
  closeCommand,
  createMockReviewQueueTransport,
  createReviewQueueApi,
  makeReviewCard,
  needText,
  summarizeReviewQueue,
  whyText,
  type MockReviewQueueSeed,
  type ReviewQueueCard,
} from '../api/reviewQueue';
import { ReviewQueue, matchesReviewQuery, sortReviewCards } from './ReviewQueue';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(seed?: MockReviewQueueSeed) {
  const transport = createMockReviewQueueTransport(seed ? { seed } : {});
  return { transport, api: createReviewQueueApi(transport) };
}

function rows(): Element[] {
  return [...screen.getByRole('table', { name: 'Очередь Review' }).querySelectorAll('tbody tr')];
}

function card(
  cardId: string,
  flags: Partial<Pick<ReviewQueueCard, 'hasCommit' | 'hasApprove' | 'hasIteration' | 'hasComment'>> = {},
): ReviewQueueCard {
  return makeReviewCard({
    cardId,
    title: '',
    hasCommit: true,
    hasApprove: true,
    hasIteration: true,
    hasComment: false,
    ...flags,
  });
}

function stubClipboard() {
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return writeText;
}

describe('очередь Review: контракт и мок-транспорт', () => {
  it('list разбирает конверт: карточки и сводка', async () => {
    const { transport, api } = setup();
    const page = await api.list();
    expect(page.cards.map((item) => item.cardId)).toEqual(SEED_REVIEW_CARDS.map((item) => item.cardId));
    expect(page.summary).toEqual(summarizeReviewQueue(SEED_REVIEW_CARDS));
    expect(transport.calls()).toEqual([{ name: 'review_queue_list', args: {} }]);
  });

  it('failNext бросает ошибку один раз, повтор отвечает', async () => {
    const { transport, api } = setup();
    transport.failNext('review_queue_list', new ToolError({ code: 'server', message: 'review-drain недоступен' }));
    await expect(api.list()).rejects.toThrow('review-drain недоступен');
    await expect(api.list()).resolves.toMatchObject({ summary: summarizeReviewQueue(SEED_REVIEW_CARDS) });
    expect(transport.snapshot().cards).toHaveLength(SEED_REVIEW_CARDS.length);
  });

  it('класс, не сходящийся с гейтами, - malformed, а не тихая строка', async () => {
    const { api } = setup({ cards: [{ ...SEED_REVIEW_CARDS[0], klass: 'NO_CODE' }] });
    await expect(api.list()).rejects.toThrow(/не сходится/);
  });

  it('неизвестный класс - malformed', async () => {
    const { api } = setup({ cards: [{ ...SEED_REVIEW_CARDS[0], klass: 'DONE' as ReviewQueueCard['klass'] }] });
    await expect(api.list()).rejects.toThrow(/неизвестный класс/);
  });

  it('сводка, расходящаяся с карточками, - malformed', async () => {
    const api = createReviewQueueApi({
      call: async () => ({ ok: true, cards: [], summary: { ready: 1, waitIter: 0, waitReview: 0, noCode: 0 } }),
    });
    await expect(api.list()).rejects.toThrow(/не сходится/);
  });

  it('ответ без списка карточек - malformed', async () => {
    const api = createReviewQueueApi({ call: async () => ({ ok: true }) });
    await expect(api.list()).rejects.toThrow(/без списка/);
  });

  it('ошибка конверта приходит как ToolError с кодом панели', async () => {
    const api = createReviewQueueApi({
      call: async () => ({ ok: false, code: 'SERVER_ERROR', message: 'внутренняя ошибка', hint: 'повтори' }),
    });
    await expect(api.list()).rejects.toMatchObject({ code: 'server', hint: 'повтори' });
  });
});

describe('очередь Review: правила', () => {
  it('whyText и needText называют первый невыполненный гейт', () => {
    const ready = card('k1');
    const waitIter = card('k2', { hasIteration: false });
    const waitReview = card('k3', { hasApprove: false, hasIteration: false });
    const noCode = card('k4', { hasCommit: false, hasApprove: false, hasIteration: false });

    expect([ready.klass, waitIter.klass, waitReview.klass, noCode.klass]).toEqual(['READY', 'WAIT_ITER', 'WAIT_REVIEW', 'NO_CODE']);
    expect(whyText(ready)).toMatch(/на месте/);
    expect(whyText(waitIter)).toMatch(/итерации/);
    expect(whyText(waitReview)).toMatch(/approve/);
    expect(whyText(noCode)).toMatch(/коммита/);
    expect(needText(ready)).toMatch(/команду/);
    expect(needText(waitReview)).toContain('ревью:k3');
  });

  it('сортировка по классу в обе стороны и по номеру', () => {
    const cards = [card('k10'), card('k2', { hasCommit: false }), card('k7', { hasApprove: false }), card('k5', { hasIteration: false })];
    expect(sortReviewCards(cards, 'klass-asc').map((item) => item.cardId)).toEqual(['k10', 'k5', 'k7', 'k2']);
    expect(sortReviewCards(cards, 'klass-desc').map((item) => item.cardId)).toEqual(['k2', 'k7', 'k5', 'k10']);
    expect(sortReviewCards(cards, 'card').map((item) => item.cardId)).toEqual(['k2', 'k5', 'k7', 'k10']);
  });

  it('поиск по id и названию без регистра', () => {
    const item = makeReviewCard({ cardId: 'k5096', title: 'Очередь Review', hasCommit: true, hasApprove: true, hasIteration: true, hasComment: true });
    expect(matchesReviewQuery(item, '')).toBe(true);
    expect(matchesReviewQuery(item, 'K5096')).toBe(true);
    expect(matchesReviewQuery(item, 'очередь')).toBe(true);
    expect(matchesReviewQuery(item, 'нет такого')).toBe(false);
  });
});

describe('очередь Review: экран', () => {
  it('KPI и таблица показывают все классификации с «почему» и «что нужно»', async () => {
    const { api } = setup();
    render(<ReviewQueue api={api} />);
    const table = await screen.findByRole('table', { name: 'Очередь Review' });
    const kpi = screen.getByRole('group', { name: 'Сводка очереди Review' });
    expect([...kpi.querySelectorAll('.kpi-value')].map((node) => node.textContent)).toEqual(['1', '2', '3', '2']);
    expect(table.querySelectorAll('tbody tr')).toHaveLength(SEED_REVIEW_CARDS.length);
    for (const item of SEED_REVIEW_CARDS) {
      const row = within(table).getByText(item.cardId).closest('tr');
      if (!row) throw new Error('нет строки ' + item.cardId);
      expect(within(row).getByText(whyText(item))).toBeTruthy();
      expect(within(row).getByText(needText(item))).toBeTruthy();
    }
  });

  it('фильтр по классу сужает таблицу, «все» возвращает', async () => {
    const { api } = setup();
    render(<ReviewQueue api={api} />);
    await screen.findByRole('table', { name: 'Очередь Review' });
    const filter = screen.getByRole('group', { name: 'Фильтр по классу' });

    fireEvent.click(within(filter).getByRole('button', { name: /^готово/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('k4603');

    fireEvent.click(within(filter).getByRole('button', { name: /^все/ }));
    expect(rows()).toHaveLength(SEED_REVIEW_CARDS.length);
  });

  it('поиск по номеру и названию, пустой результат предлагает сброс', async () => {
    const { api } = setup();
    render(<ReviewQueue api={api} />);
    await screen.findByRole('table', { name: 'Очередь Review' });
    const search = screen.getByLabelText('Поиск по карточкам');

    fireEvent.change(search, { target: { value: 'k4994' } });
    expect(rows()).toHaveLength(1);

    fireEvent.change(search, { target: { value: 'ADR' } });
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('k5076');

    fireEvent.change(search, { target: { value: 'нет такого' } });
    expect(screen.queryByRole('table', { name: 'Очередь Review' })).toBeNull();
    expect(screen.getByText(/Ничего не найдено/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтр' }));
    expect(screen.getByRole('table', { name: 'Очередь Review' })).toBeTruthy();
  });

  it('сортировка по классу: готовые сверху по умолчанию, обратный порядок переключается', async () => {
    const { api } = setup();
    render(<ReviewQueue api={api} />);
    await screen.findByRole('table', { name: 'Очередь Review' });
    expect(rows()[0].textContent).toContain('k4603');

    fireEvent.change(screen.getByLabelText('Сортировка'), { target: { value: 'klass-desc' } });
    expect(rows()[0].textContent).toContain('k5101');

    fireEvent.change(screen.getByLabelText('Сортировка'), { target: { value: 'card' } });
    expect(rows()[0].textContent).toContain('k4603');
  });

  it('пусто: «Очередь Review пуста», без таблицы', async () => {
    const { api } = setup({ cards: [] });
    render(<ReviewQueue api={api} />);
    expect(await screen.findByText('Очередь Review пуста')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('ошибка загрузки: причина и «Повторить» до данных', async () => {
    const { transport, api } = setup();
    transport.failNext('review_queue_list', new ToolError({ code: 'offline', message: 'Нет связи с плагином' }));
    render(<ReviewQueue api={api} />);
    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('Нет связи с плагином')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByRole('table', { name: 'Очередь Review' })).toBeTruthy();
  });

  it('клик по карточке открывает drawer с гейтами, Escape закрывает', async () => {
    const { api } = setup();
    render(<ReviewQueue api={api} />);
    await screen.findByRole('table', { name: 'Очередь Review' });

    fireEvent.click(screen.getByRole('button', { name: /k4603/ }));
    const dialog = screen.getByRole('dialog', { name: 'Карточка k4603' });
    expect(within(dialog).getByText('код')).toBeTruthy();
    expect(within(dialog).getByText('коммит в origin/dev')).toBeTruthy();
    expect(within(dialog).getByText(closeCommand('k4603'))).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('команда закрытия показывается и копируется, но карточку не закрывает', async () => {
    const writeText = stubClipboard();
    const { transport, api } = setup();
    render(<ReviewQueue api={api} />);
    await screen.findByRole('table', { name: 'Очередь Review' });

    fireEvent.click(screen.getByRole('button', { name: 'Команда закрытия' }));
    expect(screen.getByText(closeCommand('k4603'))).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Скопировать/ }));
    expect(writeText).toHaveBeenCalledWith(closeCommand('k4603'));
    expect(await screen.findByRole('button', { name: /Скопировано/ })).toBeTruthy();

    expect(transport.calls().every((call) => call.name === 'review_queue_list')).toBe(true);
  });

  it('маршрут /review-queue открывает экран внутри каркаса', async () => {
    render(
      <MemoryRouter initialEntries={['/review-queue']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Очередь Review' })).toBeTruthy();
  });
});

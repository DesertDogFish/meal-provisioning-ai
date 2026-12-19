// @vitest-environment happy-dom
/* k5265 · Triage-разбор: контракт card_triage_plan/card_triage_apply с мок-транспортом,
   валидация (оценка, дочерние, потоки ≤ WIP), форма флайаута: оценка с прогнозом,
   добавление/удаление дочерних, применение в Todo, «оставить» с причиной, отказ сервера. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ToolError } from '../api/errors';
import {
  SEED_TRIAGE_CARD,
  SEED_TRIAGE_MODELS,
  SEED_TRIAGE_WIP,
  TRIAGE_BASE_MINUTES,
  createMockTriageTransport,
  createTriageApi,
  forecastMinutes,
  makeTriageCard,
  streamTotal,
  wipFree,
  type MockTriageSeed,
  type TriageApplyInput,
} from '../api/triage';

import { TriageFlyout } from './TriageFlyout';

afterEach(cleanup);

function setup(seed?: MockTriageSeed) {
  const transport = createMockTriageTransport(seed ? { seed } : {});
  return { transport, api: createTriageApi(transport) };
}

function validApply(patch: Partial<TriageApplyInput> = {}): TriageApplyInput {
  return {
    cardId: 'k5265',
    outcome: 'todo',
    estimate: 'C2',
    streams: [{ id: 's1', model: 'savant', count: 1 }],
    children: [{ title: 'Первый кусок', note: 'API разбора', estimate: 'C1' }],
    rationale: 'C2: один модуль, стандартная форма',
    ...patch,
  };
}

function chooseEstimate(size: string) {
  fireEvent.click(screen.getByRole('button', { name: size }));
}

function addChild(title: string, note: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Добавить дочернюю' }));
  const index = screen.getAllByLabelText(/^Заголовок дочерней/).length;
  fireEvent.change(screen.getByLabelText('Заголовок дочерней ' + index), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('Кратко о дочерней ' + index), { target: { value: note } });
}

async function renderForm(cardId = 'k5265') {
  const context = setup();
  render(<TriageFlyout cardId={cardId} api={context.api} />);
  await screen.findByText(SEED_TRIAGE_CARD.title);
  return context;
}

describe('Triage-разбор: контракт и мок-транспорт', () => {
  it('plan возвращает карточку, WIP, модели, базу прогноза и пустой черновик', async () => {
    const { transport, api } = setup();
    const plan = await api.plan('k5265');
    expect(plan.card.id).toBe('k5265');
    expect(plan.card.column).toBe('triage');
    expect(plan.wip).toEqual(SEED_TRIAGE_WIP);
    expect(plan.models).toEqual(SEED_TRIAGE_MODELS);
    expect(plan.baseMinutes.C2).toBe(12);
    expect(plan.draft).toEqual({ cardId: 'k5265', estimate: null, streams: [], children: [], rationale: '' });
    expect(transport.calls()).toEqual([{ name: 'card_triage_plan', args: { cardId: 'k5265' } }]);
  });

  it('plan по неизвестной карточке - not_found из конверта', async () => {
    const { api } = setup();
    await expect(api.plan('k1')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('apply в Todo переводит карточку, пишет оценку, прогноз, комментарий и событие', async () => {
    const { transport, api } = setup();
    const result = await api.apply(validApply());

    expect(result).toMatchObject({ cardId: 'k5265', outcome: 'todo', column: 'todo', estimateMin: 12 });
    expect(result.commentId).toBe('c1');
    expect(result.eventId).toBe(1);

    const snapshot = transport.snapshot();
    expect(snapshot.cards[0]).toMatchObject({ column: 'todo', size: 'C2', estimateMin: 12 });
    expect(snapshot.applied).toHaveLength(1);
    expect(transport.calls().map((call) => call.name)).toEqual(['card_triage_apply']);
  });

  it('apply «оставить» не двигает карточку и записывает причину, даже без дочерних', async () => {
    const { transport, api } = setup();
    const result = await api.apply(
      validApply({ outcome: 'keep', children: [], streams: [], reason: 'Нужен ответ владельца по скоупу' }),
    );
    expect(result).toMatchObject({ outcome: 'keep', column: 'triage' });
    expect(transport.snapshot().cards[0]).toMatchObject({
      column: 'triage',
      reason: 'Нужен ответ владельца по скоупу',
      size: 'C2',
    });
  });

  it('apply «оставить» без причины отклоняется до сети', async () => {
    const { transport, api } = setup();
    await expect(api.apply(validApply({ outcome: 'keep', reason: '  ' }))).rejects.toMatchObject({
      code: 'validation',
      message: /Причина обязательна/,
    });
    expect(transport.calls()).toEqual([]);
  });

  it('сервер отклоняет сумму потоков больше WIP и ничего не применяет', async () => {
    const { transport, api } = setup({ wip: { limit: 2, inProgress: 0 } });
    await expect(api.apply(validApply({ streams: [{ id: 's1', model: 'savant', count: 3 }] }))).rejects.toMatchObject({
      code: 'validation',
      message: /Потоков 3 больше WIP 2/,
    });
    expect(transport.snapshot().applied).toEqual([]);
    expect(transport.snapshot().cards[0].column).toBe('triage');
  });

  it('apply без дочерних отклоняется клиентом до сети', async () => {
    const { transport, api } = setup();
    await expect(api.apply(validApply({ children: [] }))).rejects.toMatchObject({
      code: 'validation',
      message: /дочернюю карточку/,
    });
    expect(transport.calls()).toEqual([]);
  });

  it('ответ плана без карточки - malformed, а не молчаливый undefined', async () => {
    const api = createTriageApi({ call: async () => ({ ok: true }) });
    await expect(api.plan('k1')).rejects.toThrow(/Карточка Triage/);
  });

  it('ошибка конверта приходит как ToolError с кодом панели', async () => {
    const api = createTriageApi({
      call: async () => ({ ok: false, code: 'SERVER_ERROR', message: 'внутренняя ошибка', hint: 'повтори' }),
    });
    await expect(api.plan('k1')).rejects.toMatchObject({ code: 'server', hint: 'повтори' });
  });

  it('ответ apply без события - malformed', async () => {
    const api = createTriageApi({ call: async () => ({ ok: true, cardId: 'k1', outcome: 'todo', column: 'todo' }) });
    await expect(api.apply(validApply())).rejects.toThrow(/события/);
  });

  it('ответ apply с исходом не по колонке - malformed', async () => {
    const api = createTriageApi({
      call: async () => ({ ok: true, cardId: 'k1', outcome: 'keep', column: 'todo', event: 1 }),
    });
    await expect(api.apply(validApply())).rejects.toThrow(/не сходится/);
  });

  it('failNext бросает ошибку один раз, повтор отвечает', async () => {
    const { transport, api } = setup();
    transport.failNext('card_triage_plan', new ToolError({ code: 'server', message: 'пул недоступен' }));
    await expect(api.plan('k5265')).rejects.toThrow('пул недоступен');
    await expect(api.plan('k5265')).resolves.toMatchObject({ card: { id: 'k5265' } });
  });

  it('прогноз по базе уровня и свободные слоты WIP считаются одной функцией', () => {
    expect(forecastMinutes('C3')).toBe(21);
    expect(forecastMinutes('C3', { ...TRIAGE_BASE_MINUTES, C3: 25 })).toBe(25);
    expect(streamTotal([{ id: 's1', model: 'a', count: 2 }, { id: 's2', model: 'b', count: 1 }])).toBe(3);
    expect(wipFree({ limit: 3, inProgress: 1 })).toBe(2);
    expect(wipFree({ limit: 3, inProgress: 5 })).toBe(0);
  });
});

describe('Triage-разбор: форма флайаута', () => {
  it('сначала скелетон загрузки, потом форма с оценкой, потоками, детьми и обоснованием', async () => {
    const { api } = setup();
    render(<TriageFlyout cardId="k5265" api={api} />);
    expect(screen.getByRole('status')).toBeTruthy();

    await screen.findByText(SEED_TRIAGE_CARD.title);
    expect(screen.getByRole('group', { name: 'Оценка C1-C5' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Потоки' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Дочерние карточки' })).toBeTruthy();
    expect(screen.getByLabelText('Обоснование')).toBeTruthy();
    expect(screen.getByLabelText('Причина, если оставить в Triage')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Применить разбор' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Оставить в Triage' })).toBeTruthy();
  });

  it('оценка обязательна: без неё применение отклоняется и не зовёт apply', async () => {
    const { transport } = await renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Применить разбор' }));
    expect(screen.getByText('Оценка обязательна: выбери C1-C5')).toBeTruthy();
    expect(transport.calls().some((call) => call.name === 'card_triage_apply')).toBe(false);
  });

  it('прогноз в минутах показывается по выбранному уровню C', async () => {
    await renderForm();
    chooseEstimate('C3');
    expect(screen.getByText('Прогноз ~21 мин · стыковка слоёв')).toBeTruthy();
  });

  it('дочерние добавляются и удаляются по одной', async () => {
    await renderForm();
    expect(screen.queryAllByLabelText(/^Заголовок дочерней/)).toHaveLength(0);

    addChild('Первая', 'API');
    expect(screen.getAllByLabelText(/^Заголовок дочерней/)).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Добавить дочернюю' }));
    expect(screen.getAllByLabelText(/^Заголовок дочерней/)).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Удалить дочернюю 1' }));
    expect(screen.getAllByLabelText(/^Заголовок дочерней/)).toHaveLength(1);
    expect((screen.getByLabelText('Заголовок дочерней 1') as HTMLInputElement).value).toBe('');
  });

  it('применение переводит карточку в Todo и показывает итог', async () => {
    const { transport } = await renderForm();
    chooseEstimate('C2');
    addChild('Первый кусок', 'API разбора');

    fireEvent.click(screen.getByRole('button', { name: 'Применить разбор' }));
    expect(await screen.findByText('Разбор применён: карточка в Todo')).toBeTruthy();

    const applyCall = transport.calls().find((call) => call.name === 'card_triage_apply');
    expect(applyCall?.args).toMatchObject({ cardId: 'k5265', outcome: 'todo', estimate: 'C2' });
    expect(transport.snapshot().cards[0].column).toBe('todo');
  });

  it('«оставить» без причины показывает ошибку, с причиной - оставляет карточку в Triage', async () => {
    const { transport } = await renderForm();
    chooseEstimate('C3');

    fireEvent.click(screen.getByRole('button', { name: 'Оставить в Triage' }));
    expect(screen.getByText('Причина обязательна: почему карточка остаётся в Triage')).toBeTruthy();
    expect(transport.calls().some((call) => call.name === 'card_triage_apply')).toBe(false);

    fireEvent.change(screen.getByLabelText('Причина, если оставить в Triage'), {
      target: { value: 'Нужен ответ владельца' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Оставить в Triage' }));
    expect(await screen.findByText('Карточка оставлена в Triage')).toBeTruthy();
    expect(transport.snapshot().cards[0]).toMatchObject({ column: 'triage', reason: 'Нужен ответ владельца' });
  });

  it('сумма потоков больше WIP отклоняется с числами и без вызова apply', async () => {
    const { transport } = await renderForm();
    chooseEstimate('C2');
    addChild('Кусок', 'Текст');
    fireEvent.click(screen.getByRole('button', { name: 'Добавить поток' }));
    fireEvent.change(screen.getByLabelText('Воркеров в потоке 1'), { target: { value: '4' } });

    fireEvent.click(screen.getByRole('button', { name: 'Применить разбор' }));
    expect(screen.getByText('Потоков 4 больше WIP 3 (свободно 2)')).toBeTruthy();
    expect(transport.calls().some((call) => call.name === 'card_triage_apply')).toBe(false);
  });

  it('ошибка сервера на apply показана и форма остаётся живой для повтора', async () => {
    const { transport } = await renderForm();
    chooseEstimate('C2');
    addChild('Кусок', 'Текст');
    transport.failNext('card_triage_apply', new ToolError({ code: 'server', message: 'store недоступен' }));

    fireEvent.click(screen.getByRole('button', { name: 'Применить разбор' }));
    expect(await screen.findByText('store недоступен')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Применить разбор' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it('ошибка загрузки плана: причина и «Повторить» до данных', async () => {
    const { transport, api } = setup();
    transport.failNext('card_triage_plan', new ToolError({ code: 'offline', message: 'Нет связи с плагином' }));
    render(<TriageFlyout cardId="k5265" api={api} />);

    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('Нет связи с плагином')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByText(SEED_TRIAGE_CARD.title)).toBeTruthy();
  });

  it('пусто: карточка уже не в Triage - форма не показывается', async () => {
    const { api } = setup({ cards: [makeTriageCard('k5265', { column: 'todo' })] });
    render(<TriageFlyout cardId="k5265" api={api} />);
    expect(await screen.findByText('Карточка уже не в Triage')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Оценка C1-C5' })).toBeNull();
  });
});

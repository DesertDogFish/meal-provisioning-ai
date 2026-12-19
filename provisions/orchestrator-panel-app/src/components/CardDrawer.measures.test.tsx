// @vitest-environment happy-dom
/* k5130 · секция «Замеры» в drawer карточки: контракт card_measures с мок-транспортом,
   этапы полосками, пустой замер помечен, идущий - чип «идёт», пусто/ошибка/скелет. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '../api/errors';
import {
  createMeasuresApi,
  createMockMeasuresTransport,
  formatMinutes,
  stagePercent,
  type Measure,
  type MeasuresApi,
} from '../api/measures';
import { PanelProvider, usePanel } from './panelStore';
import { CardDrawer, MeasuresSection } from './CardDrawer';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(seed?: Record<string, Measure[]>) {
  const transport = createMockMeasuresTransport(seed ? { seed: { byCard: seed } } : {});
  return { transport, api: createMeasuresApi(transport) };
}

function measure(patch: Partial<Measure> = {}): Measure {
  return {
    agent: 'coder-1m',
    model: 'DeepSeek Flash 4.1',
    totalMin: 10,
    stages: [{ name: 'study', min: 4 }, { name: 'implement', min: 6 }],
    empty: false,
    open: false,
    ...patch,
  };
}

function measureCards(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.card-measure')];
}

describe('card_measures: контракт и мок-транспорт', () => {
  it('list разбирает конверт и передаёт cardId инструменту', async () => {
    const { transport, api } = setup();
    const measures = await api.list('k4687');
    expect(measures).toHaveLength(3);
    expect(measures.map((item) => [item.agent, item.totalMin, item.empty, item.open])).toEqual([
      ['coder-1m', 7, false, true],
      ['coder-1m', 21, false, false],
      ['coder-1m', 0.3, true, false],
    ]);
    expect(transport.calls()).toEqual([{ name: 'card_measures', args: { cardId: 'k4687' } }]);
  });

  it('карточка без замеров - пустой список, а не выдуманные данные', async () => {
    const { api } = setup();
    await expect(api.list('k9999')).resolves.toEqual([]);
  });

  it('failNext бросает ошибку один раз, повтор отвечает', async () => {
    const { transport, api } = setup();
    transport.failNext('card_measures', new ToolError({ code: 'server', message: 'журнал замеров недоступен' }));
    await expect(api.list('k4687')).rejects.toThrow('журнал замеров недоступен');
    await expect(api.list('k4687')).resolves.toHaveLength(3);
  });

  it('этапы приходят в каноническом порядке, а не в порядке сервера', async () => {
    const { api } = setup({
      k1: [measure({ stages: [{ name: 'report', min: 1 }, { name: 'study', min: 2 }] })],
    });
    const [item] = await api.list('k1');
    expect(item.stages.map((stage) => stage.name)).toEqual(['study', 'report']);
  });

  it('неизвестный этап - malformed, а не тихая строка', async () => {
    const { api } = setup({ k1: [measure({ stages: [{ name: 'other' as never, min: 1 }] })] });
    await expect(api.list('k1')).rejects.toThrow(/Неизвестный этап/);
  });

  it('повтор этапа - malformed', async () => {
    const { api } = setup({ k1: [measure({ stages: [{ name: 'study', min: 1 }, { name: 'study', min: 2 }] })] });
    await expect(api.list('k1')).rejects.toThrow(/повторяются этапы/);
  });

  it('без признаков пустоты и «идёт» - malformed', async () => {
    const { api } = setup({ k1: [{ ...measure(), empty: undefined as never }] });
    await expect(api.list('k1')).rejects.toThrow(/признака пустоты/);
  });

  it('ответ без списка замеров - malformed', async () => {
    const api = createMeasuresApi({ call: async () => ({ ok: true }) });
    await expect(api.list('k1')).rejects.toThrow(/без списка замеров/);
  });

  it('ошибка конверта приходит как ToolError с кодом панели', async () => {
    const api = createMeasuresApi({
      call: async () => ({ ok: false, code: 'CARD_NOT_FOUND', message: 'k1 не найдена', hint: 'проверь id' }),
    });
    await expect(api.list('k1')).rejects.toMatchObject({ code: 'not_found', hint: 'проверь id' });
  });
});

describe('правила показа замера', () => {
  it('stagePercent: самый длинный этап - 100, половина - 50, ноль - 0', () => {
    const stages = [{ name: 'study', min: 4 }, { name: 'implement', min: 8 }] as Measure['stages'];
    expect(stagePercent(stages, stages[1])).toBe(100);
    expect(stagePercent(stages, stages[0])).toBe(50);
    expect(stagePercent([{ name: 'study', min: 0 }], { name: 'study', min: 0 })).toBe(0);
    expect(stagePercent([], { name: 'study', min: 5 })).toBe(0);
  });

  it('formatMinutes не показывает хвостовые нули', () => {
    expect(formatMinutes(21)).toBe('21');
    expect(formatMinutes(0.3)).toBe('0.3');
    expect(formatMinutes(2.56)).toBe('2.6');
  });
});

describe('MeasuresSection: этапы, пустой, идущий, пусто, ошибка, скелет', () => {
  it('рендерит этапы полосками: подписи, минуты и ширину от самого длинного', async () => {
    const { api } = setup();
    const { container } = render(<MeasuresSection cardId="k4687" api={api} />);
    await screen.findByRole('list', { name: 'Список замеров' });

    const cards = measureCards(container);
    expect(cards).toHaveLength(3);
    const regular = cards[1];
    const stages = [...regular.querySelectorAll('.card-measure-stage')];
    expect(stages.map((node) => node.getAttribute('data-stage'))).toEqual(['study', 'implement', 'tests', 'gates', 'report']);
    expect(within(stages[0] as HTMLElement).getByText('Разбор')).toBeTruthy();
    expect(within(stages[0] as HTMLElement).getByText('5 мин')).toBeTruthy();
    expect(within(stages[0] as HTMLElement).getByRole('img', { name: 'Разбор: 5 мин' })).toBeTruthy();
    const widths = stages.map((node) => (node.querySelector('.card-measure-fill') as HTMLElement).style.width);
    expect(widths).toEqual(['63%', '100%', '38%', '25%', '38%']);
  });

  it('пустой замер помечен и полосок не рисует', async () => {
    const { api } = setup();
    const { container } = render(<MeasuresSection cardId="k4687" api={api} />);
    await screen.findByRole('list', { name: 'Список замеров' });

    const empty = measureCards(container)[2];
    expect(empty.classList.contains('is-empty')).toBe(true);
    expect(within(empty).getByText('пустой (не в калибровке)')).toBeTruthy();
    expect(empty.querySelector('.card-measure-stages')).toBeNull();
    expect(within(empty).getByText('Этапы не записаны.')).toBeTruthy();
  });

  it('идущий замер отмечен чипом «идёт»', async () => {
    const { api } = setup();
    const { container } = render(<MeasuresSection cardId="k4687" api={api} />);
    await screen.findByRole('list', { name: 'Список замеров' });

    const open = measureCards(container)[0];
    expect(open.classList.contains('is-open')).toBe(true);
    expect(within(open).getByText('идёт')).toBeTruthy();
  });

  it('пусто: «Замеров нет» без списка', async () => {
    const { api } = setup({});
    render(<MeasuresSection cardId="k4687" api={api} />);
    expect(await screen.findByText('Замеров нет')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Список замеров' })).toBeNull();
  });

  it('ошибка: причина и «Повторить» до данных', async () => {
    const { transport, api } = setup();
    transport.failNext('card_measures', new ToolError({ code: 'offline', message: 'Нет связи с плагином' }));
    render(<MeasuresSection cardId="k4687" api={api} />);
    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('Нет связи с плагином')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByRole('list', { name: 'Список замеров' })).toBeTruthy();
  });

  it('скелет виден до данных', async () => {
    const { api } = setup();
    render(<MeasuresSection cardId="k4687" api={api} />);
    expect(screen.getByRole('status', { name: 'Загрузка' })).toBeTruthy();
    await screen.findByRole('list', { name: 'Список замеров' });
    expect(screen.queryByRole('status', { name: 'Загрузка' })).toBeNull();
  });
});

function DrawerHarness({ api }: { api?: MeasuresApi }) {
  const { openCard } = usePanel();
  return (
    <>
      <button type="button" onClick={() => openCard('k4687')}>открыть k4687</button>
      <CardDrawer measuresApi={api} />
    </>
  );
}

function renderDrawer(api?: MeasuresApi) {
  return render(
    <MemoryRouter>
      <PanelProvider>
        <DrawerHarness api={api} />
      </PanelProvider>
    </MemoryRouter>,
  );
}

describe('CardDrawer: секция «Замеры» в drawer', () => {
  it('таб дописан в сырой drawer, замеры карточки рисуются в его панели', async () => {
    const { api } = setup();
    renderDrawer(api);
    fireEvent.click(screen.getByRole('button', { name: 'открыть k4687' }));

    const tab = screen.getByRole('link', { name: 'Замеры' });
    expect(tab.getAttribute('href')).toBe('?state=measures');
    expect(await screen.findByRole('region', { name: 'Замеры' })).toBeTruthy();
    expect(await screen.findByRole('list', { name: 'Список замеров' })).toBeTruthy();

    fireEvent.click(tab);
    expect(document.querySelector('.drawer-host')?.getAttribute('data-state')).toBe('measures');
  });

  it('Escape закрывает drawer вместе с секцией', async () => {
    const { api } = setup();
    renderDrawer(api);
    fireEvent.click(screen.getByRole('button', { name: 'открыть k4687' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Замеры' })).toBeNull();
  });
});

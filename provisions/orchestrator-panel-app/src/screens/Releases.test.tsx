// @vitest-environment happy-dom
/* k5159 · экран «Релизы»: мок-инструмент releases_list, список релизов с датами,
   выбор релиза и панель его карточек, KPI «всего / опубликовано / в текущем»,
   пусто/ошибка/loading, маршрут /releases и таб шапки. Поведение, не снимки DOM. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../App';
import { ToolError } from '../api/errors';
import {
  RELEASE_STATUS_LABELS,
  SEED_RELEASES,
  SEED_RELEASE_CARDS,
  columnLabel,
  createMockReleasesTransport,
  createReleasesApi,
  currentRelease,
  formatReleaseDate,
  releasesKpi,
} from '../api/releases';
import { Releases } from './Releases';

afterEach(cleanup);

function setup() {
  const transport = createMockReleasesTransport();
  return { transport, api: createReleasesApi(transport) };
}

function kpiValues(): string[] {
  const kpi = screen.getByRole('group', { name: 'Сводка релизов' });
  return [...kpi.querySelectorAll('.kpi-value')].map((node) => node.textContent ?? '');
}

describe('релизы: контракт и мок-транспорт', () => {
  it('list разбирает конверт: релизы и их карточки', async () => {
    const { transport, api } = setup();
    const page = await api.list();
    expect(page.releases).toEqual(SEED_RELEASES);
    expect(page.cards['rel-18.12']).toEqual(SEED_RELEASE_CARDS['rel-18.12']);
    expect(page.cards['rel-19.12']).toEqual([]);
    expect(transport.calls()).toEqual([{ name: 'releases_list', args: {} }]);
  });

  it('failNext бросает ошибку один раз, повтор отвечает', async () => {
    const { transport, api } = setup();
    transport.failNext('releases_list', new ToolError({ code: 'server', message: 'store релизов недоступен' }));
    await expect(api.list()).rejects.toThrow('store релизов недоступен');
    await expect(api.list()).resolves.toMatchObject({ releases: SEED_RELEASES });
  });

  it('неизвестный статус - malformed, а не тихая строка', async () => {
    const api = createReleasesApi({
      call: async () => ({
        ok: true,
        releases: [{ id: 'rel-18.12', version: '1.5.0', status: 'draft', startedAt: null, publishedAt: null, cardCount: 0 }],
        cards: { 'rel-18.12': [] },
      }),
    });
    await expect(api.list()).rejects.toThrow(/неизвестный статус/);
  });

  it('cardCount, расходящийся с карточками, - malformed', async () => {
    const api = createReleasesApi({
      call: async () => ({
        ok: true,
        releases: [{ id: 'rel-18.12', version: '1.5.0', status: 'in_progress', startedAt: null, publishedAt: null, cardCount: 2 }],
        cards: { 'rel-18.12': [] },
      }),
    });
    await expect(api.list()).rejects.toThrow(/не сходится/);
  });

  it('карточки релиза, которого нет в списке, - malformed', async () => {
    const api = createReleasesApi({ call: async () => ({ ok: true, releases: [], cards: { 'rel-x': [] } }) });
    await expect(api.list()).rejects.toThrow(/которого нет в списке/);
  });

  it('релиз без списка карточек - malformed', async () => {
    const api = createReleasesApi({
      call: async () => ({
        ok: true,
        releases: [{ id: 'rel-19.12', version: '1.6.0', status: 'planned', startedAt: null, publishedAt: null, cardCount: 0 }],
        cards: {},
      }),
    });
    await expect(api.list()).rejects.toThrow(/нет списка карточек/);
  });

  it('ответ без списка релизов - malformed', async () => {
    const api = createReleasesApi({ call: async () => ({ ok: true }) });
    await expect(api.list()).rejects.toThrow(/без списка релизов/);
  });

  it('ошибка конверта приходит как ToolError с кодом панели', async () => {
    const api = createReleasesApi({
      call: async () => ({ ok: false, code: 'RELEASE_NOT_FOUND', message: 'релиза нет', hint: 'обнови список' }),
    });
    await expect(api.list()).rejects.toMatchObject({ code: 'not_found', hint: 'обнови список' });
  });
});

describe('релизы: правила', () => {
  it('currentRelease: выбранный, иначе первый; пустой список - null', () => {
    expect(currentRelease(SEED_RELEASES, null)?.id).toBe('rel-18.12');
    expect(currentRelease(SEED_RELEASES, 'rel-17.12')?.id).toBe('rel-17.12');
    expect(currentRelease(SEED_RELEASES, 'rel-gone')?.id).toBe('rel-18.12');
    expect(currentRelease([], 'rel-18.12')).toBeNull();
  });

  it('releasesKpi считает всего, опубликованные и карточки текущего', () => {
    expect(releasesKpi(SEED_RELEASES, SEED_RELEASE_CARDS, 'rel-18.12')).toEqual({ total: 4, published: 1, cards: 3 });
    expect(releasesKpi(SEED_RELEASES, SEED_RELEASE_CARDS, 'rel-19.12')).toEqual({ total: 4, published: 1, cards: 0 });
    expect(releasesKpi(SEED_RELEASES, SEED_RELEASE_CARDS, null)).toEqual({ total: 4, published: 1, cards: 0 });
  });

  it('formatReleaseDate: ISO - дд.мм.гггг, null и мусор - прочерк', () => {
    expect(formatReleaseDate('2026-12-18T12:00:00Z')).toBe('18.12.2026');
    expect(formatReleaseDate(null)).toBe('—');
    expect(formatReleaseDate('не дата')).toBe('—');
  });

  it('columnLabel: известная колонка в чипе, неизвестная - как есть', () => {
    expect(columnLabel('in_progress')).toBe('In Progress');
    expect(columnLabel('custom')).toBe('custom');
  });
});

describe('релизы: экран', () => {
  it('KPI и таблица: первый релиз выбран, его карточки в панели', async () => {
    const { api } = setup();
    render(<Releases api={api} />);
    const table = await screen.findByRole('table', { name: 'Релизы' });

    expect(kpiValues()).toEqual(['4', '1', '3']);
    expect(table.querySelectorAll('tbody tr')).toHaveLength(SEED_RELEASES.length);
    const row = within(table).getByText('1.5.0').closest('tr');
    if (!row) throw new Error('нет строки релиза 1.5.0');
    expect(within(row).getByText(RELEASE_STATUS_LABELS.in_progress)).toBeTruthy();
    expect(within(row).getByText('3')).toBeTruthy();
    expect(within(row).getByRole('button', { name: /1\.5\.0/ }).getAttribute('aria-pressed')).toBe('true');

    const panel = screen.getByRole('complementary', { name: 'Карточки релиза' });
    expect(within(panel).getByRole('heading', { name: 'Карточки релиза 1.5.0' })).toBeTruthy();
    const cards = within(panel).getByRole('table', { name: 'Карточки релиза 1.5.0' });
    expect(cards.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(within(cards).getByText('k5159')).toBeTruthy();
  });

  it('выбор релиза меняет панель карточек и KPI текущего', async () => {
    const { api } = setup();
    render(<Releases api={api} />);
    await screen.findByRole('table', { name: 'Релизы' });

    fireEvent.click(screen.getByRole('button', { name: /1\.4\.0/ }));
    expect(kpiValues()).toEqual(['4', '1', '2']);
    expect(screen.getByRole('button', { name: /1\.4\.0/ }).getAttribute('aria-pressed')).toBe('true');

    const panel = screen.getByRole('complementary', { name: 'Карточки релиза' });
    expect(within(panel).getByRole('heading', { name: 'Карточки релиза 1.4.0' })).toBeTruthy();
    const cards = within(panel).getByRole('table', { name: 'Карточки релиза 1.4.0' });
    expect(cards.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(within(cards).getByText('k5096')).toBeTruthy();
  });

  it('у выбранного релиза нет карточек - честное сообщение', async () => {
    const { api } = setup();
    render(<Releases api={api} />);
    await screen.findByRole('table', { name: 'Релизы' });

    fireEvent.click(screen.getByRole('button', { name: /1\.6\.0/ }));
    expect(kpiValues()).toEqual(['4', '1', '0']);
    const panel = screen.getByRole('complementary', { name: 'Карточки релиза' });
    expect(within(panel).getByText('В релизе нет карточек.')).toBeTruthy();
  });

  it('пусто: «Релизов нет», без таблицы', async () => {
    const api = createReleasesApi({ call: async () => ({ ok: true, releases: [], cards: {} }) });
    render(<Releases api={api} />);
    expect(await screen.findByText('Релизов нет')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('ошибка загрузки: причина и «Повторить» до данных', async () => {
    const { transport, api } = setup();
    transport.failNext('releases_list', new ToolError({ code: 'offline', message: 'Нет связи с плагином' }));
    render(<Releases api={api} />);

    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('Нет связи с плагином')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByRole('table', { name: 'Релизы' })).toBeTruthy();
  });

  it('loading: скелетон до ответа, таблицы нет', () => {
    const api = createReleasesApi({ call: () => new Promise<never>(() => {}) });
    render(<Releases api={api} />);
    const skeleton = screen.getByRole('status');
    expect(skeleton.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('маршрут /releases открывает экран, таб «Релизы» активен', async () => {
    render(
      <MemoryRouter initialEntries={['/releases']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Релизы' })).toBeTruthy();
    const tabs = screen.getByRole('navigation', { name: 'Разделы оркестратора' });
    expect(within(tabs).getByRole('link', { name: 'Релизы' }).getAttribute('href')).toBe('/releases');
    expect(tabs.getAttribute('data-active')).toBe('releases');
  });
});

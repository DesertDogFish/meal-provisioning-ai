// @vitest-environment happy-dom
/* k4931 · эксперименты S4/S6: мок-инструменты experiment_*, карточки идущих с CI,
   запуск/остановка через инструменты, пусто/ошибка, валидация весов в настройках. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolError } from '../api/errors';
import {
  DEFAULT_EXPERIMENTS_SETTINGS,
  SEED_EXPERIMENTS,
  createExperimentsApi,
  createMockExperimentTransport,
  experimentProgress,
  formatCi,
  formatPct,
  hasSettingsErrors,
  settingsEqual,
  validateExperimentsSettings,
  type ExperimentsApi,
  type MockExperimentSeed,
} from '../api/experiments';
import { Experiments, ExperimentsSettings } from './Experiments';

afterEach(cleanup);

const NOW = '2026-12-18T10:00:00Z';

function setup(seed?: MockExperimentSeed) {
  const transport = createMockExperimentTransport({ now: () => NOW, seed });
  return { transport, api: createExperimentsApi(transport) };
}

describe('эксперименты: расчёты и формат', () => {
  it('проценты и CI: знак, прочерк вместо нуля', () => {
    expect(formatPct(-24)).toBe('−24%');
    expect(formatPct(4)).toBe('+4%');
    expect(formatPct(0)).toBe('0%');
    expect(formatPct(null)).toBe('—');
    expect(formatCi([-41, -6])).toBe('CI [−41%, −6%]');
    expect(formatCi([-19, 4])).toBe('CI [−19%, +4%]');
    expect(formatCi(null)).toBe('CI [—, —]');
  });

  it('прогресс до n_stop: карточки и события считаются по слабой руке', () => {
    const running = experimentProgress(SEED_EXPERIMENTS[0]);
    expect(running).toMatchObject({ cards: 6, events: 22, reached: false });
    expect(running.cardsPct).toBe(40);
    const done = experimentProgress(SEED_EXPERIMENTS[2]);
    expect(done.reached).toBe(true);
  });

  it('валидация S6: веса неотрицательны и не все нули, n_stop не ниже §15.3', () => {
    expect(hasSettingsErrors(validateExperimentsSettings(DEFAULT_EXPERIMENTS_SETTINGS))).toBe(false);

    const negative = { ...DEFAULT_EXPERIMENTS_SETTINGS, painWeights: { ...DEFAULT_EXPERIMENTS_SETTINGS.painWeights, t_code: -1 } };
    expect(validateExperimentsSettings(negative)['painWeights.t_code']).toBeTruthy();

    const zero = { ...DEFAULT_EXPERIMENTS_SETTINGS, painWeights: { t_code: 0, t_review: 0, error: 0, flow_efficiency: 0 } };
    expect(validateExperimentsSettings(zero)['painWeights.t_code']).toMatch(/Хотя бы один/);

    const lowStop = { ...DEFAULT_EXPERIMENTS_SETTINGS, nStopCards: 10, nStopEvents: 40 };
    expect(validateExperimentsSettings(lowStop).nStopCards).toMatch(/§15.3/);

    const badConcurrent = { ...DEFAULT_EXPERIMENTS_SETTINGS, maxConcurrent: 0 };
    expect(validateExperimentsSettings(badConcurrent).maxConcurrent).toBeTruthy();
  });

  it('равенство настроек - по всем полям, иначе Save не активен', () => {
    const changed = { ...DEFAULT_EXPERIMENTS_SETTINGS, painWeights: { ...DEFAULT_EXPERIMENTS_SETTINGS.painWeights, error: 2 } };
    expect(settingsEqual(DEFAULT_EXPERIMENTS_SETTINGS, { ...DEFAULT_EXPERIMENTS_SETTINGS })).toBe(true);
    expect(settingsEqual(DEFAULT_EXPERIMENTS_SETTINGS, changed)).toBe(false);
  });
});

describe('эксперименты: вызовы инструментов', () => {
  it('старт упирается в maxConcurrent, после остановки запускается и пишет историю', async () => {
    const { transport, api } = setup();
    await expect(api.start({ ruleId: 'slice.maxFiles' })).rejects.toThrow(/Лимит одновременных/);

    await api.stop({ id: 'exp18', reason: 'CI пересекает 0' });
    const started = await api.start({ ruleId: 'slice.maxFiles', note: 'проверка лимита' });
    expect(started.status).toBe('running');
    expect(started.decisionRule.nStopCards).toBe(DEFAULT_EXPERIMENTS_SETTINGS.nStopCards);
    expect(started.decisionRule.armValues).toEqual({ A: '5', B: '3' });

    const names = transport.calls().map((call) => call.name);
    expect(names).toContain('experiment_start');
    expect(names).toContain('experiment_stop');

    const overview = await api.overview();
    expect(overview.history[0].text).toMatch(/slice.maxFiles/);
    expect(overview.experiments.find((item) => item.id === 'exp18')?.stopReason).toBe('CI пересекает 0');
  });

  it('остановка требует причину, неизвестный id не молчит', async () => {
    const { api } = setup();
    await expect(api.stop({ id: 'exp17', reason: '   ' })).rejects.toThrow(/Причина/);
    await expect(api.stop({ id: 'exp404', reason: 'нет данных' })).rejects.toThrow(/не найден/);
  });

  it('настройки сохраняются одним вызовом инструмента, невалидные - отклоняются', async () => {
    const { transport, api } = setup();
    const saved = await api.saveSettings({ ...DEFAULT_EXPERIMENTS_SETTINGS, maxConcurrent: 3 });
    expect(saved.maxConcurrent).toBe(3);
    expect(transport.calls().map((call) => call.name)).toContain('experiment_settings_change');

    await expect(
      api.saveSettings({ ...DEFAULT_EXPERIMENTS_SETTINGS, painWeights: { ...DEFAULT_EXPERIMENTS_SETTINGS.painWeights, t_code: -1 } }),
    ).rejects.toThrow(/невалидны/);
  });
});

describe('эксперименты: экран S4', () => {
  it('идущие с CI, принятые и откаченные с решением', async () => {
    const { api } = setup();
    render(<Experiments api={api} />);
    expect(await screen.findByText('agents.maxSessionMinutes')).toBeTruthy();
    expect(screen.getByText('CI [−41%, −6%]')).toBeTruthy();
    expect(screen.getByText('2 идут')).toBeTruthy();
    expect(screen.getByText(/brief.injectLimit - принят/)).toBeTruthy();
    expect(screen.getByText(/review.wipLimit - откачен/)).toBeTruthy();
    expect(screen.getByText('Бюджет ошибок')).toBeTruthy();
    expect(screen.getByText(/25% при пороге 20%/)).toBeTruthy();
  });

  it('пусто: «Экспериментов нет», без карточек', async () => {
    const { api } = setup({ experiments: [], history: [] });
    render(<Experiments api={api} />);
    expect(await screen.findByText('Экспериментов нет')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('ошибка загрузки живёт отдельно и лечится «Повторить»', async () => {
    const { api } = setup();
    let fail = true;
    const flaky: ExperimentsApi = {
      ...api,
      overview: async () => {
        if (fail) {
          fail = false;
          throw new ToolError({ code: 'server', message: 'Сервис метрик не ответил' });
        }
        return api.overview();
      },
    };
    render(<Experiments api={flaky} />);
    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByText('agents.maxSessionMinutes')).toBeTruthy();
  });

  it('кнопка запуска вызывает инструмент experiment_start', async () => {
    const { transport, api } = setup({ settings: { ...DEFAULT_EXPERIMENTS_SETTINGS, maxConcurrent: 3 } });
    render(<Experiments api={api} />);
    await screen.findByText('agents.maxSessionMinutes');
    fireEvent.click(screen.getByRole('button', { name: /Запустить эксперимент/ }));
    fireEvent.change(screen.getByLabelText('Рычаг'), { target: { value: 'slice.maxFiles' } });
    fireEvent.click(screen.getByRole('button', { name: 'Запустить' }));
    await waitFor(() => expect(transport.calls().some((call) => call.name === 'experiment_start')).toBe(true));
    expect(await screen.findByText('slice.maxFiles')).toBeTruthy();
  });

  it('остановка из карточки передаёт причину в experiment_stop', async () => {
    const { transport, api } = setup();
    render(<Experiments api={api} />);
    await screen.findByText('agents.maxSessionMinutes');
    fireEvent.click(screen.getAllByRole('button', { name: 'Остановить' })[0]);
    fireEvent.change(screen.getByLabelText('Причина остановки'), { target: { value: 'CI пересекает 0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Остановить эксперимент' }));
    await waitFor(() => expect(transport.calls().some((call) => call.name === 'experiment_stop')).toBe(true));
    const stopCall = transport.calls().find((call) => call.name === 'experiment_stop');
    expect(stopCall?.args).toMatchObject({ reason: 'CI пересекает 0' });
    expect(await screen.findByText(/остановлен вручную: CI пересекает 0/)).toBeTruthy();
  });

  it('«Посмотреть историю» раскрывает журнал экспериментов', async () => {
    const { api } = setup();
    render(<Experiments api={api} />);
    await screen.findByText('agents.maxSessionMinutes');
    expect(screen.queryByText('История экспериментов')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Посмотреть историю/ }));
    expect(screen.getByText('История экспериментов')).toBeTruthy();
    expect(screen.getByText(/Эксперимент exp17 запущен/)).toBeTruthy();
  });
});

describe('эксперименты: настройки S6', () => {
  it('невалидный вес показывает ошибку и блокирует Save, валидный - сохраняет', async () => {
    const { transport, api } = setup();
    render(<ExperimentsSettings api={api} />);
    const weight = await screen.findByLabelText('t_code');
    const save = screen.getByRole('button', { name: 'Сохранить' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.change(weight, { target: { value: '-1' } });
    expect(screen.getByText('Вес - число от 0')).toBeTruthy();
    expect(save.disabled).toBe(true);

    fireEvent.change(weight, { target: { value: '1.5' } });
    expect(screen.queryByText('Вес - число от 0')).toBeNull();
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(transport.calls().some((call) => call.name === 'experiment_settings_change')).toBe(true));
    expect(await screen.findByText('Сохранено')).toBeTruthy();
  });

  it('n_stop проверяется парой: 10 карточек при 50 событиях можно, 10/40 - нет', async () => {
    const { api } = setup();
    render(<ExperimentsSettings api={api} />);
    const cards = await screen.findByLabelText('nStop карточек');
    fireEvent.change(cards, { target: { value: '10' } });
    expect(screen.queryByText(/§15.3/)).toBeNull();
    fireEvent.change(screen.getByLabelText('nStop событий'), { target: { value: '40' } });
    expect(screen.getByText(/§15.3/)).toBeTruthy();
  });
});

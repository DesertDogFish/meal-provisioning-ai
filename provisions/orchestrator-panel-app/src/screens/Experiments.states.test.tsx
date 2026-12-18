// @vitest-environment happy-dom
/* k5038 · эксперименты: состояния и взаимодействия сверх k4931 - прогресс до n_stop
   на карточке, обязательная причина остановки, отмена форм, ошибка действия и
   ошибка сохранения настроек. Мок-транспорт тот же, что у экрана. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolError } from '../api/errors';
import {
  DEFAULT_EXPERIMENTS_SETTINGS,
  SEED_EXPERIMENTS,
  createExperimentsApi,
  createMockExperimentTransport,
  type MockExperimentSeed,
} from '../api/experiments';
import { Experiments, ExperimentsSettings } from './Experiments';

afterEach(cleanup);

const NOW = '2026-12-18T10:00:00Z';

function setup(seed?: MockExperimentSeed) {
  const transport = createMockExperimentTransport({ now: () => NOW, seed });
  return { transport, api: createExperimentsApi(transport) };
}

describe('эксперименты: прогресс до n_stop', () => {
  it('карточка идущего показывает карточки и события числами и в прогресс-барах', async () => {
    const { api } = setup();
    render(<Experiments api={api} />);
    await screen.findByText('agents.maxSessionMinutes');

    // exp17: карточек min(6,7)=6 из 15, событий min(22,24)=22 из 50
    expect(screen.getByText('карточки 6/15')).toBeTruthy();
    expect(screen.getByText('события 22/50')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'карточек на руку: 6 из 15' }).getAttribute('aria-valuenow')).toBe('40');
    expect(screen.getByRole('progressbar', { name: 'событий на руку: 22 из 50' }).getAttribute('aria-valuenow')).toBe('44');

    // exp18: карточек min(5,6)=5, событий min(19,21)=19
    expect(screen.getByRole('progressbar', { name: 'карточек на руку: 5 из 15' }).getAttribute('aria-valuenow')).toBe('33');
    expect(screen.getByRole('progressbar', { name: 'событий на руку: 19 из 50' }).getAttribute('aria-valuenow')).toBe('38');
    expect(screen.queryByText(/n_stop достигнут/)).toBeNull();
  });

  it('достигнутый n_stop сообщает, что можно принимать решение', async () => {
    const base = SEED_EXPERIMENTS[0];
    const reached = {
      ...base,
      id: 'exp99',
      decisionRule: { ...base.decisionRule, nStopCards: 5, nStopEvents: 50 },
    };
    const { api } = setup({ experiments: [reached], history: [] });
    render(<Experiments api={api} />);

    expect(await screen.findByText('n_stop достигнут - можно принимать решение')).toBeTruthy();
    const bar = screen.getByRole('progressbar', { name: 'карточек на руку: 6 из 5' });
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
  });
});

describe('эксперименты: взаимодействия', () => {
  it('остановка требует причину: кнопка включается только на непустой текст, отмена закрывает форму', async () => {
    const { api } = setup();
    render(<Experiments api={api} />);
    await screen.findByText('agents.maxSessionMinutes');

    fireEvent.click(screen.getAllByRole('button', { name: 'Остановить' })[0]);
    const submit = screen.getByRole('button', { name: 'Остановить эксперимент' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    const reason = screen.getByLabelText('Причина остановки');
    fireEvent.change(reason, { target: { value: '   ' } });
    expect(submit.disabled).toBe(true);

    fireEvent.change(reason, { target: { value: 'CI пересекает 0' } });
    expect(submit.disabled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByLabelText('Причина остановки')).toBeNull();
  });

  it('отмена формы запуска не зовёт experiment_start', async () => {
    const { transport, api } = setup();
    render(<Experiments api={api} />);
    await screen.findByText('agents.maxSessionMinutes');

    fireEvent.click(screen.getByRole('button', { name: /Запустить эксперимент/ }));
    expect(screen.getByLabelText('Рычаг')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));

    expect(screen.queryByLabelText('Рычаг')).toBeNull();
    expect(transport.calls().some((call) => call.name === 'experiment_start')).toBe(false);
  });

  it('отказ инструмента при остановке виден в баннере, эксперимент остаётся идущим', async () => {
    const { transport, api } = setup();
    transport.failNext('experiment_stop', new ToolError({ code: 'server', message: 'Сервис экспериментов не ответил' }));
    render(<Experiments api={api} />);
    await screen.findByText('agents.maxSessionMinutes');

    fireEvent.click(screen.getAllByRole('button', { name: 'Остановить' })[0]);
    fireEvent.change(screen.getByLabelText('Причина остановки'), { target: { value: 'CI пересекает 0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Остановить эксперимент' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Действие не выполнено');
    expect(alert.textContent).toContain('Сервис экспериментов не ответил');
    expect(screen.getByText('2 идут')).toBeTruthy();
  });
});

describe('настройки экспериментов: сохранение', () => {
  it('ошибка сохранения оставляет черновик, отмена возвращает базовые значения', async () => {
    const { transport, api } = setup();
    transport.failNext('experiment_settings_change', new ToolError({ code: 'server', message: 'Настройки не приняты' }));
    render(<ExperimentsSettings api={api} />);

    const concurrent = await screen.findByLabelText('maxConcurrent') as HTMLInputElement;
    fireEvent.change(concurrent, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Не сохранено');
    expect(alert.textContent).toContain('Настройки не приняты');
    expect((screen.getByLabelText('maxConcurrent') as HTMLInputElement).value).toBe('3');

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect((screen.getByLabelText('maxConcurrent') as HTMLInputElement).value).toBe(String(DEFAULT_EXPERIMENTS_SETTINGS.maxConcurrent));
    expect((screen.getByRole('button', { name: 'Сохранить' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

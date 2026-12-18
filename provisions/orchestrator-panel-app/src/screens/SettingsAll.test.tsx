// @vitest-environment happy-dom
/* k5195 · «Все настройки»: группы реестра, поиск, форма по типу, сохранение
   с валидацией, сброс, ошибка у поля, маскировка секрета. Мок-транспорт держит
   реестр в памяти и пишет журнал вызовов - по нему видно, что ушло в запрос. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolError } from '../api/errors';
import {
  SECRET_PLACEHOLDER,
  createMockSettingsTransport,
  createSettingsTools,
  type MockSettingsSeed,
} from '../api/settings';
import { SettingsAll } from './Settings';

afterEach(cleanup);

const SECRET = 'ghp_test_secret_123';

function setup(seed: MockSettingsSeed = {}) {
  const transport = createMockSettingsTransport(seed);
  const tools = createSettingsTools(transport);
  render(<SettingsAll tools={tools} />);
  return { transport, tools };
}

/** Строка настройки по data-setting: ключ бывает и без labelable-контрола (секрет). */
async function row(key: string): Promise<HTMLElement> {
  await waitFor(() => {
    if (!document.querySelector('[data-setting="' + key + '"]')) throw new Error('нет строки ' + key);
  });
  return document.querySelector('[data-setting="' + key + '"]') as HTMLElement;
}

async function saveRow(key: string): Promise<void> {
  fireEvent.click(within(await row(key)).getByRole('button', { name: 'Сохранить' }));
}

describe('секция «Все настройки»', () => {
  it('группирует поля реестра по префиксу и показывает описание с дефолтом', async () => {
    setup();

    expect(await screen.findByRole('heading', { name: /^board/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^release/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^agents/ })).toBeTruthy();

    const board = await row('board.intakeOpen');
    expect(within(board).getByText('Принимать карточки из Triage.')).toBeTruthy();
    expect(within(board).getByText(/По умолчанию/).textContent).toContain('true');
    expect(within(board).getByText('переключатель')).toBeTruthy();
  });

  it('поиск фильтрует и по ключу, и по описанию', async () => {
    setup();
    const search = await screen.findByLabelText('Поиск по настройкам');

    fireEvent.change(search, { target: { value: 'wipLimit' } });
    expect(screen.getByText('review.wipLimit')).toBeTruthy();
    expect(screen.queryByText('board.theme')).toBeNull();

    fireEvent.change(search, { target: { value: 'data-интерфейса' } });
    expect(screen.getByText('access.dataAuth')).toBeTruthy();

    fireEvent.change(search, { target: { value: 'ничего-такого' } });
    expect(screen.getByText(/Ничего не найдено/)).toBeTruthy();
  });

  it('сохраняет изменённые boolean и число через контракт', async () => {
    const { transport } = setup();

    const toggle = (await screen.findByLabelText('board.intakeOpen')) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    await saveRow('board.intakeOpen');
    await waitFor(() => expect(transport.value('board.intakeOpen')).toBe(false));

    const input = (await screen.findByLabelText('review.wipLimit')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '5' } });
    await saveRow('review.wipLimit');
    await waitFor(() => expect(transport.value('review.wipLimit')).toBe(5));
    expect(transport.calls().filter((call) => call.name === 'settings_set').length).toBe(2);
  });

  it('валидация реестра: число вне диапазона - ошибка рядом с полем, значение не сохранено', async () => {
    const { transport } = setup();
    const input = (await screen.findByLabelText('review.wipLimit')) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '11' } });
    await saveRow('review.wipLimit');

    expect(await screen.findByText(/число 1\.\.10, получено 11/)).toBeTruthy();
    expect((screen.getByLabelText('review.wipLimit') as HTMLInputElement).getAttribute('aria-invalid')).toBe('true');
    expect(transport.value('review.wipLimit')).toBe(3);
  });

  it('пустое число ловится до запроса', async () => {
    const { transport } = setup();
    const input = await screen.findByLabelText('review.wipLimit');

    fireEvent.change(input, { target: { value: '' } });
    await saveRow('review.wipLimit');

    expect(await screen.findByText('Введи число')).toBeTruthy();
    expect(transport.calls().filter((call) => call.name === 'settings_set').length).toBe(0);
  });

  it('секрет маскируется, не рендерится и не уходит в запрос при сохранении другого поля', async () => {
    const { transport } = setup({ secrets: { 'git.token': SECRET } });

    expect(within(await row('git.token')).getByText(SECRET_PLACEHOLDER)).toBeTruthy();
    expect(document.body.textContent).not.toContain(SECRET);
    expect(screen.queryByDisplayValue(SECRET)).toBeNull();

    fireEvent.click(await screen.findByLabelText('board.intakeOpen'));
    await saveRow('board.intakeOpen');
    await waitFor(() => expect(transport.value('board.intakeOpen')).toBe(false));

    const sent = JSON.stringify(transport.calls());
    expect(sent).not.toContain(SECRET);
    expect(sent).not.toContain(SECRET_PLACEHOLDER);
    expect(transport.value('git.token')).toBe(SECRET);
  });

  it('новый секрет вводится скрытым полем и после сохранения снова маскируется', async () => {
    const { transport } = setup();
    const secretRow = await row('git.token');
    expect(secretRow.querySelector('.setall-secret-value')?.textContent).toBe('не задан');

    fireEvent.click(within(secretRow).getByRole('button', { name: 'Задать' }));
    const input = within(await row('git.token')).getByLabelText('git.token') as HTMLInputElement;
    expect(input.type).toBe('password');
    fireEvent.change(input, { target: { value: SECRET } });
    await saveRow('git.token');

    await waitFor(() => expect(transport.value('git.token')).toBe(SECRET));
    expect(within(await row('git.token')).getByText(SECRET_PLACEHOLDER)).toBeTruthy();
    expect(screen.queryByLabelText('git.token')).toBeNull();
  });

  it('сброс возвращает дефолт реестра и сохраняет его', async () => {
    const { transport } = setup();
    fireEvent.change(await screen.findByLabelText('review.wipLimit'), { target: { value: '7' } });
    await saveRow('review.wipLimit');
    await waitFor(() => expect(transport.value('review.wipLimit')).toBe(7));

    fireEvent.change(screen.getByLabelText('review.wipLimit'), { target: { value: '5' } });
    fireEvent.click(within(await row('review.wipLimit')).getByRole('button', { name: 'Сбросить к дефолту' }));
    expect((screen.getByLabelText('review.wipLimit') as HTMLInputElement).value).toBe('3');

    await saveRow('review.wipLimit');
    await waitFor(() => expect(transport.value('review.wipLimit')).toBe(3));
  });

  it('ошибка сохранения показывается у поля, черновик не теряется', async () => {
    const { transport } = setup();
    fireEvent.click(await screen.findByLabelText('board.intakeOpen'));

    transport.failNext('settings_set', new ToolError({ code: 'server', message: 'Стенд упал' }));
    await saveRow('board.intakeOpen');

    expect(await screen.findByText('Стенд упал')).toBeTruthy();
    expect(transport.value('board.intakeOpen')).toBe(true);
    expect((screen.getByLabelText('board.intakeOpen') as HTMLInputElement).checked).toBe(false);
    expect(within(await row('board.intakeOpen')).getByRole('button', { name: 'Сохранить' })).toBeTruthy();
  });

  it('ошибка загрузки даёт «Повторить», повтор читает реестр заново', async () => {
    let attempts = 0;
    const real = createSettingsTools(createMockSettingsTransport());
    const flaky = {
      list: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('Стенд недоступен');
        return real.list();
      },
      set: real.set,
    };
    render(<SettingsAll tools={flaky} />);

    expect(await screen.findByText('Стенд недоступен')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('board.intakeOpen')).toBeTruthy();
    expect(attempts).toBe(2);
  });
});

describe('settings-мок: правила реестра §6.6', () => {
  it('list отдаёт секрет заглушкой, а дефолт - рядом со значением', async () => {
    const tools = createSettingsTools(createMockSettingsTransport({ secrets: { 'git.token': SECRET } }));
    const fields = await tools.list();

    const token = fields.find((field) => field.key === 'git.token');
    expect(token?.kind).toBe('secret');
    expect(token?.value).toBe(SECRET_PLACEHOLDER);
    expect(fields.find((field) => field.key === 'review.wipLimit')?.defaultValue).toBe(3);
    expect(fields.map((field) => field.key)).toEqual([...fields.map((field) => field.key)].sort());
  });

  it('set отклоняет неизвестный ключ, число вне диапазона и заглушку секрета', async () => {
    const tools = createSettingsTools(createMockSettingsTransport());

    await expect(tools.set('nope.key', true)).rejects.toThrow(/не найден в реестре/);
    await expect(tools.set('review.wipLimit', 11)).rejects.toThrow(/число 1\.\.10/);
    await expect(tools.set('git.token', SECRET_PLACEHOLDER)).rejects.toThrow(/заглушка/);
  });

  it('set сохраняет секрет, но наружу возвращает только заглушку', async () => {
    const transport = createMockSettingsTransport();
    const tools = createSettingsTools(transport);

    const saved = await tools.set('git.token', SECRET);

    expect(saved.value).toBe(SECRET_PLACEHOLDER);
    expect(transport.value('git.token')).toBe(SECRET);
  });
});

// @vitest-environment happy-dom
/* k5038 · секция «Доступ»: состояния сверх k4943 - токен уже задан, выключение
   dataAuth, отказ перевыпуска, честный отказ буфера обмена и ошибка загрузки
   статуса. Мок-транспорт тот же, что у экрана. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAuthTools,
  createMockAuthTransport,
  type AuthTools,
} from '../api/auth';
import { ToolError } from '../api/errors';
import { SettingsAccess } from './SettingsAccess';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(seed: Parameters<typeof createMockAuthTransport>[0] = {}) {
  const transport = createMockAuthTransport(seed);
  const tools = createAuthTools(transport);
  render(<SettingsAccess tools={tools} />);
  return { transport, tools };
}

describe('секция «Доступ»: состояния токена', () => {
  it('заданный токен не показывается: кнопка показа заблокирована, подсказка ведёт к перевыпуску', async () => {
    setup({ tokenSet: true });

    expect(await screen.findByText('Data-интерфейс: токен задан')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Показать один раз/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Токен задан: значение не показывается/)).toBeTruthy();
    expect(screen.getByText(/Токен уже задан: показ погаснет/)).toBeTruthy();
  });

  it('тумблер dataAuth выключается и это уходит на сервер', async () => {
    const { transport } = setup({ tokenSet: true, dataAuth: true });
    await screen.findByText('Data-интерфейс: токен задан');

    const toggle = screen.getByRole('checkbox', { name: /access.dataAuth/ }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);

    await waitFor(() => {
      expect((screen.getByRole('checkbox', { name: /access.dataAuth/ }) as HTMLInputElement).checked).toBe(false);
    });
    expect(transport.status().dataAuth).toBe(false);
    expect(screen.getByText(/access.dataAuth выключен/)).toBeTruthy();
  });
});

describe('секция «Доступ»: ошибки', () => {
  it('отказ перевыпуска показывается ошибкой, новый токен не подставляется', async () => {
    const transport = createMockAuthTransport({ tokenSet: true });
    const tools = createAuthTools(transport);
    const failing: AuthTools = {
      ...tools,
      reissueToken: async () => {
        throw new ToolError({ code: 'server', message: 'Сервис доступа не ответил' });
      },
    };
    render(<SettingsAccess tools={failing} />);
    await screen.findByText('Data-интерфейс: токен задан');

    fireEvent.click(screen.getByRole('button', { name: /Перевыпустить/ }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Перевыпустить' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Сервис доступа не ответил');
    expect(screen.queryByLabelText('Токен (показывается один раз)')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('сбой буфера обмена честно сообщается и не врёт «Скопировано»', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Показать один раз/ }));
    await screen.findByLabelText('Токен (показывается один раз)');

    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    fireEvent.click(screen.getByRole('button', { name: /Скопировать/ }));

    expect(await screen.findByText(/Не удалось скопировать/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Скопировано/ })).toBeNull();
  });

  it('ошибка загрузки статуса видна пользователю', async () => {
    const tools = createAuthTools(createMockAuthTransport());
    const failing: AuthTools = {
      ...tools,
      status: async () => {
        throw new ToolError({ code: 'server', message: 'Доступ не ответил' });
      },
    };
    render(<SettingsAccess tools={failing} />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Доступ не ответил');
  });
});

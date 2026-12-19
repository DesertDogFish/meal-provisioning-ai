// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createAuthTools, createDemoAuthTools, createMockAuthTransport, type AuthTools, type MockAuthSeed,
} from '../api/auth';
import { SettingsAccess } from './SettingsAccess';

afterEach(cleanup);

function setup(seed: MockAuthSeed = {}) {
  const transport = createMockAuthTransport(seed);
  const tools = createAuthTools(transport);
  render(<SettingsAccess tools={tools} />);
  return { transport, tools };
}

const isDisabled = (element: HTMLElement): boolean => (element as HTMLButtonElement).disabled;

describe('auth-мок: контракт scripts/lib/auth.mjs', () => {
  it('демо стартует с пустого доступа', () => {
    expect(createMockAuthTransport().status()).toEqual({ tokenSet: false, dataAuth: false });
  });

  it('показ выдаёт токен один раз, дальше null', async () => {
    const tools = createDemoAuthTools();
    const shown = await tools.showTokenOnce();
    expect(typeof shown).toBe('string');
    expect((shown ?? '').length).toBeGreaterThan(20);
    expect(await tools.showTokenOnce()).toBeNull();
    expect((await tools.status()).tokenSet).toBe(true);
  });

  it('перевыпуск инвалидирует старый токен', async () => {
    const transport = createMockAuthTransport({ tokenSet: true, token: 'old-token' });
    const tools = createAuthTools(transport);
    const fresh = await tools.reissueToken();
    expect(fresh).not.toBe('old-token');
    expect(transport.accepts(fresh)).toBe(true);
    expect(transport.accepts('old-token')).toBe(false);
  });

  it('dataAuth без токена не включается: сервер отказывает', async () => {
    const tools = createAuthTools(createMockAuthTransport());
    await expect(tools.setDataAuth(true)).rejects.toThrow(/Сначала задай токен/);
    expect((await tools.status()).dataAuth).toBe(false);
  });
});

describe('секция «Доступ»', () => {
  it('ошибка загрузки статуса: «Повторить» видна и повторяет запрос', async () => {
    let statusCalls = 0;
    const failing: AuthTools = {
      status: async () => {
        statusCalls += 1;
        if (statusCalls === 1) throw new Error('Стенд недоступен');
        return { tokenSet: false, dataAuth: false };
      },
      showTokenOnce: async () => null,
      reissueToken: async () => 'token',
      setDataAuth: async (enabled) => ({ tokenSet: false, dataAuth: enabled }),
    };
    render(<SettingsAccess tools={failing} />);

    expect(await screen.findByText('Стенд недоступен')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Data-интерфейс: токен не задан')).toBeTruthy();
    expect(statusCalls).toBe(2);
    expect(screen.queryByRole('button', { name: 'Повторить' })).toBeNull();
  });

  it('пустое состояние: показ доступен, копирование и тумблер - нет', async () => {
    setup();
    expect(await screen.findByText('Data-интерфейс: токен не задан')).toBeTruthy();
    expect(isDisabled(screen.getByRole('button', { name: /Показать один раз/ }))).toBe(false);
    expect(isDisabled(screen.getByRole('button', { name: /Скопировать/ }))).toBe(true);
    expect((screen.getByRole('checkbox', { name: /access.dataAuth/ }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Сначала задай токен/)).toBeTruthy();
    expect(screen.getByText('Токен ещё не создан.')).toBeTruthy();
  });

  it('токен показывается один раз и исчезает после закрытия', async () => {
    const { transport } = setup();
    fireEvent.click(await screen.findByRole('button', { name: /Показать один раз/ }));

    const field = (await screen.findByLabelText('Токен (показывается один раз)')) as HTMLInputElement;
    expect(field.type).toBe('password');
    expect(transport.accepts(field.value)).toBe(true);
    expect(screen.getByText('Data-интерфейс: токен задан')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Скрыть токен' }));
    expect(screen.queryByLabelText('Токен (показывается один раз)')).toBeNull();
    expect(isDisabled(screen.getByRole('button', { name: /Показать один раз/ }))).toBe(true);
    expect(screen.getByText(/Токен скрыт/)).toBeTruthy();
  });

  it('перевыпуск спрашивает подтверждение и только потом зовёт сервер', async () => {
    const { transport } = setup({ tokenSet: true, token: 'old-token' });
    expect(await screen.findByText('Data-интерфейс: токен задан')).toBeTruthy();
    const reissueCalls = () => transport.calls().filter((call) => call.name === 'access_token_reissue').length;
    expect(reissueCalls()).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /Перевыпустить/ }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('Старый токен перестанет работать');
    expect(reissueCalls()).toBe(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(reissueCalls()).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /Перевыпустить/ }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Перевыпустить' }));

    const field = (await screen.findByLabelText('Токен (показывается один раз)')) as HTMLInputElement;
    expect(reissueCalls()).toBe(1);
    expect(transport.accepts(field.value)).toBe(true);
    expect(transport.accepts('old-token')).toBe(false);
  });

  it('тумблер access.dataAuth меняет статус', async () => {
    const { transport } = setup({ tokenSet: true });
    expect(await screen.findByText('Data-интерфейс: токен задан')).toBeTruthy();
    const toggle = screen.getByRole('checkbox', { name: /access.dataAuth/ }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);

    fireEvent.click(toggle);

    await waitFor(() => {
      expect((screen.getByRole('checkbox', { name: /access.dataAuth/ }) as HTMLInputElement).checked).toBe(true);
    });
    expect(transport.status().dataAuth).toBe(true);
    expect(transport.calls().some((call) => call.name === 'access_auth_set')).toBe(true);
  });

  it('копирование кладёт показанный токен в буфер обмена', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Показать один раз/ }));
    const field = (await screen.findByLabelText('Токен (показывается один раз)')) as HTMLInputElement;

    fireEvent.click(screen.getByRole('button', { name: /Скопировать/ }));

    expect(await screen.findByRole('button', { name: /Скопировано/ })).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe(field.value);
  });
});

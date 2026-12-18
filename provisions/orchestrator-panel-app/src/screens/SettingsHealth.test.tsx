// @vitest-environment happy-dom
/* k5248 · health-check настроек в S7: баннер находок реестра (unknown /
   invalid / deprecated), аккордеон, маска секрета в превью, «Скрыть» и тихий
   сбой запроса. Мок-транспорт отдаёт снимок, превью считает как store (k5184). */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolError } from '../api/errors';
import {
  HEALTH_SECRET_MASK,
  createMockSettingsHealthTransport,
  createSettingsHealthTools,
  type MockSettingsHealthSeed,
} from '../api/settingsHealth';
import { SettingsAll } from './Settings';

afterEach(cleanup);

const SECRET = 'ghp_test_secret_123';
const INVALID_ERROR = 'settings.pool.branch: ожидается непустая строка';

function setup(seed: MockSettingsHealthSeed = {}) {
  const transport = createMockSettingsHealthTransport(seed);
  render(<SettingsAll healthTools={createSettingsHealthTools(transport)} />);
  return { transport };
}

/** Реестр загрузился: ждём строку формы, иначе «нет баннера» - пустая проверка. */
async function registryLoaded(): Promise<void> {
  await screen.findByText('board.intakeOpen');
}

const dirty: MockSettingsHealthSeed = {
  unknown: [{ key: 'legacy.oldFlag', value: true }],
  invalid: [{ key: 'pool.branch', error: INVALID_ERROR }],
  deprecated: ['agentCannotChangeSettings'],
};

describe('баннер health-check настроек (S7)', () => {
  it('показывает счётчики и раскрывает находки аккордеоном', async () => {
    setup(dirty);

    const toggle = await screen.findByRole('button', { name: /unknown 1 · invalid 1 · deprecated 1/ });
    expect(screen.queryByText('legacy.oldFlag')).toBeNull();

    fireEvent.click(toggle);
    const list = screen.getByRole('list', { name: 'Проблемы реестра настроек' });
    expect(within(list).getByText('legacy.oldFlag')).toBeTruthy();
    expect(within(list).getByText('true')).toBeTruthy();
    expect(within(list).getByText('pool.branch')).toBeTruthy();
    expect(within(list).getByText(INVALID_ERROR)).toBeTruthy();
    expect(within(list).getByText('agentCannotChangeSettings')).toBeTruthy();
  });

  it('маскирует секрет в превью неизвестного ключа', async () => {
    setup({ unknown: [{ key: 'git.token', value: SECRET }] });

    fireEvent.click(await screen.findByRole('button', { name: /unknown 1/ }));

    const list = screen.getByRole('list', { name: 'Проблемы реестра настроек' });
    expect(within(list).getByText(HEALTH_SECRET_MASK)).toBeTruthy();
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it('«Скрыть» убирает баннер', async () => {
    setup(dirty);
    await screen.findByRole('button', { name: /unknown 1/ });

    fireEvent.click(screen.getByRole('button', { name: 'Скрыть' }));

    expect(screen.queryByRole('region', { name: 'Здоровье реестра настроек' })).toBeNull();
    expect(screen.queryByRole('button', { name: /unknown 1/ })).toBeNull();
  });

  it('всё ок - баннера нет', async () => {
    const { transport } = setup({ known: ['board.theme'] });
    await registryLoaded();

    expect(transport.calls().map((call) => call.name)).toEqual(['settings_health']);
    expect(screen.queryByRole('region', { name: 'Здоровье реестра настроек' })).toBeNull();
  });

  it('ошибка health-check тихая: реестр работает, баннера нет', async () => {
    const transport = createMockSettingsHealthTransport();
    transport.failNext('settings_health', new ToolError({ code: 'server', message: 'Стенд упал' }));
    render(<SettingsAll healthTools={createSettingsHealthTools(transport)} />);
    await registryLoaded();

    expect(screen.queryByText('Стенд упал')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Здоровье реестра настроек' })).toBeNull();
  });
});

describe('контракт settings_health', () => {
  it('битый ответ - ошибка контракта, а не пустой «всё ок»', async () => {
    const tools = createSettingsHealthTools({
      call: async () => ({ ok: true, known: [], deprecated: [] }),
    });

    await expect(tools.check()).rejects.toMatchObject({ code: 'malformed' });
  });
});

// @vitest-environment happy-dom
/* k5207 · «Все настройки» в S7: секция смонтирована в живую боковую панель маршрута
   /sidebar, свёрнута по умолчанию, открывается тумблером, поиск и правка поля
   работают, сохранение идёт через контракт секции. Сырой макет владельца
   (/07-sidebar) не трогается - здесь только поведение, не снимки DOM. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../App';

afterEach(cleanup);

function renderRoute(entry = '/sidebar') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
    </MemoryRouter>,
  );
}

function toggle(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Все настройки' }) as HTMLButtonElement;
}

function body(): HTMLElement | null {
  return document.querySelector('.sb-settings-body');
}

async function openSettings(): Promise<HTMLElement> {
  fireEvent.click(toggle());
  await waitFor(() => expect(toggle().getAttribute('aria-expanded')).toBe('true'));
  return body() as HTMLElement;
}

/** Строка настройки по data-setting: ключ бывает и без labelable-контрола (секрет). */
async function row(key: string): Promise<HTMLElement> {
  await waitFor(() => {
    if (!document.querySelector('[data-setting="' + key + '"]')) throw new Error('нет строки ' + key);
  });
  return document.querySelector('[data-setting="' + key + '"]') as HTMLElement;
}

describe('маршрут /sidebar: секция «Все настройки»', () => {
  it('секция видна в боковой панели и свёрнута по умолчанию: форма не грузится до открытия', () => {
    renderRoute();

    expect(screen.getByRole('complementary', { name: 'Боковая панель оркестратора' })).toBeTruthy();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(body()?.hasAttribute('hidden')).toBe(true);
    expect(document.querySelector('[data-setting]')).toBeNull();
  });

  it('открывается тумблером: реестр виден, поиск фильтрует поля', async () => {
    renderRoute();
    const section = await openSettings();

    expect(within(section).getByRole('heading', { name: /^board/ })).toBeTruthy();
    expect(within(section).getByRole('heading', { name: /^review/ })).toBeTruthy();

    const search = within(section).getByLabelText('Поиск по настройкам');
    fireEvent.change(search, { target: { value: 'wipLimit' } });

    expect(within(section).getByText('review.wipLimit')).toBeTruthy();
    expect(within(section).queryByText('board.intakeOpen')).toBeNull();
  });

  it('поле меняется: правка числа и сохранение через контракт секции', async () => {
    renderRoute();
    await openSettings();

    const input = (await screen.findByLabelText('review.wipLimit')) as HTMLInputElement;
    expect(input.value).toBe('3');

    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.click(within(await row('review.wipLimit')).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect((screen.getByLabelText('review.wipLimit') as HTMLInputElement).value).toBe('5'));
    expect(within(await row('review.wipLimit')).queryByRole('button', { name: 'Сохранить' })).toBeNull();
  });

  it('сворачивается обратно: форма снимается, секция остаётся на месте', async () => {
    renderRoute();
    await openSettings();
    await row('board.intakeOpen');

    fireEvent.click(toggle());

    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(body()?.hasAttribute('hidden')).toBe(true);
    expect(document.querySelector('[data-setting]')).toBeNull();
    expect(toggle()).toBeTruthy();
  });
});

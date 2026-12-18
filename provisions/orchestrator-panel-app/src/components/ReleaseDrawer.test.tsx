// @vitest-environment happy-dom
/* k5223 · drawer релиза: открытие из строки, версия/статус/даты, карточки с колонкой,
   переход в drawer карточки, Esc закрывает верхний drawer и возвращает фокус. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SEED_RELEASES,
  createMockReleasesTransport,
  createReleasesApi,
  formatReleaseDate,
} from '../api/releases';
import { Releases } from '../screens/Releases';

afterEach(cleanup);

function setup() {
  render(<Releases api={createReleasesApi(createMockReleasesTransport())} />);
}

/** Открыть drawer релиза кнопкой версии в таблице; вернуть эту кнопку (куда вернётся фокус). */
async function openRelease(version: string): Promise<HTMLElement> {
  await screen.findByRole('table', { name: 'Релизы' });
  const trigger = screen.getByRole('button', { name: new RegExp('^' + version.replace('.', '\\.')) });
  fireEvent.click(trigger);
  return trigger;
}

describe('ReleaseDrawer: открытие и содержимое', () => {
  it('строка релиза открывает drawer: версия, статус, даты и карточки с колонками', async () => {
    setup();
    await openRelease('1.5.0');

    const dialog = screen.getByRole('dialog', { name: 'Релиз 1.5.0' });
    expect(within(dialog).getByRole('heading', { name: 'Релиз 1.5.0' })).toBeTruthy();
    expect(within(dialog).getByText('rel-18.12')).toBeTruthy();
    expect(within(dialog).getByText('в работе')).toBeTruthy();
    expect(within(dialog).getByText(formatReleaseDate(SEED_RELEASES[0].startedAt))).toBeTruthy();
    expect(within(dialog).getByText('—')).toBeTruthy();

    const cards = within(dialog).getByRole('list', { name: 'Карточки релиза 1.5.0' });
    expect(within(cards).getAllByRole('listitem')).toHaveLength(3);
    expect(within(cards).getByText('k5159')).toBeTruthy();
    expect(within(cards).getByText('In Progress')).toBeTruthy();
    expect(within(cards).getByText('Pre-release')).toBeTruthy();
  });

  it('у релиза без карточек drawer честно говорит об этом', async () => {
    setup();
    await openRelease('1.6.0');

    const dialog = screen.getByRole('dialog', { name: 'Релиз 1.6.0' });
    expect(within(dialog).getByText('В релизе нет карточек.')).toBeTruthy();
    expect(within(dialog).queryByRole('list')).toBeNull();
  });
});

describe('ReleaseDrawer: переход в карточку', () => {
  it('карточка открывает свой drawer, Esc закрывает его и возвращает фокус на карточку', async () => {
    setup();
    await openRelease('1.5.0');
    const releaseDialog = screen.getByRole('dialog', { name: 'Релиз 1.5.0' });
    const cardButton = within(releaseDialog).getByRole('button', { name: /k5159/ });
    fireEvent.click(cardButton);

    const cardDialog = screen.getByRole('dialog', { name: 'Карточка k5159' });
    expect(within(cardDialog).getByRole('heading', { name: 'Панель: экран «Релизы»' })).toBeTruthy();
    expect(within(cardDialog).getByText('1.5.0 · rel-18.12')).toBeTruthy();
    expect(within(cardDialog).getByText('в работе')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Карточка k5159' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Релиз 1.5.0' })).toBeTruthy();
    expect(document.activeElement).toBe(cardButton);
  });
});

describe('ReleaseDrawer: Esc и возврат фокуса', () => {
  it('Esc закрывает drawer релиза и возвращает фокус на строку', async () => {
    setup();
    const rowButton = await openRelease('1.5.0');
    expect(screen.getByRole('dialog', { name: 'Релиз 1.5.0' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(rowButton);
  });

  it('клик по строке (не по кнопке версии) открывает drawer и возвращает фокус на кнопку строки', async () => {
    setup();
    await screen.findByRole('table', { name: 'Релизы' });
    const rowButton = screen.getByRole('button', { name: /^1\.5\.0/ });
    const row = rowButton.closest('tr');
    if (!row) throw new Error('нет строки релиза 1.5.0');

    fireEvent.click(row);
    expect(screen.getByRole('dialog', { name: 'Релиз 1.5.0' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(rowButton);
  });

  it('кнопка «Закрыть» тоже возвращает фокус на строку', async () => {
    setup();
    const rowButton = await openRelease('1.5.0');
    const dialog = screen.getByRole('dialog', { name: 'Релиз 1.5.0' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(rowButton);
  });
});

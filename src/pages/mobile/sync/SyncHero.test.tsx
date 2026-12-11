import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { HeroModel } from '../../sync/syncQueueModel';

import SyncHero from './SyncHero';

const heroModel = (over: Partial<HeroModel> = {}): HeroModel => ({
  state: 'empty',
  tone: 'ok',
  icon: 'check',
  title: 'Всё отправлено',
  sub: 'Очередь пуста — всё на сервере.',
  action: { kind: 'text', label: 'Проверить снова', act: 'check' },
  ...over,
});

function renderHero(hero: HeroModel, onAct = vi.fn()) {
  render(<MemoryRouter><SyncHero hero={hero} onAct={onAct} /></MemoryRouter>);
  return onAct;
}

describe('SyncHero', () => {
  it('рисует заголовок и контрактные testid', () => {
    renderHero(heroModel());
    expect(screen.getByTestId('sync-hero')).toBeInTheDocument();
    expect(screen.getByTestId('sync-hero-title')).toHaveTextContent('Всё отправлено');
  });

  it('основная кнопка зовёт onAct(sync)', () => {
    const onAct = renderHero(heroModel({
      state: 'pendingOnly',
      tone: 'warn',
      icon: 'refresh',
      title: 'Ждут отправки',
      action: { kind: 'primary', label: 'Синхронизировать', act: 'sync' },
    }));
    fireEvent.click(screen.getByTestId('sync-run'));
    expect(onAct).toHaveBeenCalledWith('sync');
  });

  it('текстовая кнопка зовёт onAct(check)', () => {
    const onAct = renderHero(heroModel());
    fireEvent.click(screen.getByTestId('sync-run'));
    expect(onAct).toHaveBeenCalledWith('check');
  });

  it('auth: «Войти» — ссылка на /login, а не кнопка-действие', () => {
    const onAct = renderHero(heroModel({
      state: 'auth',
      tone: 'warn',
      icon: 'login',
      title: 'Нужно войти',
      action: { kind: 'link', label: 'Войти', to: '/login' },
    }));
    expect(screen.getByTestId('sync-run')).toHaveAttribute('href', '/login');
    fireEvent.click(screen.getByTestId('sync-run'));
    expect(onAct).not.toHaveBeenCalled();
  });

  it('offline/syncing: без кнопки, только hint', () => {
    renderHero(heroModel({
      state: 'offline',
      tone: 'warn',
      icon: 'cloudOff',
      title: 'Нет связи',
      action: undefined,
      hint: 'Сеть появится — отправим сами',
    }));
    expect(screen.queryByTestId('sync-run')).not.toBeInTheDocument();
    expect(screen.getByText('Сеть появится — отправим сами')).toBeInTheDocument();
  });

  it('счётчик разбит на части со своими testid', () => {
    renderHero(heroModel({
      state: 'default',
      tone: 'danger',
      icon: 'alert',
      title: 'Не всё отправлено',
      count: { stuck: '1 не отправлено', pending: '2 ждут' },
      action: { kind: 'primary', label: 'Синхронизировать', act: 'sync' },
    }));
    expect(screen.getByTestId('sync-stuck-count')).toHaveTextContent('1 не отправлено');
    expect(screen.getByTestId('sync-pending-count')).toHaveTextContent('2 ждут');
  });

  it('одна часть счётчика не оставляет лишний разделитель', () => {
    renderHero(heroModel({ count: { pending: '3 ждут отправки' } }));
    expect(screen.getByTestId('sync-pending-count')).toHaveTextContent('3 ждут отправки');
    expect(screen.queryByTestId('sync-stuck-count')).not.toBeInTheDocument();
    expect(screen.getByText('3 ждут отправки').parentElement?.textContent).toBe('3 ждут отправки');
  });
});

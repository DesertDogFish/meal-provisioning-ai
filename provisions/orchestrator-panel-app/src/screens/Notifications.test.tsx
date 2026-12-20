// @vitest-environment happy-dom
import { act } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PanelProvider, usePanel } from '../components/panelStore';
import { Toasts, dedupeToasts } from '../components/Toasts';
import {
  DEFAULT_MATRIX,
  DEFAULT_PREFS,
  NotificationCenter,
  deliverNotification,
  readPrefs,
  shouldPlaySound,
  writePrefs,
  type NotifPrefs,
} from '../components/NotificationCenter';
import type { Toast } from '../components/panelStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function toast(id: number, title: string, text = 'k4687'): Toast {
  return { id, kind: 'danger', title, text };
}

describe('тосты: дедуп', () => {
  it('повтор в окне схлопывается в один тост со счётчиком и последним id', () => {
    const firstSeen = new Map([[1, 1000], [2, 2000]]);
    const groups = dedupeToasts([toast(1, 'CI красный'), toast(2, 'CI красный')], firstSeen, 3000);
    expect(groups.length).toBe(1);
    expect(groups[0].count).toBe(2);
    expect(groups[0].toast.id).toBe(2);
    expect(groups[0].ids).toEqual([1, 2]);
  });

  it('тот же текст после окна дедупа - новый тост', () => {
    const firstSeen = new Map([[1, 0], [2, 11 * 60_000]]);
    const groups = dedupeToasts([toast(1, 'CI красный'), toast(2, 'CI красный')], firstSeen, 11 * 60_000);
    expect(groups.length).toBe(2);
  });

  it('разные события не схлопываются', () => {
    const groups = dedupeToasts([toast(1, 'CI красный'), toast(2, 'Нужно решение')], new Map(), 1000);
    expect(groups.length).toBe(2);
  });
});

describe('тосты: экран', () => {
  function Push() {
    const { toast: push } = usePanel();
    return (
      <button type="button" onClick={() => { push('danger', 'CI на ПР красный', 'k4687'); push('danger', 'CI на ПР красный', 'k4687'); }}>
        push
      </button>
    );
  }

  it('два одинаковых тоста дают один блок с ×2', () => {
    render(<PanelProvider><Push /><Toasts /></PanelProvider>);
    fireEvent.click(screen.getByText('push'));
    expect(document.querySelectorAll('.toast').length).toBe(1);
    expect(screen.getByText('×2')).toBeTruthy();
  });

  it('тост скрывается сам через 6 секунд', () => {
    vi.useFakeTimers();
    render(<PanelProvider><Push /><Toasts /></PanelProvider>);
    fireEvent.click(screen.getByText('push'));
    expect(document.querySelectorAll('.toast').length).toBe(1);
    act(() => { vi.advanceTimersByTime(6000); });
    expect(document.querySelectorAll('.toast').length).toBe(0);
  });
});

describe('звук и матрица', () => {
  it('звук только после жеста и только при включённом канале', () => {
    const channels = { chat: true, toast: true, sound: true };
    expect(shouldPlaySound(false, channels, 'click')).toBe(false);
    expect(shouldPlaySound(true, { ...channels, sound: false }, 'click')).toBe(false);
    expect(shouldPlaySound(true, channels, 'none')).toBe(false);
    expect(shouldPlaySound(true, channels, 'click')).toBe(true);
  });

  it('доставка идёт по матрице: выключенные каналы молчат', () => {
    const calls = { notify: 0, toast: 0, play: 0 };
    const prefs: NotifPrefs = {
      ...DEFAULT_PREFS,
      matrix: { ...DEFAULT_MATRIX, ci_red: { chat: true, toast: true, sound: true }, card_done: { chat: false, toast: false, sound: false } },
    };
    const deps = {
      notify: () => { calls.notify += 1; },
      toast: () => { calls.toast += 1; },
      play: () => { calls.play += 1; return true; },
      unlocked: true,
      now: 42,
    };
    expect(deliverNotification('ci_red', prefs, deps)).toEqual({ chat: true, toast: true, sound: true });
    expect(calls).toEqual({ notify: 1, toast: 1, play: 1 });
    expect(deliverNotification('card_done', prefs, deps)).toEqual({ chat: false, toast: false, sound: false });
    expect(calls).toEqual({ notify: 1, toast: 1, play: 1 });
  });

  it('настройки матрицы переживают запись/чтение и битый JSON не роняет', () => {
    const memory = new Map<string, string>();
    const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); } };
    const prefs: NotifPrefs = { ...DEFAULT_PREFS, sound: 'uwu', volume: 0.3, matrix: { ...DEFAULT_MATRIX, ci_red: { chat: false, toast: true, sound: false } } };
    writePrefs(prefs, storage);
    expect(readPrefs(storage)).toEqual(prefs);
    memory.set('panel.notifications', '{oops');
    expect(readPrefs(storage).matrix).toEqual(DEFAULT_MATRIX);
  });
});

describe('центр уведомлений', () => {
  it('колокол с бейджем, прочитать все и прочитать одно', () => {
    render(<PanelProvider><NotificationCenter /></PanelProvider>);
    const bell = screen.getByRole('button', { name: 'Уведомления, 3 непрочитанных' });
    fireEvent.click(bell);
    expect(screen.getByText('CI на ПР красный — k4687')).toBeTruthy();
    fireEvent.click(screen.getByText('CI на ПР красный — k4687'));
    expect(screen.getByRole('button', { name: 'Уведомления, 2 непрочитанных' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Уведомления, 2 непрочитанных' }));
    fireEvent.click(screen.getByRole('button', { name: 'Прочитать все' }));
    expect(screen.getByRole('button', { name: 'Уведомления, 0 непрочитанных' })).toBeTruthy();
  });
});

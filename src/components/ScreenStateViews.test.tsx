/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EmptyState } from './EmptyState';
import { ErrorState, OfflineBanner, ScreenStateView, Skeleton } from './ScreenStateViews';

afterEach(cleanup);

describe('k1699: четыре состояния экрана', () => {
  it('Skeleton: строки без спиннера, скрыт от скринридера', () => {
    render(<Skeleton rows={4} />);
    const el = screen.getByTestId('screen-skeleton');
    expect(el.children).toHaveLength(4);
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.textContent).toBe('');
  });

  it('ErrorState: текст и «Повторить», уже загруженное остаётся', () => {
    const retry = vi.fn();
    render(<ErrorState message="Сервер не ответил" onRetry={retry}><div>старый список</div></ErrorState>);
    expect(screen.getByRole('alert')).toHaveTextContent('Сервер не ответил');
    expect(screen.getByText('старый список')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('OfflineBanner: текст макета и role=status', () => {
    render(<OfflineBanner />);
    expect(screen.getByRole('status')).toHaveTextContent('Нет связи · изменения сохранены локально');
  });

  it('EmptyState: пусто с основным действием', () => {
    const cta = vi.fn();
    render(<EmptyState title="Нет блюд" hint="Создайте первое" ctaLabel="Создать блюдо" onCta={cta} />);
    fireEvent.click(screen.getByRole('button', { name: 'Создать блюдо' }));
    expect(cta).toHaveBeenCalledTimes(1);
  });

  it('ScreenStateView: errorNode сохраняет разметку экрана при ошибке', () => {
    render(<ScreenStateView error="boom" errorNode={<div data-testid="custom-error">свой вид</div>}>контент</ScreenStateView>);
    expect(screen.getByTestId('custom-error')).toHaveTextContent('свой вид');
    expect(screen.getByText('контент')).toBeTruthy();
  });

  it('ScreenStateView: ошибка без errorNode сохраняет загруженное под текстом', () => {
    render(<ScreenStateView error="boom" errorText="Не вышло" onRetry={() => {}}>старый список</ScreenStateView>);
    expect(screen.getByRole('alert')).toHaveTextContent('Не вышло');
    expect(screen.getByText('старый список')).toBeTruthy();
  });

  it('ScreenStateView: офлайн-баннер не прячет контент', () => {
    render(<ScreenStateView offline>контент под баннером</ScreenStateView>);
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByText('контент под баннером')).toBeTruthy();
  });

  it('ScreenStateView: дефолтная пустота без onRetry не рисует мёртвую кнопку', () => {
    render(<ScreenStateView empty />);
    expect(screen.getByText('Пока пусто')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('ScreenStateView: приоритет error → offline → loading → empty → ready', () => {
    const { rerender } = render(<ScreenStateView error="boom" offline loading empty>контент</ScreenStateView>);
    expect(screen.getByTestId('screen-error')).toBeTruthy();

    rerender(<ScreenStateView offline loading empty>контент</ScreenStateView>);
    expect(screen.getByTestId('screen-offline')).toBeTruthy();

    rerender(<ScreenStateView loading empty>контент</ScreenStateView>);
    expect(screen.getByTestId('screen-skeleton')).toBeTruthy();

    rerender(<ScreenStateView empty emptyNode={<EmptyState title="Пусто" ctaLabel="Добавить" onCta={() => {}} />}>контент</ScreenStateView>);
    expect(screen.getByText('Пусто')).toBeTruthy();
    expect(screen.queryByText('контент')).toBeNull();

    rerender(<ScreenStateView>контент</ScreenStateView>);
    expect(screen.getByText('контент')).toBeTruthy();
  });
});
